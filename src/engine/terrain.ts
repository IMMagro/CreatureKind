export const W = 6400,
  H = 3600
export const COLS = 2560,
  ROWS = 1440,
  TILE = W / COLS
/** Rilievo: un'altezza ogni `RELIEF` caselle. Quota 0 è il pelo dell'acqua, in unità del mondo. */
const RELIEF = 4,
  RCOLS = COLS / RELIEF,
  RROWS = ROWS / RELIEF,
  STEEP = 620,
  // Le colline sono più dolci dei fondali: su un pendio troppo ripido nessuno camminerebbe.
  GENTLE = 0.42,
  // Sotto l'acqua bassa il fondale scende più piano: le conche restano nuotabili da cima a fondo.
  SHELF = 70
export type Point = { x: number; y: number }

export function wrap(x: number, size: number) {
  return x < 0 || x >= size ? ((x % size) + size) % size : x
}
export function delta(x: number, size: number) {
  return wrap(x + size / 2, size) - size / 2
}

// Mulberry32. Ogni sottosistema ha una sequenza indipendente dal rendering.
export function rng(seed: number) {
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  // Lo stato è un intero, indipendente dal numero di fotogrammi renderizzati.
  random.getState = () => seed
  random.setState = (value: number) => {
    seed = value
  }
  return random
}

// Rumore periodico su reticoli sempre più fitti. Il bordo è una normale riva.
function layer(field: Float32Array, random: () => number, step: number, amplitude: number) {
  const w = COLS / step,
    h = Math.ceil(ROWS / step)
  const values = Float32Array.from({ length: w * h }, () => (random() - 0.5) * amplitude)
  const curve = Array.from({ length: step }, (_, i) => (i / step) ** 2 * (3 - (2 * i) / step))
  for (let y = 0; y < ROWS; y++) {
    const sy = Math.floor((y * (step * h)) / ROWS)
    const row = Math.floor(sy / step) * w,
      next = (row + w) % values.length
    const t = curve[sy % step]
    for (let i = 0; i < w; i++) {
      const j = (i + 1) % w
      const a = values[row + i] * (1 - t) + values[next + i] * t
      const b = values[row + j] * (1 - t) + values[next + j] * t
      const offset = y * COLS + i * step
      for (let k = 0; k < step; k++) field[offset + k] += a + (b - a) * curve[k]
    }
  }
}

export class Terrain {
  seed: number
  tiles = new Uint8Array(COLS * ROWS)
  shore: Point[] = []
  relief = new Float32Array(RCOLS * RROWS)

  constructor(seed: number) {
    this.seed = seed
    const random = rng(seed)
    const field = new Float32Array(this.tiles.length)
    for (const [step, strength] of [
      [320, 1],
      [160, 0.62],
      [80, 0.32],
      [40, 0.14],
      [20, 0.065],
      [10, 0.032],
      [5, 0.016],
    ]) {
      layer(field, random, step, strength)
    }
    let mean = 0
    for (let i = 0; i < field.length; i++) mean += field[i]
    mean /= field.length
    for (let i = 0; i < field.length; i++) {
      const v = field[i] - mean
      this.tiles[i] = v < -0.215 ? 0 : v < -0.102 ? 1 : v < -0.038 ? 2 : 3
    }
    for (let y = 0; y < RROWS; y++)
      for (let x = 0; x < RCOLS; x++) {
        // Lo stesso rumore che decide i biomi: la riva cade dove l'acqua finisce.
        const h = (field[(y * COLS + x) * RELIEF] - mean + 0.102) * STEEP
        this.relief[y * RCOLS + x] = h > 0 ? h * GENTLE : h < -SHELF ? -SHELF + (h + SHELF) / 2 : h
      }
    for (let y = 0; y < ROWS; y += 3) {
      for (let x = 0; x < COLS; x += 3) {
        const i = y * COLS + x
        if (
          this.tiles[i] === 2 &&
          (this.tiles[y * COLS + ((x + 3) % COLS)] === 1 ||
            this.tiles[y * COLS + ((x + COLS - 3) % COLS)] === 1 ||
            this.tiles[(i + 3 * COLS) % field.length] === 1 ||
            this.tiles[(i + field.length - 3 * COLS) % field.length] === 1)
        ) {
          this.shore.push({ x: (x + 0.5) * TILE, y: (y + 0.5) * TILE })
        }
      }
    }
  }

  /** Altezza del suolo (negativa sott'acqua), interpolata. */
  height(x: number, y: number) {
    const u = wrap(x, W) / TILE / RELIEF,
      v = wrap(y, H) / TILE / RELIEF
    const i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j
    const at = (p: number, q: number) => this.relief[(q % RROWS) * RCOLS + (p % RCOLS)]
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
  }

  at(x: number, y: number) {
    return this.tiles[Math.floor(wrap(y, H) / TILE) * COLS + Math.floor(wrap(x, W) / TILE)]
  }
}
