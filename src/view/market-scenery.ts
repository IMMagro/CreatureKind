// Paesaggio della piazza del mercato: cinque strisce a risoluzione nativa, ripetibili in orizzontale.
// Ogni ora ha le proprie rampe scritte a mano. Tutta la casualità è decorativa e ha un seme fisso.
export type Hour = 'day' | 'dusk' | 'night'

const TAU = Math.PI * 2
const hues = new Map<string, number>()

function abgr(color: string) {
  let value = hues.get(color)
  if (value === undefined) {
    const n = parseInt(color.slice(1).padEnd(8, 'f'), 16)
    value = (((n & 255) << 24) | (((n >>> 8) & 255) << 16) | (((n >>> 16) & 255) << 8) | (n >>> 24)) >>> 0
    hues.set(color, value)
  }
  return value
}

function dice(seed: number) {
  return (n: number) => {
    seed = (seed * 16807) % 2147483647
    return Math.floor((seed * n) / 2147483647)
  }
}

// Valore fisso 0..1 per una casella: serve a foglie, tegole e pietre.
function hash(a: number, b: number) {
  let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]
const grain = (x: number, y: number) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16

// Pixel in memoria: la x si avvolge sempre, così ciò che esce da un lato rientra dall'altro.
class Strip {
  w: number
  h: number
  px: Uint32Array
  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    this.px = new Uint32Array(w * h)
  }
  dot(x: number, y: number, color: string) {
    y = Math.floor(y)
    if (y < 0 || y >= this.h) return
    x = Math.floor(x) % this.w
    if (x < 0) x += this.w
    const i = y * this.w + x,
      c = abgr(color),
      a = c >>> 24
    if (a === 255) {
      this.px[i] = c
      return
    }
    const p = this.px[i],
      pa = p >>> 24,
      out = a + (pa * (255 - a)) / 255
    let mixed = Math.round(out) << 24
    for (const s of [0, 8, 16]) {
      const v = (((c >>> s) & 255) * a + (((p >>> s) & 255) * pa * (255 - a)) / 255) / out
      mixed |= Math.round(v) << s
    }
    this.px[i] = mixed >>> 0
  }
  box(x: number, y: number, w: number, h: number, color: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.dot(x + i, y + j, color)
  }
  oval(x: number, y: number, w: number, h: number, color: string) {
    for (let j = -h; j <= h; j++) {
      const dx = Math.round(w * Math.sqrt(1 - (j * j) / (h * h || 1)))
      this.box(x - dx, y + j, dx * 2 + 1, 1, color)
    }
  }
  line(x: number, y: number, x2: number, y2: number, color: string, w = 1) {
    const n = Math.max(1, Math.abs(x2 - x), Math.abs(y2 - y))
    for (let i = 0; i <= n; i++)
      this.box(Math.round(x + ((x2 - x) * i) / n), Math.round(y + ((y2 - y) * i) / n), w, 1, color)
  }
  canvas() {
    const canvas = document.createElement('canvas')
    canvas.width = this.w
    canvas.height = this.h
    const image = new ImageData(this.w, this.h)
    new Uint32Array(image.data.buffer).set(this.px)
    canvas.getContext('2d')!.putImageData(image, 0, 0)
    return canvas
  }
}

// Massa tonda fatta di ciuffi: ogni ciuffo prende luce da in alto a sinistra e anche dalla massa intera.
interface Puff {
  x: number
  y: number
  r: number
}
function mass(
  s: Strip,
  puffs: Puff[],
  ramp: string[],
  o: { leaf: number; near?: number; side?: number; bias?: number; flat?: number },
) {
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity
  for (const p of puffs) {
    x0 = Math.min(x0, p.x - p.r)
    x1 = Math.max(x1, p.x + p.r)
    y0 = Math.min(y0, p.y - p.r)
    y1 = Math.max(y1, p.y + p.r)
  }
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    rx = (x1 - x0) / 2,
    ry = (y1 - y0) / 2
  const local = o.near ?? 0.42,
    bias = o.bias ?? 0,
    flat = o.flat ?? Infinity,
    last = ramp.length - 1
  for (const p of [...puffs].sort((a, b) => a.y - b.y)) {
    const r = Math.ceil(p.r * 1.15)
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        const x = Math.round(p.x) + i,
          y = Math.round(p.y) + j
        if (y > flat) continue
        const cell = Math.floor(y / 3),
          leaf = o.leaf ? hash(Math.floor((x + (cell & 1) * 2) / 4), cell) - 0.5 : 0
        const d = Math.hypot(i, j) / (p.r * (1 + leaf * 0.34 * o.leaf))
        if (d > 1) continue
        const near = -(0.5 * i + 0.8 * j) / p.r,
          far = -(((o.side ?? 0.5) * (x - cx)) / rx + (0.85 * (y - cy)) / ry)
        const v = 0.5 + near * local + far * (0.66 - local) + leaf * 0.2 * o.leaf + bias
        s.dot(x, y, ramp[Math.max(0, Math.min(last, Math.floor(v * ramp.length)))])
      }
  }
}

function crown(
  x: number,
  y: number,
  rx: number,
  ry: number,
  n: number,
  size: number,
  rnd: (n: number) => number,
) {
  const puffs: Puff[] = [],
    ring = Math.round(n * 0.45),
    turn = rnd(60) / 10
  // Prima un giro di ciuffi che disegna il contorno a lobi, poi il ripieno.
  for (let i = 0; i < ring; i++) {
    const a = turn + ((i + rnd(40) / 100) / ring) * TAU,
      r = size * (0.75 + rnd(50) / 100)
    puffs.push({ x: x + Math.cos(a) * (rx - r), y: y + Math.sin(a) * (ry - r), r })
  }
  for (let i = 0; i < n - ring; i++) {
    const a = i * 2.4 + rnd(60) / 100,
      d = Math.sqrt((i + 0.4) / (n - ring)) * 0.72
    const r = size * (0.7 + rnd(60) / 100)
    puffs.push({ x: x + Math.cos(a) * d * (rx - r * 0.7), y: y + Math.sin(a) * d * (ry - r * 0.7), r })
  }
  return puffs
}

// ---------------------------------------------------------------- cielo

const SKY = {
  day: {
    bands: ['#4a9bcf', '#5fadd8', '#7bc0e0', '#98d2e6', '#b6e1e7', '#d2ecdf', '#e9f3d3', '#f7f3c6'],
    cloud: ['#a3cbe0', '#bfdeea', '#dceff0', '#f3f9ee', '#fffdf0'],
    haze: ['#b9dde8', '#cde8ea', '#dff0ea', '#eef6e6'],
  },
  dusk: {
    bands: ['#40407f', '#5b4a8c', '#7f5594', '#ab6294', '#d27489', '#ee8f7a', '#fbb173', '#ffd484'],
    cloud: ['#7a4f8a', '#a35f8f', '#d2788a', '#f7a07e', '#ffd595'],
    haze: ['#8b5890', '#b56a90', '#e08985', '#fbb684'],
  },
  night: {
    bands: ['#101b3d', '#14244a', '#1a3058', '#213e66', '#2a4e73', '#355f7e', '#437287', '#55858e'],
    cloud: ['#1b3057', '#233e67', '#2f5078', '#456b8b', '#7196a5'],
    haze: ['#1e355c', '#28466d', '#33577a', '#456d88'],
  },
}

export function sky(hour: Hour, h: number): HTMLCanvasElement {
  const s = new Strip(512, h),
    pal = SKY[hour],
    rnd = dice(911),
    n = pal.bands.length
  // Fasce più alte in cima e più fitte verso l'orizzonte, col confine appena ondulato e il retino.
  const edge = (i: number) => h * 0.8 * (1 - (1 - i / n) ** 1.35)
  for (let x = 0; x < 512; x++) {
    const wave = Math.sin((x / 512) * TAU * 2) * 3 + Math.sin((x / 512) * TAU * 5 + 1) * 1.5
    let band = 0
    for (let y = 0; y < h; y++) {
      while (band < n - 1 && y > edge(band + 1) + wave) band++
      const near = Math.min(1, Math.max(0, 1 - (edge(band + 1) + wave - y) / 8))
      s.dot(x, y, pal.bands[Math.min(n - 1, band + (grain(x, y) < near * 0.8 ? 1 : 0))])
    }
  }
  const cloud = (x: number, y: number, w: number, ramp: string[], tall = 1) => {
    const puffs: Puff[] = []
    for (let i = 0; i <= w; ) {
      const t = i / w,
        r = (4 + Math.sin(t * Math.PI) ** 0.8 * w * 0.13 * (0.7 + rnd(70) / 100)) * tall
      puffs.push({ x: x - w / 2 + i, y: y - r * (0.3 + rnd(50) / 100), r })
      if (t > 0.2 && t < 0.75)
        puffs.push({ x: x - w / 2 + i + rnd(8), y: y - r * (1 + rnd(50) / 100), r: r * 0.8 })
      i += Math.max(4, r * (0.7 + rnd(50) / 100))
    }
    mass(s, puffs, ramp, { leaf: 0, near: 0.22, side: 0.12, flat: y, bias: 0.06 })
    // Code sottili sotto la base, per non lasciare un taglio netto.
    for (let i = 0; i < w / 14; i++) {
      const a = x - w * 0.55 + rnd(w),
        b = 8 + rnd(w * 0.35)
      s.box(a, y + 1 + (i % 3), b, 1, ramp[i % 3 ? 1 : 0])
    }
  }
  const streak = (x: number, y: number, w: number, color: string) => {
    s.box(x - w / 2, y, w, 1, color)
    s.box(x - w * 0.3, y + 1, w * 0.72, 1, color)
    s.box(x - w * 0.42, y - 1, w * 0.4, 1, color)
  }
  if (hour === 'day') {
    for (const [x, y, w] of [
      [60, 0.55, 150],
      [205, 0.6, 120],
      [335, 0.54, 170],
      [470, 0.6, 130],
    ])
      cloud(x, h * y, w, pal.haze, 0.8)
    for (const [x, y, w] of [
      [34, 0.13, 52],
      [118, 0.35, 118],
      [268, 0.2, 84],
      [404, 0.37, 134],
      [340, 0.09, 34],
    ])
      cloud(x, Math.round(h * y), w, pal.cloud)
    for (const [x, y, w] of [
      [190, 0.1, 46],
      [460, 0.15, 60],
      [205, 0.12, 30],
    ])
      streak(x, h * y, w, '#b9dfec')
  }
  if (hour === 'dusk') {
    const x = 176,
      y = Math.round(h * 0.42)
    for (const [r, c] of [
      [66, '#bf6a92'],
      [48, '#e98a82'],
      [34, '#ffc98a'],
    ] as const)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          const d = Math.hypot(i, j) / r
          if (d < 1 && grain(x + i, y + j) > d * 1.15 - 0.15) s.dot(x + i, y + j, c)
        }
    s.oval(x, y, 17, 17, '#fff0b4')
    s.oval(x - 1, y - 1, 14, 14, '#fffbdc')
    // Banchi allungati, illuminati da sotto in su come al tramonto.
    for (const [a, b, w] of [
      [60, 0.31, 150],
      [300, 0.36, 170],
      [452, 0.27, 120],
      [402, 0.13, 70],
      [150, 0.14, 90],
    ])
      cloud(a, Math.round(h * b), w, pal.cloud, 0.62)
    for (const [a, b, w] of [
      [176, 0.45, 74],
      [196, 0.385, 46],
      [330, 0.44, 110],
      [40, 0.41, 96],
      [250, 0.22, 60],
    ])
      streak(a, h * b, w, b > 0.4 ? '#e98481' : '#c9708f')
    for (const [a, b] of [
      [20, 0.05],
      [96, 0.07],
      [286, 0.04],
      [354, 0.09],
      [492, 0.06],
      [226, 0.1],
    ])
      s.dot(a, h * b, '#e9c4d2')
  }
  if (hour === 'night') {
    // Scia lattea in diagonale, poi stelle a gruppi con poche stelle grandi.
    for (let i = 0; i < 620; i++) {
      const a = rnd(512),
        v = (rnd(100) + rnd(100) + rnd(100)) / 300 - 0.5
      const b = h * (0.2 + 0.13 * Math.sin((a / 512) * TAU)) + v * h * 0.24
      s.dot(a, b, i % 9 === 0 ? '#6f93b6' : i % 2 ? '#25406b' : '#1f3862')
    }
    for (let i = 0; i < 26; i++) {
      const a = rnd(512),
        b = rnd(Math.floor(h * 0.5))
      for (let j = 0; j < 1 + rnd(4); j++)
        s.dot(a + rnd(26), b + rnd(16), ['#cfe6e4', '#8fb4cc', '#f5eec4'][rnd(3)])
    }
    for (const [a, b, c] of [
      [30, 0.1, 2],
      [142, 0.27, 1],
      [232, 0.07, 2],
      [288, 0.3, 1],
      [455, 0.12, 2],
      [492, 0.3, 1],
    ]) {
      const y = Math.floor(h * b)
      s.box(a - c, y, c * 2 + 1, 1, '#6f96b8')
      s.box(a, y - c, 1, c * 2 + 1, '#6f96b8')
      s.dot(a, y, '#fffce0')
    }
    const x = 352,
      y = Math.round(h * 0.21)
    for (let j = -44; j <= 44; j++)
      for (let i = -44; i <= 44; i++) {
        const d = Math.hypot(i, j) / 44
        if (d < 1 && grain(x + i, y + j) > d * 0.85 + 0.12)
          s.dot(x + i, y + j, d < 0.62 ? '#3a5f85' : '#294b74')
      }
    s.oval(x, y, 15, 15, '#c4d3c2')
    s.oval(x - 1, y - 1, 13, 13, '#e9ebcb')
    s.oval(x - 2, y - 2, 10, 10, '#fbf8dc')
    for (const [a, b, c, d] of [
      [5, -4, 3, 2],
      [-5, 3, 4, 3],
      [4, 7, 2, 1],
      [-3, -8, 2, 1],
    ]) {
      s.oval(x + a, y + b, c, d, '#cbd5bf')
      s.box(x + a - c + 1, y + b + d, c * 2 - 1, 1, '#f4f2d2')
    }
    for (const [a, b, w] of [
      [372, 0.36, 100],
      [120, 0.42, 150],
      [476, 0.44, 130],
      [250, 0.47, 110],
    ])
      cloud(a, Math.round(h * b), w, pal.cloud, 0.6)
    streak(330, h * 0.235, 40, '#3a5a7f')
  }
  return s.canvas()
}

// ---------------------------------------------------------------- colline

const LAND = {
  day: {
    far: ['#a9d3d8', '#b9dedb', '#cbe8dc'],
    mid: ['#8fc5b8', '#a3d1b3', '#bfdeb1'],
    near: ['#78b39c', '#8fc297', '#abd195'],
    field: ['#d3dfa6', '#b7d6a2', '#e3e2ac'],
    wood: ['#5d9c94', '#6cab95', '#80ba96', '#99c999'],
    pine: ['#5b9696', '#70a99b'],
    wall: '#eee6cb',
    roof: '#cf9a86',
    mist: '#b5d9b6',
  },
  dusk: {
    far: ['#c17591', '#d28591', '#e89c8c'],
    mid: ['#93608b', '#a56c8b', '#c78287'],
    near: ['#6f5480', '#815f82', '#a57581'],
    field: ['#b8808a', '#94698a', '#cf938a'],
    wood: ['#54497a', '#61537c', '#76617d', '#9c777d'],
    pine: ['#514977', '#66567d'],
    wall: '#e0a08c',
    roof: '#7f4d78',
    mist: '#b87d86',
  },
  night: {
    far: ['#315878', '#386382', '#44738b'],
    mid: ['#27496b', '#2d5372', '#38647d'],
    near: ['#1f3e60', '#254967', '#2f5a74'],
    field: ['#2f5a73', '#295170', '#386a7c'],
    wood: ['#19355a', '#1e3e60', '#254a69', '#335f78'],
    pine: ['#1a365a', '#244766'],
    wall: '#4b6f86',
    roof: '#24416a',
    mist: '#2f5b75',
  },
}

export function hills(hour: Hour): HTMLCanvasElement {
  const s = new Strip(512, 120),
    pal = LAND[hour],
    rnd = dice(4177)
  const ridge = (x: number, base: number, parts: number[][]) =>
    base + parts.reduce((sum, [f, a, p]) => sum + Math.sin((x / 512) * TAU * f + p) * a, 0)
  const far = (x: number) =>
    ridge(x, 28, [
      [2, 11, 0.4],
      [3, 7, 2.1],
      [7, 2.2, 1],
    ])
  const mid = (x: number) =>
    ridge(x, 51, [
      [1, 6, 3.6],
      [3, 7, 0.2],
      [5, 3, 1.7],
    ])
  const near = (x: number) =>
    ridge(x, 74, [
      [2, 6, 5],
      [3, 4, 3],
      [6, 1.5, 0],
    ])
  const slope = (top: (x: number) => number, ramp: string[]) => {
    for (let x = 0; x < 512; x++) {
      const y0 = Math.round(top(x)),
        lean = top(x + 4) - top(x - 4)
      for (let y = y0; y < 120; y++) {
        // Versante a sinistra in luce, piede che si perde nella foschia.
        const v = (y - y0) / 26 + lean * -0.16 + Math.sin(((x * 3 + y * 5) / 512) * TAU * 4) * 0.12
        const t = v + grain(x, y) * 0.34 - 0.17
        s.dot(x, y, ramp[t < 0.22 ? 2 : t < 0.72 ? 1 : 0])
      }
    }
  }
  slope(far, pal.far)
  // Radi alberi sul crinale più lontano.
  for (let x = 0; x < 512; x += 3 + rnd(5))
    if (Math.sin((x / 512) * TAU * 4) > 0.1) s.oval(x, far(x), 1 + rnd(2), 1 + rnd(2), pal.far[0])
  slope(mid, pal.mid)
  // Campi a toppe con filari che seguono il pendio.
  for (const [x, w, d, c] of [
    [62, 46, 9, 0],
    [112, 30, 14, 1],
    [250, 52, 8, 2],
    [300, 34, 15, 0],
    [430, 48, 10, 1],
    [470, 26, 6, 2],
  ]) {
    for (let i = 0; i < w; i++) {
      const lip = Math.round(mid(x + i)) + d + Math.round(i * 0.12),
        tall = Math.round(8 * Math.sin(((i + 2) / (w + 3)) * Math.PI) ** 0.5)
      for (let j = 0; j < tall; j++)
        s.dot(x + i + j, lip + j, (i + j * 2) % 6 === 0 ? pal.mid[1] : pal.field[c])
      s.dot(x + i + tall, lip + tall, pal.mid[0])
    }
  }
  for (let i = 0; i < 74; i++) {
    const x = Math.round(256 + Math.sin(i * 1.7) * 256 + rnd(30)),
      y = Math.round(mid(x)) + rnd(18) - 1
    s.oval(x, y, 2 + rnd(2), 2, pal.near[1])
    s.box(x - 1, y - 1, 2, 1, pal.mid[1])
    s.box(x, y + 1, 3, 1, pal.near[0])
  }
  // Due casali minuscoli e un mulino, giusto per dare la scala.
  for (const [x, d] of [
    [94, 7],
    [326, 8],
    [334, 10],
  ]) {
    const y = Math.round(mid(x)) + d
    s.box(x, y - 3, 7, 4, pal.wall)
    s.box(x + 5, y - 3, 2, 4, pal.field[1])
    for (let j = 0; j < 3; j++) s.box(x - 1 + j, y - 4 - j, 9 - j * 2, 1, pal.roof)
    if (hour !== 'day') s.dot(x + 2, y - 2, '#ffd98a')
  }
  const mx = 452,
    my = Math.round(mid(mx)) + 2
  for (let j = 0; j < 13; j++) s.box(mx - 2 - (j >> 2), my - 13 + j, 5 + (j >> 2) * 2, 1, pal.wall)
  s.box(mx - 2, my - 15, 5, 2, pal.roof)
  for (const k of [1, -1]) {
    s.line(mx - 8, my - 12 - 8 * k, mx + 8, my - 12 + 8 * k, pal.roof)
    s.line(mx - 8, my - 11 - 8 * k, mx - 3, my - 11 - 3 * k, pal.field[2])
  }
  slope(near, pal.near)
  // Bosco: gruppi di abeti e di chiome tonde con vuoti fra l'uno e l'altro.
  const pine = (x: number, y: number, h: number) => {
    for (let j = 0; j < h; j++) {
      const w = Math.floor((j % 5) * 0.55 + j * 0.24)
      s.box(x - w, y - h + j, w * 2 + 1, 1, pal.pine[0])
      if (w) s.box(x - w, y - h + j, w, 1, pal.pine[j % 5 > 2 ? 0 : 1])
    }
  }
  for (const [y0, lift, bias] of [
    [82, 10, 0.12],
    [94, 6, 0],
    [106, 4, -0.1],
  ]) {
    for (let x = 0; x < 512; x += 8 + rnd(7)) {
      const y = y0 + Math.round(Math.sin((x / 512) * TAU * 3 + y0) * lift * 0.5) + rnd(4)
      if (y0 < 90 && Math.sin((x / 512) * TAU * 5 + 0.6) > 0.35) {
        pine(x, y + 10, 17 + rnd(10))
        continue
      }
      s.box(x - 6, y + 4, 14, 40, pal.wood[0])
      mass(s, crown(x, y, 10 + rnd(4), 9, 6, 6, rnd), pal.wood, { leaf: 0.7, bias })
    }
  }
  // Foschia a banchi alla base, tutta a retino.
  for (let x = 0; x < 512; x++)
    for (let y = 88; y < 120; y++) {
      const v = (y - 92 + Math.sin((x / 512) * TAU * 4) * 5) / 26
      if (grain(x, y) < v) s.dot(x, y, pal.mist)
    }
  return s.canvas()
}

// ---------------------------------------------------------------- villaggio

const TOWN = {
  day: {
    leaf: [
      ['#4b8a80', '#5a9d84', '#72b288', '#93c78f', '#b9da9c'],
      ['#6a9a77', '#83b07a', '#a1c480', '#c0d58f', '#dbe5a6'],
      ['#478089', '#569495', '#6daa9c', '#8bbfa5', '#aed3b1'],
      ['#b98287', '#cf9a94', '#e2b3a4', '#efcbb7', '#f9e2cd'],
    ],
    trunk: ['#7b7068', '#978576', '#b3a088'],
    red: ['#a26a6c', '#b97d75', '#cd937f', '#dfab8f', '#edc4a4'],
    blue: ['#64859a', '#7598a9', '#8baeb6', '#a5c3c3', '#c3d8d0'],
    straw: ['#a08d6c', '#baa677', '#d0be87', '#e2d29b', '#f0e4b4'],
    wall: ['#bcbdab', '#d5d1b9', '#e8e2c9', '#f5f0d9'],
    beam: ['#826d67', '#9a8272', '#b39b80'],
    stone: ['#8a9da1', '#a1b1ad', '#b8c5b9', '#d0d8c6'],
    iron: ['#4f8489', '#6ba29c', '#9cc9b4'],
    glass: ['#83bdb6', '#9bcfc4', '#b8e0d0', '#d6f0de', '#f7fdec'],
    pane: ['#6c98a2', '#8cb7b8', '#c2dfd6'],
    door: ['#5f8f8b', '#78a89b', '#94bfa9'],
    flags: ['#e79a8c', '#f3d38c', '#93cbb1', '#a3c3dc', '#eebfb4'],
    paper: ['#d9907f', '#efb491', '#fbe0b4'],
    rope: '#7d7a76',
    grass: ['#5da06a', '#7cb866', '#a3cf6d', '#c5df80'],
    bloom: ['#fff7d6', '#f6c3ae', '#f6dd84'],
    smoke: ['#cfe0e0', '#e2ece4', '#f4f6ea'],
  },
  dusk: {
    leaf: [
      ['#4a4a72', '#5a5c78', '#75737a', '#a39378', '#e0b87c'],
      ['#5f5072', '#7a6574', '#9e7f74', '#cc9f76', '#f6c983'],
      ['#434971', '#505d7a', '#66757f', '#8f9280', '#cbb181'],
      ['#74466f', '#955676', '#bd6f79', '#e2927c', '#fdc18b'],
    ],
    trunk: ['#4e4166', '#6d516a', '#a17369'],
    red: ['#74456a', '#8e506b', '#b0636a', '#d6806b', '#f6a976'],
    blue: ['#50507c', '#606088', '#7a7490', '#a18e93', '#d6b295'],
    straw: ['#76596f', '#946e70', '#b98a71', '#dfad76', '#fcd28a'],
    wall: ['#927089', '#b28a8e', '#d5a98f', '#f5cd9b'],
    beam: ['#54406a', '#6c4d69', '#936768'],
    stone: ['#685d82', '#7e6e89', '#9d868c', '#c8a792'],
    iron: ['#443f6c', '#5d5779', '#a48584'],
    glass: ['#b0757f', '#d08f7c', '#f2b47c', '#ffd692', '#fff4c6'],
    pane: ['#e08853', '#ffbd68', '#ffeaa4'],
    door: ['#514a73', '#665c7d', '#8d7884'],
    flags: ['#d86c6c', '#f3b268', '#7f8d98', '#7c78a6', '#f0a088'],
    paper: ['#f28a4e', '#ffc568', '#fff3b8'],
    rope: '#5a456a',
    grass: ['#51577a', '#67705f', '#8f8d5c', '#c9b065'],
    bloom: ['#ffe9bd', '#f7a78e', '#ffd079'],
    smoke: ['#a86e90', '#cf8a90', '#f0b096'],
  },
  night: {
    leaf: [
      ['#17335a', '#1d4162', '#26526c', '#356a78', '#548a89'],
      ['#1c3a5b', '#254b62', '#325f69', '#47786f', '#6d9a80'],
      ['#162f59', '#1b3c64', '#234c71', '#31627f', '#4c8094'],
      ['#33345f', '#44406b', '#5b5078', '#7a6886', '#a38c9a'],
    ],
    trunk: ['#1d2f52', '#2b4160', '#466073'],
    red: ['#343760', '#44416a', '#594f74', '#746480', '#96838f'],
    blue: ['#213c68', '#294a76', '#355b85', '#4a7497', '#7097ab'],
    straw: ['#38455f', '#49576a', '#606d74', '#7d877e', '#a3a78c'],
    wall: ['#3a5273', '#4b6680', '#60808f', '#809f9f'],
    beam: ['#1f2f54', '#2b3d60', '#40546f'],
    stone: ['#294567', '#365675', '#4a6d85', '#6b8f9b'],
    iron: ['#17365a', '#25506c', '#4f8590'],
    glass: ['#2c6670', '#3d8179', '#66a383', '#a7c98c', '#f3e9a4'],
    pane: ['#d97b45', '#ffb95a', '#ffeb9e'],
    door: ['#1d3c5e', '#28506e', '#3b6a80'],
    flags: ['#7d5470', '#9a8a74', '#3f7880', '#44689a', '#8f7384'],
    paper: ['#ee7d42', '#ffbe58', '#fff4b4'],
    rope: '#1b2c50',
    grass: ['#173f58', '#1f5360', '#2f6b67', '#4d8873'],
    bloom: ['#b9d4c9', '#8f8fae', '#b3b68f'],
    smoke: ['#2b476c', '#3a5a7c', '#55768f'],
  },
}

export function village(hour: Hour): HTMLCanvasElement {
  const H = 170,
    s = new Strip(768, H),
    pal = TOWN[hour],
    rnd = dice(7031),
    lit = hour !== 'day'

  // Alone a gradini: serve solo quando le luci sono accese.
  function glow(x: number, y: number, r: number, strength = 1) {
    if (!lit) return
    const a = hour === 'night' ? ['16', '24'] : ['12', '1e']
    if (strength > 0.5) s.oval(x, y, r, Math.round(r * 0.9), '#ffb65a' + a[0])
    s.oval(x, y, Math.round(r * 0.6), Math.round(r * 0.55), '#ffcf70' + a[1])
  }
  function tree(x: number, top: number, rx: number, k: number, foot = H) {
    const ry = Math.round(rx * 0.86),
      cy = top + ry,
      w = Math.max(3, Math.round(rx / 7))
    for (let y = cy; y < foot; y++) {
      const flare = Math.max(0, Math.round((y - foot + 9) * 0.45))
      s.box(x - w - flare, y, w * 2 + flare * 2, 1, pal.trunk[0])
      s.box(x - w - flare, y, w + (flare >> 1), 1, pal.trunk[1])
      s.box(x - w - flare, y, 1 + (hash(y >> 2, x) > 0.5 ? 1 : 0), 1, pal.trunk[2])
    }
    s.line(x, cy + ry, x - rx * 0.5, cy + ry * 0.5, pal.trunk[1], 3)
    s.line(x, cy + ry * 0.9, x + rx * 0.5, cy + ry * 0.4, pal.trunk[0], 3)
    const size = rx * 0.34
    mass(s, crown(x + 1, cy + 3, rx * 0.95, ry * 0.95, 14, size, rnd), pal.leaf[k], { leaf: 1, bias: -0.3 })
    mass(s, crown(x, cy, rx, ry, 26, size, rnd), pal.leaf[k], { leaf: 1 })
  }
  function bush(x: number, w: number, h: number, k: number, y = H - 2) {
    const puffs: Puff[] = []
    for (let i = 0; i <= w; i += 5) {
      const r = h * (0.42 + rnd(18) / 100)
      puffs.push(
        { x: x + i, y: y - h * 0.32, r },
        { x: x + i + rnd(4), y: y - h * 0.62 + rnd(3), r: r * 0.85 },
      )
    }
    mass(s, puffs, pal.leaf[k], { leaf: 1, flat: y + 2 })
  }
  function smoke(x: number, y: number, lean: number) {
    for (let i = 0; i < 9; i++) {
      const t = i / 9,
        a = x + lean * t * t * 26 + Math.sin(i * 1.3) * 2,
        b = y - i * 5,
        r = 2 + i * 0.75
      for (let j = -8; j <= 8; j++)
        for (let k = -8; k <= 8; k++) {
          const d = Math.hypot(j, k) / r
          if (d > 1 || grain(Math.round(a) + j, Math.round(b) + k) < t * 1.05 - 0.2) continue
          s.dot(
            Math.round(a) + j,
            Math.round(b) + k,
            pal.smoke[j * 0.5 + k > r * 0.3 ? 0 : j * 0.5 + k > -r * 0.35 ? 1 : 2],
          )
        }
    }
  }
  function chimney(x: number, y: number, h: number) {
    s.box(x, y, 8, h, pal.stone[1])
    s.box(x, y, 3, h, pal.stone[2])
    s.box(x + 6, y, 2, h, pal.stone[0])
    for (let j = 3; j < h; j += 4) s.box(x + (j % 8 === 3 ? 1 : 4), y + j, 3, 1, pal.stone[0])
    s.box(x - 1, y - 2, 10, 3, pal.stone[2])
    s.box(x - 1, y - 2, 10, 1, pal.stone[3])
    s.box(x - 1, y + 1, 10, 1, pal.stone[0])
    s.box(x + 1, y - 5, 3, 3, pal.red[2])
    s.box(x + 5, y - 4, 2, 2, pal.red[1])
  }
  function pane(x: number, y: number, w: number, h: number, o: { shutter?: string[]; box?: boolean } = {}) {
    s.box(x - 1, y - 1, w + 2, h + 2, pal.beam[0])
    s.box(x - 1, y - 1, w + 2, 1, pal.beam[2])
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const v = lit ? 1 - Math.hypot(i - w * 0.45, j - h * 0.6) / h : (i + j) % 9 < 3 ? 1 : j < 3 ? 0 : 0.5
        s.dot(x + i, y + j, pal.pane[v > 0.62 ? 2 : v > 0.25 ? 1 : 0])
      }
    s.box(x + (w >> 1), y, 1, h, pal.beam[1])
    s.box(x, y + Math.floor(h * 0.45), w, 1, pal.beam[1])
    if (o.shutter)
      for (const a of [x - 6, x + w + 2]) {
        s.box(a, y - 1, 4, h + 2, o.shutter[1])
        s.box(a, y - 1, 1, h + 2, o.shutter[2])
        for (let j = 1; j < h; j += 3) s.box(a + 1, y + j, 3, 1, o.shutter[0])
      }
    if (o.box) {
      s.box(x - 3, y + h + 2, w + 6, 3, pal.beam[1])
      s.box(x - 3, y + h + 4, w + 6, 1, pal.beam[0])
      for (let i = -3; i < w + 3; i++) {
        s.box(x + i, y + h + 1 - rnd(2), 1, 2, pal.leaf[0][1 + rnd(3)])
        if (i % 3 === 0) s.box(x + i, y + h - rnd(2), 2, 2, pal.bloom[rnd(3)])
      }
    }
    glow(x + (w >> 1), y + (h >> 1), h + 3)
  }
  function door(x: number, y: number, w: number, h: number) {
    for (let j = -1; j < h; j++) {
      const cut = j < 4 ? [4, 2, 1, 0, 0][j + 1] : 0
      s.box(x - 1 + cut, y + j, w + 2 - cut * 2, 1, pal.stone[j % 5 < 1 ? 1 : 2])
      if (j >= 1) s.box(x + 1 + Math.max(0, cut - 1), y + j, w - 2 - Math.max(0, cut - 1) * 2, 1, pal.door[1])
    }
    for (let i = 2; i < w - 1; i += 3) s.box(x + i, y + 3, 1, h - 3, pal.door[0])
    s.box(x + 1, y + 6, w - 2, 1, pal.door[2])
    s.box(x + w - 4, y + (h >> 1) + 2, 1, 2, pal.bloom[2])
    s.box(x + (w >> 1) - 1, y + 3, 2, 2, pal.pane[lit ? 2 : 1])
    s.box(x - 3, H - 3, w + 6, 2, pal.stone[3])
    s.box(x - 3, H - 1, w + 6, 1, pal.stone[1])
  }
  function plaster(x: number, y: number, w: number, h: number, shade: number) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const v = j < 4 ? 0 : j < 7 && grain(i, j) < 0.5 ? 0 : hash((i + x) >> 3, (j + y) >> 2) > 0.86 ? 1 : 2
        s.dot(x + i, y + j, pal.wall[Math.max(0, v + 1 - shade)])
      }
    // Zoccolo di pietra.
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < w; i++) {
        const row = Math.floor(j / 3),
          brick = Math.floor((i + x + row * 3) / 6)
        const c = (i + x + row * 3) % 6 === 0 || j % 3 === 2 ? 0 : hash(brick, row + x) > 0.6 ? 2 : 1
        s.dot(x + i, y + h - 9 + j, pal.stone[Math.max(0, c + 1 - shade)])
      }
  }
  // Tegola: smerlo in ombra sotto, filo di luce sopra, qualche tegola di tono diverso.
  function shingle(i: number, j: number, ramp: string[], light: number) {
    const row = Math.floor(j / 4),
      a = i + (row & 1) * 3,
      col = Math.floor(a / 6),
      u = ((a % 6) + 6) % 6,
      v = j % 4
    const odd = hash(col, row * 7 + 3)
    let t = 2 + light + (odd > 0.84 ? 1 : odd < 0.14 ? -1 : 0)
    if (v === 3) t -= u === 0 || u === 5 ? 2 : 1
    else if (u === 5) t -= 1
    return ramp[Math.max(0, Math.min(4, t))]
  }
  // Casa di tre quarti: facciata a timpano e falda lunga sul fianco.
  function house(
    x: number,
    top: number,
    fw: number,
    eave: number,
    long: number,
    ramp: string[],
    shutter: string[],
  ) {
    const mid = x + fw / 2,
      rise = eave - top,
      k = (fw / 2 + 4) / rise
    plaster(x, eave, fw, H - eave, 0)
    plaster(x + fw, eave, long - 5, H - eave, 1)
    for (let j = 0; j < rise; j++) {
      const half = Math.round(j * k)
      s.box(mid - half, top + j, half * 2, 1, pal.wall[j < 6 ? 1 : 3])
    }
    // Travi a vista.
    const beam = (a: number, b: number, w: number, h: number, t = 1) => {
      s.box(a, b, w, h, pal.beam[t])
      s.box(a, b, w > h ? w : 1, w > h ? 1 : h, pal.beam[Math.min(2, t + 1)])
    }
    beam(x - 1, eave - 1, fw + 2, 3)
    beam(x, eave, 3, H - eave - 9)
    beam(x + fw - 3, eave, 3, H - eave - 9)
    beam(x + fw + long - 8, eave, 3, H - eave - 9, 0)
    beam(x + fw, eave + 24, long - 6, 2, 0)
    for (let j = 0; j < 12; j++) {
      s.box(x + 3 + j * 0.8, eave + 14 - j, 2, 1, pal.beam[1])
      s.box(x + fw - 5 - j * 0.8, eave + 14 - j, 2, 1, pal.beam[1])
    }
    s.box(mid - 1, top + 6, 2, 9, pal.beam[1])
    s.oval(mid, top + 22, 6, 6, pal.beam[1])
    s.oval(mid, top + 22, 4, 4, pal.pane[lit ? 1 : 0])
    s.oval(mid - 1, top + 21, 2, 2, pal.pane[2])
    s.box(mid, top + 18, 1, 9, pal.beam[1])
    s.box(mid - 4, top + 22, 9, 1, pal.beam[1])
    glow(mid, top + 22, 11)
    // Falda sul fianco, con il colmo appena insellato.
    for (let y = 0; y < rise + 7; y++)
      for (let a = 0; a < long + rise * k + 6; a++) {
        const i0 = Math.max(0, Math.min(long, a - y * k)),
          j = y - Math.round(Math.sin((i0 / long) * Math.PI) * 2.4)
        const i = a - Math.round(j * k)
        if (j < 0 || j > rise + 3 || i < 0 || i >= long) continue
        s.dot(
          mid + a,
          top + y,
          j > rise + 2 ? ramp[0] : shingle(i, j, ramp, j < rise * 0.3 ? 1 : i > long - 5 ? -1 : 0),
        )
      }
    for (let i = 0; i < long; i++) {
      const sag = Math.round(Math.sin((i / long) * Math.PI) * 2.4)
      s.box(mid + i, top + sag - 2, 1, 3, ramp[i % 5 ? 3 : 1])
      s.dot(mid + i, top + sag - 2, ramp[i % 5 ? 4 : 2])
    }
    for (let i = 0; i < long - 4; i++)
      s.box(x + fw + 4 + i, eave + 5 + Math.round(Math.sin((i / long) * Math.PI) * 2), 1, 2, pal.beam[0])
    // Falda in vista di taglio, assi del timpano.
    for (let j = -1; j < rise + 5; j++) {
      const half = Math.round(j * k)
      s.box(mid - half - 3, top + j, 5, 1, ramp[3])
      s.box(mid - half - 3, top + j, 2, 1, ramp[4])
      s.box(mid - half + 1, top + j + 1, 2, 1, pal.beam[1])
      s.box(mid + half - 2, top + j, 4, 1, ramp[2])
      s.box(mid + half - 4, top + j + 1, 2, 1, pal.beam[0])
    }
    s.box(mid - 1, top - 6, 2, 6, pal.beam[1])
    s.oval(mid, top - 7, 1, 1, pal.beam[2])
    pane(x + 8, eave + 13, 9, 12, { shutter, box: true })
    door(x + fw - 19, H - 27, 13, 27)
    pane(x + fw + Math.round(long / 2) - 6, eave + 11, 10, 10, { box: true })
  }
  // Casetta col tetto di paglia: spalle tonde, gronda folta, abbaino a palpebra.
  function cottage(x: number, top: number, w: number, eave: number, shutter: string[]) {
    plaster(x + 6, eave - 2, w - 12, H - eave + 2, 0)
    for (const a of [x + 6, x + Math.round(w * 0.42), x + w - 9]) {
      s.box(a, eave, 3, H - eave - 9, pal.beam[1])
      s.box(a, eave, 1, H - eave - 9, pal.beam[2])
    }
    s.box(x + 6, eave + 7, w - 12, 2, pal.beam[1])
    const eye = x + w * 0.62
    for (let i = -3; i < w + 3; i++) {
      const t = Math.abs((i - w / 2) / (w / 2 + 3)),
        a = x + i
      const lift = Math.max(0, 1 - ((a - eye) / 17) ** 2) * 12
      const y0 = top + Math.round(t ** 3.2 * (eave - top) * 0.82 + Math.sin((i / w) * Math.PI * 2) * 1.2)
      const y1 = eave + 6 - Math.round(lift) + Math.round(hash(a >> 1, 5) * 2.4)
      const strand = hash(a >> 1, 9),
        tuft = hash(Math.floor(a / 5), 3)
      for (let y = y0; y <= y1; y++) {
        const v = (y - y0) / (y1 - y0 || 1)
        let q = 4 - v * 2.4 - (t > 0.8 ? 0.7 : 0) - (i > w * 0.7 ? 0.5 : 0) + (tuft - 0.5) * 0.45
        // Strati di paglia sfalsati: ombra corta e irregolare alla fine di ogni manto.
        const layer = (y - top + Math.floor(tuft * 5)) % 13
        if (layer > 11 && strand > 0.3) q -= 0.8
        if (strand > 0.82 && (y + (a & 7)) % 9 < 6) q -= 0.5
        if (y > y1 - 3) q = y === y1 ? 0 : 1
        s.dot(a, y, pal.straw[Math.max(0, Math.min(4, Math.round(q)))])
      }
      if (i > 0 && i < w) s.box(a, y1 + 1, 1, 2, pal.wall[0])
      // Colmo cucito a zigzag.
      if (t < 0.72) {
        s.box(a, y0 - 1, 1, 7, pal.straw[3])
        s.dot(a, y0 - 1, pal.straw[4])
        s.dot(a, y0 + 6 - Math.abs((i % 8) - 4) * 0.5, pal.straw[0])
        s.dot(a, y0 + 2, pal.straw[i % 4 < 2 ? 1 : 3])
      }
    }
    pane(eye - 5, eave - 6, 10, 10)
    pane(x + 15, eave + 12, 11, 12, { shutter, box: true })
    door(x + Math.round(w * 0.42) + 5, H - 27, 14, 27)
    pane(x + w - 27, eave + 14, 10, 11, { box: true })
  }
  // Torretta-serra: basamento di pietra, vetrata a costoloni, cupola e piante dentro.
  function conservatory(x: number, top: number, r: number) {
    const base = H - 34,
      neck = top + 36
    for (let y = base; y < H; y++)
      for (let i = -r - 2; i <= r + 2; i++) {
        const row = Math.floor((y - base) / 5),
          a = i + (row & 1) * 4 + 80
        const joint = a % 9 === 0 || (y - base) % 5 === 4,
          side = i / r
        const c = joint ? 0 : side < -0.55 ? 3 : side < 0.35 ? 2 : 1
        s.dot(x + i, y, pal.stone[hash(Math.floor(a / 9), row) > 0.8 && !joint ? Math.max(0, c - 1) : c])
      }
    const inside = (y: number) =>
      y >= neck ? r : Math.round(r * Math.sqrt(Math.max(0, 1 - ((neck - y) / (neck - top)) ** 2)))
    for (let y = top; y < base; y++) {
      const w = inside(y)
      for (let i = -w; i <= w; i++) {
        const u = i / (w || 1),
          v =
            0.5 - u * 0.28 - ((y - top) / (base - top)) * 0.4 + (lit ? ((y - top) / (base - top)) * 0.6 : 0.1)
        s.dot(
          x + i,
          y,
          pal.glass[Math.max(0, Math.min(3, Math.floor((v + (grain(x + i, y) - 0.5) * 0.12) * 4)))],
        )
      }
    }
    // Verde rampicante e una palma visti attraverso il vetro.
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 22; j++) {
        const a = (i - 4) * 0.34,
          t = j / 22,
          px = x + Math.sin(a) * j * 1.05,
          py = base - 32 - Math.cos(a) * j + t * t * Math.abs(i - 4) * 5
        if (Math.abs(px - x) < inside(Math.floor(py)) - 1)
          s.box(px, py, 2, 1 + (j % 3 === 0 ? 2 : 0), pal.leaf[i % 2 ? 0 : 2][t > 0.6 ? 3 : 2])
      }
    s.box(x - 1, base - 32, 2, 30, pal.trunk[1])
    for (const [a, b, c] of [
      [-13, 9, 2],
      [-4, 6, 0],
      [7, 8, 1],
      [14, 11, 2],
    ])
      mass(s, crown(x + a, base - b + 3, 9, b, 6, 6, rnd), pal.leaf[c], { leaf: 1, flat: base })
    // Costoloni curvi e correnti.
    for (let y = top; y < base; y++) {
      const w = inside(y)
      for (const u of [-1, -0.62, -0.05, 0.55, 1])
        s.box(x + Math.round(w * u) - (u > 0 ? 1 : 0), y, 2, 1, pal.iron[u < -0.5 ? 1 : 0])
      s.dot(x - w, y, pal.iron[2])
    }
    for (const y of [neck, neck + 24, base - 1]) {
      s.box(x - r - 1, y, r * 2 + 3, 2, pal.iron[0])
      s.box(x - r - 1, y - 1, r * 2 + 3, 1, pal.iron[2])
    }
    s.box(x - inside(top + 14), top + 14, inside(top + 14) * 2, 1, pal.iron[1])
    // Riflessi a fette sul lato in luce.
    for (const [dx, y0, h] of [
      [-13, neck + 4, 17],
      [-10, neck + 4, 11],
      [3, neck + 28, 13],
      [-14, neck + 28, 14],
      [-9, top + 18, 11],
    ])
      for (let j = 0; j < h; j++) s.box(x + dx - j * 0.35, y0 + j, 2, 1, pal.glass[4])
    s.box(x - 5, top - 2, 11, 3, pal.iron[0])
    s.box(x - 5, top - 2, 11, 1, pal.iron[2])
    s.box(x - 3, top - 7, 7, 5, pal.glass[2])
    s.box(x - 3, top - 7, 2, 5, pal.glass[4])
    for (let j = 0; j < 4; j++) s.box(x - 4 + j, top - 8 - j, 9 - j * 2, 1, pal.iron[j ? 1 : 0])
    s.box(x, top - 16, 1, 6, pal.iron[0])
    s.oval(x, top - 13, 1, 1, pal.bloom[2])
    door(x - 7, H - 26, 14, 26)
    glow(x, base - 20, r + 10)
    glow(x, neck + 8, r)
  }
  function post(x: number, top: number) {
    s.box(x - 1, top, 3, H - top, pal.beam[1])
    s.box(x - 1, top, 1, H - top, pal.beam[2])
    s.box(x + 1, top + 4, 1, H - top - 4, pal.beam[0])
    s.box(x - 2, top - 1, 5, 2, pal.beam[0])
    s.oval(x, top - 3, 1, 1, pal.bloom[2])
    bush(x - 5, 9, 9, 1)
  }
  function garland(x: number, y: number, x2: number, y2: number, sag: number, lamps: boolean) {
    const n = x2 - x,
      at = (i: number) => Math.round(y + ((y2 - y) * i) / n + sag * 4 * (i / n) * (1 - i / n))
    for (let i = 0; i <= n; i++)
      s.box(x + i, Math.min(at(i), at(i + 1)), 1, Math.max(1, Math.abs(at(i + 1) - at(i))), pal.rope)
    if (lamps)
      for (let i = 13, k = 0; i < n - 6; i += 21, k++) {
        const a = x + i,
          b = at(i) + 2,
          big = k % 2 === 0,
          w = big ? 3 : 2,
          h = big ? 4 : 3
        glow(a, b + h, big ? 15 : 11)
        s.box(a, b - 1, 1, 1, pal.rope)
        s.oval(a, b + h, w, h, pal.paper[0])
        s.oval(a - (big ? 1 : 0), b + h, w - 1, h - 1, pal.paper[1])
        s.box(a - 1, b + h - 1, 2, lit ? 3 : 2, pal.paper[2])
        s.box(a - 1, b, 3, 1, pal.beam[0])
        s.box(a - 1, b + h * 2, 3, 1, pal.beam[0])
      }
    else
      for (let i = 5, k = 0; i < n - 9; i += 11, k++) {
        const c = pal.flags[k % 5]
        for (let j = 0; j < 8; j++) {
          const w = 7 - j,
            b = at(i + 3) + 1 + j,
            a = x + i + (j >> 1) + (k % 3 === 0 && j > 4 ? 1 : 0)
          s.box(a, b, Math.max(1, w), 1, c)
          if (w > 2 && lit) s.box(a + w - 2, b, 2, 1, pal.rope + '55')
          else if (w > 2) s.box(a + w - 2, b, 2, 1, '#5b7f8a44')
        }
        s.box(x + i, at(i + 3) + 1, 7, 1, '#ffffff50')
      }
  }

  // Fila di fondo: chiome spente fra le case, con vuoti da cui si vedono colline e cielo.
  for (const [x, top, r, k] of [
    [18, 78, 24, 2],
    [150, 62, 31, 2],
    [298, 84, 23, 2],
    [392, 76, 26, 2],
    [500, 70, 30, 2],
    [584, 82, 25, 2],
    [676, 88, 22, 2],
  ])
    tree(x, top, r, k)
  chimney(108, 74, 30)
  smoke(112, 66, 1)
  house(38, 72, 46, 114, 44, pal.red, pal.door)
  tree(168, 46, 38, 0)
  chimney(214, 70, 24)
  smoke(218, 62, 0.8)
  cottage(204, 78, 88, 119, pal.blue)
  conservatory(338, 32, 24)
  chimney(478, 82, 24)
  smoke(482, 74, 1.1)
  house(402, 78, 44, 117, 48, pal.blue, pal.red)
  tree(536, 52, 35, 1)
  tree(716, 58, 34, 3)
  chimney(656, 80, 24)
  smoke(660, 72, 0.7)
  cottage(590, 86, 82, 123, pal.red)
  // Siepi e aiuole basse davanti ai muri, mai davanti alle porte.
  for (const [x, w, h, k] of [
    [2, 26, 17, 0],
    [128, 60, 19, 1],
    [186, 14, 13, 0],
    [292, 16, 20, 0],
    [366, 28, 18, 2],
    [494, 24, 15, 1],
    [518, 60, 20, 0],
    [676, 26, 17, 1],
    [704, 52, 21, 0],
    [86, 22, 11, 0],
    [450, 28, 11, 2],
  ]) {
    bush(x, w, h, k)
    if (h > 14)
      for (let i = 0; i < w / 7; i++) {
        const a = x + rnd(w),
          b = H - 5 - rnd(h - 6)
        s.box(a, b, 2, 2, pal.bloom[(x + i) % 3])
      }
  }
  // Pali e fili: uno di bandierine, uno di lanterne, a turno.
  const posts = [
    [30, 62],
    [192, 68],
    [306, 60],
    [396, 64],
    [574, 62],
    [690, 68],
  ]
  posts.forEach(([x, y], i) => {
    const [x2, y2] = i < 5 ? posts[i + 1] : [posts[0][0] + 768, posts[0][1]]
    garland(x, y + 2, x2, y2 + 2, (x2 - x) * 0.1, i % 2 === 0)
  })
  for (const [x, y] of posts) post(x, y)
  // Filo d'erba alla base, stessi verdi del prato della strada.
  for (let x = 0; x < 768; x++) {
    const h = 2 + Math.floor(hash(x >> 1, 21) * 2 + Math.max(0, Math.sin((x / 768) * TAU * 11)) * 2)
    s.box(x, H - h, 1, h, pal.grass[1])
    s.dot(x, H - h, pal.grass[hash(x, 8) > 0.5 ? 2 : 1])
  }
  return s.canvas()
}

// ---------------------------------------------------------------- strada

const ROAD = {
  day: {
    grass: ['#4c9560', '#66ab5a', '#86c05c', '#a9d267', '#cbe27c'],
    rock: [
      ['#a79f86', '#bdb294', '#d0c4a0', '#dccfa9', '#e9deb9'],
      ['#9ca18f', '#b0b29b', '#c3c3a7', '#d1cfb1', '#e1dfc1'],
      ['#ad9a80', '#c4ad8b', '#d6bf98', '#e0cba3', '#ecdab4'],
    ],
    joint: ['#93937d', '#a9a48a'],
    moss: ['#578a56', '#7bab58', '#a0c462'],
    leaf: ['#c98a4b', '#e3b257', '#b8c558'],
    bloom: ['#fff9dc', '#f7a98f', '#ffd964', '#b9a8e6'],
    heart: '#f0a046',
  },
  dusk: {
    grass: ['#4a4d6e', '#5b6463', '#7c7c58', '#ab9657', '#e0bb66'],
    rock: [
      ['#7a5f7d', '#906f82', '#a67f85', '#b98d85', '#d8a988'],
      ['#735f82', '#876f88', '#9b7f8a', '#ae8d8b', '#cba78f'],
      ['#825f79', '#99707d', '#b0807e', '#c48f7e', '#e2ac84'],
    ],
    joint: ['#624f74', '#745b7b'],
    moss: ['#4c5569', '#6d7059', '#98895a'],
    leaf: ['#b0565c', '#e58a55', '#c99b57'],
    bloom: ['#ffedc4', '#f58e80', '#ffc765', '#b08ac4'],
    heart: '#d9784f',
  },
  night: {
    grass: ['#143552', '#1a4659', '#24595f', '#357267', '#569076'],
    rock: [
      ['#2b4970', '#33547a', '#3c6084', '#476d8f', '#5f88a3'],
      ['#284a70', '#30567b', '#386386', '#437191', '#5a8ba5'],
      ['#304870', '#3a5379', '#455f82', '#516c8c', '#6b869f'],
    ],
    joint: ['#203c62', '#28466c'],
    moss: ['#1a4358', '#266060', '#3f7d6b'],
    leaf: ['#5d5470', '#7c7278', '#4d7a72'],
    bloom: ['#c9e2d6', '#8c86b4', '#b8c39a', '#7f8fd0'],
    heart: '#8f9a86',
  },
}

export function street(hour: Hour): HTMLCanvasElement {
  const W = 512,
    H = 120,
    s = new Strip(W, H),
    pal = ROAD[hour],
    rnd = dice(1523)
  const wave = (x: number, parts: number[][]) =>
    parts.reduce((v, [f, a, p]) => v + Math.sin((x / W) * TAU * f + p) * a, 0)
  const rim = (x: number) =>
    14 +
    Math.round(
      wave(x, [
        [3, 1.6, 0],
        [7, 1.3, 2],
        [17, 0.8, 1],
      ]),
    )
  const lip = (x: number) =>
    90 +
    Math.round(
      wave(x, [
        [2, 2, 1],
        [5, 1.8, 4],
        [13, 1, 0],
      ]),
    )

  // Selciato: file che si alzano verso chi guarda, pietre spostate e strette fra loro.
  const rows: {
    y: number
    h: number
    stones: { x: number; y: number; w: number; k: number; t: number }[]
  }[] = []
  for (let y = 9, r = 0; y < 104; r++) {
    const h = 3.6 + r * 0.45,
      n = Math.round(W / (h * 1.7 + 8)),
      stones = []
    for (let i = 0; i < n; i++)
      stones.push({
        x: ((i + (r & 1) * 0.5 + (rnd(100) - 50) / 170) * W) / n,
        y: y + h / 2 + ((rnd(100) - 50) / 100) * h * 0.3,
        w: (W / n) * (0.85 + rnd(40) / 100),
        k: [0, 0, 1, 0, 2][rnd(5)],
        t: rnd(100) / 100,
      })
    rows.push({ y: y + h / 2, h, stones })
    y += h
  }
  const id = new Int32Array(W * H),
    gap = new Float32Array(W * H)
  const list = rows.flatMap((r) => r.stones)
  let from = 0
  const start = rows.map((r) => (from += r.stones.length) - r.stones.length)
  for (let y = 0; y < H; y++) {
    let r = 0
    while (r < rows.length - 1 && y > rows[r].y + rows[r].h / 2) r++
    for (let x = 0; x < W; x++) {
      let a = 9,
        b = 9,
        best = 0
      for (let q = Math.max(0, r - 1); q <= Math.min(rows.length - 1, r + 1); q++) {
        const { h, stones } = rows[q],
          n = stones.length,
          c = Math.floor((x / W) * n)
        for (let i = c - 2; i <= c + 2; i++) {
          const m = (i + n) % n,
            p = stones[m]
          let dx = Math.abs(x - p.x) % W
          if (dx > W / 2) dx = W - dx
          // Distanza fra tondo e quadro: pietre spigolose ma consumate.
          const u = dx / p.w,
            v = Math.abs(y - p.y) / h,
            d = Math.hypot(u, v)
          if (d < a) {
            b = a
            a = d
            best = start[q] + m
          } else if (d < b) b = d
        }
      }
      id[y * W + x] = best
      gap[y * W + x] = (b - a) * rows[r].h
    }
  }
  const joint = (x: number, y: number) => y < 0 || y >= H || gap[y * W + ((x + W) % W)] < (y < 40 ? 0.8 : 1)
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = list[id[y * W + x]],
        ramp = pal.rock[p.k]
      const edge = Math.min(y - rim(x), lip(x) - y),
        worn = Math.sin((x / W) * TAU * 3 + y / 14) + Math.sin((x / W) * TAU * 5 - y / 9)
      if (joint(x, y)) {
        const mossy = edge < 12 && hash(id[y * W + x], 2) > edge / 13
        s.dot(
          x,
          y,
          mossy
            ? pal.moss[hash(x >> 1, y) > 0.7 ? 1 : 0]
            : worn > 1.05
              ? pal.rock[0][1]
              : pal.joint[worn > 0.1 ? 1 : 0],
        )
        continue
      }
      let t = p.t > 0.86 ? 3 : p.t < 0.12 ? 1 : 2
      const lit = joint(x, y - 1) || joint(x - 1, y - 1),
        dark = joint(x, y + 1) || joint(x + 1, y)
      if (lit && worn < 0.5 && p.t > 0.3) t++
      else if (dark && p.t < 0.3) t--
      s.dot(x, y, ramp[Math.max(0, Math.min(4, t))])
    }
  // Scheggiature su poche pietre, sempre una o due per pietra.
  for (let i = 0; i < 46; i++) {
    const p = list[rnd(list.length)],
      x = Math.round(p.x) + rnd(5) - 2,
      y = Math.round(p.y) + rnd(3) - 1
    s.box(x, y, 2 + rnd(3), 1, pal.rock[p.k][1])
    s.box(x + 1, y + 1, 1 + rnd(2), 1, pal.rock[p.k][3])
  }

  // Prato in alto e bordo in basso, con ombra corta dove l'erba sporge sulle pietre.
  const cool = pal.joint[0] + '80'
  for (let x = 0; x < W; x++) {
    const a = rim(x) + Math.floor(hash(x >> 1, 4) * 3),
      b = lip(x) - Math.floor(hash(x >> 1, 6) * 4)
    for (let y = 0; y < a; y++) {
      const v =
        y / a +
        wave(x, [
          [4, 0.16, y / 5],
          [9, 0.1, 1],
        ]) +
        (grain(x, y) - 0.5) * 0.2
      s.dot(x, y, pal.grass[y === a - 1 ? 0 : y === a - 2 ? 1 : v < 0.42 ? 2 : v < 0.86 ? 3 : 2])
    }
    s.box(x, a, 1, 2, cool)
    s.box(x, b - 1, 1, 1, cool)
    for (let y = b; y < H; y++) {
      const v =
        (y - b) / 26 +
        wave(x, [
          [3, 0.14, y / 7],
          [8, 0.08, 2],
        ]) +
        (grain(x, y) - 0.5) * 0.2
      s.dot(x, y, pal.grass[y === b ? 4 : y < b + 3 ? 3 : v < 0.5 ? 2 : v < 0.9 ? 1 : 0])
    }
  }
  const tuft = (x: number, y: number, h: number, dark = 0) => {
    for (const [dx, k, lean] of [
      [-3, 0.55, -1],
      [-1, 0.9, -0.5],
      [1, 1, 0.3],
      [3, 0.65, 1],
      [0, 0.6, 0],
    ]) {
      const tall = Math.round(h * k)
      for (let j = 0; j < tall; j++)
        s.dot(
          x + dx + ((lean * j * j) / h) * 0.8,
          y - j,
          pal.grass[Math.min(4, (j < tall * 0.35 ? 1 : j < tall * 0.75 ? 3 : 4) - dark)],
        )
    }
  }
  const flower = (x: number, y: number, k: number) => {
    s.box(x, y - 3, 1, 4, pal.grass[0])
    s.box(x - 1, y - 5, 3, 1, pal.bloom[k])
    s.box(x, y - 6, 1, 3, pal.bloom[k])
    s.dot(x, y - 5, pal.heart)
  }
  // Ciuffi e fiori a famiglie: gruppi fitti, poi erba libera.
  for (const [x, k] of [
    [24, 0],
    [96, 2],
    [148, 1],
    [232, 0],
    [300, 3],
    [352, 2],
    [430, 0],
    [486, 1],
  ]) {
    for (let i = 0; i < 5; i++) tuft(x + rnd(34) - 17, 8 + rnd(6), 4 + rnd(3))
    for (let i = 0; i < 5; i++) flower(x + rnd(26) - 13, 7 + rnd(7), k)
  }
  for (let i = 0; i < 26; i++) tuft(rnd(W), rim(0) + rnd(4), 4 + rnd(3), 1)
  for (const [x, k] of [
    [10, 2],
    [70, 0],
    [128, 3],
    [205, 1],
    [262, 0],
    [338, 2],
    [396, 0],
    [462, 3],
  ]) {
    for (let i = 0; i < 7; i++) {
      const a = x + rnd(44) - 22
      tuft(a, lip(a) + 1 + rnd(16), 6 + rnd(4))
    }
    for (let i = 0; i < 5; i++) {
      const a = x + rnd(34) - 17
      flower(a, lip(a) + 5 + rnd(13), k)
    }
  }
  // Muschio a cuscinetti in qualche fessura e foglie cadute a manciate.
  for (const [x, y] of [
    [58, 24],
    [176, 80],
    [284, 26],
    [312, 82],
    [420, 78],
    [500, 28],
    [118, 30],
  ]) {
    for (let i = 0; i < 16; i++) {
      const a = x + rnd(14) + rnd(14) - 14,
        b = y + rnd(7) - 3
      if (!joint(a, b) && !joint(a, b + 1) && !joint(a + 1, b)) continue
      s.box(a - 1, b, 4, 2, pal.moss[1])
      s.box(a, b - 1, 2, 1, pal.moss[2])
      s.box(a - 1, b + 2, 3, 1, pal.moss[0])
    }
  }
  for (const [x, y] of [
    [88, 40],
    [214, 62],
    [246, 34],
    [372, 48],
    [462, 66],
    [148, 74],
    [20, 60],
  ]) {
    for (let i = 0; i < 4; i++) {
      const a = x + rnd(30) - 15,
        b = y + rnd(14) - 7,
        c = pal.leaf[rnd(3)]
      s.box(a, b + 1, 3, 1, pal.joint[0] + '88')
      s.box(a, b, 3, 1, c)
      s.dot(a + 1 + rnd(2), b - 1, c)
    }
  }
  return s.canvas()
}

// ---------------------------------------------------------------- primo piano

const NEAR = {
  day: {
    ink: ['#123c4c', '#1a5355', '#266c57'],
    rim: ['#4d9a56', '#a5d45e'],
    wood: ['#2d3444', '#46424a', '#a98558'],
    bloom: [
      ['#b9574f', '#f28c6b', '#ffd08d'],
      ['#8c86b8', '#d7cdf0', '#fff8e4'],
    ],
  },
  dusk: {
    ink: ['#231f46', '#312853', '#45325c'],
    rim: ['#8f5463', '#f7a964'],
    wood: ['#251d42', '#3d294d', '#d98458'],
    bloom: [
      ['#7b3457', '#cf5d5f', '#ffb06c'],
      ['#634577', '#b36f8f', '#ffcf9a'],
    ],
  },
  night: {
    ink: ['#081429', '#0c1d38', '#122b48'],
    rim: ['#24526a', '#5f9c9a'],
    wood: ['#0b142b', '#142340', '#547f92'],
    bloom: [
      ['#322a51', '#5b4a78', '#9a86ab'],
      ['#2c4672', '#5f86ad', '#c3dfdf'],
    ],
  },
}

export function foreground(hour: Hour): HTMLCanvasElement {
  const W = 640,
    H = 48,
    s = new Strip(W, H),
    pal = NEAR[hour],
    rnd = dice(3301)
  // Alto ai bordi della tessera, basso al centro: lì passa lo sguardo.
  const tall = (x: number) => 0.24 + 0.76 * Math.abs(Math.cos((x / W) * Math.PI)) ** 2.4
  const blade = (x: number, h: number, lean: number, w: number, k: number) => {
    for (let j = 0; j < h; j++) {
      const t = j / h,
        a = Math.round(x + lean * t * t),
        b = H - 1 - j + Math.round(Math.abs(lean) * t ** 4 * 0.35)
      const wide = Math.max(1, Math.round(w * (1 - t * t)))
      s.box(a, b, wide, 1, pal.ink[k])
      if (k && t > 0.3) s.dot(a, b, k > 1 && t > 0.6 ? pal.rim[1] : pal.rim[0])
    }
  }
  const fern = (x: number, h: number, lean: number, k: number) => {
    for (let j = 0; j < h; j++) {
      const t = j / h,
        a = x + lean * t ** 1.5,
        b = H - 1 - j + Math.abs(lean) * t ** 3 * 0.75
      s.box(a, b, 1, 1, pal.ink[0])
      if (j % 3 || t < 0.12) continue
      const reach = Math.round(h * 0.2 * Math.sin((0.2 + t * 0.8) * Math.PI) + 1)
      for (const side of [-1, 1])
        for (let i = 1; i <= reach; i++) {
          const y = b - i * 0.45 + (i / reach) ** 2 * 3
          s.box(a + side * i, y, 1, i < reach * 0.7 ? 2 : 1, pal.ink[k])
          if (k && side < 0 && i > reach * 0.4) s.dot(a + side * i, y, pal.rim[t > 0.7 ? 1 : 0])
        }
    }
  }
  const flower = (x: number, h: number, lean: number, k: number) => {
    const y = H - h,
      a = x + lean,
      c = pal.bloom[k]
    for (let j = 0; j < h; j++) s.dot(x + lean * (j / h) ** 2, H - 1 - j, pal.ink[1])
    for (const [dx, dy] of [
      [-3, 0],
      [3, 0],
      [0, -3],
      [0, 2],
      [-2, -2],
      [2, -2],
    ])
      s.box(a + dx - 1, y + dy - 1, 3, 2, dx + dy > 0 ? c[0] : c[1])
    s.box(a - 3, y - 3, 3, 1, c[2])
    s.box(a - 4, y - 1, 1, 2, c[2])
    s.box(a - 1, y - 1, 3, 2, pal.rim[1])
  }
  const spike = (x: number, h: number, lean: number) => {
    for (let j = 0; j < h; j++) {
      const t = j / h,
        a = x + lean * t * t
      s.dot(a, H - 1 - j, pal.ink[1])
      if (t > 0.5 && j % 2) {
        const w = t > 0.88 ? 1 : 2
        s.box(a - w, H - 1 - j, w * 2 + 1, 1, pal.bloom[1][0])
        s.box(a - w, H - 1 - j, w, 1, pal.bloom[1][j % 4 === 1 ? 2 : 1])
      }
    }
  }
  // Staccionata consumata, solo ai lati alti.
  const fence = (x: number, n: number) => {
    for (const y of [22, 34])
      for (let i = -5; i < n * 17 - 4; i++) {
        const b = y + Math.round(Math.sin(i / 23) * 1.4)
        s.box(x + i, b, 1, 4, pal.wood[i % 19 < 3 ? 0 : 1])
        s.box(x + i, b, 1, 1, pal.wood[2])
        s.dot(x + i, b + 3, pal.wood[0])
      }
    for (let i = 0; i < n; i++) {
      const top = 13 + [0, 3, 1, 4][i % 4],
        a = x + i * 17
      for (let j = 0; top + j < H; j++) {
        const cut = j < 3 ? 2 - j : 0
        s.box(a + cut, top + j, 7 - cut * 2, 1, pal.wood[1])
        s.box(a + 5 - cut, top + j, 2, 1, pal.wood[0])
        s.dot(a + cut, top + j, pal.wood[2])
      }
      s.box(a + 3, top + 6, 1, 7, pal.wood[0])
      s.box(a + 2, 24, 1, 1, pal.wood[2])
      s.box(a + 2, 36, 1, 1, pal.wood[2])
    }
  }
  fence(562, 3)
  fence(66, 2)
  for (let i = 0; i < 44; i++) {
    const x = rnd(W)
    blade(x, 6 + tall(x) * (14 + rnd(12)), rnd(13) - 6, 3, 0)
  }
  for (const [x, h, k] of [
    [4, 40, 1],
    [36, 31, 0],
    [118, 25, 1],
    [534, 28, 0],
    [612, 34, 1],
    [178, 15, 0],
    [470, 16, 1],
  ])
    for (const [lean, v] of [
      [-0.95, 0.62],
      [0.9, 0.58],
      [-0.62, 0.84],
      [0.6, 0.8],
      [-0.22, 1],
      [0.3, 0.94],
    ])
      fern(x + lean * 3, h * v, lean * h, k)
  for (const x of [20, 28, 104, 146, 206, 262, 318, 384, 438, 500, 552, 588, 636]) {
    const n = 4 + rnd(3)
    for (let i = 0; i < n; i++)
      blade(x + rnd(16) - 8, 7 + tall(x) * (16 + rnd(20)), rnd(21) - 10, 4, 1 + (i & 1))
  }
  for (const [x, h, l, k] of [
    [52, 30, 3, 0],
    [60, 23, 4, 0],
    [132, 20, -3, 1],
    [140, 15, 2, 1],
    [516, 22, -3, 0],
    [526, 16, 3, 0],
    [600, 36, -4, 1],
    [246, 10, 1, 0],
    [402, 10, 2, 1],
  ])
    flower(x, h, l, k)
  for (const [x, h, l] of [
    [14, 45, 5],
    [22, 38, 7],
    [628, 43, -5],
    [96, 33, 3],
    [490, 24, -3],
    [543, 34, 3],
    [550, 28, 4],
  ])
    spike(x, h, l)
  // Zolla scura in fondo, per ancorare tutto al bordo dello schermo.
  for (let x = 0; x < W; x++) {
    const h = 2 + Math.round(tall(x) * 4 + hash(x >> 1, 2) * 3 + Math.sin((x / W) * TAU * 9))
    s.box(x, H - h, 1, h, pal.ink[0])
  }
  return s.canvas()
}
