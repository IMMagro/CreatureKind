import { paint } from './icons.ts'

// Disegni minuti di scie, polvere, erba, escrementi e carcasse. I colori sono già nel disegno: nel
// ripiego canvas ogni tinta duplicherebbe la texture. Solo carcasse e sagome lontane si tingono.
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
add('spark0', [' f ', 'fff', ' f '])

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

// Carcassa: una membrana sgonfia, a toni di grigio perché la tinta è il colore vero del corpo. Niente ossa né
// organi. Il disfacimento scava sempre le stesse zone, quindi ogni stadio continua il precedente.
export const decay = 4
export const carcassSizes = [
  [22, 16],
  [32, 22],
  [42, 28],
]
export function carcassPixels(size: number, variant: number, stage: number) {
  const [w, h] = carcassSizes[size]
  const value = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7 + variant * 74.7 + size * 19.3) * 43758.5453
    return n - Math.floor(n)
  }
  const smooth = (x: number, y: number) => {
    const i = Math.floor(x),
      j = Math.floor(y)
    const u = x - i,
      v = y - j
    return (
      (value(i, j) * (1 - u) + value(i + 1, j) * u) * (1 - v) +
      (value(i, j + 1) * (1 - u) + value(i + 1, j + 1) * u) * v
    )
  }
  // Lobi sovrapposti, come le cellule di un corpo che ha ceduto.
  const n = 3 + size
  const lobes = Array.from({ length: n }, (_, i) => {
    const a = (i * 2 * Math.PI) / n + variant * 1.1 + (value(i, 40) - 0.5) * 0.9
    return {
      x: w / 2 + Math.cos(a) * w * 0.24,
      y: h / 2 + Math.sin(a) * h * 0.2,
      r: h * (0.22 + 0.08 * value(i, 50)),
    }
  })
  const cut = [-1, 0.36, 0.56, 0.72][stage]
  const inside = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) return false
    const d = Math.min(...lobes.map((l) => Math.hypot((x - l.x) * 0.86, (y - l.y) * 1.1) - l.r))
    return d < 0 && smooth(x / 3.4, y / 3.4) > cut - 0.05 * Math.min(4, -d)
  }
  const depth = (x: number, y: number) => {
    if (!inside(x, y)) return 0
    for (let r = 1; r < 4; r++)
      if (!inside(x - r, y) || !inside(x + r, y) || !inside(x, y - r) || !inside(x, y + r)) return r
    return 4
  }
  return Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => {
      const d = depth(x, y)
      if (!d) return ' '
      if (d === 1) return stage < 3 ? 'k' : 'm'
      // Pieghe della pelle dove i lobi si toccano, orlo chiaro in alto.
      const folds = lobes
        .map((l) => Math.hypot((x - l.x) * 0.86, (y - l.y) * 1.1) - l.r)
        .sort((a, b) => a - b)
      if (folds[1] - folds[0] < 0.7 && folds[1] < 2) return 'c'
      if (d === 2) return !inside(x, y - 2) || !inside(x - 2, y) ? 'h' : 'm'
      return smooth(x / 2.3 + 9, y / 1.7) > 0.62 ? 'c' : d === 3 ? 'm' : 'b'
    }).join(''),
  )
}
const greys = { k: '#2a2633', c: '#7d7680', b: '#a59ea5', m: '#d0cacc', h: '#ffffff' }
for (let size = 0; size < 3; size++)
  for (let variant = 0; variant < 2; variant++)
    for (let stage = 0; stage < decay; stage++)
      add(`carcass${size}${variant}${stage}`, carcassPixels(size, variant, stage), greys)
