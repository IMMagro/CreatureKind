import type { Random } from './terrain-fields.ts'

/** Sagoma: 0 vuoto, 1 ombra sul terreno, 2..6 le cinque tinte dal buio alla luce. */
export type Shape = { w: number; h: number; dots: Uint8Array }

// Cifre = tinte dal buio (0) alla luce (4), punto = ombra portata.
function shape(rows: string[]): Shape {
  const w = Math.max(...rows.map((r) => r.length))
  const dots = new Uint8Array(w * rows.length)
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== ' ') dots[y * w + x] = c === '.' ? 1 : +c + 2
    }),
  )
  return { w, h: rows.length, dots }
}

/** Cespuglio basso: ciuffi tondi sovrapposti dal fondo al davanti, luce in alto a sinistra. */
export function shrub(random: Random, rx: number, ry: number): Shape {
  const w = 2 * rx + 7,
    h = 2 * ry + 5
  const dots = new Uint8Array(w * h)
  const cx = rx + 2,
    cy = ry + 1
  // Ombra a terra, spostata in basso a destra.
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (((x - cx - 2) / (rx + 1)) ** 2 + ((y - cy - 2.2) / (ry + 0.6)) ** 2 <= 1) dots[y * w + x] = 1
  const tufts = Array.from({ length: Math.round(rx * 1.1) + 2 }, () => {
    const a = random() * 2 * Math.PI,
      r = Math.sqrt(random()) * 0.72
    return { x: cx + Math.cos(a) * r * rx, y: cy + Math.sin(a) * r * ry, r: 2.1 + random() * ry * 0.3 }
  }).sort((a, b) => a.y - b.y)
  for (const t of tufts)
    for (let y = Math.max(0, Math.ceil(t.y - t.r)); y <= Math.min(h - 1, t.y + t.r); y++)
      for (let x = Math.max(0, Math.ceil(t.x - t.r)); x <= Math.min(w - 1, t.x + t.r); x++) {
        const u = (x - t.x) / t.r,
          v = (y - t.y) / t.r
        if (u * u + v * v > 1) continue
        // Ogni ciuffo ha la sua luce; quelli in basso restano più scuri.
        const lit = -0.5 * u - 0.85 * v - 0.4 * ((y - cy) / ry) + 0.22 * (random() - 0.5)
        dots[y * w + x] = 2 + (lit > 0.8 ? 4 : lit > 0.2 ? 3 : lit > -0.45 ? 2 : lit > -1 ? 1 : 0)
      }
  return { w, h, dots }
}

export const ferns = [
  [
    '    33   33',
    '  33223 32233',
    ' 32 1223221 23',
    '  332 232 233',
    ' 32222121222233',
    '32 321010123  2',
    ' 2 21.101.12 2',
    '   2.2...2.2',
    '     .....',
  ],
  ['  33 33', ' 322 223', '32 232 23', ' 332123322', '32 101 12', ' 2 2.2. 2', '    ...'],
].map(shape)

export const tussocks = [
  [
    '   4   4',
    ' 4 3 4 3  4',
    ' 3 3 3 3 3',
    '4 23232323',
    ' 32 232232',
    '  2212212',
    '  1121211.',
    '   .1.1...',
  ],
  ['  4  4', ' 4 3 3 4', ' 3 3232', '  2322', '  1212.', '   ....'],
].map(shape)

export const blades = [
  ['  3', '3 2 3', ' 212'],
  ['  3  3', '3 2 2', ' 2122', '  11'],
  ['3  2', ' 22'],
  ['   3', ' 3 2 3', '  212'],
].map(shape)

export const flowers = [
  [' 4', '434', ' 4', ' 1', '  .'],
  [' 44', ' 34', ' 1', '  .'],
  ['4 4', ' 3', ' 1'],
].map(shape)

// La tinta 4 è la spiga bruna, non una luce.
export const reeds = [
  [
    '      4',
    '   4  4',
    '   4  4  4',
    '   1  1  4',
    ' 3 1 31  1 3',
    '  321 23 23',
    '3 221322322 3',
    ' 32212232123',
    '  112112112',
    '  ...1.11...',
  ],
  ['  4', '  4  4', '  1  4', ' 31 31 3', '3 2123 2', ' 2212212', '  11211', '  .....'],
  ['   3', ' 3 2  3', ' 2 23 2', '  212 2', ' 121211', '  ....'],
].map(shape)

export const lilies = [
  ['   2333', ' 233 3332', ' 2333 2221', ' 22333221', '  122211.', '    ....'],
  ['  333', ' 33322', ' 2 221', '  111.', '   ..'],
  [' 33', '3222', ' 11.'],
].map(shape)
export const lotus = shape(['  4 4', ' 43434', '  434', '   4'])

export const stones = [
  [
    '    3443',
    '  34433322',
    ' 3443332221',
    ' 3333222211',
    '33322222111.',
    '122211211110..',
    ' 0111100000...',
    '   .........',
  ],
  ['  344', ' 343322', ' 332221', '1222110.', ' 000000..', '   ....'],
  [' 33', '3221', '1110.', ' ....'],
].map(shape)

export const shells = [
  [' 4 4', '43434', ' 323', '  2.'],
  [' 44', '4323', ' 22.'],
].map(shape)
export const driftwood = shape([
  '          3',
  ' 33      32',
  '3444333332',
  '122223222211',
  ' 1111 11111..',
  '   ........',
])
/** Tinte dal buio alla luce per ogni sagoma; quelle vive sono riservate al cibo. */
export const leaf = [
  [0x163c40, 0x1c4d48, 0x27644e, 0x3a7d53, 0x579a5d],
  [0x1f463f, 0x285a42, 0x397247, 0x528b4c, 0x76a655],
  [0x454f37, 0x5b6539, 0x7a7e40, 0x9d984b, 0xc3b662],
]
export const frond = [
  [0x1a4a47, 0x24624c, 0x377c53, 0x589a5e, 0x75ab64],
  [0x24553f, 0x336c43, 0x4a864a, 0x6b9f53, 0x86b05b],
  leaf[2],
]
