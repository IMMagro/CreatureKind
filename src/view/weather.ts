import { H, W, wrap, type Point, type Terrain } from '../engine/terrain.ts'
import type { Draw } from './cells.ts'

export type Zone = {
  temperature: number // °C
  humidity: number // 0..1
  fertility: number // 0..1
  precipitation: 'none' | 'rain' | 'snow'
  ice: boolean
}
export type Plant = Point & { stage: 'seed' | 'sprout' | 'bush' }
export type Environment = { cols: number; rows: number; zones: Zone[]; plants: Plant[] }

export function zoneAt(env: Environment, p: Point): Zone {
  const col = Math.floor((wrap(p.x, W) * env.cols) / W)
  const row = Math.floor((wrap(p.y, H) * env.rows) / H)
  return env.zones[row * env.cols + col]
}

type Camera = { screen(p: Point): Point; z: number; scale: number }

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
) {
  const { z, scale } = cam
  const origin = cam.screen({ x: 0, y: 0 })
  const step = z >= 4 ? 25 : z >= 2 ? 50 : z >= 1 ? 100 : z >= 0.5 ? 200 : 400
  const size = step * scale
  const firstX = Math.floor(-origin.x / size)
  const firstY = Math.floor(-origin.y / size)
  const endX = Math.ceil((width - origin.x) / size)
  const endY = Math.ceil((height - origin.y) / size)
  const point = { x: 0, y: 0 }
  for (let j = firstY; j < endY; j++) {
    for (let i = firstX; i < endX; i++) {
      const id = wrap(i, W / step) + wrap(j, H / step) * (W / step)
      const hash = Math.imul(id + 17, 0x9e3779b1) >>> 0
      const u = (hash & 255) / 256
      const v = ((hash >> 12) & 255) / 256
      point.x = (i + 0.2 + u * 0.6) * step
      point.y = (j + 0.2 + v * 0.6) * step
      const zone = zoneAt(env, point)
      const x = origin.x + point.x * scale
      const y = origin.y + point.y * scale
      if (zone.ice && map.at(point.x, point.y) === 1) {
        draw(v > 0.5 ? 'floe' : 'iceShard', x, y, Math.max(1, z), 0xffffff, 0.88)
      } else if (zone.fertility < 0.4 && u > 0.3 + zone.fertility * 1.5 && map.at(point.x, point.y) >= 2) {
        // Più il terreno è povero, più chiazze aride compaiono: mai un tappeto uniforme.
        draw('drySoil', x, y, Math.max(1, z), 0xffffff, 0.62 - zone.fertility)
      }
      if (zone.precipitation === 'none') continue
      const snow = zone.precipitation === 'snow'
      const base = point.x
      // Più gocce per cella, sfasate, così la pioggia si legge anche da vicino.
      for (let k = 0; k < (snow ? 2 : 4); k++) {
        const w = (((hash >>> (4 + k * 5)) & 255) / 256 + k * 0.31) % 1
        const phase = (seconds * (snow ? 0.46 : 2.2) + v + w) % 1
        const drift = snow ? Math.sin(seconds * 2 + hash + k) * 0.1 : (0.5 - phase) * 0.27
        point.x = base + (w - 0.5) * step * 0.9 + drift * step
        point.y = (j + phase) * step
        if (zoneAt(env, point).precipitation !== zone.precipitation) continue
        const key = snow ? ((v + w) % 1 < 0.3 ? 'snowStar' : 'snowDot') : 'rainDrop'
        const alpha = Math.min(1, phase * 7, (1 - phase) * 7) * (snow ? 0.95 : 0.8)
        draw(
          key,
          origin.x + point.x * scale,
          origin.y + point.y * scale,
          Math.min(3, Math.max(1, z * 0.7)),
          0xffffff,
          alpha,
        )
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
