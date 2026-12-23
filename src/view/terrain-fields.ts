import { COLS as W, ROWS as H, TILE, type Terrain } from '../engine/terrain.ts'
import { SOIL, SOIL_COLS, SOIL_ROWS, Soil } from '../engine/soil.ts'

export type Random = () => number
/** Scrive in `out` una riga del campo, già interpolata a un valore per pixel. */
export type Field = (y: number, out: Float32Array) => void

/** Interpola un reticolo periodico. I passi devono dividere 2560 e 1440 per non lasciare cuciture. */
export function field(grid: Float32Array, dx: number, dy: number): Field {
  const cols = W / dx,
    rows = H / dy
  if (cols % 1 || rows % 1 || grid.length !== cols * rows) throw new Error('Reticolo non periodico')
  const line = new Float32Array(cols + 1)
  return (y, out) => {
    const j = Math.floor(y / dy)
    const v = (y % dy) / dy
    const a = j * cols,
      b = ((j + 1) % rows) * cols
    for (let i = 0; i < cols; i++) line[i] = grid[a + i] + (grid[b + i] - grid[a + i]) * v
    line[cols] = line[0]
    for (let i = 0, x = 0; i < cols; i++) {
      const from = line[i],
        step = (line[i + 1] - from) / dx
      for (let k = 0; k < dx; k++) out[x++] = from + step * k
    }
  }
}

/** Rumore periodico a macchie tonde (B-spline cubica): niente bordi dritti lungo il reticolo. */
export function noise(random: Random, dx: number, dy: number): Field {
  const cols = W / dx,
    rows = H / dy
  if (cols % 1 || rows % 1) throw new Error('Reticolo non periodico')
  // La spline smorza l'ampiezza: la si riporta vicino a mezzo punto per lato.
  const grid = Float32Array.from({ length: cols * rows }, () => 1.7 * (random() - 0.5))
  const weights = (t: number) => [
    (1 - t) ** 3 / 6,
    (3 * t ** 3 - 6 * t * t + 4) / 6,
    (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6,
    t ** 3 / 6,
  ]
  const across = Float32Array.from({ length: dx * 4 }, (_, i) => weights((i >> 2) / dx)[i & 3])
  // Sui passi larghi la curva è così dolce che basta un nodo ogni quattro pixel, uniti da rette.
  const skip = dx % 4 || dx < 32 ? 1 : 4
  const line = new Float32Array(cols + 3)
  return (y, out) => {
    const j = Math.floor(y / dy)
    const [p, q, r, s] = weights((y % dy) / dy)
    const a = ((j + rows - 1) % rows) * cols,
      b = j * cols,
      c = ((j + 1) % rows) * cols,
      d = ((j + 2) % rows) * cols
    for (let i = 0; i < cols; i++)
      line[i + 1] = p * grid[a + i] + q * grid[b + i] + r * grid[c + i] + s * grid[d + i]
    line[0] = line[cols]
    line[cols + 1] = line[1]
    line[cols + 2] = line[2]
    for (let i = 0, x = 0; i < cols; i++) {
      const u = line[i],
        v = line[i + 1],
        w = line[i + 2],
        z = line[i + 3]
      if (skip === 1)
        for (let k = 0; k < dx * 4; k += 4)
          out[x++] = across[k] * u + across[k + 1] * v + across[k + 2] * w + across[k + 3] * z
      else {
        let from = (u + 4 * v + w) / 6
        for (let k = 16; k <= dx * 4; k += 16) {
          const to =
            k < dx * 4
              ? across[k] * u + across[k + 1] * v + across[k + 2] * w + across[k + 3] * z
              : (v + 4 * w + z) / 6
          const step = (to - from) / 4
          out[x++] = from
          out[x++] = from + step
          out[x++] = from + step * 2
          out[x++] = from + step * 3
          from = to
        }
      }
    }
  }
}

// Media mobile su un reticolo che si richiude ai bordi; due passate la rendono morbida.
function soften(grid: Float32Array, cols: number, rows: number, radius: number) {
  const span = 2 * radius + 1
  const run = (count: number, length: number, step: number, stride: number) => {
    const line = new Float32Array(length)
    for (let n = 0; n < count; n++) {
      const start = n * step
      for (let i = 0; i < length; i++) line[i] = grid[start + i * stride]
      let sum = 0
      for (let i = -radius; i <= radius; i++) sum += line[(i + length) % length]
      for (let i = 0; i < length; i++) {
        grid[start + i * stride] = sum / span
        sum += line[(i + radius + 1) % length] - line[(i - radius + length) % length]
      }
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    run(rows, cols, cols, 1)
    run(cols, rows, 1, cols)
  }
  return grid
}

/** Profondità apparente: 0 a terra, 0,5 in acqua bassa, 1 al largo, sfumata sull'intorno. */
export function depth({ tiles }: Terrain) {
  const step = 4,
    cols = W / step,
    rows = H / step
  const grid = new Float32Array(cols * rows)
  for (let y = 0, i = 0; y < rows; y++)
    for (let x = 0; x < cols; x++, i++) {
      const tile = tiles[y * step * W + x * step]
      grid[i] = tile > 1 ? 0 : tile ? 0.5 : 1
    }
  return field(soften(grid, cols, rows, 4), step, step)
}

/** Umidità del prato: fertilità naturale del motore più la vicinanza, anche ampia, dell'acqua. */
export function moisture(map: Terrain) {
  const step = SOIL / TILE
  const near = new Float32Array(SOIL_COLS * SOIL_ROWS)
  for (let y = 0, i = 0; y < SOIL_ROWS; y++)
    for (let x = 0; x < SOIL_COLS; x++, i++) near[i] = map.tiles[y * step * W + x * step] < 2 ? 1 : 0
  const wide = soften(near.slice(), SOIL_COLS, SOIL_ROWS, 7)
  soften(near, SOIL_COLS, SOIL_ROWS, 2)
  const { natural } = new Soil(map)
  const grid = near.map((v, i) => {
    // Il nodo sta all'angolo fra quattro caselle di suolo.
    const x = i % SOIL_COLS,
      y = i - x
    const left = (x + SOIL_COLS - 1) % SOIL_COLS,
      up = (y + natural.length - SOIL_COLS) % natural.length
    const soil = (natural[y + x] + natural[y + left] + natural[up + x] + natural[up + left]) / 4
    return 1.1 * wide[i] + 0.7 * v + 0.8 * (soil - 0.6)
  })
  return field(grid, step, step)
}

/** Distanza in pixel dal bioma adiacente, fino a `reach`, e quale bioma è. */
export function contours(tiles: Uint8Array, reach = 8) {
  const size = tiles.length
  const distance = new Uint8Array(size).fill(255)
  const other = new Uint8Array(size)
  // Coda unica: ogni punto entra al più una volta, un giro di distanza dopo l'altro.
  const queue = new Int32Array(size)
  let last = 0
  const edge = (i: number, j: number) => {
    if (distance[i]) queue[last++] = i
    if (distance[j]) queue[last++] = j
    distance[i] = distance[j] = 0
    other[i] = tiles[j]
    other[j] = tiles[i]
  }
  for (let i = 0; i < size; i++) {
    const right = i % W === W - 1 ? i - W + 1 : i + 1
    const below = i + W < size ? i + W : i + W - size
    if (tiles[i] !== tiles[right]) edge(i, right)
    if (tiles[i] !== tiles[below]) edge(i, below)
  }
  const visit = (i: number, from: number, d: number) => {
    if (distance[i] <= d) return
    distance[i] = d
    other[i] = other[from]
    queue[last++] = i
  }
  for (let d = 1, first = 0; d <= reach; d++)
    for (const end = last; first < end; first++) {
      const p = queue[first],
        x = p % W
      visit(x ? p - 1 : p + W - 1, p, d)
      visit(x === W - 1 ? p - W + 1 : p + 1, p, d)
      visit(p + W < size ? p + W : p + W - size, p, d)
      visit(p < W ? p + size - W : p - W, p, d)
    }
  return { distance, other }
}
