import { COLS, ROWS, TILE, W, H, wrap, type Terrain } from './terrain.ts'
import { ecology as E } from './config.ts'

/** Fertilità del terreno su una griglia grossolana (40 unità per casella).
 * Ogni casella tende piano alla sua fertilità naturale, che dipende dal bioma
 * e dalla vicinanza dell'acqua bassa. */
export const SOIL = 40
export const SOIL_COLS = W / SOIL,
  SOIL_ROWS = H / SOIL

export class Soil {
  fertility = new Float32Array(SOIL_COLS * SOIL_ROWS)
  natural = new Float32Array(SOIL_COLS * SOIL_ROWS)

  constructor(map: Terrain) {
    const step = SOIL / TILE
    for (let y = 0; y < SOIL_ROWS; y++)
      for (let x = 0; x < SOIL_COLS; x++) {
        let base = 0,
          wet = 0,
          n = 0
        // Campiona il bioma dentro la casella e l'acqua bassa nell'intorno.
        for (let dy = -step; dy < 2 * step; dy += step / 2)
          for (let dx = -step; dx < 2 * step; dx += step / 2) {
            const tx = wrap(x * step + dx, COLS),
              ty = wrap(y * step + dy, ROWS)
            const biome = map.tiles[Math.floor(ty) * COLS + Math.floor(tx)]
            const inside = dx >= 0 && dx < step && dy >= 0 && dy < step
            if (inside) {
              base += E.soilFertility[biome]
              n++
            }
            if (biome === 1) wet++
          }
        const value = Math.min(1, (base / n) * (1 + (E.wetBonus * wet) / 36))
        this.natural[y * SOIL_COLS + x] = value
        this.fertility[y * SOIL_COLS + x] = value
      }
  }

  index(x: number, y: number) {
    return Math.floor(wrap(y, H) / SOIL) * SOIL_COLS + Math.floor(wrap(x, W) / SOIL)
  }
  at(x: number, y: number) {
    return this.fertility[this.index(x, y)]
  }
  change(x: number, y: number, amount: number) {
    const i = this.index(x, y)
    this.fertility[i] = Math.min(1, Math.max(0, this.fertility[i] + amount))
  }
  // Ogni secondo il terreno recupera una frazione della distanza dalla sua fertilità naturale.
  recover(rate: number) {
    for (let i = 0; i < this.fertility.length; i++) this.fertility[i] += (this.natural[i] - this.fertility[i]) * rate
  }
}
