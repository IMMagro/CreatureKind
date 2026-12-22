import { rng } from '../engine/terrain.ts'
import { paint } from './icons.ts'

type Lobe = readonly [x: number, y: number, r: number]
// Retino ordinato 4 × 4, da 0 a 1.
const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

function bitmap(width: number, height: number, pixel: (x: number, y: number, dither: number) => number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(width, height)
  const out = new DataView(image.data.buffer)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      out.setUint32((y * width + x) * 4, pixel(x, y, bayer[(y & 3) * 4 + (x & 3)]))
  ctx.putImageData(image, 0, 0)
  return canvas
}

// Rumore morbido su un reticolo di valori, da -1 a 1.
function grain(random: () => number) {
  const values = Float32Array.from({ length: 1024 }, () => random() * 2 - 1)
  const at = (x: number, y: number) => values[(y & 31) * 32 + (x & 31)]
  return (x: number, y: number) => {
    const i = Math.floor(x)
    const j = Math.floor(y)
    const u = (x - i) ** 2 * (3 - 2 * (x - i))
    const v = (y - j) ** 2 * (3 - 2 * (y - j))
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * u
    const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u
    return top + (low - top) * v
  }
}

// Una nube vista dall'alto è un campo di altezze: cupole sparse lungo un asse storto, increspate dal rumore.
// Si campiona a una casella per pixel da vicino e a due da lontano, così la grana è quella del terreno.
function cloud(seed: number, rx: number, ry: number) {
  const random = rng(seed * 7919 + 5)
  const noise = grain(random)
  const lean = random() * 0.8 - 0.4
  const lobes: Lobe[] = Array.from({ length: 9 }, (_, i) => {
    const along = (i / 8) * 2 - 1 + (random() - 0.5) * 0.2
    const across = (random() * 2 - 1) * Math.sqrt(Math.max(0.05, 1 - along * along)) * 0.62
    const r = ry * (0.42 + 0.3 * random()) * (1.12 - 0.45 * Math.abs(along))
    return [along * (rx - ry * 0.5), across * ry + lean * along * ry * 0.5, r]
  })
  const height = (x: number, y: number) => {
    const wx = x + noise(x / 13, y / 13 + 40) * 4
    const wy = y + noise(x / 13 + 60, y / 13) * 4
    let top = -9
    for (const [cx, cy, r] of lobes) {
      const d = 1 - ((wx - cx) ** 2 + (wy - cy) ** 2) / (r * r)
      if (d > 0) top = Math.max(top, Math.sqrt(d) * r)
    }
    return top < 0 ? top : top + noise(x / 9, y / 9) * 1.6
  }
  const tones = [0x8fa3c2ff, 0xafc1d6ff, 0xcddae6ff, 0xe6eef3ff, 0xfbfdfcff]
  const body = (unit: number) => {
    const w = Math.ceil((2 * rx + 24) / unit)
    const h = Math.ceil((2 * ry + 24) / unit)
    return bitmap(w, h, (px, py, dither) => {
      const x = (px - w / 2) * unit
      const y = (py - h / 2) * unit
      const top = height(x, y)
      if (top < 2 + dither * 7) return 0
      // Luce da nord-ovest: conta la pendenza, poi l'altezza.
      const slope = (top - Math.max(0, height(x - 3, y - 4))) / 5
      const lit = 1.5 + slope * 1.9 + (top / ry) * 2.2 + (dither - 0.5) * 0.5
      return tones[Math.max(0, Math.min(4, Math.floor(lit)))]
    })
  }
  // L'ombra è più larga e semplice della nube: due fasce e un bordo a retino.
  const shade = (unit: number) => {
    const w = Math.ceil((2 * rx + 44) / unit)
    const h = Math.ceil((2 * ry + 44) / unit)
    return bitmap(w, h, (px, py, dither) => {
      const x = (px - w / 2) * unit
      const y = (py - h / 2) * unit
      const wx = x + noise(x / 14, y / 14) * 7
      const wy = y + noise(x / 14 + 20, y / 14) * 7
      let edge = 0
      for (const [cx, cy, r] of lobes) edge = Math.max(edge, r + 9 - Math.hypot(wx - cx, wy - cy))
      return edge > dither * 8 ? 0x0b1a3cff : 0
    })
  }
  return { body, shade }
}

// Sei nubi diverse, dalla massa principale agli sfilacci; le misure sono in caselle del terreno.
const shapes = [
  [88, 50],
  [76, 56],
  [66, 38],
  [58, 42],
  [42, 24],
  [32, 21],
]
const clouds: Record<string, HTMLCanvasElement> = {}
for (const [i, [rx, ry]] of shapes.entries()) {
  const { body, shade } = cloud(i + 1, rx, ry)
  for (const unit of [1, 2]) {
    clouds['cloud' + i + '_' + unit] = body(unit)
    clouds['shade' + i + '_' + unit] = shade(unit)
  }
}

// Brina: ciuffi di cristalli sparsi, fitti al centro e radi ai bordi, così le chiazze vicine si fondono senza
// contorno. Tre forme per tre intensità; quelle piccole seguono le rive.
const tufts = [
  [[0, 0, 2]],
  [
    [0, 0, 2],
    [1, 0, 1],
  ],
  [
    [0, 0, 1],
    [1, 1, 2],
    [2, 0, 1],
  ],
  [
    [0, 0, 2],
    [1, 0, 2],
    [0, 1, 1],
    [1, 1, 1],
    [2, 1, 1],
  ],
  [
    [1, 0, 2],
    [0, 1, 2],
    [1, 1, 2],
    [2, 1, 1],
    [3, 1, 1],
    [1, 2, 1],
    [2, 2, 1],
  ],
]
for (let shape = 0; shape < 3; shape++)
  for (let level = 0; level < 3; level++)
    for (const [name, size] of [
      ['frost', 72],
      ['rime', 24],
    ] as const) {
      const h = Math.round(size * 0.8)
      const cells = new Uint8Array(size * h)
      const random = rng(shape * 101 + 9)
      const noise = grain(rng(shape * 57 + 3))
      for (let i = size * h * [0.03, 0.065, 0.11][level]; i > 0; i--) {
        const angle = random() * 6.2832
        const reach = random() ** 0.62 * 0.48
        const x = Math.round((0.5 + Math.cos(angle) * reach) * size)
        const y = Math.round((0.5 + Math.sin(angle) * reach) * h)
        // I grumi seguono un rumore lento: al centro dei più fitti i ciuffi sono grandi.
        const clump = noise(x / 9, y / 7) + 0.35 - reach
        if (clump + random() * 0.7 < 0) continue
        const tuft = tufts[Math.min(4, Math.floor(random() * (2 + 3.2 * Math.max(0, clump)) + level * 0.4))]
        for (const [dx, dy, tone] of tuft)
          if (x + dx < size && y + dy < h) cells[(y + dy) * size + x + dx] ||= tone
      }
      clouds[name + shape + level] = bitmap(
        size,
        h,
        (x, y) => [0, 0xb4d4e2ff, 0xf4fcffff][cells[y * size + x]],
      )
    }

// Pioggia già inclinata, dal vento da est a quello da ovest: ruotare lo sprite romperebbe la griglia.
// Da vicino i tratti sono più corti, perché ogni pixel è già grande.
for (let slant = -2; slant <= 2; slant++)
  for (const [name, rows] of [
    ['rainDrop', 8],
    ['rainNear', 5],
  ] as const)
    clouds[name + slant] = bitmap(7, rows, (x, y) => {
      // Gradini tutti lunghi uguali: la goccia resta una retta anche con poca pendenza.
      const lean = Math.abs(slant) * (rows > 5 ? 2 : 1)
      const step = Math.floor(((y + 0.5) / rows) * (lean + 1)) - lean / 2
      if (x !== Math.floor(3 + Math.sign(slant) * step)) return 0
      const u = (y + 1) / rows
      return u > 0.7 ? 0xe2faffff : u > 0.35 ? 0xa9dcf6c0 : 0x86bfe870
    })

const frost = {
  w: '#f5ffff',
  s: '#cdeffd',
  c: '#adddec',
  i: '#68bbd8',
  b: '#4089b5',
  r: '#79c8f1',
  t: '#c5f6ff',
}

export const weatherArt = {
  ...clouds,
  // Cerchi d'impatto sull'acqua, schizzo a terra, fiocchi di tre misure.
  ring0: paint(
    ` tt
t  t
 tt`,
    frost,
  ),
  ring1: paint(
    `
 tttt
t    s
t    s
 ssss`,
    frost,
  ),
  ring2: paint(
    `
  ssss
 s    s
s      c
s      c
 c    c
  cccc`,
    frost,
  ),
  splash: paint(
    `
s   s
  t
 s s`,
    frost,
  ),
  snowStar: paint(
    `
 w
www
 w`,
    frost,
  ),
  floe: paint(
    `
    wwwwww
  wwsswsssww
 wswwsssssccw
wswsssssccccw
wssccsscccccb
 wcccccicccb
  biiiiiibb
    bbbbb`,
    frost,
  ),
  iceShard: paint(
    `
   www
 wwsssw
wssccciw
 wcciib
  bbbb`,
    frost,
  ),
  drySoil: paint(
    `
      t    ta   t
   t taaataaaatt  a
  ataaacacaacaaaat
 taaaacccsccccclaaat
 aacclcccscccccacaa t
taaaccccccsccclcccaa
 tacccclsccscccccaaat
 aacccsscclcssccccaa
t aalccclcccccsaact
  taaccacccclaaca  t
   ttaaaacaaaaat
     a   tata   a`,
    {
      t: '#dabb5e66',
      a: '#b0a451a8',
      c: '#c1984bc9',
      s: '#84552c9a',
      l: '#f6ce7a8a',
    },
  ),
}
