import { COLS as W, ROWS as H } from '../engine/terrain.ts'
import type { Random } from './terrain-fields.ts'

/** Sagoma: 0 vuoto, 1 ombra sul terreno, 2..6 le cinque tinte dal buio alla luce. */
export type Shape = { w: number; h: number; dots: Uint8Array }

// Cifre = tinte dal buio (0) alla luce (4), punto = ombra portata.
export function shape(rows: string[]): Shape {
  const w = Math.max(...rows.map((r) => r.length))
  const dots = new Uint8Array(w * rows.length)
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== ' ') dots[y * w + x] = c === '.' ? 1 : +c + 2
    }),
  )
  return { w, h: rows.length, dots }
}

// Pixel a 32 bit, opaco (byte nell'ordine rosso, verde, blu, alfa).
export const pack = (c: number) => ((255 << 24) | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0
export const packed = (list: number[]) => Uint32Array.from(list, pack)
/** Ombra trasparente e leggera: scurisce ciò che c'è sotto e lo vira al blu. */
export const shade = (c: number) =>
  ((255 << 24) |
    ((((c >> 16) & 255) * 0.86 + 4) << 16) |
    ((((c >> 8) & 255) * 0.79) << 8) |
    ((c & 255) * 0.74)) >>>
  0

/** Muschio umido, medio e secco: dal buio fra le foglie (0) alla punta in luce (6). */
export const moss = [
  [0x205249, 0x275f4c, 0x2f6e50, 0x397d54, 0x478c57, 0x589a5c, 0x6daa63],
  [0x336441, 0x3c7046, 0x477e4a, 0x548c4d, 0x649951, 0x77a659, 0x8db466],
  [0x6b7141, 0x7c8045, 0x8d8f49, 0x9e9d4f, 0xafac58, 0xbeba65, 0xcec97a],
].map(packed)
const lichen = packed([0x6a7258, 0x7c8465, 0x8f9674, 0xa2a886, 0xb4b999, 0xc3c7aa])
const straw = packed([0x6f6d43, 0x807d4b, 0x918d55, 0xa19c60, 0xb0aa6d, 0xbdb87c])
const litter = packed([0x54483a, 0x655742, 0x75654b, 0x827256, 0x918163, 0xa19272])
const seta = packed([0x5a3f37, 0x7a503f, 0x94694f])
const capsule = packed([0x5a4a33, 0x776340, 0x937e4f, 0xac9a66])
const slime = packed([0x574f55, 0x756b6e, 0x8f8583, 0xa79d98])
const valve = packed([0x8f8069, 0xab9b80, 0xc4b699, 0xdacfb4, 0xebe3cd])

const TAU = 2 * Math.PI
// Vista quasi dall'alto: il piano è schiacciato appena.
const TILT = 0.86
const wrapX = (x: number) => (x < 0 ? x + W : x >= W ? x - W : x)
const wrapY = (y: number) => (y < 0 ? y + H : y >= H ? y - H : y)

type Bed = { pixels: Uint32Array; tiles: Uint8Array; distance: Uint8Array; other: Uint8Array; random: Random }
type Paint = (x: number, y: number, t: number, side: number) => void

/** Gli attrezzi del sottobosco. Tutto resta a terra: al più un orlo di foglie si affaccia sulla sabbia. */
export function undergrowth({ pixels, tiles, distance, other, random }: Bed) {
  const between = (a: number, b: number) => a + (b - a) * random()
  const int = (n: number) => Math.floor(random() * n)
  const stain = (i: number, color: number) => {
    if (tiles[i] === 3 || (tiles[i] === 2 && other[i] === 3 && distance[i] < 5)) pixels[i] = color
  }
  const dot = (x: number, y: number, color: number) => stain(wrapY(y) * W + wrapX(x), color)
  const dim = (x: number, y: number) => {
    const i = wrapY(y) * W + wrapX(x)
    if (tiles[i] > 1) pixels[i] = shade(pixels[i])
  }
  // Ciò che è caduto può posarsi anche sulla sabbia, mai sull'acqua.
  const lay = (x: number, y: number, color: number) => {
    const i = wrapY(y) * W + wrapX(x)
    if (tiles[i] > 1) pixels[i] = color
  }
  // Un resto caduto è dato dal centro: qui il suo capo, se tutta la lunghezza sta all'asciutto.
  const landing = (x: number, y: number, a: number, length: number, bend: number, width: number) => {
    const flat = Math.abs(Math.cos(a)) > Math.abs(Math.sin(a)) * TILT
    const from = [
      Math.round(x - (Math.cos(a) * length) / 2 - (flat ? 0 : bend)),
      Math.round(y - (Math.sin(a) * length * TILT) / 2 - (flat ? bend : 0)),
    ]
    // Pochi punti lungo i due orli bastano: le sponde sono morbide.
    for (let k = 0; k <= 40; k++) {
      const t = k / 40
      for (const m of [-width - 4, 0, width + 4]) {
        const c = bend * t * (1 - t) * 4 + m
        const px = Math.round(from[0] + Math.cos(a) * length * t + (flat ? 0 : c)),
          py = Math.round(from[1] + Math.sin(a) * length * TILT * t + (flat ? c : 0))
        if (tiles[wrapY(py) * W + wrapX(px)] < 2) return
      }
    }
    return from
  }
  const tone = (ramp: Uint32Array, v: number) => ramp[v < 0 ? 0 : v >= ramp.length ? ramp.length - 1 : v | 0]

  // Foglia: si percorre l'asse maggiore e si riempie di traverso, senza buchi né doppioni.
  // Metà verso la luce più chiara, orlo opposto scuro: ogni foglia si stacca da quella sotto.
  function leaf(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    body: number,
    lit: number,
    dark: number,
    blunt: boolean,
  ) {
    const u = Math.cos(angle) * length,
      w = Math.sin(angle) * length * TILT
    const flat = Math.abs(u) > Math.abs(w)
    const long = flat ? u : w,
      cross = flat ? w : u
    const n = Math.max(1, Math.round(Math.abs(long))),
      way = long < 0 ? -1 : 1
    // Lontano dalla cucitura del mondo si scrive diritto, senza richiudere ogni coordinata.
    const reach = length + width + 2
    const inside = x > reach && y > reach && x < W - reach && y < H - reach
    const down = flat ? W : 1,
      along = (flat ? 1 : W) * way,
      start = y * W + x
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const half =
        width *
        (blunt ? Math.sqrt(Math.max(0, 1 - (1.7 * t - 0.7) ** 2)) : t < 0.5 ? 0.6 + 0.8 * t : 2 * (1 - t))
      const c = cross * t
      const from = Math.round(c - half),
        to = Math.round(c + half)
      for (let m = from; m <= to; m++) {
        const color = to - from < 2 ? body : m > c + 0.5 ? dark : m < c - 0.5 ? lit : body
        if (inside) stain(start + along * k + down * m, color)
        else if (flat) dot(x + way * k, y + m, color)
        else dot(x + m, y + way * k, color)
      }
    }
  }

  // Nastro curvo: `paint` riceve la posizione lungo l'asse (0–1) e di traverso (-1–1, negativo verso la luce).
  function sweep(
    x: number,
    y: number,
    angle: number,
    length: number,
    bend: number,
    half: (t: number) => number,
    paint: Paint,
  ) {
    const u = Math.cos(angle) * length,
      w = Math.sin(angle) * length * TILT
    const flat = Math.abs(u) > Math.abs(w)
    const long = flat ? u : w,
      cross = flat ? w : u
    const n = Math.max(1, Math.round(Math.abs(long))),
      way = long < 0 ? -1 : 1
    const lean = Math.hypot(long, cross) / Math.abs(long)
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const r = half(t) * lean
      if (r < 0.3) continue
      const c = cross * t + bend * t * (1 - t) * 4
      for (let m = Math.ceil(c - r); m <= c + r; m++)
        if (flat) paint(Math.round(x + way * k), Math.round(y + m), t, (m - c) / r)
        else paint(Math.round(x + m), Math.round(y + way * k), t, (m - c) / r)
    }
  }

  /** Piantina di muschio vista da sopra: giri di foglie, più corte e chiare verso il cuore. */
  function rosette(x: number, y: number, r: number, family: number, light: number, broad: boolean) {
    const ramp = moss[family]
    const turn = random() * TAU
    const small = r < 7
    const count = small ? 5 + int(2) : broad ? 6 : 6 + int(3)
    const width = small ? 0.75 : broad ? 0.25 * r : 0.6 + 0.14 * r
    // Un orlo scuro stacca le rosette grandi da quelle vicine.
    if (!small) {
      const gap = ramp[light > 1.2 ? 1 : 0]
      for (let k = 0; k < count; k++) {
        const a = turn + (k / count) * TAU
        leaf(x, y, a, r + 1.6, width + 1.2, gap, gap, gap, broad)
      }
    }
    for (let ring = 0; ring < (small ? 1 : r < 11 ? 2 : 3); ring++) {
      const n = ring ? count - 1 - ring : count
      const reach = r * (1 - ring * (r < 11 ? 0.42 : 0.31))
      for (let k = 0; k < n; k++) {
        const a = turn + ring * 0.45 + ((k + (ring ? 0.3 : 0.12) * (random() - 0.5)) / n) * TAU
        // La rosetta è una piccola cupola: più luce sulle foglie verso nord-ovest.
        const v = light + ring * 0.8 - 0.4 * Math.cos(a) - 0.6 * Math.sin(a)
        const long = reach * (0.88 + 0.2 * random())
        leaf(
          x,
          y,
          a,
          long,
          width * (1 - 0.18 * ring),
          tone(ramp, v),
          tone(ramp, v + 1),
          tone(ramp, v - 1),
          broad,
        )
      }
    }
    const heart = tone(ramp, light + 2)
    dot(x, y, heart)
    dot(x - 1, y, heart)
    dot(x, y - 1, heart)
  }

  /** Cuscino: gobbe vicine di fusticini fitti, ciascuna disegnata dal bordo al colmo. */
  function cushion(x: number, y: number, r: number, family: number, light: number) {
    const turn = random() * TAU
    const humps = [[0, 0, r * 0.72]]
    for (let n = 3 + int(3), k = 0; k < n; k++) {
      const a = turn + ((k + between(-0.25, 0.25)) / n) * TAU,
        q = r * between(0.3, 0.52)
      humps.push([Math.cos(a) * (r - q), Math.sin(a) * (r - q) * TILT, q])
    }
    humps.sort((a, b) => a[1] - b[1])
    for (const [u, v, q] of humps) hump(x + u, y + v, q, family, light + between(-0.25, 0.25))
  }
  function hump(x: number, y: number, r: number, family: number, light: number) {
    const gap = moss[family][0]
    const h = r * TILT
    // Fondo scuro sotto i fusticini, appena più stretto della gobba.
    for (let j = Math.ceil(-h); j <= h; j++) {
      const half = 0.93 * r * Math.sqrt(Math.max(0, 1 - (j / (0.93 * h)) ** 2))
      for (let i = Math.ceil(-half); i <= half; i++) dot(Math.round(x) + i, Math.round(y) + j, gap)
    }
    const size = between(4.4, 5.8)
    const count = Math.round((r / size) ** 2 * 1.75)
    const turn = random() * TAU
    for (let k = count; k >= 0; k--) {
      const a = k * 2.39996 + turn + between(-0.35, 0.35),
        d = Math.sqrt((k + random()) / (count + 1))
      const u = Math.cos(a) * d,
        v = Math.sin(a) * d
      const lit = light + 0.9 - 0.8 * u - 1.1 * v - 0.7 * d * d
      rosette(
        Math.round(x + u * r),
        Math.round(y + v * h),
        size * between(0.85, 1.2) * (1 - 0.2 * d),
        family,
        lit,
        false,
      )
    }
  }

  /** Epatica: nastro piatto che si biforca, con nervatura scura e margine chiaro. */
  function liverwort(x: number, y: number, size: number, family: number, light: number) {
    type Arm = { x: number; y: number; a: number; l: number; w: number; b: number }
    const arms: Arm[] = []
    const grow = (px: number, py: number, a: number, l: number, w: number, left: number) => {
      const b = between(-0.12, 0.12) * l
      arms.push({ x: px, y: py, a, l, w, b })
      if (!left) return
      const ex = px + Math.cos(a) * l * 0.86,
        ey = py + Math.sin(a) * l * 0.86 * TILT
      for (const s of [-1, 1])
        grow(ex, ey, a + s * between(0.42, 0.7), l * between(0.7, 0.92), w * 0.9, left - 1)
    }
    const start = random() * TAU,
      parts = 3 + int(2)
    for (let k = 0; k < parts; k++)
      grow(x, y, start + (k / parts) * TAU + between(-0.2, 0.2), size * between(0.8, 1.1), size * 0.2, 2)
    const ramp = moss[family]
    const wave = random() * TAU
    const layer = (grown: number, dx: number, dy: number, paint: (arm: Arm) => Paint) => {
      for (const arm of arms) {
        const half = (t: number) => {
          const end = Math.min(1, (1 - t) * (arm.l / arm.w))
          const lobed = 1 + 0.12 * Math.sin(t * arm.l * 0.42 + wave + arm.a * 3)
          return arm.w * lobed * Math.sqrt(1 - (1 - end) ** 2) + grown
        }
        sweep(arm.x + dx, arm.y + dy, arm.a, arm.l, arm.b, half, paint(arm))
      }
    }
    const under = tone(ramp, light - 2),
      rimLit = tone(ramp, light + 1.6),
      rimDark = tone(ramp, light - 0.4),
      flesh = tone(ramp, light + 0.6),
      pore = tone(ramp, light + 1.5),
      vein = tone(ramp, light - 0.5)
    layer(1, 1, 2, () => (px, py) => dot(px, py, under))
    layer(0.3, 0, 0, () => (px, py, _t, s) => dot(px, py, s < 0 ? rimLit : rimDark))
    layer(-1.2, 0, 0, () => (px, py) => {
      // I pori d'aria: puntini chiari in file sfalsate.
      const spot = py % 4 === 0 && (px + (py >> 2) * 3) % 6 === 0
      dot(px, py, spot ? pore : flesh)
    })
    for (const arm of arms)
      sweep(
        arm.x,
        arm.y,
        arm.a,
        arm.l * 0.9,
        arm.b,
        () => 0.6,
        (px, py) => dot(px, py, vein),
      )
  }

  /** Fronda di muschio pennato: un asse curvo e rametti sempre più corti. */
  function feather(x: number, y: number, length: number, family: number, light: number) {
    const ramp = moss[family]
    const a = random() * TAU,
      bend = between(-0.16, 0.16) * length
    const axis: [number, number, number][] = []
    sweep(
      x,
      y,
      a,
      length,
      bend,
      () => 0.5,
      (px, py, t) => axis.push([px, py, t]),
    )
    for (const [shift, v] of [
      [2, -2.2],
      [0, 0.7],
    ]) {
      let last = -1
      for (let k = 0; k < axis.length; k++) {
        const [px, py, t] = axis[k]
        if (t - last < 4.6 / length) continue
        last = t
        const l = length * 0.2 * (1 - t) ** 0.7 * Math.min(1, 0.45 + 3 * t) + 2
        for (const s of [-1, 1]) {
          const b = a + s * (1 - 0.3 * t + 0.14 * Math.sin(k * 2.3 + s))
          const facing = -0.55 * Math.cos(b) - 0.8 * Math.sin(b)
          const c = tone(ramp, light + v + 0.5 * facing)
          leaf(
            px + (shift >> 1),
            py + shift,
            b,
            l * (0.86 + 0.14 * Math.sin(k * 1.7)),
            1.3,
            c,
            c,
            tone(ramp, light + v - 0.8),
            false,
          )
        }
      }
    }
    for (const [px, py] of axis) dot(px, py, tone(ramp, light - 0.6))
  }

  /** Lichene fogliaceo: lobi grigi a raggiera, cuore granuloso e qualche coppetta bruna. */
  function crust(x: number, y: number, r: number) {
    const p = random() * TAU
    const size = between(3.6, 4.8)
    const count = Math.round((r / size) ** 2 * 2.2)
    // Prima il tallo scuro, poi i lobi: così la crosta è continua e si vedono solo le fessure.
    for (const under of [true, false])
      for (let k = count; k >= 0; k--) {
        const a = k * 2.39996 + 0.4 * Math.sin(k * 7.1 + p)
        const d = Math.sqrt(k / count) * (1 + 0.16 * Math.sin(3 * a + p) + 0.1 * Math.sin(5 * a - p))
        const facing = -0.55 * Math.cos(a) - 0.8 * Math.sin(a)
        const v = 1.4 + 1.3 * d + 0.7 * facing + 0.4 * Math.sin(k * 3.7)
        const px = Math.round(x + Math.cos(a) * d * r),
          py = Math.round(y + Math.sin(a) * d * r * TILT)
        const way = a + 0.5 * Math.sin(k * 5.3)
        if (under) leaf(px, py, way, size * (1.6 + 0.7 * d), 3.6, lichen[0], lichen[0], lichen[0], true)
        else
          leaf(
            px,
            py,
            way,
            size * (0.9 + 0.9 * d),
            1.6 + 0.9 * d,
            tone(lichen, v),
            tone(lichen, v + 1),
            tone(lichen, v - 1),
            true,
          )
      }
    for (let n = 2 + int(4); n > 0; n--) {
      const px = Math.round(x + between(-0.4, 0.4) * r),
        py = Math.round(y + between(-0.35, 0.35) * r)
      disc(px, py, between(1.8, 3.1), [lichen[5], litter[2], litter[1]])
    }
  }

  // Dischetto: orlo in luce, corpo, orlo in ombra.
  function disc(x: number, y: number, r: number, [lit, body, dark]: number[]) {
    const n = Math.ceil(r)
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        const d = Math.hypot(i, j)
        if (d > r) continue
        const s = (i + 1.3 * j) / r
        dot(x + i, y + j, d > r - 1.1 && s < 0 ? lit : s > 0.8 ? dark : body)
      }
  }

  /** Filo d'erba secco caduto: lungo, a punta, con le nervature parallele e la piega in mezzo. */
  function blade(x: number, y: number, length: number, width: number) {
    const a = random() * TAU,
      bend = between(0.07, 0.17) * length * (random() < 0.5 ? -1 : 1)
    const from = landing(x, y, a, length, bend, width)
    if (!from) return false
    ;[x, y] = from
    const p = random() * TAU
    const half = (t: number) => width * Math.min(1, 0.72 + 1.4 * t, 2.1 * (1 - t) ** 0.8)
    // Il capo strappato finisce in fibre di lunghezza diversa.
    const frayed = (t: number, s: number) => t < 0.02 + 0.014 * Math.sin(s * 11 + p) + 0.02 * s
    sweep(x + 1, y + 3, a, length, bend, half, (px, py, t, s) => frayed(t, s) || dim(px, py))
    sweep(x, y, a, length, bend, half, (px, py, t, s) => {
      if (frayed(t, s)) return
      const across = s * half(t)
      let v = Math.floor(2.6 - 0.9 * s + 0.6 * Math.sin(t * 8 + p) + 0.4 * Math.sin(t * 23 + 2 * s))
      if (Math.abs(across) < 1) v += across < 0 ? 1 : -1
      else if (Math.abs(across % 3) < 0.5) v--
      if (s > 0.86) v--
      lay(px, py, tone(straw, v))
    })
    return true
  }

  /** Frammento di foglia secca: nervatura centrale, laterali curve, una rete fine e l'orlo strappato. */
  function fragment(x: number, y: number, length: number, width: number) {
    const a = random() * TAU,
      bend = between(-0.1, 0.1) * length
    const from = landing(x, y, a, length, bend, width)
    if (!from) return false
    ;[x, y] = from
    const [p, q, slant] = [random() * TAU, random() * TAU, between(-0.16, 0.16)]
    const gap = length / between(7, 9)
    const half = (t: number) => width * Math.sin(Math.PI * t ** 0.8) ** 0.8 * (1 + 0.035 * ((t * 26) % 1))
    // Quanto resta di foglia in un punto: sotto zero lo strappo, che taglia di sbieco, o un buco sul muschio.
    const left = (t: number, s: number) => {
      const tear = t - 0.2 - slant * s - 0.03 * Math.sin(s * 7 + p) - 0.012 * Math.sin(s * 29 + q)
      if (tear < 0.012) return tear
      const holes = 0.94 - Math.sin(t * 13 + p) * Math.sin(s * 5 + q)
      return holes > 0.3 ? 1 : 0.3 * (holes - 0.16 * Math.sin(t * 41) * Math.sin(s * 13))
    }
    sweep(x + 2, y + 4, a, length, bend, half, (px, py, t, s) => left(t, s) < 0 || dim(px, py))
    sweep(x, y, a, length, bend, half, (px, py, t, s) => {
      const rest = left(t, s)
      if (rest < 0) return
      const across = Math.abs(s) * half(t),
        along = t * length - across * 0.55 - across * across * 0.004
      const rib = along - Math.floor(along / gap) * gap
      let v = Math.floor(
        2.6 -
          0.45 * s +
          0.4 * Math.sin(t * 9 + p) * Math.sin(s * 4 + q) +
          0.3 * Math.sin(t * 31 + s * 9) +
          0.2 * ((px + py) & 1),
      )
      if (across < 1.6) v = s < 0 ? 5 : 4
      else if (across < 2.6) v--
      else if (rib < 1.1) v += 2
      else if (rib < 2.1) v--
      else {
        // Maglie fini fra una nervatura e l'altra, a file sfalsate.
        const row = Math.floor(across / 5)
        if (across % 5 < 1 || (rib + (row & 1) * 3.5) % 7 < 1) v++
      }
      if (rest < 0.012) v--
      if (s < -0.97) v++
      lay(px, py, tone(litter, v))
    })
    return true
  }

  /** Sporofito: una setola rossiccia, incurvata in cima, che porta la capsula. */
  function sporophyte(x: number, y: number, height: number, lean: number) {
    let px = x,
      py = y
    for (let k = 0; k <= height; k++) {
      const t = k / height
      px = Math.round(x + lean * height * t ** 1.6)
      py = Math.round(y - k * TILT)
      if (k & 1) dim(px + Math.round(3 + k * 0.4), py + Math.round(k * 0.6))
      dot(px, py, seta[t < 0.3 ? 0 : k % 5 ? 1 : 2])
    }
    const way = lean < 0 ? -1 : 1
    // Capsula inclinata con l'opercolo in punta.
    for (let k = 0; k < 9; k++) {
      const r = [0.5, 1, 1.6, 2, 2, 2, 1.6, 1, 0.4][k]
      const cx = px + way * Math.round(k * 0.6),
        cy = py - Math.round(k * 0.75)
      for (let m = Math.ceil(-r); m <= r; m++)
        dot(cx + m, cy, k === 6 ? capsule[0] : capsule[m < 0 ? 3 : m < 1 ? 2 : 1])
    }
  }

  /** Mixomiceti a capocchia: palline opache su un gambo corto. */
  function moulds(x: number, y: number, count: number) {
    const spots = Array.from({ length: count }, () => [
      Math.round(x + between(-1, 1) * (5 + count)),
      Math.round(y + between(-0.7, 0.7) * (4 + count)),
    ]).sort((a, b) => a[1] - b[1])
    for (const [px, py] of spots) {
      const r = between(1.6, 2.9),
        h = 4 + int(4)
      for (let k = 0; k < 4; k++) dim(px + 1 + k, py + (k >> 1))
      for (let k = 0; k < h; k++) dot(px, py - k, slime[0])
      disc(px, py - h, r, [slime[3], slime[2], slime[1]])
    }
  }

  return { rosette, cushion, liverwort, feather, crust, blade, fragment, sporophyte, moulds }
}

/** Tinte di un granello: orlo in ombra, fianco, corpo, faccia in luce, riflesso. */
export type Mineral = Uint32Array
export const minerals = {
  bed: [
    [0xc3996a, 0xcba271, 0xd3ab79, 0xdab381, 0xe0bb8b],
    [0xc89f70, 0xd1a878, 0xd9b181, 0xe0ba8b, 0xe6c395],
    [0xbd9467, 0xc69d6e, 0xcea575, 0xd5ad7d, 0xdcb687],
  ].map(packed),
  wet: [
    [0xa9835d, 0xb18c64, 0xb9946b, 0xc09c72, 0xc7a37a],
    [0xb08b65, 0xb8946c, 0xbf9b73, 0xc6a37b, 0xcdaa83],
  ].map(packed),
  quartz: [
    [0x9c8260, 0xb99e79, 0xccb490, 0xdac5a3, 0xeee0c4],
    [0xa17b54, 0xbd9468, 0xd0aa7c, 0xdebd92, 0xf0dbb8],
    [0x9e7548, 0xbb8d58, 0xcfa269, 0xdfb67e, 0xf1d8ac],
    [0x8e8272, 0xa99e8a, 0xbdb39e, 0xcdc4b0, 0xe6dfce],
  ].map(packed),
  rose: [[0x8c6356, 0xac7e6c, 0xc29884, 0xd3af9a, 0xe8d0be]].map(packed),
  dark: [
    [0x453f41, 0x5b5453, 0x706865, 0x877e78, 0xaaa196],
    [0x5a4638, 0x725a47, 0x896f58, 0xa0866c, 0xc0a88b],
  ].map(packed),
  // Velati dall'acqua: il blu resta sotto 0x78 e sotto il verde, così lo shader li lascia vedere.
  sunken: [
    [0x2f7a72, 0x3d8976, 0x4f9677, 0x5fa177, 0x74ad77],
    [0x3a7a70, 0x4c8872, 0x5f9575, 0x72a077, 0x88ab77],
  ].map(packed),
}

// Piani di taglio del granello in lavorazione: direzione, portata e luce, riusati per non creare oggetti.
const cutX = new Float32Array(9),
  cutY = new Float32Array(9),
  cutLit = new Float32Array(9)

/** Granello sfaccettato: pochi piani di taglio, luce da nord-ovest; quello di quarzo si accende dentro. */
export function grain(
  { pixels, tiles, random }: Pick<Bed, 'pixels' | 'tiles' | 'random'>,
  tile: number,
  x: number,
  y: number,
  r: number,
  colors: Mineral,
  clear = false,
) {
  const px = Math.round(x),
    py = Math.round(y)
  const small = r < 3.4
  const count = small ? 5 : 6 + Math.floor(random() * 3)
  const stretch = 0.72 + 0.28 * random(),
    tilt = random() * Math.PI,
    turn = random() * TAU
  for (let k = 0; k < count; k++) {
    const a = turn + ((k + 0.7 * (random() - 0.5)) / count) * TAU
    const u = Math.cos(a),
      v = Math.sin(a)
    const along = Math.cos(a - tilt),
      across = stretch * Math.sin(a - tilt)
    const reach = r * (0.84 + 0.16 * random()) * Math.sqrt(along * along + across * across)
    cutX[k] = u / reach
    cutY[k] = v / reach / TILT
    // Quanto la faccia guarda la luce.
    cutLit[k] = -0.6 * u - 0.8 * v
  }
  const top = 0.42 + 0.2 * random()
  const n = Math.ceil(r)
  if (!small && tile > 1) {
    const off = Math.max(1, Math.round(r * 0.2)),
      drop = Math.max(1, Math.round(r * 0.24))
    for (let j = -n; j <= n; j++)
      for (let i = -n; i <= n; i++) {
        let m = 0
        for (let c = 0; c < count; c++) m = Math.max(m, cutX[c] * i + cutY[c] * j)
        if (m > 1) continue
        const k = wrapY(py + j + drop) * W + wrapX(px + i + off)
        if (tiles[k] === tile) pixels[k] = shade(pixels[k])
      }
  }
  for (let j = -n; j <= n; j++) {
    const row = wrapY(py + j) * W
    for (let i = -n; i <= n; i++) {
      const k = row + wrapX(px + i)
      if (tiles[k] !== tile) continue
      let m = 0,
        lit = 0
      for (let c = 0; c < count; c++) {
        const d = cutX[c] * i + cutY[c] * j
        if (d > m) {
          m = d
          lit = cutLit[c]
        }
      }
      if (m > 1) continue
      let v = 2
      if (small) v = i + j < -1 && m > 0.35 ? 3 : i + j > 1 && m > 0.6 ? 1 : 2
      else if (m > top) v = lit > 0.55 ? 3 : lit > -0.25 ? 2 : m > 0.86 ? 0 : 1
      // Nel quarzo la luce entra da nord-ovest e si raccoglie dalla parte opposta.
      else if (clear) v = (i + j * 1.2) / r > 0.05 ? 3 : 2
      else v = (i + j) / r > 0.25 ? 2 : 3
      pixels[k] = colors[v]
    }
  }
  if (r >= 4) {
    // Riflesso: un segno solo, sulla faccia in luce.
    const g = Math.round(r * 0.36)
    for (let k = 0; k <= Math.min(3, r / 5); k++) {
      const i = wrapY(py - g - (k >> 1)) * W + wrapX(px - g + k)
      if (tiles[i] === tile) pixels[i] = colors[4]
    }
  }
}

/** Resti minuti sulla spiaggia: gusci di diatomea, valve aperte di ostracode, schegge vegetali. */
export function debris(
  { pixels, tiles, random }: Pick<Bed, 'pixels' | 'tiles' | 'random'>,
  x: number,
  y: number,
  kind: 'diatom' | 'valve' | 'splinter',
) {
  const dot = (i: number, j: number, color: number) => {
    const k = wrapY(Math.round(j)) * W + wrapX(Math.round(i))
    if (tiles[k] === 2) pixels[k] = color
  }
  const dim = (i: number, j: number) => {
    const k = wrapY(Math.round(j)) * W + wrapX(Math.round(i))
    if (tiles[k] === 2) pixels[k] = shade(pixels[k])
  }
  const a = random() * TAU
  const [u, v] = [Math.cos(a), Math.sin(a)]
  if (kind === 'valve') {
    // Due mezzi gusci uniti alla cerniera, visti dalla parte cava.
    const r = 5 + random() * 4
    for (const s of [-1, 1])
      for (const pass of [0, 1])
        for (let j = -r - 2; j <= r + 2; j++)
          for (let i = -r - 2; i <= r + 2; i++) {
            const p = (i * u + j * v) / r,
              q = (-i * v + j * u) / (r * 0.62)
            const d = p * p * (1 + 0.18 * p) + q * q
            if (d > 1) continue
            const [cx, cy] = [x - s * v * r * 0.6, y + s * u * r * 0.6]
            if (!pass) dim(cx + i + 1, cy + j + 2)
            else {
              const lit = (i + 1.2 * j) / r
              dot(
                cx + i,
                cy + j,
                valve[d > 0.66 ? (lit > 0.2 ? 3 : 4) : lit > 0.25 ? 3 : lit > -0.45 ? 2 : 1],
              )
            }
          }
    return
  }
  const l = kind === 'diatom' ? 3 + random() * 4 : 9 + random() * 16
  const bend = (random() - 0.5) * 5
  for (let k = -l; k <= l; k += 0.7) {
    const t = k / l
    const half = kind === 'diatom' ? 1.7 * Math.sqrt(1 - t * t) : 1.3
    for (let m = -half; m <= half; m += 0.7) {
      const i = x + u * k - v * (m + bend * t * t),
        j = y + (v * k + u * (m + bend * t * t)) * TILT
      if (kind === 'diatom') dot(i, j, valve[Math.abs(m) < 0.5 ? 2 : (Math.round(k) & 1) === 0 ? 4 : 3])
      else {
        if (m > 0.6) dim(i + 1, j + 2)
        dot(i, j, litter[Math.max(0, 3 + (u > 0 ? -1 : 1) * Math.round(m))])
      }
    }
  }
}
