import { COLS as W, ROWS as H, rng } from '../engine/terrain.ts'
import type { Shape } from './terrain-flora.ts'
import { waterLevel, waterMask, waterRamp } from './water-field.ts'

// Piante d'acqua a grandezza naturale (1 mm = 40 pixel del terreno): lenticchie, steli caduti, germogli
// sommersi. Ogni pianta è disegnata una volta sola nel suo posto, quindi non ce ne sono due uguali.

const FROND = 0,
  STRAW = 8,
  SHOOT = 14,
  ALGA = 19,
  RIM = 22
// Rampe dal buio alla luce, più quiete delle piante-cibo.
const palette = [
  ...[0x35694c, 0x4b8351, 0x629655, 0x74a55c, 0x82b065, 0x93bb72, 0xb4d08f, 0xdcebc4],
  ...[0x4a4a3e, 0x625e47, 0x7a7350, 0x91875b, 0xa69b6b, 0xbfb585],
  ...[0x24503f, 0x34644a, 0x497853, 0x628c5c, 0x86a570],
  ...[0x2b6a58, 0x3f7f5f, 0x5c966c],
  ...[0xb9e2d8],
]
// Il primo colore della rampa di ciascuna tinta: sotto non si può scurire.
const floor_ = palette.map((_, i) => [RIM, ALGA, SHOOT, STRAW, FROND].find((first) => i >= first)!)

/**
 * Un byte per pixel: 0 niente; 1-3 ombra sul fondo; 4-5 acqua alzata dal menisco; poi le tinte sommerse, per
 * quattro spessori d'acqua sopra; da `EMERGED` in su le tinte all'asciutto.
 */
export const SHADE = 3
export const LIFT = 4
export const SUNKEN = 8
export const EMERGED = 128
/** Quanta acqua copre la tinta, per ciascuno dei quattro spessori. */
export const veils = [0.34, 0.5, 0.65, 0.8]
export const pondColors = palette

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16)
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
const hash = (x: number, y: number) => {
  let n = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 15), 0xc2b2ae35)
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296
}

type Pond = { mask: Uint8Array<ArrayBuffer>; plants: Uint8Array<ArrayBuffer> }
const ponds = new WeakMap<Uint8Array, Pond>()

/** Maschera dell'acqua e piante che ci crescono: dipendono solo dalla mappa e si calcolano una volta. */
export function pondOf(tiles: Uint8Array): Pond {
  let pond = ponds.get(tiles)
  if (!pond) {
    const mask = waterMask(tiles, W, H)
    ponds.set(tiles, (pond = { mask, plants: grow(tiles, mask) }))
  }
  return pond
}

type Point = readonly [number, number]
/** Fusto: curva da `from` a `to` piegata di `bend`, raggio e quota del centro sull'acqua lungo la lunghezza. */
type Stem = {
  from: Point
  to: Point
  bend: number
  ramp: number
  tones: number
  radius: (t: number) => number
  height: (t: number, x: number, y: number) => number
  /** Nodi lungo il fusto. */
  knots: number
  /** Foglia piatta con la piega in mezzo, invece di un fusto tondo. */
  flat?: boolean
  /** Distanza dell'ombra dal fusto. */
  lift: (t: number, x: number, y: number) => number
}

function grow(tiles: Uint8Array, mask: Uint8Array): Uint8Array<ArrayBuffer> {
  let seed = 0x51ce
  for (let i = 0; i < tiles.length; i += 997) seed = (Math.imul(seed, 31) + tiles[i]) | 0
  const random = rng(seed)
  const between = (a: number, b: number) => a + (b - a) * random()
  const index = (x: number, y: number) =>
    (((Math.floor(y) % H) + H) % H) * W + (((Math.floor(x) % W) + W) % W)
  const wet = (x: number, y: number) => tiles[index(x, y)] < 2
  const shore = (x: number, y: number) => mask[2 * index(x, y) + 1] / 4

  const above = new Uint8Array(tiles.length),
    below = new Uint8Array(tiles.length),
    light = new Int8Array(tiles.length)
  const dither = (x: number, y: number) => BAYER[(y & 3) * 4 + (x & 3)]
  const shadow = (x: number, y: number, dark: number) => {
    const i = index(x, y),
      v = -Math.min(SHADE, Math.floor(dark + dither(x, y)))
    if (v < light[i]) light[i] = v
  }
  const lift = (x: number, y: number, v: number) => {
    const i = index(x, y)
    if (!above[i] && tiles[i] < 2) light[i] = v
  }
  const sink = (x: number, y: number, tone: number, cover: number) => {
    const v = Math.floor(cover + dither(x, y))
    if (v < veils.length) below[index(x, y)] = SUNKEN + clamp(v, 0, 3) * palette.length + tone
  }
  // Quanto è lontano il fondo, in pixel di scostamento dell'ombra.
  const deep = (x: number, y: number) => 4 + 0.3 * Math.min(45, shore(x, y)) * (wet(x, y) ? 1 : 0)

  // Filamento sottile sommerso: alga o radichetta.
  const thread = (x: number, y: number, angle: number, length: number, tone: number, cover: number) => {
    let turn = 0
    for (let n = 0; n < length; n++) {
      turn = clamp(turn + between(-0.03, 0.03), -0.09, 0.09)
      angle += turn
      x += Math.cos(angle)
      y += Math.sin(angle) * 0.85
      if (!wet(x, y)) return
      sink(x, y, tone, cover + (1.6 * n) / length)
    }
  }

  const stem = ({ from, to, bend, ramp, tones, radius, height, knots, flat, lift: far }: Stem) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const ux = (to[0] - from[0]) / length,
      uy = (to[1] - from[1]) / length
    const salt = Math.floor(random() * 1e6)
    const ring = length / (knots + 0.6)
    const at = (s: number) => {
      const t = s / length,
        off = bend * 4 * t * (1 - t)
      return [from[0] + ux * s - uy * off, from[1] + uy * s + ux * off] as const
    }
    // La luce viene dall'alto a sinistra.
    const side = -uy * -0.55 + ux * -0.83 > 0 ? 1 : -1
    const steps = (use: (s: number, t: number, x: number, y: number, nx: number, ny: number) => void) => {
      for (let s = 0; s <= length; s += 0.6) {
        const [x, y] = at(s),
          [x2, y2] = at(s + 1)
        const n = Math.hypot(x2 - x, y2 - y)
        use(s, s / length, x, y, -(y2 - y) / n, (x2 - x) / n)
      }
    }
    steps((_, t, x, y, nx, ny) => {
      const r = radius(t),
        off = far(t, x, y),
        soft = 1 + off * 0.16
      for (let k = -r - soft; k <= r + soft; k += 0.6) {
        const px = x + nx * k + off * 0.55,
          py = y + ny * k + off * 0.85
        shadow(px, py, clamp((r + soft - Math.abs(k)) / (2 * soft), 0, 1) * clamp(3.4 - off * 0.09, 1.2, 3))
      }
    })
    steps((s, t, x, y, nx, ny) => {
      const knot = knots ? Math.abs((s % ring) - ring / 2) : 99
      const r = radius(t) * (knot < 5 ? 1.07 : 1)
      const z = height(t, x, y)
      for (let k = -r - 3; k <= r + 3; k += 0.6) {
        const px = Math.floor(x + nx * k),
          py = Math.floor(y + ny * k),
          q = k / r
        const water = wet(px, py)
        if (q < -1 || q > 1) {
          // Acqua che risale lungo il fusto a galla.
          const gap = Math.abs(k) - r
          if (water && Math.abs(z) < r * 0.9) lift(px, py, gap < 1.3 ? (q * side > 0 ? 2 : 1) : -1)
          continue
        }
        const round = flat ? 0.3 * (1 - Math.abs(q)) : Math.sqrt(1 - q * q)
        const lit = flat ? 0.5 + (q * side > 0 ? 0.25 : -0.05) : 0.62 * round + 0.62 * q * side
        // Fibre lungo il fusto: strisce lunghe, appena più chiare o più scure.
        const band = Math.round((q + 1) * r * 0.5)
        // Il capo spezzato è sfilacciato: ogni fibra finisce dove vuole.
        if (
          Math.min(s, length - s) <
          (flat ? 7 : 4) * hash(Math.round((q + 1) * r), salt) + r * (1 - round) * (flat ? 0 : 0.7)
        )
          continue
        const fiber = hash(band + salt, Math.floor(s / 46 + hash(band, salt) * 9)) - 0.5
        let v = (tones - 1) * (0.2 + 0.72 * lit) + 0.9 * fiber + 0.35 * (dither(px, py) - 0.5)
        if (knot < 1.6) v -= 1.4
        else if (knot < 4) v += 0.7
        if (flat && Math.abs(k) < 1) v += 1.2
        const tone = ramp + clamp(Math.round(v), 0, tones - 1)
        // La foglia sta appena di sbieco: l'acqua la copre un lembo alla volta.
        const top =
          z +
          (flat ? r * (round + 0.45 * q * side) + 1.5 * Math.sin(5 * q + salt) : r * Math.max(round, 0.35))
        const i = index(px, py)
        if (!water || top > 0) {
          above[i] = EMERGED + tone
        } else if (!above[i]) {
          // La propria ombra resta dietro.
          light[i] = 0
          sink(px, py, tone, -top / 9)
        }
      }
    })
  }

  /** Fronda ovale vista dall'alto: semiassi `a` e `b`, tinta di fondo, posto del riflesso. */
  type Frond = { x: number; y: number; a: number; b: number; turn: number; tone: number; shine: number }
  const TILT = 0.86
  const local = (f: Frond, dx: number, dy: number) => {
    const c = Math.cos(f.turn),
      s = Math.sin(f.turn),
      py = dy / TILT
    const u = (dx * c + py * s) / f.a,
      v = (-dx * s + py * c) / f.b
    return [u, v / (1 + 0.13 * u - 0.05 * u * u)] as const
  }
  const each = (f: Frond, pad: number, use: (x: number, y: number, u: number, v: number) => void) => {
    const reach = f.a + pad
    for (let dy = -Math.ceil(reach); dy <= reach; dy++)
      for (let dx = -Math.ceil(reach); dx <= reach; dx++) {
        const [u, v] = local(f, dx, dy)
        use(dx, dy, u, v)
      }
  }
  const drawFrond = (f: Frond) => {
    const { a, b } = f
    const off = deep(f.x, f.y),
      soft = 1.5 + off * 0.2
    each(f, 8, (dx, dy, u, v) => {
      const d = (1 - Math.hypot(u, v)) * b
      if (d > -soft)
        shadow(
          f.x + dx + off * 0.6,
          f.y + dy + off,
          clamp((d + soft) / (2 * soft), 0, 1) * clamp(3.6 - off * 0.09, 1.4, 3),
        )
    })
    const salt = Math.floor(random() * 1e6)
    each(f, 5, (dx, dy, u, v) => {
      const rho = Math.hypot(u, v)
      const d = (1 - rho) * b
      const x = f.x + dx,
        y = f.y + dy
      const n = Math.hypot(dx, dy) || 1
      const facing = (-0.55 * dx - 0.83 * dy) / n
      if (d < 0) {
        if (d > -1.3) lift(x, y, facing > -0.2 ? 2 : 1)
        else if (d > -2.8 && facing < 0.3) lift(x, y, -1)
        return
      }
      const b4 = dither(x, y)
      // Quasi piatta: solo l'orlo gira verso l'acqua.
      let tone = f.tone + 0.35 * facing * rho + 1.1 * facing * rho ** 7 + 0.34 * (b4 - 0.5)
      // Camere d'aria nel tessuto: macchioline appena più chiare o più scure.
      const row = Math.floor((dy + 256) / 3)
      const cell = hash(((dx + 256 + (row & 1) * 2) >> 2) + salt, row)
      if (rho < 0.82) tone += cell > 0.86 ? 0.5 : cell < 0.1 ? -0.5 : 0
      const vein = Math.min(
        Math.abs(v) * b,
        0.5 + Math.abs(Math.abs(v) - 0.45 * (1 - ((u + 0.15) / 0.8) ** 2)) * b,
      )
      if (vein < 0.7 && u > -0.92 && u < 0.45) tone += 0.6
      if (d < 1.6) tone = facing > -0.1 ? 6 : facing > -0.6 ? 5 : 1.5
      else if (d < 3.2 && facing < -0.4) tone -= 1
      // Puntino di luce.
      const gx = dx + a * f.shine,
        gy = dy + b * 0.46 + gx * 0.4
      if ((gx / (a * 0.1)) ** 2 + (gy / 1.5) ** 2 < 1) tone = 7
      const i = index(x, y)
      above[i] = EMERGED + FROND + clamp(Math.round(tone), 0, 7)
    })
  }
  const fits = (f: Frond, room: number) => {
    for (let k = 0; k < 24; k++) {
      const t = (k / 24) * 2 * Math.PI
      for (const q of [0.5, 1]) {
        const lx = Math.cos(t) * (f.a + room) * q,
          ly = Math.sin(t) * (f.b + room) * q
        const c = Math.cos(f.turn),
          s = Math.sin(f.turn)
        const x = f.x + lx * c - ly * s,
          y = f.y + (lx * s + ly * c) * TILT
        if (!wet(x, y) || shore(x, y) < 3 || above[index(x, y)]) return false
      }
    }
    return true
  }
  // Radichetta che pende sotto ogni fronda e si perde verso il fondo.
  const root = (f: Frond) =>
    thread(f.x, f.y + f.b * 0.5, between(0.7, 1.9), f.a * between(1.3, 2), FROND + 6, between(0.8, 1.4))
  const cluster = (x: number, y: number, size: number, count: number) => {
    const turn = between(0, 6.28)
    const look = () => ({ tone: between(2.4, 3.9), shine: between(0.1, 0.4) })
    // Nelle pozze strette crescono fronde piccole.
    size = Math.min(size, 10 + 0.8 * shore(x, y))
    const mother = {
      ...look(),
      x: Math.round(x),
      y: Math.round(y),
      a: size,
      b: size * between(0.6, 0.72),
      turn,
    }
    if (!fits(mother, 3)) return false
    const group = [mother]
    // Le figlie spuntano dai due lati della base e restano attaccate alla madre.
    for (let n = 1; n < count; n++) {
      const angle = turn + Math.PI + (n % 2 ? 1 : -1) * between(0.5, 0.95) + (n > 2 ? Math.PI : 0)
      const a = size * between(0.55, 0.95),
        b = a * between(0.6, 0.7),
        gap = size * 0.62 + a * 0.8
      const child = {
        ...look(),
        x: Math.round(x + Math.cos(angle) * gap),
        y: Math.round(y + Math.sin(angle) * gap * TILT),
        a,
        b,
        turn: angle + between(-0.3, 0.3),
      }
      if (fits(child, 1)) group.push(child)
    }
    group.forEach(root)
    group.reverse().forEach(drawFrond)
    return true
  }

  // Perlina di Wolffia: un ovetto a galla, piatto in cima.
  const bead = (x: number, y: number, a: number) => {
    const shape = { x: Math.round(x), y: Math.round(y), a, b: a * 0.86, turn: 0.3, tone: 3, shine: 0.2 }
    if (!fits(shape, 2)) return
    const off = deep(x, y)
    each(shape, 3, (dx, dy, u, v) => {
      const rho = Math.hypot(u, v),
        d = (1 - rho) * a
      const facing = (-0.55 * dx - 0.83 * dy) / (Math.hypot(dx, dy) || 1)
      const px = shape.x + dx,
        py = shape.y + dy
      if (d > -1.5) shadow(px + off * 0.6, py + off, clamp((d + 1.5) / 3, 0, 1) * 1.8)
      if (d < 0) {
        if (d > -1.3) lift(px, py, facing > -0.2 ? 2 : 1)
        return
      }
      let tone = 3.2 + 2.6 * facing * Math.max(0, rho - 0.35) + 0.6 * (dither(px, py) - 0.5)
      if (d < 1.3 && facing > 0.2) tone = 6
      if (Math.abs(dx + a * 0.3) < 1.5 && Math.abs(dy + a * 0.35) < 1) tone = 7
      above[index(px, py)] = EMERGED + FROND + clamp(Math.round(tone), 0, 7)
    })
  }

  // Quanta terra c'è attorno: alta nelle anse riparate.
  const shelter = (x: number, y: number) => {
    let land = 0
    for (let k = 0; k < 32; k++) {
      const r = k & 1 ? 70 : 130
      if (!wet(x + r * Math.cos(k * 0.19635), y + r * Math.sin(k * 0.19635))) land++
    }
    return land / 32
  }
  const homes: Point[] = []
  const free = (list: readonly Point[], x: number, y: number, room: number) =>
    list.every(([a, b]) => {
      const dx = Math.abs(a - x),
        dy = Math.abs(b - y)
      return Math.hypot(Math.min(dx, W - dx), Math.min(dy, H - dy)) > room
    })
  /** Prova `tries` punti a caso d'acqua, dal più riparato, finché ne riescono `count`. */
  const sow = (
    tries: number,
    count: number,
    room: number,
    score: (x: number, y: number) => number,
    use: (x: number, y: number) => boolean,
  ) => {
    const list: [number, number, number][] = []
    while (tries--) {
      const x = Math.floor(random() * W),
        y = Math.floor(random() * H)
      const s = wet(x, y) ? score(x, y) + 0.15 * random() : 0
      if (s > 0.15) list.push([s, x, y])
    }
    list.sort((a, b) => b[0] - a[0])
    const kin: Point[] = []
    for (const [, x, y] of list) {
      if (!count) break
      if (!free(kin, x, y, room) || !free(homes, x, y, 110) || !use(x, y)) continue
      kin.push([x, y])
      count--
    }
    homes.push(...kin)
  }

  // Steli e foglie caduti dalla riva: una parte all'asciutto, il resto scende nell'acqua.
  let fallen = 0
  sow(
    16000,
    10,
    330,
    (x, y) => (shore(x, y) < 3 ? 0.2 + random() : 0),
    (x, y) => {
      const level = (dx: number, dy: number) => shore(x + dx, y + dy) * (wet(x + dx, y + dy) ? 1 : -1)
      const angle =
        Math.atan2(level(0, 9) - level(0, -9), level(9, 0) - level(-9, 0)) +
        (random() < 0.5 ? -1 : 1) * between(0.3, 1)
      const c = Math.cos(angle),
        s = Math.sin(angle)
      // A turno: giunco sottile e curvo, foglia piatta, culmo con un nodo.
      const kind = fallen % 3
      const dry = between(35, 95),
        dive = between(130, 230)
      const bend = (random() < 0.5 ? -1 : 1) * (kind === 2 ? between(4, 14) : between(18, 42))
      const entry = dry / (dry + dive)
      for (let d = 14 - dry; d < dive; d += 10) {
        const t = entry + d / (dry + dive)
        for (const k of [-20, 0, 20]) {
          const q = k + bend * 4 * t * (1 - t)
          const px = x + c * d - s * q,
            py = y + s * d + c * q
          if ((!k && Math.abs(d) > 24 && wet(px, py) !== d > 0) || above[index(px, py)]) return false
        }
      }
      fallen++
      const r = kind ? between(9, 14) : between(6, 9)
      stem({
        from: [x - c * dry, y - s * dry],
        to: [x + c * dive, y + s * dive],
        bend,
        ramp: STRAW,
        tones: 6,
        flat: kind === 1,
        radius: (t) => r * (kind === 1 ? Math.min(1, 0.55 + 2 * t) * Math.sqrt(1 - t ** 4) : 1 - 0.35 * t),
        height: (t) => r * (kind === 1 ? 0.12 : 0.5) - Math.max(0, t - entry) ** 1.3 * dive * 0.33,
        knots: kind === 2 ? 1 : 0,
        lift: (t, px, py) => (wet(px, py) ? deep(px, py) * clamp(1.3 - t, 0.3, 1) + 2 : 4),
      })
      return true
    },
  )
  // Germogli sommersi che salgono dal fondo, a ciuffi radi, con qualche filo d'alga alla base.
  sow(
    4000,
    16,
    170,
    (x, y) => (tiles[index(x, y)] === 1 && shore(x, y) > 14 ? 0.3 : 0),
    (x, y) => {
      const lean = between(-2.4, -0.7)
      for (let n = 8 + Math.floor(random() * 8); n > 0; n--)
        thread(
          x + between(-30, 30),
          y + between(-14, 14),
          between(-2.8, -0.3),
          between(20, 60),
          ALGA + 2,
          0.8,
        )
      for (let n = 2 + Math.floor(random() * 3); n > 0; n--) {
        const px = x + between(-26, 26),
          py = y + between(-16, 16),
          angle = lean + between(-0.35, 0.35),
          length = between(60, 130),
          r = between(4.5, 8.5)
        const c = Math.cos(angle),
          s = Math.sin(angle)
        let clear = true
        for (let d = 0; d < length + 20; d += 8)
          clear &&= shore(px + c * d, py + s * d) > 10 && wet(px + c * d, py + s * d)
        if (!clear) continue
        stem({
          from: [px, py],
          to: [px + c * length, py + s * length],
          bend: between(-14, 14),
          ramp: SHOOT,
          tones: 5,
          radius: (t) => r * Math.sqrt(1.02 - t),
          // La base svanisce nel fondo, la punta sfiora la superficie.
          height: (t) => -42 + 34 * Math.sqrt(t) - r,
          knots: 0,
          lift: (t) => 2 + 24 * t,
        })
      }
      return true
    },
  )

  // Lenticchie d'acqua: poche colonie nelle anse, qualche fronda alla deriva.
  const sheltered = (x: number, y: number) => (shore(x, y) > 24 ? Math.min(0.5, shelter(x, y)) : 0)
  sow(9000, 7, 420, sheltered, (x, y) => {
    if (!cluster(x, y, between(34, 46), 3 + Math.floor(random() * 2))) return false
    for (let n = 0; n < 12; n++) {
      const a = between(0, 6.28),
        r = between(50, 135)
      cluster(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, between(22, 40), 1 + Math.floor(random() * 3))
    }
    return true
  })
  sow(
    3000,
    6,
    240,
    (x, y) => (shore(x, y) > 30 ? 0.2 : 0),
    (x, y) => cluster(x, y, between(26, 42), 1 + Math.floor(random() * 2)),
  )
  // Wolffia: perline verdi a manciate, anche nelle pozze più piccole.
  sow(
    9000,
    14,
    190,
    (x, y) => (shore(x, y) > 8 ? shelter(x, y) : 0),
    (x, y) => {
      for (let n = 5 + Math.floor(random() * 8); n > 0; n--) {
        const r = between(0, 46),
          a = between(0, 6.28)
        bead(x + Math.cos(a) * r, y + Math.sin(a) * r * 0.8, between(8, 14))
      }
      return true
    },
  )

  const out = new Uint8Array(tiles.length)
  for (let i = 0; i < out.length; i++) {
    const v = light[i]
    if (above[i]) {
      // Orlo lucido dove un fusto entra nell'acqua.
      const enters = below[i + 1] | below[i - 1] | below[(i + W) % out.length] | below[i - W]
      const line = above[i] >= EMERGED + STRAW && tiles[i] < 2 && enters
      out[i] = line ? EMERGED + RIM : above[i]
    } else if (below[i] && v < -1) {
      // L'ombra di ciò che galleggia scurisce anche il fusto sul fondo.
      const tone = (below[i] - SUNKEN) % palette.length
      out[i] = below[i] - Math.min(tone - floor_[tone], -v - 1)
    } else if (below[i]) out[i] = below[i]
    else if (v < 0) out[i] = -v
    else if (v > 0 && tiles[i] < 2) out[i] = LIFT - 1 + v
  }
  return out
}

/** Attrezzi di `plant` in terrain.ts: qui servono solo `put` e `tiles`. */
export type Garden = {
  spots: (every: number, tile: number, use: (x: number, y: number, i: number) => void) => void
  around: (x: number, y: number, r: number) => readonly [number, number]
  put: (x: number, y: number, shape: Shape, colors: Uint32Array) => void
  int: (n: number) => number
  pick: <T>(list: readonly T[]) => T
  index: (x: number, y: number) => number
  tiles: Uint8Array
  distance: ArrayLike<number>
  other: ArrayLike<number>
}

/** Le stesse piante cotte nel terreno: si vedono a terra e, senza WebGL, anche in acqua. */
export function plantPond({ put, tiles }: Garden) {
  const { mask, plants } = pondOf(tiles)
  const rgb = (c: number) => [c >> 16, (c >> 8) & 255, c & 255]
  const pack = (r: number, g: number, b: number) =>
    ((255 << 24) | (Math.round(b) << 16) | (Math.round(g) << 8) | Math.round(r)) >>> 0
  // Per ogni livello d'acqua, il colore di ciascun codice.
  const colors = waterRamp.map((level, n) => {
    const water = level.map((v) => v * 255)
    const lit = waterRamp[Math.max(0, n - 1)]
    return Uint32Array.from({ length: EMERGED + palette.length }, (_, code) => {
      if (code >= EMERGED) return pack(...(rgb(palette[code - EMERGED]) as [number, number, number]))
      if (code < SUNKEN) return pack(lit[0] * 255, lit[1] * 255, lit[2] * 255)
      const veil = veils[Math.min(3, Math.floor((code - SUNKEN) / palette.length))]
      const [r, g, b] = rgb(palette[(code - SUNKEN) % palette.length])
      return pack(r + (water[0] - r) * veil, g + (water[1] - g) * veil, b + (water[2] - b) * veil)
    })
  })
  const level = (i: number) => waterLevel(mask[2 * i], mask[2 * i + 1])
  // Colonne larghe un pixel: `put` specchia le sagome a caso e queste non devono cambiare.
  for (let x = 0; x < W; x++)
    for (let y = 0; y < H; ) {
      const from = y,
        water = plants[y * W + x] && level(y * W + x)
      while (y < H && plants[y * W + x] && level(y * W + x) === water) y++
      if (y === from) {
        y++
        continue
      }
      const dots = new Uint8Array(y - from)
      for (let k = 0; k < dots.length; k++) {
        const code = plants[(from + k) * W + x]
        // Un'ombra leggera diventa retino: la sagoma conosce una sola ombra.
        dots[k] = code > SHADE ? code + 2 : code > 1 || (x + from + k) & 1 ? 1 : 0
      }
      put(x, y - 1, { w: 1, h: dots.length, dots }, colors[water])
    }
}
