import type { Storm, Zone } from '../engine/climate.ts'
import { HZ } from '../engine/config.ts'
import { H, W, wrap, type Point, type Terrain } from '../engine/terrain.ts'
import type { Draw } from './cells.ts'

export type { Zone }
export type Plant = Point & { stage: 'seed' | 'sprout' | 'bush' }
export type Environment = { cols: number; rows: number; zones: Zone[]; plants: Plant[] }

export function zoneAt(env: Environment, p: Point): Zone {
  const col = Math.floor((wrap(p.x, W) * env.cols) / W)
  const row = Math.floor((wrap(p.y, H) * env.rows) / H)
  return env.zones[row * env.cols + col]
}

type Camera = { screen(p: Point): Point; z: number; scale: number }

// Nubi disposte in banchi attorno al centro della perturbazione, in frazioni
// del suo raggio. Stessa posizione relativa anche se un altro temporale finisce.
const bank = [
  [-0.5, -0.5, 0.75], [0.26, -0.56, 1], [0.64, -0.24, 0.5],
  [-0.71, 0.04, 0.52], [-0.12, -0.08, 1], [0.38, 0.15, 0.61],
  [-0.39, 0.43, 0.81], [0.15, 0.62, 0.57], [0.6, 0.47, 0.4],
]

function drawStorms(
  draw: Draw,
  storms: readonly Storm[],
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
) {
  const pos = { x: 0, y: 0 }
  // Il motore avanza le perturbazioni una volta al secondo.
  const fraction = seconds % 1
  const worldWidth = W * cam.scale
  const worldHeight = H * cam.scale
  for (const storm of storms) {
    const fade = Math.min(1, (storm.until / HZ - seconds) / 4)
    if (fade <= 0) continue
    for (const [dx, dy, factor] of bank) {
      pos.x = storm.x + storm.vx * fraction + dx * storm.radius
      pos.y = storm.y + storm.vy * fraction + dy * storm.radius
      const center = cam.screen(pos)
      const size = Math.max(1, Math.round((factor * storm.radius * cam.scale) / 130))
      // Ripeti solo le sagome che attraversano la cucitura a zoom panoramico.
      const left = Math.ceil((-34 * size - center.x) / worldWidth)
      const top = Math.ceil((-18 * size - center.y) / worldHeight)
      for (let x = center.x + left * worldWidth; x < width + 30 * size; x += worldWidth) {
        for (let y = center.y + top * worldHeight; y < height + 14 * size; y += worldHeight) {
          draw('stormCloud', x + size * 3, y + size * 4, size, 0x182849, 0.32 * fade)
          draw('stormCloud', x, y, size, 0xffffff, 0.88 * fade)
        }
      }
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
  const small = Math.min(3, Math.max(1, Math.round(z * 0.48)))
  const large = Math.min(3, Math.max(1, Math.round(z * 0.68)))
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
          draw(slab ? 'floe' : 'iceShard', x, y, unit, 0xffffff, 0.93)
        }
      } else if (zone.fertility < 0.4 && u > 0.58 + zone.fertility && map.at(point.x, point.y) >= 2) {
        const unit = Math.max(1, Math.round((0.55 + 0.4 * v) * z))
        if (onTile(map, point, (9 * unit) / scale, (5 * unit) / scale, false)) {
          draw('drySoil', x, y, unit, 0xffffff, 0.92 - zone.fertility)
        }
      }
      if (zone.precipitation === 'none') continue
      const snow = zone.precipitation === 'snow'
      const base = point.x
      // Più gocce per cella, sfasate, così la pioggia si legge anche da vicino.
      for (let k = 0; k < (snow ? 1 : 2); k++) {
        const w = (((hash >>> (4 + k * 5)) & 255) / 256 + k * 0.31) % 1
        const phase = (seconds * (snow ? 0.46 : 2.2) + v + w) % 1
        const drift = snow ? Math.sin(seconds * 2 + hash + k) * 0.1 : (0.5 - phase) * 0.27
        point.x = base + (w - 0.5) * step * 0.9 + drift * step
        point.y = (j + phase) * step
        if (zoneAt(env, point).precipitation !== zone.precipitation) continue
        const px = origin.x + point.x * scale
        const py = origin.y + point.y * scale
        if (px < -10 || py < -10 || px > width + 10 || py > height + 10) continue
        const key = snow
          ? (v + w) % 1 < 0.14 ? 'snowStar' : 'snowDot'
          : phase > 0.86 ? 'splash' : 'rainDrop'
        const alpha = Math.min(1, phase * 7, (1 - phase) * 7) * (snow ? 0.95 : 0.8)
        draw(key, px, py, k % 2 ? small : large, 0xffffff, alpha)
      }
    }
  }
  for (const plant of env.plants) {
    if (z < 1 && plant.stage !== 'bush') continue
    const { x, y } = cam.screen(plant)
    const margin = 12 * z
    if (x < -margin || x > width + margin || y < -margin || y > height + margin) continue
    const offset = plant.stage === 'seed' ? 1 : plant.stage === 'sprout' ? 3 : 5
    draw('plant_' + plant.stage, x, y - offset * z, z)
  }
}

// Tutto ciò che sta sopra le creature: nubi e, in seguito, precipitazioni.
export function drawSky(
  draw: Draw,
  _env: Environment,
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
  storms: readonly Storm[] = [],
) {
  if (storms.length) drawStorms(draw, storms, cam, seconds, width, height)
}
