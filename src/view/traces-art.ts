import { BODY_SCALE, cartesian, radius, type Cell } from '../engine/body.ts'
import { anatomyView } from './anatomy.ts'
import { blend } from './gel.ts'
import { paint } from './icons.ts'

// Disegni minuti di scie, polvere, erba, escrementi e carcasse. I colori sono già nel disegno: nel
// ripiego canvas ogni tinta duplicherebbe la texture. Solo le sagome lontane si tingono.
const tones = {
  // acqua
  w: '#d9fbf6',
  c: '#9be3e2',
  // sabbia
  s: '#f6e2b0',
  n: '#b98a55',
  // erba
  d: '#1f5a3c',
  g: '#4f9a4b',
  l: '#a5d062',
  // guizzi
  f: '#fff3e0',
  r: '#e8604f',
  // sagome
  k: '#0b1326',
  x: '#ffffff',
}
export const traceArt: Record<string, HTMLCanvasElement> = {}
const add = (key: string, rows: string[], colors: Record<string, string> = tones) =>
  (traceArt[key] = paint(rows.join('\n'), colors))
const mirror = (rows: string[], width: number) => rows.map((r) => [...r.padEnd(width)].reverse().join(''))

// Trattini d'acqua: quattro direzioni (0 orizzontale, 1 discendente, 2 verticale, 3 ascendente), tre lunghezze.
const dashes = [
  [['wwwc'], ['wwc '], ['wc']],
  [
    ['ww  ', '  wc'],
    ['w  ', ' wc'],
    ['w ', ' c'],
  ],
  [
    ['w', 'w', 'w', 'c'],
    ['w', 'w', 'c', ' '],
    ['w', 'c'],
  ],
  [
    ['  ww', 'wc  '],
    [' wc', 'w  '],
    [' w', 'c '],
  ],
]
dashes.forEach((sizes, way) => sizes.forEach((rows, i) => add('dash' + way + i, rows)))
add('bubble0', [' wc ', 'w  c', 'c  c', ' cc '])
add('bubble1', ['wc', 'cc'])

add('dust0', ['  ss  ', ' ssss ', 'nssssn', ' nnnn '])
add('dust1', [' s ss ', 'ssssss', 'nsssns', ' n nn '])
add('dust2', [' s  s ', 's  s  ', '  n  s', ' n  n '])

const grass = [
  ['ggl     ', 'dggggl  ', ' ddgggl '],
  ['    l  l', ' lgg gg ', '  dg dg ', '  d  d  '],
  ['  l   l ', '  g l g ', '  g g g ', '  d d d '],
]
grass.forEach((rows, i) => {
  add('grassR' + i, rows)
  add('grassL' + i, mirror(rows, 8))
})
add('drop0', ['ff', 'fr'])
add('drop1', ['rr', 'rr'])

// Escrementi: tre taglie, freschi o sbriciolati, bruni se vegetali e rossicci se di carne. I semi stanno sopra.
const heaps = [
  [
    ['    ', ' lb ', 'kbbk', ' kk '],
    ['    ', '  l ', 'b kb', '    '],
  ],
  [
    ['  lb  ', ' lbbk ', 'kbblbk', ' kkkk '],
    ['      ', '  l b ', 'b bk l', ' k  b '],
  ],
  [
    ['   lb   ', '  lbbk  ', ' lbklbb ', 'kbbbbkbk', ' kkkkkk '],
    ['        ', '   l b  ', ' l bk b ', 'b kb l k', '  k  b  '],
  ],
]
const seeds = [
  [
    ['    ', '  s ', '    ', '    '],
    ['    ', '  s ', ' s  ', '    '],
  ],
  [
    ['      ', '   s  ', '      ', '      '],
    ['      ', '   s  ', ' s    ', '      '],
  ],
  [
    ['        ', '    s   ', '        ', '        ', '        '],
    ['        ', '    s   ', '  s     ', '     s  ', '        '],
  ],
]
for (const [name, colors] of [
  ['dungPlant', { k: '#352f20', b: '#5f5430', l: '#8b7f49' }],
  ['dungMeat', { k: '#331f22', b: '#5b3732', l: '#875a4c' }],
] as const)
  heaps.forEach((ages, size) => ages.forEach((rows, old) => add(name + size + old, rows, colors)))
seeds.forEach((sets, size) => sets.forEach((rows, n) => add('seeds' + size + n, rows, { s: '#efe3a4' })))

// Da lontano: una sagoma allungata nel verso del corpo. Il riempimento si tinge col colore vero; contorno e
// pixel del muso stanno in un secondo disegno. Tele da 8 x 8, così ogni pixel cade sulla griglia.
const forms = [
  [
    ['###', '###'],
    [' ##', '###', '## '],
  ],
  [
    ['####', '####'],
    ['  ##', ' ###', '### ', '##  '],
  ],
  [
    [' ### ', '#####', ' ### '],
    ['  ###', ' ####', '#### ', '###  '],
  ],
]
const transpose = (rows: string[]) =>
  Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, x) =>
    rows.map((r) => r[x] ?? ' ').join(''),
  )
/** Maschera 8 x 8 di una sagoma lontana. `way` conta gli ottavi di giro (y verso il basso). */
export function motePixels(size: number, way: number) {
  const [flat, slant] = forms[size]
  const axis = way % 4
  const rows = axis === 0 ? flat : axis === 2 ? transpose(flat) : axis === 3 ? slant : mirror(slant, 0)
  const grid = Array.from({ length: 8 }, () => Array<string>(8).fill(' '))
  const w = Math.max(...rows.map((r) => r.length))
  const left = (8 - w) >> 1,
    top = (8 - rows.length) >> 1
  const cos = Math.cos((way * Math.PI) / 4),
    sin = Math.sin((way * Math.PI) / 4)
  let head = [0, 0],
    best = -Infinity
  const filled: number[][] = []
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== '#') return
      filled.push([x + left, y + top])
      grid[y + top][x + left] = '#'
      // Il muso è il pixel più avanti; a parità, quello più vicino all'asse.
      const u = x - (w - 1) / 2,
        v = y - (rows.length - 1) / 2
      const front = u * cos + v * sin - 0.1 * Math.abs(u * sin - v * cos) - 0.01 * v
      if (front > best) {
        best = front
        head = [x + left, y + top]
      }
    }),
  )
  for (const [x, y] of filled)
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      if (grid[y + dy][x + dx] === ' ') grid[y + dy][x + dx] = 'k'
  grid[head[1]][head[0]] = 'x'
  return grid.map((row) => row.join(''))
}
for (let size = 0; size < 3; size++)
  for (let way = 0; way < 8; way++) {
    const rows = motePixels(size, way)
    if (way < 4)
      add(
        `mote${size}${way}`,
        rows.map((r) => r.replaceAll('k', ' ').replaceAll('#', 'x')),
      )
    add(
      `moteEdge${size}${way}`,
      rows.map((r) => r.replaceAll('#', ' ')),
    )
  }

// Uovo da lontano: contorno e orlo chiaro; il centro lo riempie il colore vero.
add('eggDot', [' kkkk ', 'kkcckk', 'kc  ck', 'kc  ck', 'kkcckk', ' kkkk '])

/** Rumore continuo fra 0 e 1, uguale per lo stesso punto. */
export function noise(x: number, y: number) {
  const value = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return n - Math.floor(n)
  }
  const i = Math.floor(x),
    j = Math.floor(y)
  const u = x - i,
    v = y - j
  return (
    (value(i, j) * (1 - u) + value(i + 1, j) * u) * (1 - v) +
    (value(i, j + 1) * (1 - u) + value(i + 1, j + 1) * u) * v
  )
}
const matrix = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
/** Retino ordinato, da -0,5 a 0,5. */
export const bayer = (x: number, y: number) => (matrix[(x & 3) + 4 * (y & 3)] + 0.5) / 16 - 0.5

export type Raster = { pixels: Uint8ClampedArray; w: number; h: number }
/** Tela di pixel: `put` stende un colore sopra quelli già messi. */
export function raster(w: number, h: number) {
  const pixels = new Uint8ClampedArray(w * h * 4)
  const put = (x: number, y: number, color: number, alpha = 255) => {
    x = Math.floor(x)
    y = Math.floor(y)
    if (x < 0 || y < 0 || x >= w || y >= h) return
    const i = 4 * (x + y * w),
      under = (pixels[i + 3] * (255 - alpha)) / 255,
      total = alpha + under
    if (!total) return
    for (let k = 0; k < 3; k++)
      pixels[i + k] = (((color >> (16 - 8 * k)) & 255) * alpha + pixels[i + k] * under) / total
    pixels[i + 3] = total
  }
  return { put, image: { pixels, w, h } as Raster }
}
/** Disegni cotti alla prima richiesta, con un tetto: esce quello usato da più tempo. La scena libera da sé le
 * texture delle tele che non vede più. */
export class Shelf {
  kept = new Map<string, HTMLCanvasElement>()
  size: number
  constructor(size: number) {
    this.size = size
  }
  get(key: string, bake: () => Raster) {
    let canvas = this.kept.get(key)
    if (canvas) this.kept.delete(key)
    else {
      const { pixels, w, h } = bake()
      canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      const image = ctx.createImageData(w, h)
      image.data.set(pixels)
      ctx.putImageData(image, 0, 0)
    }
    this.kept.set(key, canvas)
    if (this.kept.size > this.size) this.kept.delete(this.kept.keys().next().value!)
    return canvas
  }
}

/** Ciò che si sa del corpo di una carcassa. */
export type Corpse = { cells: readonly Cell[]; growth: number; angle: number; color: number; seed: number }
export const decay = 4
/** Carcassa: la membrana vera del corpo, sgonfia e grinzosa, senza ossa né organi. Un pixel è un'unità del mondo e
 * il centro della tela è il punto della carcassa. Ogni stadio toglie materia al precedente. */
export function corpsePixels(body: Corpse, stage: number, wet: boolean): Raster {
  const { growth, angle, color, seed } = body
  const cells = cartesian(body.cells)
  const cos = Math.cos(angle) * BODY_SCALE * growth,
    sin = Math.sin(angle) * BODY_SCALE * growth
  // Ceduto sotto il proprio peso: più basso e un po' scomposto.
  const nodes = cells.map((c, i) => ({
    x: c.x * cos - c.y * sin + 3 * (noise(seed + i * 5.3, 1.5) - 0.5),
    y: 0.9 * (c.y * cos + c.x * sin) + 3 * (noise(seed + i * 5.3, 8.5) - 0.5),
    r: (12.8 + 5 * (2 * radius(c) - 1)) * growth,
  }))
  const pad = 14
  const reach = (k: 'x' | 'y') => 2 * Math.ceil(Math.max(...nodes.map((n) => Math.abs(n[k]) + n.r)) + pad)
  const w = reach('x'),
    h = reach('y')
  const field = new Float32Array(w * h).fill(99)
  const cover = (a: { x: number; y: number }, b: typeof a, r: number) => {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = dx * dx + dy * dy || 1
    const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x) + w / 2 - r - 8)),
      x1 = Math.min(w - 1, Math.ceil(Math.max(a.x, b.x) + w / 2 + r + 8)),
      y0 = Math.max(0, Math.floor(Math.min(a.y, b.y) + h / 2 - r - 8)),
      y1 = Math.min(h - 1, Math.ceil(Math.max(a.y, b.y) + h / 2 + r + 8))
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const u = x + 0.5 - w / 2 - a.x,
          v = y + 0.5 - h / 2 - a.y,
          t = Math.max(0, Math.min(1, (u * dx + v * dy) / len))
        const d = Math.hypot(u - t * dx, v - t * dy) - r,
          i = x + y * w,
          k = Math.max(0, 1 - Math.abs(field[i] - d) / 5)
        field[i] = Math.min(field[i], d) - 1.25 * k * k
      }
  }
  for (const n of nodes) cover(n, n, n.r)
  for (const [a, b] of anatomyView(cells).contacts) cover(nodes[a], nodes[b], 8.6 * growth)

  // Rilievo: l'orlo resta sollevato, il centro è sprofondato e la pelle in eccesso fa pieghe.
  const height = new Float32Array(w * h),
    strong = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = x + y * w
      const wave = noise(x / 5 + seed, y / 5) - 0.5
      const d = -field[i] - 1.4 + 3 * wave
      field[i] = d
      if (d <= 0) continue
      const warp = 7 * noise(x / 13 + seed, y / 13 + 40)
      const ridge = 1 - Math.abs(2 * noise((x + warp) / 7.5 + seed, (y - warp) / 5 + 20) - 1)
      height[i] = 2.6 * Math.exp(-(((d - 2.6) / 2) ** 2)) + 3.4 * ridge ** 2 * Math.min(1, d / 5)
      // Dove la pelle è tesa e sottile si buca prima; pieghe e orlo resistono.
      strong[i] =
        0.62 * noise(x / 8.5 + seed + 70, y / 7 + 3) +
        0.18 * noise(x / 2.6 + seed, y / 2.6 + 90) +
        0.14 * ridge +
        0.1 * Math.min(1, d / 3)
    }
  const cut = [0, 0.4, 0.53, 0.64][stage]
  const left = (x: number, y: number) => {
    const i = x + y * w
    return x >= 0 && y >= 0 && x < w && y < h && field[i] > 0 && strong[i] >= cut
  }
  const dull = blend(blend(color, 0x7d756f, 0.34 + 0.12 * stage), 0x1d2630, 0.1)
  const ramp = [
    blend(dull, 0x171b26, 0.66),
    blend(dull, 0x1b2029, 0.44),
    blend(dull, 0x1b2029, 0.22),
    dull,
    blend(dull, 0xe6e2d2, 0.24),
    blend(dull, 0xf0eee2, 0.5),
  ]
  const { put, image } = raster(w, h)
  const [sx, sy, shade] = wet ? [4, 9, 58] : [1, 3, 92]
  const veil = [255, 246, 226, 196][stage]
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (left(x - sx, y - sy)) put(x, y, 0x0a1a26, shade)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = x + y * w
      if (!left(x, y)) {
        // Dove la pelle si è sciolta resta per un po' un alone umido.
        if (!wet && field[i] > 2 && stage && bayer(x, y) < 0.32 - 0.22 * stage) put(x, y, ramp[0], 80)
        continue
      }
      const rim = !left(x - 1, y) || !left(x + 1, y) || !left(x, y - 1) || !left(x, y + 1)
      if (rim) {
        put(x, y, ramp[left(x, y - 1) || !left(x, y + 1) ? 0 : 1], veil)
        continue
      }
      const slope = height[i] - height[i - w - 1] + 0.5 * (height[i + w] - height[i - w])
      const tone = 2.35 + 1.15 * slope + 0.32 * (height[i] - 1.6) + 0.5 * bayer(x, y)
      put(x, y, ramp[Math.max(1, Math.min(5, Math.round(tone)))], veil)
    }
  return image
}
