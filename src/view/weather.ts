import type { Storm, Zone } from '../engine/climate.ts'
import { HZ } from '../engine/config.ts'
import { H, W, delta, wrap, type Point, type Terrain } from '../engine/terrain.ts'
import type { Draw } from './cells.ts'
import { skyTint } from './light.ts'
import { calm } from './motion.ts'

export type { Zone }
export type Plant = Point & { stage: 'seed' | 'sprout' | 'bush' }
export type Environment = { cols: number; rows: number; zones: Zone[]; plants: Plant[] }

export function zoneAt(env: Environment, p: Point): Zone {
  const col = Math.floor((wrap(p.x, W) * env.cols) / W)
  const row = Math.floor((wrap(p.y, H) * env.rows) / H)
  return env.zones[row * env.cols + col]
}

type Camera = { screen(p: Point): Point; z: number; scale: number }

// Numero ripetibile fra 0 e 1 da due interi: niente stato, niente sfarfallio.
function chance(a: number, b: number) {
  let n = Math.imul(a ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(b + 0x3c6ef372, 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d)
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39)
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296
}

// Un banco per perturbazione: masse grandi al centro, sfilacci al bordo, in ordine da nord a sud.
// Raggio e scadenza non cambiano mai, quindi fanno da impronta e il banco resta lo stesso.
type Puff = Point & { shape: number; phase: number; tone: number }
const banks = new Map<number, Puff[]>()
function bank(storm: Storm) {
  const key = storm.until * 1000 + Math.round(storm.radius)
  let puffs = banks.get(key)
  if (!puffs) {
    if (banks.size > 32) banks.clear()
    const count = Math.max(6, Math.round(storm.radius ** 2 / 15000))
    const turn = chance(key, 0) * 6.28
    puffs = Array.from({ length: count }, (_, i) => {
      const reach = Math.sqrt((i + 0.4) / count)
      const angle = turn + i * 2.39996 + chance(key, i + 9) * 0.5
      const shape = (reach < 0.62 ? 0 : reach < 0.85 ? 2 : 4) + (chance(key, i + 99) < 0.5 ? 0 : 1)
      return {
        x: Math.cos(angle) * reach * storm.radius * 0.92,
        y: Math.sin(angle) * reach * storm.radius * 0.82,
        shape,
        phase: chance(key, i + 199) * 6.28,
        // Il cuore carico di pioggia e il lato in ombra sono più scuri dei bordi.
        tone: Math.min(1, Math.round((0.72 + 0.28 * reach - 0.1 * reach * Math.cos(angle - 0.9)) * 8) / 8),
      }
    }).sort((a, b) => a.y - b.y)
    banks.set(key, puffs)
  }
  return puffs
}

const shade = (color: number, k: number) =>
  (((color >> 16) * k) << 16) | ((((color >> 8) & 255) * k) << 8) | ((color & 255) * (0.3 + 0.7 * k))

function drawStorms(
  draw: Draw,
  storms: readonly Storm[],
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
  shadow: boolean,
) {
  const { z, scale } = cam
  // Da vicino le nubi si diradano: restano l'ombra e la pioggia, le creature sono sempre scoperte.
  const alpha = shadow ? (z < 2 ? 0.27 : 0.15) : z < 1 ? 0.9 : z < 2 ? 0.84 : z < 3 ? 0.08 : 0
  if (!alpha) return
  const unit = z < 1 ? 2 : 1
  const size = Math.max(1, Math.round(z * unit))
  const tint = shadow ? 0xffffff : skyTint(seconds * HZ).clouds
  const marginX = 115 * size
  const marginY = 80 * size
  const pos = { x: 0, y: 0 }
  // Il motore avanza le perturbazioni una volta al secondo.
  const fraction = seconds % 1
  const churn = calm() ? 0 : 14
  const worldWidth = W * scale
  const worldHeight = H * scale
  for (const storm of storms) {
    const fade = Math.min(1, (storm.until / HZ - seconds) / 4)
    if (fade <= 0) continue
    for (const puff of bank(storm)) {
      pos.x = storm.x + storm.vx * fraction + puff.x + Math.sin(seconds * 0.09 + puff.phase) * churn
      pos.y = storm.y + storm.vy * fraction + puff.y + Math.cos(seconds * 0.07 + puff.phase) * churn * 0.6
      if (shadow) {
        pos.x += 60
        pos.y += 50
      } else pos.y -= 70
      const center = cam.screen(pos)
      // Ripeti solo le sagome che attraversano la cucitura a zoom panoramico.
      const left = Math.ceil((-marginX - center.x) / worldWidth)
      const top = Math.ceil((-marginY - center.y) / worldHeight)
      const key = (shadow ? 'shade' : 'cloud') + puff.shape + '_' + unit
      for (let x = center.x + left * worldWidth; x < width + marginX; x += worldWidth)
        for (let y = center.y + top * worldHeight; y < height + marginY; y += worldHeight)
          draw(key, x, y, size, shadow ? tint : shade(tint, puff.tone), alpha * fade)
    }
  }
}

type Drop = { x: number; y: number; phase: number; pick: number; snow: boolean; slant: number }

// Gocce e fiocchi delle zone inquadrate. Ogni ciclo cambia punto di caduta: niente file che si ripetono.
// Da 0 a FALL cadono (drawSky), poi toccano terra (drawEnvironment).
const FALL = 0.6
// Ritmo, partenza e aspetto di ogni goccia non cambiano mai: si estraggono una volta sola.
const DROPS = 311
let habits = new Float64Array(0)
function eachDrop(
  env: Environment,
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
  storms: readonly Storm[],
  falling: boolean,
  visit: (drop: Drop) => void,
) {
  const { cols, rows, zones } = env
  const origin = cam.screen({ x: 0, y: 0 })
  const zoneW = (W * cam.scale) / cols
  const zoneH = (H * cam.scale) / rows
  const cell = zoneW * zoneH
  const count = Math.max(
    3,
    Math.min(260, Math.round(cell / (cam.z < 1 ? 420 : cam.z < 2 ? 1100 : 1250 + 420 * cam.z))),
  )
  const time = calm() ? 0 : seconds
  if (habits.length < 3 * DROPS * zones.length) habits = new Float64Array(3 * DROPS * zones.length)
  const drop: Drop = { x: 0, y: 0, phase: 0, pick: 0, snow: false, slant: 0 }
  for (let j = Math.floor(-origin.y / zoneH) - 1; j * zoneH + origin.y < height + zoneH; j++)
    for (let i = Math.floor(-origin.x / zoneW) - 1; i * zoneW + origin.x < width + zoneW; i++) {
      const index = wrap(j, rows) * cols + wrap(i, cols)
      const zone = zones[index]
      if (zone.precipitation === 'none') continue
      drop.snow = zone.precipitation === 'snow'
      // Da lontano la pioggia non lascia segni a terra.
      if (!falling && !drop.snow && cam.z < 1) continue
      drop.slant = 0
      let nearest = Infinity
      for (const s of storms) {
        const dx = delta(((index % cols) + 0.5) * (W / cols) - s.x, W)
        const dy = delta((Math.floor(index / cols) + 0.5) * (H / rows) - s.y, H)
        const d = Math.hypot(dx, dy) / s.radius
        if (d >= nearest) continue
        nearest = d
        drop.slant = Math.round((s.vx / (Math.hypot(s.vx, s.vy) || 1)) * 2)
      }
      const rate = drop.snow ? 0.3 : 1.7
      for (let k = 0; k < count; k++) {
        const id = index * DROPS + k
        if (!habits[3 * id]) {
          habits[3 * id] = 0.8 + 0.4 * chance(id, 1)
          habits[3 * id + 1] = chance(id, 2)
          habits[3 * id + 2] = chance(id, 3)
        }
        const clock = time * rate * habits[3 * id] + habits[3 * id + 1]
        const cycle = Math.floor(clock)
        drop.phase = clock - cycle
        if (drop.phase < FALL !== falling) continue
        drop.pick = habits[3 * id + 2]
        // Un po' oltre la zona: il margine della pioggia sfuma invece di disegnare quadrati.
        drop.x = origin.x + (i - 0.3 + 1.6 * chance(id, cycle * 2 + 11)) * zoneW
        drop.y = origin.y + (j - 0.3 + 1.6 * chance(id, cycle * 2 + 12)) * zoneH
        if (drop.x > -60 && drop.y > -20 && drop.x < width + 60 && drop.y < height + 120) visit(drop)
      }
    }
}

// Temperatura sfumata fra i centri delle zone vicine.
function warmth(env: Environment, p: Point) {
  const gx = (p.x * env.cols) / W - 0.5
  const gy = (p.y * env.rows) / H - 0.5
  const i = Math.floor(gx)
  const j = Math.floor(gy)
  const at = (x: number, y: number) => env.zones[wrap(y, env.rows) * env.cols + wrap(x, env.cols)].temperature
  const u = gx - i
  const v = gy - j
  return (
    (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  )
}

// Brina dove si gela: chiazze ancorate al mondo che compaiono una alla volta con il freddo.
function drawFrost(
  draw: Draw,
  env: Environment,
  cam: Camera,
  map: Terrain,
  width: number,
  height: number,
  tint: number,
) {
  if (!env.zones.some((zone) => zone.temperature < 2)) return
  const { z, scale } = cam
  const step = z < 1 ? 200 : 100
  const unit = Math.max(1, Math.round(z < 1 ? 2 * z : z))
  const size = step * scale
  const origin = cam.screen({ x: 0, y: 0 })
  const p = { x: 0, y: 0 }
  const patch = (name: string, half: number, id: number) => {
    const cold = -warmth(env, p) + (chance(id, 5) - 0.5) * 3
    if (cold <= 0) return true
    const reach = (half * unit) / scale
    if (map.at(p.x, p.y) < 2 || !onTile(map, p, reach * 0.62, reach * 0.5, false)) return false
    const level = Math.min(2, Math.floor(cold / 2))
    draw(
      name + Math.floor(chance(id, 6) * 3) + level,
      origin.x + p.x * scale,
      origin.y + p.y * scale,
      unit,
      tint,
      Math.min(0.82, 0.3 + cold * 0.35),
    )
    return true
  }
  for (let j = Math.floor(-origin.y / size) - 1; j * size + origin.y < height + size; j++)
    for (let i = Math.floor(-origin.x / size) - 1; i * size + origin.x < width + size; i++) {
      const id = wrap(j, H / step) * (W / step) + wrap(i, W / step)
      const cx = (i + 0.15 + chance(id, 1) * 0.7) * step
      const cy = (j + 0.15 + chance(id, 2) * 0.7) * step
      p.x = cx
      p.y = cy
      if (patch('frost', 36, id)) continue
      // Troppo vicino all'acqua per una chiazza grande: provane di piccole.
      for (let k = 0; k < 3; k++) {
        p.x = cx + (chance(id, 20 + k) - 0.5) * step * 1.1
        p.y = cy + (chance(id, 30 + k) - 0.5) * step * 1.1
        patch('rime', 12, id * 4 + k)
      }
    }
}

function onTile(map: Terrain, p: Point, rx: number, ry: number, ice: boolean) {
  // Controlla anche i bordi per non portare ghiaccio sulla spiaggia
  // o crepe sull'acqua lungo la riva.
  for (let i = 0; i < 4; i++) {
    const tile = map.at(p.x + (i & 1 ? rx : -rx), p.y + (i & 2 ? ry : -ry))
    if (ice ? tile !== 1 : tile < 2) return false
  }
  return true
}

// Una trama ancorata al mondo. Le celle dividono entrambe le dimensioni
// della mappa, così il movimento continua anche oltre la cucitura.
export function drawEnvironment(
  draw: Draw,
  env: Environment,
  cam: Camera,
  map: Terrain,
  seconds: number,
  width: number,
  height: number,
  storms: readonly Storm[] = [],
  // Vero quando lo shader dell'acqua disegna già il ghiaccio.
  live = false,
) {
  const { z, scale } = cam
  const origin = cam.screen({ x: 0, y: 0 })
  const step = z >= 4 ? 25 : z >= 2 ? 50 : z >= 1 ? 100 : z >= 0.5 ? 200 : 400
  const size = step * scale
  const firstX = Math.floor(-origin.x / size) - 1
  const firstY = Math.floor(-origin.y / size) - 1
  const endX = Math.ceil((width - origin.x) / size) + 1
  const endY = Math.ceil((height - origin.y) / size) + 1
  const point = { x: 0, y: 0 }
  const tint = skyTint(seconds * HZ).surface
  for (let j = firstY; j < endY; j++) {
    for (let i = firstX; i < endX; i++) {
      const id = wrap(i, W / step) + wrap(j, H / step) * (W / step)
      const mixed = Math.imul(id + 17, 0x9e3779b1)
      const hash = (mixed ^ (mixed >>> 16)) >>> 0
      const u = (hash & 255) / 256
      const v = ((hash >> 12) & 255) / 256
      point.x = (i + 0.2 + u * 0.6) * step
      point.y = (j + 0.2 + v * 0.6) * step
      const zone = zoneAt(env, point)
      const x = origin.x + point.x * scale
      const y = origin.y + point.y * scale
      if (!live && zone.ice && map.at(point.x, point.y) === 1) {
        const slab = v > 0.5
        const unit = Math.max(1, Math.round((slab ? 0.8 : 0.65) * z))
        const rx = ((slab ? 6 : 4) * unit) / scale
        if (onTile(map, point, rx, rx * 0.6, true)) {
          draw(slab ? 'floe' : 'iceShard', x, y, unit, tint, 0.93)
        }
      } else if (zone.fertility < 0.4 && u > 0.58 + zone.fertility && map.at(point.x, point.y) >= 2) {
        const unit = Math.max(1, Math.round((0.55 + 0.4 * v) * z))
        if (onTile(map, point, (9 * unit) / scale, (5 * unit) / scale, false)) {
          draw('drySoil', x, y, unit, tint, 0.92 - zone.fertility)
        }
      }
    }
  }
  drawFrost(draw, env, cam, map, width, height, tint)
  drawStorms(draw, storms, cam, seconds, width, height, true)
  // Impatti: cerchi che si allargano sull'acqua, schizzi e fiocchi che si posano a terra.
  const mark = Math.max(1, Math.round(z))
  eachDrop(env, cam, seconds, width, height, storms, false, (drop) => {
    const u = (drop.phase - FALL) / (1 - FALL)
    point.x = (drop.x - origin.x) / scale
    point.y = (drop.y - origin.y) / scale
    const wet = map.at(point.x, point.y) < 2
    if (drop.snow) {
      if (!wet) draw('pixel', drop.x, drop.y, mark, 0xf2fbff, 0.8 * (1 - u))
    } else if (wet && z >= 1)
      draw('ring' + Math.floor(u * 3), drop.x, drop.y, mark, 0xffffff, 0.75 * (1 - u * 0.7))
    else if (u < 0.35 && z >= 1) draw('splash', drop.x, drop.y, mark, 0xffffff, 0.6)
  })
  for (const plant of env.plants) {
    if (z < 1 && plant.stage !== 'bush') continue
    const { x, y } = cam.screen(plant)
    const margin = 12 * z
    if (x < -margin || x > width + margin || y < -margin || y > height + margin) continue
    const offset = plant.stage === 'seed' ? 1 : plant.stage === 'sprout' ? 3 : 5
    draw('plant_' + plant.stage, x, y - offset * z, z)
  }
}

// Tutto ciò che sta sopra le creature: nubi e precipitazioni.
export function drawSky(
  draw: Draw,
  env: Environment,
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
  storms: readonly Storm[] = [],
) {
  drawStorms(draw, storms, cam, seconds, width, height, false)
  const { z } = cam
  // Un pixel per casella: con il buffer ridotto i tratti più fini si spezzerebbero.
  const fine = Math.max(1, Math.round(z))
  const fall = z < 1 ? 24 : z < 2 ? 50 : 90
  const time = calm() ? 0 : seconds
  eachDrop(env, cam, seconds, width, height, storms, true, ({ x, y, phase, pick, snow, slant }) => {
    const left = 1 - phase / FALL
    const alpha = Math.min(1, (1 - left) * 6)
    if (snow) {
      const sway = Math.sin(time * 1.6 + pick * 40) * 5
      // Tre misure: polvere lontana e tenue, fiocchi e, ogni tanto, una crocetta vicina all'occhio.
      const star = pick > 0.8 && z >= 1 && z < 6
      draw(
        star ? 'snowStar' : 'pixel',
        x + (sway - slant * 16) * left,
        y - fall * 0.7 * left,
        fine,
        0xffffff,
        alpha * (pick < 0.4 ? 0.5 : 0.95),
      )
    } else
      draw(
        (z < 4 ? 'rainDrop' : 'rainNear') + slant,
        x - (slant * left * fall) / 3.5,
        y - left * fall,
        fine,
        0xffffff,
        alpha * 0.75,
      )
  })
}
