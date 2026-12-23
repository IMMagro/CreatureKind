// Dati dell'acqua calcolati una volta sola, senza dipendere dalla scheda grafica.

/** Tetto della distanza dal confine fra acqua bassa e alta, in pixel del terreno. */
const DEPTH = 63

/**
 * Due byte per pixel del terreno, su un mondo che si richiude:
 * - bioma × 64 + distanza dal confine fra acqua bassa e alta (0–63);
 * - distanza dalla riva in quarti di pixel (0–255), valida sia in acqua sia a terra.
 */
export function waterMask(tiles: Uint8Array, w: number, h: number) {
  const shore = distances(tiles, w, h, (t) => (t < 2 ? 1 : 0))
  // Fra le due acque conta solo il loro confine: la terra non fa da bordo.
  const depth = distances(tiles, w, h, (t) => (t === 0 ? 1 : t === 1 ? 0 : 2))
  const data = new Uint8Array(tiles.length * 2)
  for (let i = 0; i < tiles.length; i++) {
    data[2 * i] = tiles[i] * 64 + (tiles[i] < 2 ? Math.min(DEPTH, depth[i] >> 3) : 0)
    data[2 * i + 1] = Math.min(255, shore[i] >> 1)
  }
  return data
}

/** Colori dell'acqua, dal velo sulla riva al fondo dell'acqua alta: da 1 a 5 la bassa, da 6 a 10 l'alta. */
export const waterRamp = [
  [0.55, 0.89, 0.82],
  [0.34, 0.78, 0.74],
  [0.22, 0.7, 0.69],
  [0.16, 0.64, 0.67],
  [0.13, 0.58, 0.64],
  [0.11, 0.53, 0.61],
  [0.11, 0.46, 0.6],
  [0.1, 0.41, 0.56],
  [0.09, 0.36, 0.52],
  [0.08, 0.32, 0.48],
  [0.07, 0.28, 0.44],
]

/** Posto nella scala di `waterRamp` per i due byte della maschera, come lo calcola lo shader ad acqua ferma. */
export function waterLevel(first: number, second: number) {
  const edge = first & 63,
    shore = second / 4
  return first < 64
    ? Math.floor(6.2 + 3.6 * (1 - Math.exp(-edge / 17)))
    : Math.min(5, Math.floor(1.6 + (3.4 * shore) / (shore + edge + 1)))
}

// Distanza approssimata (passi 8 e 11) in ottavi di pixel dal pixel più vicino di classe diversa.
// La classe 2 non genera confini. Due giri bastano a chiudere il toro.
function distances(tiles: Uint8Array, w: number, h: number, kind: (tile: number) => number) {
  const far = 4000
  const d = new Uint16Array(tiles.length).fill(far)
  const kinds = [0, 1, 2, 3].map(kind)
  for (let i = 0; i < d.length; i++) {
    const right = i % w === w - 1 ? i - w + 1 : i + 1
    const below = i + w < d.length ? i + w : i + w - d.length
    const a = kinds[tiles[i]]
    if (a === 2) continue
    for (const j of [right, below]) {
      const b = kinds[tiles[j]]
      // Mezzo pixel: il confine passa fra i due.
      if (b !== 2 && a !== b) d[i] = d[j] = 4
    }
  }
  for (let turn = 0; turn < 2; turn++)
    for (const s of [1, -1])
      for (let row = 0; row < h; row++) {
        const y = s > 0 ? row : h - 1 - row
        const line = y * w,
          prior = ((y - s + h) % h) * w
        for (let col = -8; col < w; col++) {
          const x = s > 0 ? (col + w) % w : (2 * w - 1 - col) % w
          const l = x === 0 ? w - 1 : x - 1,
            r = x === w - 1 ? 0 : x + 1
          const side = d[line + (s > 0 ? l : r)] + 8,
            back = d[prior + x] + 8,
            a = d[prior + l] + 11,
            b = d[prior + r] + 11
          let best = d[line + x]
          if (side < best) best = side
          if (back < best) best = back
          if (a < best) best = a
          if (b < best) best = b
          d[line + x] = best
        }
      }
  return d
}

export const PATTERN = { size: 160, cols: 8, rows: 4 }

/**
 * Trame ripetibili 160×160, 32 fotogrammi in ciclo continuo. Primo byte: vicinanza alla linea
 * di una caustica (0 = sulla linea). Secondo: lastre del ghiaccio, tono × 64 + distanza dalla crepa.
 */
export function waterPattern(random: () => number) {
  const { size, cols, rows } = PATTERN
  const width = size * cols
  const data = new Uint8Array(width * size * rows * 2)
  const cell = (cx: number, cy: number) =>
    Array.from({ length: (size / cx) * (size / cy) }, () => ({
      x: random(),
      y: random(),
      a: random() * 2 * Math.PI,
      tone: Math.floor(random() * 4),
    }))
  // Celle più larghe che alte: l'acqua è vista in leggera prospettiva, come tutto il terreno.
  const light = cell(16, 10),
    plates = cell(40, 32)
  // Per ogni pixel i due centri più vicini fra le nove celle attorno: la linea passa dove si equivalgono.
  const nearest = (
    points: typeof light,
    cx: number,
    cy: number,
    turn: number,
    each: (i: number, gap: number, tone: number) => void,
  ) => {
    const nx = size / cx,
      ny = size / cy
    const near = Array.from({ length: 9 }, () => ({ x: 0, y: 0, tone: 0 }))
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        near.forEach((n, k) => {
          const u = i - 1 + (k % 3),
            v = j - 1 + Math.floor(k / 3)
          const p = points[((v + ny) % ny) * nx + ((u + nx) % nx)]
          n.x = (u + 0.5 + (p.x - 0.5) * 0.6 + 0.24 * Math.cos(turn + p.a)) * cx - 0.5
          n.y = (v + 0.5 + (p.y - 0.5) * 0.6 + 0.24 * Math.sin(turn + p.a)) * cy - 0.5
          n.tone = p.tone
        })
        for (let y = j * cy; y < (j + 1) * cy; y++)
          for (let x = i * cx; x < (i + 1) * cx; x++) {
            let first = 1e9,
              second = 1e9,
              tone = 0
            for (const n of near) {
              const dx = x - n.x,
                dy = (y - n.y) * 1.35
              const q = dx * dx + dy * dy
              if (q < first) {
                second = first
                first = q
                tone = n.tone
              } else if (q < second) second = q
            }
            each(y * size + x, Math.sqrt(second) - Math.sqrt(first), tone)
          }
      }
  }
  const slabs = new Uint8Array(size * size)
  nearest(plates, 40, 32, 0, (i, gap, tone) => (slabs[i] = tone * 64 + Math.min(63, gap * 4)))
  for (let f = 0; f < cols * rows; f++) {
    const start = Math.floor(f / cols) * size * width + (f % cols) * size
    nearest(light, 16, 10, (2 * Math.PI * f) / (cols * rows), (i, gap) => {
      const k = 2 * (start + Math.floor(i / size) * width + (i % size))
      data[k] = Math.min(255, gap * 24)
      data[k + 1] = slabs[i]
    })
  }
  return data
}

/**
 * Tempo proprio dell'acqua: segue quello del mondo, ma non corre mai molto più dell'orologio reale.
 * Se il mondo è fermo, o i secondi restano a zero, si ferma anche l'acqua.
 */
export class WaterClock {
  time = 0
  private seconds?: number
  private now = 0
  private allowance = 0
  advance(seconds: number, now: number) {
    const passed = this.seconds === undefined ? 0 : seconds - this.seconds
    this.allowance = Math.min(0.5, this.allowance + Math.max(0, now - this.now) * 0.0015)
    this.seconds = seconds
    this.now = now
    if (passed > 0) {
      const dt = Math.min(passed, this.allowance)
      this.allowance -= dt
      this.time += dt
    }
    return this.time
  }
}
