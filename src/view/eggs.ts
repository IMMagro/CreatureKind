import type { Egg } from '../engine/simulation.ts'
import type { Draw } from './cells.ts'
import { multiply } from './condition.ts'
import { blend } from './gel.ts'
import { calm } from './motion.ts'
import { Shelf, bayer, noise, raster, type Raster } from './traces-art.ts'

// Un uovo misura quanto chi ne esce: circa 0,55 mm. Come nelle membrane delle creature, un pixel del disegno è
// un'unità del mondo (0,01 mm). Le tele hanno lati pari: lo sprite resta sulla griglia.
export const eggWidth = 72
export const eggHeight = 80
const middle = { x: eggWidth / 2, y: eggHeight / 2 - 4 }
/** Mezza larghezza media del guscio, in texel del terreno. */
export const eggRadius = 11
const shells = [
  { rx: 27, ry: 28.5, lean: 0 },
  { rx: 25.5, ry: 29.5, lean: 0.35 },
  { rx: 26, ry: 29, lean: -0.3 },
]
const glass = 0xe9fdff
const ink = 0x0b2238

// Tappe vere dello sviluppo: una cellula, due, quattro, otto, morula, corpicino, corpicino che si muove, guscio teso.
const steps = [0.12, 0.24, 0.36, 0.5, 0.64, 0.8, 0.95]
export const eggStage = (progress: number) => {
  const stage = steps.findIndex((at) => progress < at)
  return stage < 0 ? steps.length : stage
}

type Ball = { x: number; y: number; z: number; r: number }
const clusters: Ball[][] = [
  [{ x: 0, y: 0, z: 0, r: 19.5 }],
  [
    { x: -8.6, y: 1.2, z: 0, r: 13.6 },
    { x: 8.8, y: -1.4, z: 1, r: 13.2 },
  ],
  [
    { x: -9, y: -6.6, z: 0, r: 11.4 },
    { x: 7.4, y: -8.6, z: 2, r: 11 },
    { x: 9.2, y: 7.4, z: 0, r: 11.4 },
    { x: -7.2, y: 9, z: 3, r: 11.2 },
  ],
  sphere(8, 12, 9.6),
  sphere(30, 15.4, 5.6),
]
function sphere(count: number, reach: number, r: number): Ball[] {
  return Array.from({ length: count }, (_, i) => {
    const z = 1 - (2 * (i + 0.5)) / count,
      a = i * 2.39996 + 0.7
    const flat = Math.sqrt(1 - z * z)
    return {
      x: Math.cos(a) * flat * reach,
      y: Math.sin(a) * flat * reach,
      z: z * reach,
      r: r * (0.92 + 0.16 * noise(i * 3.1, 2.7)),
    }
  })
}
// Il corpicino è una fila di cellule tonde raccolta su se stessa; `bend` la stringe o la distende, `size` la fa crescere.
const curled = (bend: number, size: number): Ball[] =>
  [9.4, 10.8, 10, 8.6, 6.6].map((r, i) => {
    const a = -2.75 + i * (1.06 + 0.05 * bend) - 0.1 * bend
    const reach = 11.4 - 0.35 * i + (i === 4 ? 0.8 * bend : 0)
    return { x: Math.cos(a) * reach * size, y: Math.sin(a) * reach * size + 0.6, z: 0, r: r * size }
  })

/** Pixel dell'uovo. `pose` cambia solo negli stadi in cui l'embrione si muove. */
export function eggPixels(color: number, stage: number, variant: number, wet: boolean, pose = 0): Raster {
  const { put, image } = raster(eggWidth, eggHeight)
  const taut = stage === steps.length
  const shape = shells[variant]
  const rx = shape.rx + (taut ? 1 : 0),
    ry = shape.ry - (taut ? 0.6 : 0)
  const cos = Math.cos(shape.lean),
    sin = Math.sin(shape.lean)
  // Distanza dal bordo, positiva dentro. Un'ondulazione minima toglie la perfezione del compasso.
  const depth = (x: number, y: number) => {
    const u = x * cos + y * sin,
      v = y * cos - x * sin
    const q = Math.hypot(u / rx, v / ry)
    return (1 - q) * Math.min(rx, ry) + 0.35 * Math.sin(3 * Math.atan2(v, u) + variant)
  }
  const deep = blend(color, ink, 0.62)
  const ramp = [
    deep,
    blend(color, ink, 0.36),
    blend(color, ink, 0.16),
    color,
    blend(color, glass, 0.3),
    blend(color, glass, 0.62),
  ]
  const body = stage >= clusters.length
  const balls = body
    ? curled(taut ? 0.6 + 0.8 * pose : (pose - 1) * 1.2, stage === clusters.length ? 0.86 : 1)
    : clusters[stage]

  // Ombra: sul suolo tocca il guscio, sull'acqua cade staccata sul fondo.
  const drop = wet ? { x: 4, y: 9, a: 62 } : { x: 3, y: 6, a: 120 }
  for (let y = 0; y < eggHeight; y++)
    for (let x = 0; x < eggWidth; x++) {
      const d = depth(x - middle.x - drop.x, (y - middle.y - drop.y) * 1.04)
      // Il guscio lascia passare la luce: l'ombra si vede solo fuori.
      const covered = depth(x - middle.x + 0.5, y - middle.y + 0.5) > 1
      if (!covered && (d > 0.5 || (d > -1.6 && (x + y) % 2))) put(x, y, 0x0a1a26, drop.a)
    }
  for (let py = 0; py < eggHeight; py++)
    for (let px = 0; px < eggWidth; px++) {
      const x = px - middle.x + 0.5,
        y = py - middle.y + 0.5
      const d = depth(x, y)
      const edge = Math.atan2(y, x)
      const lit = -(0.55 * Math.cos(edge) + 0.83 * Math.sin(edge))
      if (d < 0) {
        // Velo di gelatina attorno al guscio, a retino.
        if (d > -3.4 && (d > -1.8 || (px + py) % 2))
          put(px, py, glass, (d > -1.8 ? 88 : 62) * (lit < -0.35 ? 0.45 : 1))
        continue
      }
      if (d < 1.15) {
        put(px, py, blend(0x1d4356, color, 0.14), 214)
        continue
      }
      if (d < 2.7) {
        put(px, py, lit > 0.25 ? 0xffffff : lit > -0.45 ? 0xc3ebee : 0x8fc6d0, lit > 0.25 ? 250 : 205)
        continue
      }
      // Liquido limpido: più chiaro dove entra la luce, più denso sul lato opposto.
      const dither = bayer(px, py)
      const murk = -lit * (1 - d / 28) + 0.5 * dither
      put(px, py, murk > 0.55 ? 0x5f9fab : murk > 0.05 ? 0xa3d6d6 : 0xd6f3ee, murk > 0.55 ? 116 : 104)
      const tint = body ? skin(balls, x, y, ramp, dither) : grain(balls, x, y, ramp, dither)
      if (tint !== undefined) put(px, py, tint, 255)
      // Riflessi del guscio, sopra a tutto.
      const near = d - 4.6
      if (near > -0.9 && near < 1.5 && edge > -2.75 && edge < -1.75) put(px, py, 0xffffff, 240)
      else if (near > -0.5 && near < 1 && edge > -1.55 && edge < -1.4) put(px, py, 0xffffff, 230)
      else if (near > -0.6 && near < 0.7 && edge > 0.35 && edge < 1.25 && dither > -0.2)
        put(px, py, 0xd8fbff, 150)
    }
  // Guscio teso: in alto cede una fessura, con un labbro chiaro.
  if (taut)
    for (let i = -10; i <= 10; i++) {
      const y = -ry + 5 + 0.05 * i * i + Math.abs((((i + 13) % 6) - 3) * 0.5)
      put(middle.x + i + 2, middle.y + y, 0x1d4356, 235)
      put(middle.x + i + 2, middle.y + y + 1, 0xffffff, 255)
    }
  return image
}
// Cellule sferiche: vince quella più vicina a chi guarda, con un solco scuro dove due si toccano.
function grain(balls: readonly Ball[], x: number, y: number, ramp: number[], dither: number) {
  let top = -Infinity,
    second = -Infinity,
    light = 0,
    rim = 0
  for (const b of balls) {
    const u = x - b.x,
      v = y - b.y,
      q = b.r * b.r - u * u - v * v
    if (q <= 0) continue
    const z = b.z + Math.sqrt(q)
    if (z > top) {
      second = top
      top = z
      light = (-0.5 * u - 0.75 * v + 0.44 * Math.sqrt(q)) / b.r
      rim = b.r - Math.hypot(u, v)
    } else second = Math.max(second, z)
  }
  if (top === -Infinity) return
  if (top - second < 0.9 || (second === -Infinity && rim < 1)) return ramp[0]
  if (rim < 1.1) return ramp[1]
  // Granuli di tuorlo, fissi nella cellula.
  const yolk = noise(x * 0.55 + 40, y * 0.55 + 9) > 0.74 ? -0.7 : 0
  return ramp[Math.max(1, Math.min(5, Math.round(2.5 + 2.5 * light + yolk + 0.45 * dither)))]
}
// Il corpicino ha già la membrana di una creatura: contorno, orlo lucido e interno più scuro.
function skin(balls: readonly Ball[], x: number, y: number, ramp: number[], dither: number) {
  const field = (x: number, y: number) => {
    let d = 99
    for (const b of balls) {
      const e = Math.hypot(x - b.x, y - b.y) - b.r
      const h = Math.max(0, 1 - Math.abs(d - e) / 2.6)
      d = Math.min(d, e) - 0.65 * h * h
    }
    return -d
  }
  const d = field(x, y)
  if (d < 0) return
  if (d < 1.2) return ramp[0]
  const light = (field(x + 1, y + 1) - field(x - 1, y - 1)) * 0.36
  if (d < 2.8) return ramp[light > 0.55 ? 5 : light > -0.1 ? 4 : 3]
  if (d < 4.4) return ramp[light > 0.3 ? 4 : light > -0.4 ? 3 : 2]
  // Un'ombra leggera in ogni cellula: si contano, ma non sono organi.
  const inner = Math.min(...balls.map((b) => Math.hypot(x - b.x + 0.6, y - b.y + 0.8) / b.r))
  return ramp[inner < 0.34 ? 3 : 0.3 * dither + inner > 0.62 ? 1 : 2]
}

export const tears = 4
/** Guscio vuoto: una pellicola che si strappa e si affloscia, da 0 (appena aperta) a `tears` - 1. */
export function tornPixels(frame: number, wet: boolean): Raster {
  const { put, image } = raster(eggWidth, eggHeight)
  const rx = [28, 29, 30, 30.5][frame],
    ry = [28, 25, 21, 18][frame],
    gap = [7, 12, 15, 16.5][frame]
  const top = middle.y + 0.8 * (28 - ry)
  const film = (x: number, y: number) => {
    // Bordo sempre più molle, e uno strappo che si allarga dall'alto verso il centro.
    const a = Math.atan2(y / ry, x / rx)
    const slack = 1 + 0.12 * frame * (noise(2.3 * Math.cos(a) + 9, 2.3 * Math.sin(a) + 4) - 0.6)
    const skin = (slack - Math.hypot(x / rx, y / ry)) * ry
    const hole =
      Math.hypot((x - 5) * 0.8, (y + ry * 0.72) * 1.15) -
      gap * (0.72 + 0.6 * noise(Math.atan2(y + ry * 0.72, x - 5) * 2.4 + 30, 7))
    return Math.min(skin, hole)
  }
  const [sx, sy] = wet ? [4, 9] : [1, 3]
  for (let py = 0; py < eggHeight; py++)
    for (let px = 0; px < eggWidth; px++) {
      const x = px - middle.x + 0.5,
        y = py - top + 0.5
      const d = film(x, y)
      if (d <= 0) {
        if (film(x - sx, y - sy) > 0) put(px, py, 0x0a1a26, wet ? 40 : 64)
        continue
      }
      // Pieghe sottili e lunghe: una cresta chiara con la sua ombra accanto.
      const warp = 6 * noise(x / 14 + 3, y / 14 + frame)
      const ridge = (k: number) =>
        1 - Math.abs(2 * noise((x + warp + k) / 11 + 5, (y - warp + k) / 7 + 2) - 1)
      const lit = film(x + 1, y + 1) > d
      if (d < 1.1) put(px, py, 0x2f6474, 190)
      else if (d < 2.5) put(px, py, lit ? 0xffffff : 0xa9dbe2, lit ? 240 : 190)
      else if (ridge(0) > 0.9 - 0.04 * frame) put(px, py, 0xf6ffff, 190)
      else if (ridge(-2) > 0.9 - 0.04 * frame) put(px, py, 0x5d9aa8, 130)
      else put(px, py, 0xcdeeee, 64 + 14 * frame)
    }
  return image
}

const shelf = new Shelf(192)
const surface = (color: number, stage: number, variant: number, wet: boolean, pose: number) =>
  shelf.get([color, stage, variant, +wet, pose].join(), () => eggPixels(color, stage, variant, wet, pose))
/** Ritratto fermo dell'uovo a questo punto dello sviluppo. */
export const eggPortrait = (egg: Pick<Egg, 'id' | 'color'>, progress: number) =>
  surface(egg.color, eggStage(progress), egg.id % shells.length, false, 1)

/** Un uovo nel mondo. `progress` va da 0 (deposto) a 1 (schiusa); `sky` è la tinta dell'ora. */
export function drawEgg(
  draw: Draw,
  egg: Pick<Egg, 'id' | 'color'>,
  progress: number,
  x: number,
  y: number,
  z: number,
  time: number,
  sky = 0xffffff,
  wet = false,
) {
  if (z < 1.6) {
    // Da lontano: un anello chiaro col centro del colore vero, piccolo quanto le sagome delle creature minute.
    const scale = z < 0.8 ? 1 : 2
    draw('eggDot', x, y, scale, sky)
    draw('pixel', x, y, 2 * scale, multiply(egg.color, sky))
    return
  }
  const stage = eggStage(progress)
  let pose = 1
  if (stage > 5 && !calm()) {
    // Scatti brevi separati da pause, più fitti quando il guscio è teso.
    const beat = (time * (stage > 6 ? 1.1 : 0.45) + egg.id * 0.37) % 1
    if (beat < 0.36) pose = Math.floor(beat / 0.06) % 2 ? 2 : 0
  }
  if (wet) {
    // L'acqua si increspa dove il guscio la tocca, come attorno ai corpi.
    const drift = calm() ? 0 : time * 0.8
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      const swell = Math.sin(a * 3 - drift + egg.id) + 0.4 * Math.sin(a * 2 + drift * 0.7)
      if (swell < 0.15) continue
      const way = ((Math.round(a / (Math.PI / 4) + 2) % 4) + 4) % 4
      const size = swell > 0.95 ? 0 : swell > 0.5 ? 1 : 2
      draw('dash' + way + size, x + Math.cos(a) * 14 * z, y + (Math.sin(a) * 14.4 - 0.5) * z, z, sky, 0.55)
    }
  }
  // La tela ha il guscio un po' sopra il centro, per lasciare posto all'ombra.
  const unit = z / 2.5
  const art = surface(egg.color, stage, egg.id % shells.length, wet, pose)
  draw('gel', x, y + 4 * unit, unit, sky, 1, 0, art)
}

/** Guscio strappato e goccioline, da `u` 0 a 1: per la schiusa e per l'uovo mangiato (`spill`: esce anche il contenuto). */
export function drawTorn(
  draw: Draw,
  color: number,
  x: number,
  y: number,
  z: number,
  u: number,
  seed: number,
  spill: boolean,
  sky = 0xffffff,
  wet = false,
) {
  const fade = Math.min(1, 2.2 * (1 - u))
  const unit = z / 2.5
  if (z >= 1.6) {
    const frame = Math.min(tears - 1, Math.floor(u * 7))
    const art = shelf.get(`torn${frame}${+wet}`, () => tornPixels(frame, wet))
    draw('gel', x, y + 4 * unit, unit, sky, fade, 0, art)
  }
  if (calm()) return
  const burst = Math.min(1, u * 1.6)
  if (burst >= 1) return
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4 + seed
    const reach = (6 + (i % 5) * 3.2) * z * (1 - (1 - burst) ** 2)
    const px = x + Math.cos(a) * (5 * z + reach),
      py = y + (Math.sin(a) * 4 - 5) * z + Math.sin(a) * reach * 0.7 + (17 * burst * burst - 11 * burst) * z
    const own = spill ? i % 2 === 0 : i % 7 === 0
    const size = Math.max(1, (i % 3 ? 2 : 3) * unit)
    draw('pixel', px, py, size, multiply(own ? color : 0xa8ced1, sky), Math.min(1, 2 * (1 - burst)))
    if (i % 3 === 0)
      draw('pixel', px - unit / 2, py - unit / 2, Math.max(1, unit), multiply(0xf4ffff, sky), 1 - burst)
  }
}
