import type { Hour } from './market-scenery.ts'
import { paint } from './icons.ts'

// Oggetti della piazza del mercato: tutto a risoluzione nativa, un pixel di canvas per pixel d'arte.
type Ramp = readonly string[]
type Dice = (n: number) => number
type Box = { x: number; y: number; w: number; h: number }

const ink = '#182537'
const wood: Ramp = ['#54383b', '#7a4e41', '#a16846', '#d7ad69', '#ebc882']
const dark: Ramp = ['#352c3a', '#4a3540', '#694541', '#8c5b45', '#b07d50']
const stone: Ramp = ['#354658', '#567282', '#8ba69d', '#c9d6ac', '#e6ecc6']
const cream: Ramp = ['#8f8390', '#bfa99a', '#e3cfa9', '#f8ebc6', '#fffbe4']
const mint: Ramp = ['#1f6a78', '#2f9a8f', '#50c9a0', '#76edbd', '#c0fbd0']
const brass: Ramp = ['#7d4a3c', '#b67640', '#e6ab4c', '#ffe471', '#fffbd0']
const iron: Ramp = ['#1f3145', '#2f475b', '#466373', '#6b8a90', '#a2bcae']
const straw: Ramp = ['#7f5340', '#b5813f', '#dfb353', '#f6d878', '#fff3b0']
const clay: Ramp = ['#693d38', '#8f4037', '#c9633c', '#f09450', '#ffc47e']
const greens: readonly Ramp[] = [
  ['#12445a', '#1b6751', '#32945e', '#71c467', '#b9d951'],
  ['#1c5150', '#387443', '#569a45', '#8fc24b', '#d3e566'],
  ['#143f55', '#155652', '#277d5f', '#46aa69', '#8ed67c'],
]
const blooms: readonly Ramp[] = [
  ['#8f4037', '#ec6351', '#ffac96'],
  ['#7954d9', '#b486ff', '#e6d0ff'],
  ['#c9633c', '#ffc34e', '#fff3a0'],
  ['#3760a9', '#5890ee', '#a9dcff'],
  ['#b0487c', '#f283a8', '#ffd0dc'],
  ['#bfa99a', '#fff7dc', '#ffffff'],
]

function dice(seed: number) {
  let s = ((Math.abs(Math.floor(seed)) * 48271 + 269) % 2147483646) + 1
  for (let i = 0; i < 3; i++) s = (s * 16807) % 2147483647
  return (n: number) => {
    s = (s * 16807) % 2147483647
    return Math.floor((s * n) / 2147483647)
  }
}

// Sceglie la tinta della rampa per una luce tra 0 e 1: bande piatte, con retino solo sul confine.
function tone(ramp: Ramp, light: number, x: number, y: number) {
  const f = Math.max(0, Math.min(0.999, light)) * ramp.length
  const i = Math.floor(f)
  const up = f - i > 0.85 && (x + y) % 2 === 0
  return ramp[Math.min(ramp.length - 1, up ? i + 1 : i)]
}

// Da un colore qualunque a cinque tinte: ombre verso il blu, luci verso il giallo, saturazione contenuta.
function rampOf(color: number): Ramp {
  const r = ((color >> 16) & 255) / 255,
    g = ((color >> 8) & 255) / 255,
    b = (color & 255) / 255
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    d = hi - lo
  const l = (hi + lo) / 2
  let h = 0
  if (d) h = hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  const s = Math.min(0.66, d ? d / (1 - Math.abs(2 * l - 1)) : 0)
  const mid = Math.max(0.4, Math.min(0.56, l))
  const toward = (to: number, by: number) => {
    const gap = ((to - h + 540) % 360) - 180
    return h + Math.sign(gap) * Math.min(Math.abs(gap), by)
  }
  return [
    hsl(toward(240, 26), s * 0.8, mid * 0.5),
    hsl(toward(240, 13), s * 0.92, mid * 0.74),
    hsl(h, s, mid),
    hsl(toward(55, 9), s * 1.08, mid + (1 - mid) * 0.26),
    hsl(toward(55, 18), s * 1.1, mid + (1 - mid) * 0.52),
  ]
}
function hsl(h: number, s: number, l: number) {
  const a = Math.min(1, s) * Math.min(l, 1 - l)
  const ch = (n: number) => {
    const k = (n + h / 30 + 24) % 12
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return Math.round(v * 255)
      .toString(16)
      .padStart(2, '0')
  }
  return '#' + ch(0) + ch(8) + ch(4)
}

function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext('2d')!
  g.imageSmoothingEnabled = false
  const tile = (x: number, y: number, w: number, h: number, color: string) => {
    g.fillStyle = color
    g.fillRect(Math.floor(x), Math.floor(y), w, h)
  }
  const dot = (x: number, y: number, color: string) => tile(x, y, 1, 1, color)
  function line(x: number, y: number, u: number, v: number, color: string, w = 1) {
    const n = Math.max(1, Math.abs(u - x), Math.abs(v - y))
    for (let i = 0; i <= n; i++)
      tile(Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), w, w, color)
  }
  function oval(x: number, y: number, w: number, h: number, color: string) {
    for (let dy = -h; dy <= h; dy++) {
      const dx = Math.round(w * Math.sqrt(1 - (dy * dy) / ((h + 0.3) * (h + 0.3))))
      tile(x - dx, y + dy, dx * 2 + 1, 1, color)
    }
  }
  // Solido tondo: la luce arriva da in alto a sinistra.
  function ball(x: number, y: number, w: number, h: number, ramp: Ramp, lift = 0) {
    for (let dy = -h; dy <= h; dy++)
      for (let dx = -w; dx <= w; dx++) {
        const u = dx / (w + 0.35),
          v = dy / (h + 0.35)
        if (u * u + v * v > 1) continue
        dot(x + dx, y + dy, tone(ramp, 0.56 - u * 0.3 - v * 0.42 + lift, x + dx, y + dy))
      }
  }
  // Cilindro visto di fronte, eventualmente panciuto.
  function tube(x: number, y: number, w: number, h: number, ramp: Ramp, belly = 0) {
    for (let j = 0; j < h; j++) {
      const grow = Math.round(belly * Math.sin((Math.PI * (j + 0.5)) / h))
      for (let i = -grow; i < w + grow; i++) {
        const u = (i + grow + 0.5) / (w + 2 * grow)
        dot(x + i, y + j, tone(ramp, u < 0.12 ? 0.62 : u < 0.4 ? 0.86 : 0.95 - u * 0.9, x + i, y + j))
      }
    }
  }
  // Asse di legno: bordo in luce, venature lunghe, un nodo ogni tanto.
  function plank({ x, y, w, h }: Box, ramp: Ramp, rnd: Dice, base = 2) {
    tile(x, y, w, h, ramp[base])
    const wide = w > h
    const span = wide ? w : h,
      thick = wide ? h : w
    const at = (along: number, across: number, n: number, color: string) =>
      wide ? tile(x + along, y + across, n, 1, color) : tile(x + across, y + along, 1, n, color)
    at(0, 0, span, ramp[base + 1])
    at(0, thick - 1, span, ramp[base - 1])
    if (thick < 4) return
    for (let i = 0; i < Math.ceil((span * thick) / 90); i++) {
      const n = Math.min(span - 2, 4 + rnd(9)),
        a = 1 + rnd(Math.max(1, span - n - 1)),
        b = 1 + rnd(thick - 2)
      at(a, b, n, ramp[base - 1])
      if (b + 1 < thick - 1) at(a + 2, b + 1, Math.max(1, n - 5), ramp[base + 1])
    }
    if (thick > 5 && span > 14 && rnd(3) === 0) {
      const a = 4 + rnd(span - 8),
        b = 2 + rnd(thick - 4)
      at(a, b, 3, ramp[base - 1])
      at(a + 1, b, 1, ramp[0])
    }
  }
  const nail = (x: number, y: number) => {
    dot(x, y, '#d9d3b0')
    dot(x + 1, y, ink)
    dot(x, y + 1, '#4a3540')
  }
  function leaf(x: number, y: number, side: number, ramp: Ramp, k = 1) {
    tile(side < 0 ? x - 2 : x, y, 3, 1, ramp[k + 1])
    dot(x + side, y - 1, ramp[k + 2])
    dot(x + side, y + 1, ramp[k])
  }
  function bloom(x: number, y: number, kind: number) {
    const [a, b, c] = blooms[kind % blooms.length]
    tile(x - 1, y - 1, 3, 3, b)
    dot(x + 1, y + 1, a)
    dot(x, y + 1, a)
    dot(x - 1, y - 1, c)
    dot(x, y, kind % blooms.length === 2 ? '#c9633c' : '#ffe471')
  }
  // Cespuglio a ciuffi: tre strati di foglie, sempre piu chiari verso la luce.
  function bush(x: number, y: number, w: number, h: number, ramp: Ramp, rnd: Dice) {
    ball(x, y, w, h, [ramp[0], ramp[1], ramp[1], ramp[2]])
    for (let k = 0; k < 3; k++)
      for (let i = 0; i < (w * h) / (4 + k * 2); i++) {
        const a = rnd(628) / 100,
          r = Math.sqrt(rnd(100) / 100)
        const u = Math.cos(a) * r * (w - k),
          v = Math.sin(a) * r * (h - k)
        leaf(Math.round(x + u - k), Math.round(y + v - k), u < 0 ? -1 : 1, ramp, k > 1 ? 2 : k)
      }
  }
  function fern(x: number, y: number, r: number, ramp: Ramp, rnd: Dice) {
    const n = r > 11 ? 9 : 7
    for (let i = 0; i < n; i++) {
      const d = (i % 2 ? 1 : -1) * (0.15 + 0.85 * (1 - i / n)),
        h = r * (0.55 + i * 0.07) + rnd(2)
      for (let j = 0; j < h; j++) {
        const t = j / h,
          fx = Math.round(x + d * (j + j * t * 0.5)),
          fy = Math.round(y - j + (1 - i / n) * j * t * 0.7)
        const w = r > 9 && t > 0.25 && t < 0.75 ? 1 : 0
        tile(fx - w, fy, 1 + w * 2, 1, ramp[i < 3 ? 1 : 2])
        dot(fx - w, fy, ramp[t > 0.6 ? 4 : i < 3 ? 2 : 3])
      }
    }
  }
  // Contorno scuro di un pixel attorno a tutto cio che e gia disegnato.
  function outline(color = ink) {
    const { data } = g.getImageData(0, 0, width, height)
    const solid = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 200
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++)
        if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)))
          dot(x, y, color)
  }
  const stamp = (img: HTMLCanvasElement, x: number, y: number) => g.drawImage(img, x, y)
  return {
    canvas,
    g,
    tile,
    dot,
    line,
    oval,
    ball,
    tube,
    plank,
    nail,
    leaf,
    bloom,
    bush,
    fern,
    outline,
    stamp,
  }
}
type Sheet = ReturnType<typeof sheet>

// Luce dell'ora: tinta fredda sull'oggetto, che torna calda a gradini vicino alla lanterna.
function mood(s: Sheet, hour: Hour, lamp?: { x: number; y: number; r: number }) {
  if (hour === 'day') return
  const cold = hour === 'dusk' ? [0.93, 0.8, 0.86] : [0.5, 0.58, 0.82]
  const warm = hour === 'dusk' ? [1.08, 0.94, 0.8] : [1.05, 0.88, 0.68]
  const { width, height } = s.canvas
  const img = s.g.getImageData(0, 0, width, height)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!img.data[i + 3]) continue
      let near = 0
      if (lamp) {
        near = Math.max(0, 1 - Math.hypot(x - lamp.x, (y - lamp.y) * 0.9) / lamp.r) * 5
        near = Math.min(4, Math.floor(near) + (near % 1 > 0.7 && (x + y) % 2 === 0 ? 1 : 0)) / 4
      }
      for (let k = 0; k < 3; k++)
        img.data[i + k] = Math.min(255, img.data[i + k] * (cold[k] + (warm[k] - cold[k]) * near))
    }
  s.g.putImageData(img, 0, 0)
}

export const lanternAt = { x: 100, y: 56 }

function lantern(s: Sheet, x: number, y: number, hour: Hour) {
  const lit = hour !== 'day'
  s.line(x, y - 12, x, y - 7, ink)
  s.tile(x - 1, y - 9, 3, 1, brass[2])
  s.tile(x - 2, y - 8, 5, 1, brass[1])
  s.tile(x - 3, y - 7, 7, 1, brass[2])
  s.tile(x - 5, y - 6, 11, 2, brass[1])
  s.tile(x - 5, y - 6, 6, 1, brass[3])
  s.tile(x - 4, y - 4, 9, 8, ink)
  s.tile(x - 3, y - 4, 7, 8, lit ? '#ffb347' : '#4e7480')
  s.tile(x - 2, y - 3, 5, 6, lit ? '#ffe471' : '#7fa9a5')
  if (lit) {
    s.tile(x - 1, y - 2, 3, 4, '#fffbd0')
    s.tile(x, y - 3, 1, 6, '#ffffff')
  } else {
    s.tile(x - 2, y - 3, 1, 4, '#d9f1df')
    s.tile(x - 1, y + 1, 3, 2, '#fff7dc')
    s.dot(x, y, ink)
  }
  s.tile(x - 3, y - 4, 1, 8, brass[1])
  s.tile(x + 3, y - 4, 1, 8, brass[0])
  s.tile(x - 4, y + 4, 9, 2, brass[1])
  s.tile(x - 3, y + 4, 5, 1, brass[3])
  s.tile(x - 3, y + 6, 7, 1, ink)
}

// --- Bancarelle ------------------------------------------------------------------------------------------

function awning(s: Sheet, ramp: Ramp, edge: number) {
  const { dot, tile } = s
  const top = 8,
    fold = 34,
    stripes = 9
  for (let y = top; y <= 44; y++) {
    const t = Math.min(1, (y - top) / (fold - top))
    const left = Math.round(10 - 8 * Math.pow(t, 0.75)),
      right = 115 - left
    for (let x = left; x <= right; x++) {
      const at = ((x - left) / (right - left + 1)) * stripes
      const i = Math.floor(at),
        f = at - i
      const pal = i % 2 ? cream : ramp
      if (y > fold) {
        // Festone: ogni striscia finisce con la sua sagoma.
        const u = Math.abs(f - 0.5) * 2
        const deep =
          edge === 0
            ? 4 + 5.4 * Math.sqrt(1 - u * u)
            : edge === 1
              ? 3.6 + 6 * (1 - u)
              : edge === 2
                ? u > 0.86
                  ? 5
                  : 8.6
                : 5.2 + 3.4 * (i % 2 ? 1 - u * u * 0.4 : 0.1)
        const j = y - fold
        if (j > deep) continue
        const last = j + 1 > deep
        dot(x, y, j === 1 ? pal[1] : last ? pal[1] : tone(pal, 0.74 - f * 0.34, x, y))
        if (j === 2 && f < 0.55) dot(x, y, pal[4])
        continue
      }
      // Pieghe morbide: ogni striscia e un'onda, piu chiara a sinistra e nella parte alta del telo.
      const wave = 0.13 * Math.cos((f - 0.28) * Math.PI * 2)
      const sag =
        0.17 * Math.exp(-(((t - 0.24) / 0.24) ** 2)) - 0.13 * t ** 3 + 0.02 * Math.sin(f * 9 + i * 2)
      const side = 0.05 - (0.12 * (x - left)) / (right - left)
      dot(x, y, tone(pal, 0.52 + wave + sag + side, x, y))
    }
  }
  // Grinze corte dove il telo tira sui pali.
  for (const [x, y, n] of [
    [13, 27, 5],
    [17, 30, 6],
    [97, 28, 6],
    [92, 31, 5],
    [40, 30, 4],
    [66, 31, 5],
  ])
    for (let i = 0; i < n; i++) dot(x + i, y - (x < 58 ? i >> 1 : -(i >> 1)), 'rgba(58,40,76,0.28)')
  tile(3, 34, 110, 1, 'rgba(255,251,228,0.35)')
}

function structure(s: Sheet, rnd: Dice) {
  const { tile, dot, plank } = s
  // Interno in penombra: assi verticali appena distinte, piu scure in alto e al centro.
  tile(8, 34, 100, 64, '#1d2a3d')
  for (let x = 9; x < 107; x += 11) {
    tile(x, 44, 1, 48, '#172234')
    tile(x + 1, 52, 1, 40, '#243448')
  }
  for (let y = 44; y < 54; y++)
    for (let x = 8; x < 108; x++) if (y < 49 || (x + y) % 2 === 0) dot(x, y, '#141d2e')
  // Mensola con i vasetti ai lati della teca.
  tile(10, 75, 96, 2, '#3b3340')
  tile(10, 75, 96, 1, '#52423f')
  tile(10, 77, 96, 1, '#141d2e')
  const shelf = [12, 19, 25, 89, 95, 102]
  shelf.forEach((x, i) => {
    const h = 6 + rnd(4),
      pal = [greens[2], clay, iron, dark, brass][rnd(5)]
    const w = i === 2 ? 4 : 5
    tile(x, 75 - h, w, h, pal[1])
    tile(x, 75 - h, 1, h, pal[2])
    dot(x + 1, 76 - h, pal[3])
    tile(x + 1, 74 - h, w - 2, 1, '#6d5548')
    if (i % 2) tile(x + 1, 72, w - 2, 1, '#8f8390')
  })
  // Pali con fascette.
  for (const x of [4, 107]) {
    s.tube(x, 35, 5, 97, dark)
    for (let y = 48; y < 130; y += 9 + rnd(6)) {
      tile(x + 2, y, 1, 4, dark[1])
      dot(x + 1, y + 5, dark[1])
    }
    tile(x, 42, 5, 6, '#352c3a')
    tile(x, 84, 5, 2, iron[1])
    dot(x + 1, 84, iron[4])
  }
  // Banco: piano visto un poco dall'alto, bordo spesso, fronte di assi.
  for (let i = 0; i < 7; i++) {
    const x = 7 + i * 15,
      w = i === 6 ? 12 : 15
    plank({ x, y: 101, w, h: 30 }, wood, rnd, i % 3 === 1 ? 1 : 2)
    tile(x + w - 1, 101, 1, 30, wood[0])
    s.nail(x + 6, 127)
  }
  tile(7, 101, 102, 3, '#54383b')
  for (let x = 7; x < 109; x += 2) dot(x, 104, '#54383b')
  plank({ x: 6, y: 129, w: 104, h: 4 }, dark, rnd)
  for (const x of [3, 106]) {
    s.tube(x, 130, 7, 5, iron)
    tile(x, 130, 4, 1, iron[4])
  }
  tile(2, 89, 112, 7, wood[3])
  tile(2, 89, 112, 1, wood[2])
  for (let i = 0; i < 16; i++) {
    const x = 4 + rnd(98),
      n = 4 + rnd(10)
    tile(x, 90 + rnd(5), n, 1, i % 3 ? '#c4965a' : wood[4])
  }
  tile(2, 95, 112, 1, wood[4])
  plank({ x: 1, y: 96, w: 114, h: 5 }, wood, rnd)
  tile(1, 100, 114, 1, wood[0])
  for (const x of [8, 106]) s.nail(x, 98)
}

function beam(s: Sheet, ramp: Ramp) {
  s.tube(9, 4, 98, 4, dark)
  for (let x = 9; x < 107; x++) {
    s.dot(x, 4, dark[3])
    s.dot(x, 5, x % 13 < 8 ? dark[4] : dark[3])
    s.dot(x, 6, dark[2])
    s.dot(x, 7, dark[1])
  }
  for (const x of [8, 107]) {
    s.ball(x, 5, 3, 3, brass)
    s.dot(x - 1, 3, brass[4])
  }
  for (const x of [32, 58, 83]) {
    s.tile(x, 3, 3, 6, ramp[1])
    s.tile(x, 3, 1, 6, ramp[3])
  }
}

type Hang = (x: number, y: number, i: number) => void
// Ghirlanda appesa tra due punti, con foglie, fiori o bandierine.
function swag(s: Sheet, x: number, u: number, y: number, drop: number, each: Hang) {
  const points: [number, number][] = []
  for (let i = x; i <= u; i++) {
    const t = (i - x) / (u - x)
    const v = Math.round(y + drop * 4 * t * (1 - t))
    s.dot(i, v, '#54383b')
    points.push([i, v])
  }
  points.forEach(([a, b], i) => each(a, b, i))
}

function flowerpot(s: Sheet, x: number, y: number, ramp: Ramp, rnd: Dice, kind: number, tall = 7) {
  for (let j = 0; j < 7; j++) {
    const w = 5 - Math.floor(j / 3)
    for (let i = -w; i <= w; i++)
      s.dot(x + i, y - 7 + j, tone(ramp, 0.62 - i * 0.075 - j * 0.02, x + i, y + j))
  }
  s.tile(x - 6, y - 9, 13, 2, ramp[2])
  s.tile(x - 6, y - 9, 8, 1, ramp[4])
  s.tile(x - 5, y - 7, 11, 1, ramp[0])
  if (kind < 0) s.fern(x, y - 9, tall + 3, greens[rnd(3)], rnd)
  else {
    s.bush(x, y - 9 - (tall >> 1), 6, tall >> 1, greens[rnd(3)], rnd)
    for (const [a, b] of [
      [-4, -1],
      [1, -4],
      [4, 0],
      [-1, 1],
    ])
      s.bloom(x + a, y - 9 - (tall >> 1) + b, kind)
  }
}

function sack(s: Sheet, x: number, y: number, fill: Ramp) {
  const cloth: Ramp = ['#6b4c4a', '#96705a', '#bf9a6d', '#dfc28d', '#f5e2b4']
  s.ball(x, y - 6, 8, 6, cloth)
  s.tile(x - 7, y - 3, 15, 3, cloth[1])
  s.tile(x - 6, y - 3, 7, 2, cloth[2])
  // Merce a cupola dentro l'orlo arrotolato.
  s.ball(x, y - 13, 6, 3, [fill[0], fill[1], fill[2], fill[2]])
  for (let i = 0; i < 12; i++) {
    const a = x - 5 + ((i * 5) % 11),
      b = y - 15 + (i % 3) + (Math.abs(a - x) > 3 ? 1 : 0)
    s.tile(a, b, 2, 1, fill[3])
    s.dot(a, b, fill[4])
    s.dot(a + 1, b + 1, fill[1])
  }
  for (let i = -7; i <= 7; i++) {
    const v = y - 12 + Math.round(2 * Math.sqrt(1 - (i / 7.5) ** 2))
    s.dot(x + i, v - 1, cloth[4 - (i > 2 ? 1 : 0)])
    s.dot(x + i, v, cloth[i > 2 ? 2 : 3])
    s.dot(x + i, v + 1, cloth[0])
  }
  s.line(x - 4, y - 8, x - 5, y - 4, cloth[1])
  s.line(x + 3, y - 9, x + 4, y - 5, cloth[0])
}

// Merci sul piano, a destra della teca.
function wares(s: Sheet, kind: number, rnd: Dice) {
  const { tile, dot, ball } = s
  if (kind === 0) {
    // Libri impilati e una mela.
    for (const [x, y, w, p] of [
      [90, 88, 15, clay],
      [91, 85, 13, mint],
      [90, 82, 13, brass],
    ] as const) {
      tile(x, y, w, 3, p[1])
      tile(x, y, w, 1, p[3])
      tile(x + w - 3, y + 1, 3, 1, cream[3])
    }
    ball(96, 79, 2, 2, blooms[0])
    dot(96, 76, greens[0][3])
  } else if (kind === 1) {
    // Due ampolle con il tappo.
    for (const [x, p, r] of [
      [92, mint, 4],
      [101, blooms[1], 3],
    ] as const) {
      tile(x - 1, 90 - 2 * r - 5, 3, 5, '#8fb8bd')
      ball(x, 90 - r, r, r, p)
      dot(x - 1, 90 - r - 1, '#ffffff')
      tile(x - 1, 90 - 2 * r - 6, 3, 2, wood[3])
    }
  } else if (kind === 2) {
    // Cestino di funghi.
    for (let j = 0; j < 7; j++)
      for (let i = 0; i < 15 - (j > 4 ? 2 : 0); i++)
        dot(90 + i + (j > 4 ? 1 : 0), 84 + j, straw[(i + (j >> 1) * 2) % 4 < 2 ? 2 : 1])
    tile(89, 83, 17, 2, straw[3])
    for (const [x, y] of [
      [92, 81],
      [98, 79],
      [103, 81],
    ]) {
      tile(x - 1, y + 1, 2, 2, cream[3])
      ball(x, y, 3, 2, [blooms[0][0], blooms[0][1], blooms[0][1], blooms[0][2]])
      dot(x - 1, y - 1, '#fffbe4')
      dot(x + 1, y, '#fffbe4')
    }
  } else if (kind === 3) {
    // Conchiglia e perle su un panno.
    tile(88, 89, 18, 2, mint[1])
    ball(95, 84, 6, 5, blooms[4])
    for (const x of [91, 95, 99]) s.line(x, 80 + Math.abs(x - 95) / 2, 95, 88, blooms[4][0])
    ball(103, 87, 1, 1, cream)
    ball(89, 88, 1, 1, cream)
  } else {
    flowerpot(s, 97, 91, clay, rnd, 3, 6)
  }
}

function front(s: Sheet, kind: number, ramp: Ramp, rnd: Dice) {
  const { tile, dot, line } = s
  // Intaglio: solco scuro con il ciglio in luce sotto.
  const carve = (points: number[][]) => {
    for (const [x, y] of points) dot(x, y + 1, wood[4])
    for (const [x, y] of points) dot(x, y, wood[0])
  }
  if (kind === 0) {
    // Erboraria: festoni di foglie e fiori, edera sul telo.
    const g = greens[1]
    for (const [a, b] of [
      [8, 41],
      [41, 75],
      [75, 108],
    ])
      swag(s, a, b, 103, 9, (x, y, i) => {
        if (i % 3 === 0) s.leaf(x, y + 1 + (i % 2), i % 2 ? 1 : -1, g, i % 6 ? 1 : 0)
        if (i % 3 === 1) s.leaf(x, y - 1, i % 2 ? -1 : 1, g, 2)
      })
    for (const x of [8, 41, 75, 108]) s.bush(x, 104, 4, 3, greens[0], rnd)
    for (const [x, y] of [
      [41, 103],
      [75, 103],
      [24, 112],
      [58, 112],
      [92, 112],
    ])
      s.bloom(x, y, y > 110 ? 2 : 4)
    for (let i = 0; i < 30; i++) {
      const x = 6 + Math.round(3 * Math.sin(i / 4) + i * 0.45),
        y = 52 - i
      dot(x, y, greens[0][1])
      if (i % 2) s.leaf(x + (i % 4 ? 2 : -1), y, i % 4 ? 1 : -1, greens[0], i % 3)
    }
    s.bloom(19, 30, 4)
    s.bloom(19, 24, 4)
    s.bloom(9, 42, 4)
  } else if (kind === 1) {
    // Stoffa ricamata sul davanti, con frangia d'oro.
    for (let x = 22; x < 94; x++) {
      const f = ((x - 22) % 18) / 18
      const h = 21 + Math.round(2 * Math.cos(((x - 22) / 18) * Math.PI * 2))
      for (let y = 97; y < 97 + h; y++)
        dot(x, y, tone(ramp, 0.5 + 0.2 * Math.cos((f - 0.2) * Math.PI * 2) - (y < 102 ? -0.12 : 0.03), x, y))
      tile(x, 95 + h, 1, 1, brass[2])
      tile(x, 97 + h, 1, x % 2 ? 3 : 2, x % 2 ? brass[3] : brass[1])
    }
    tile(22, 101, 72, 1, ramp[1])
    for (const x of [31, 49, 67, 85]) {
      for (let r = 0; r < 4; r++) {
        dot(x - r, 107 + r, cream[3])
        dot(x + r, 107 + r, cream[3])
        dot(x - r, 113 - r, cream[3])
        dot(x + r, 113 - r, cream[2])
      }
      tile(x - 1, 109, 3, 3, brass[3])
      dot(x + 1, 111, brass[1])
    }
  } else if (kind === 2) {
    // Fruttivendolo: traversi incrociati e cassette in mostra.
    for (const [a, b] of [
      [8, 57],
      [58, 107],
    ]) {
      for (const flip of [0, 1]) {
        const y = flip ? 128 : 103
        line(a, y, b, 231 - y, wood[0], 5)
        line(a, y, b, 231 - y, wood[3], 3)
        line(a, y + 1, b, 232 - y, wood[2], 2)
      }
    }
    s.tube(56, 101, 5, 29, wood)
    for (const x of [14, 82]) {
      for (let i = 0; i < 5; i++) s.ball(x + 2 + i * 4, 117 - (i % 2), 2, 2, x < 50 ? blooms[0] : blooms[2])
      for (let i = 0; i < 4; i++) dot(x + 3 + i * 5, 114, greens[0][3])
      tile(x - 2, 119, 24, 11, wood[0])
      for (const y of [119, 123, 127]) s.plank({ x: x - 2, y, w: 24, h: 3 }, wood, rnd, 3 - (y > 123 ? 1 : 0))
      for (const u of [x - 1, x + 18]) s.nail(u, 120)
    }
  } else if (kind === 3) {
    // Lacustre: onde scolpite, rete con galleggianti.
    for (const y of [109, 115, 121]) {
      const wave: number[][] = []
      for (let x = 10; x < 106; x++)
        if (x % 15 !== 6) wave.push([x, y + Math.round(1.6 * Math.sin((x + y) / 2.6))])
      carve(wave)
    }
    const rope = '#c9d6ac'
    for (const [a, b] of [
      [8, 58],
      [58, 108],
    ]) {
      for (let x = a; x < b; x++) {
        const t = (x - a) / (b - a),
          low = Math.round(100 + 17 * 4 * t * (1 - t) * 0.8)
        for (let y = 98; y <= low; y++) if ((x + y) % 5 === 0 || (x - y + 500) % 5 === 0) dot(x, y, '#7d9c98')
        tile(x, low, 1, 2, rope)
      }
    }
    for (const [x, y, k] of [
      [19, 109, 0],
      [33, 114, 2],
      [47, 109, 0],
      [69, 109, 2],
      [83, 114, 0],
      [97, 109, 2],
    ])
      s.ball(x, y + 1, 2, 2, blooms[k])
    s.ball(58, 104, 4, 4, [mint[0], mint[1], mint[2], mint[4]])
    dot(56, 102, '#ffffff')
  } else {
    // Esploratore: impronte intagliate, bandierine e funghi al piede.
    for (const x of [22, 58, 94]) {
      s.oval(x, 121, 5, 4, wood[4])
      s.oval(x, 120, 5, 4, wood[0])
      s.oval(x, 121, 3, 2, wood[1])
      for (const [a, b] of [
        [-6, -6],
        [-2, -8],
        [2, -8],
        [6, -6],
      ]) {
        tile(x + a - 1, 120 + b, 3, 4, wood[4])
        tile(x + a - 1, 119 + b, 3, 4, wood[0])
      }
    }
    for (const [a, b] of [
      [7, 58],
      [58, 109],
    ])
      swag(s, a, b, 101, 5, (x, y, i) => {
        if (i % 10 !== 2) return
        const p = [ramp, cream, mint][Math.floor(i / 10) % 3]
        for (let j = 0; j < 6; j++) {
          tile(x, y + 1 + j, 7 - j - (j >> 2), 1, p[j ? 2 : 1])
          if (j < 5) dot(x + (j >> 1), y + 1 + j, p[4])
        }
      })
  }
}

function booth(ramp: Ramp, kind: number, seed: number, hour: Hour, empty = false) {
  const s = sheet(116, 136)
  const rnd = dice(seed)
  structure(s, rnd)
  if (!empty) wares(s, rnd(5), rnd)
  s.tile(9, 45, 98, 2, '#101827')
  awning(s, ramp, empty ? 0 : [0, 1, 2, 3, 1][kind])
  beam(s, ramp)
  if (empty) greet(s, rnd)
  else front(s, kind, ramp, rnd)
  // Oggetti ai piedi del banco.
  if (!empty && kind !== 2) {
    if (rnd(2)) flowerpot(s, 9, 135, clay, rnd, rnd(6), 8)
    else sack(s, 11, 134, straw)
    if (kind !== 0) flowerpot(s, 105, 135, kind === 3 ? mint : clay, rnd, rnd(3) ? rnd(6) : -1, 8)
  }
  s.outline()
  // Ombra della teca sul piano.
  for (let x = 30; x < 90; x++)
    for (let y = 91; y < 94; y++) if ((x + y) % 2) s.dot(x, y, 'rgba(60,38,58,0.35)')
  mood(s, hour, { ...lanternAt, r: hour === 'dusk' ? 62 : 74 })
  lantern(s, lanternAt.x, lanternAt.y, hour)
  return s.canvas
}

export function stall(color: number, seed: number, hour: Hour): HTMLCanvasElement {
  const n = Math.abs(Math.floor(seed))
  return booth(rampOf(color), n % 5, n, hour)
}

// Banco libero: cuscino pronto per la teca e lavagnetta ancora da scrivere.
function greet(s: Sheet, rnd: Dice) {
  const { tile, dot, line } = s
  for (let y = -5; y <= 4; y++) {
    const w = [19, 21, 22, 22, 21, 21, 22, 22, 21, 19][y + 5]
    for (let x = -w; x <= w; x++)
      dot(
        58 + x,
        87 + y,
        tone(
          mint,
          0.62 - y * 0.09 - x * 0.006 - (Math.hypot(x / 7, (y + 1) / 2) < 1 ? 0.2 : 0),
          x + 50,
          y + 9,
        ),
      )
  }
  for (const x of [35, 81]) {
    s.ball(x, 82, 1, 1, brass)
    s.ball(x, 91, 1, 1, brass)
  }
  for (let x = 38; x < 80; x += 3) dot(x, 90, cream[4])
  s.ball(58, 86, 1, 0, brass)
  // Lavagnetta appesa al fronte.
  line(48, 101, 44, 106, straw[3])
  line(68, 101, 72, 106, straw[3])
  s.plank({ x: 38, y: 106, w: 41, h: 22 }, wood, rnd, 3)
  tile(40, 108, 37, 18, wood[0])
  tile(41, 109, 35, 16, '#28464f')
  for (const [x, y, n] of [
    [44, 112, 9],
    [56, 115, 14],
    [47, 121, 11],
    [64, 111, 7],
  ])
    tile(x, y, n, 1, '#325660')
  tile(41, 109, 35, 1, '#1d3440')
  tile(66, 126, 6, 1, '#fffbe4')
  for (const [a, b] of [
    [8, 37],
    [79, 108],
  ])
    swag(s, a, b, 103, 8, (x, y, i) => {
      if (i % 3 === 0) s.leaf(x, y + 1, i % 2 ? 1 : -1, greens[0], i % 2)
      if (i % 9 === 5) s.bloom(x, y, 5)
    })
  flowerpot(s, 9, 135, mint, rnd, 5, 8)
  flowerpot(s, 105, 135, clay, rnd, -1, 8)
}

export function emptyStall(hour: Hour): HTMLCanvasElement {
  return booth(mint, 0, 12, hour, true)
}

// --- Teche -----------------------------------------------------------------------------------------------

export function jar(kind: 'land' | 'water'): { back: HTMLCanvasElement; front: HTMLCanvasElement } {
  const b = sheet(60, 56)
  const f = sheet(60, 56)
  const rnd = dice(kind === 'land' ? 31 : 57)
  const land = kind === 'land'
  // Mezza larghezza del vetro a ogni riga: campana per la terra, vaso con le spalle per l'acqua.
  const half = (y: number) => {
    if (y < 8 || y > 48) return 0
    if (land) return y < 27 ? Math.round(24 * Math.sqrt(1 - Math.pow((27 - y) / 19.6, 2))) : 24
    return y < 12 ? 18 : y < 18 ? Math.round(18 + 7 * Math.sqrt(1 - Math.pow((18 - y) / 6, 2))) : 25
  }
  for (let y = 8; y <= 48; y++) {
    const w = half(y)
    for (let x = 30 - w; x <= 30 + w; x++) {
      if (land) {
        const v = y < 14 ? 0 : y < 28 ? 1 : 2
        b.dot(x, y, ['rgba(38,66,84,0.82)', 'rgba(44,82,92,0.8)', 'rgba(52,100,96,0.8)'][v])
      } else if (y < 16) b.dot(x, y, 'rgba(48,82,104,0.7)')
      else {
        const v = (y - 16) / 33 + (x - 30) * 0.004
        b.dot(x, y, tone(['#2a86b4', '#22709f', '#1d5b89', '#1b4a74'], v, x, y))
      }
    }
  }
  const inside = (x: number, y: number, color: string) => {
    if (Math.abs(x - 30) < half(y)) b.dot(x, y, color)
  }
  if (land) {
    // Muschio sul fondo, terriccio a strati e sassolini.
    const p = greens[0]
    b.fern(12, 42, 15, greens[2], rnd)
    b.fern(48, 42, 17, greens[0], rnd)
    b.fern(41, 41, 8, greens[1], rnd)
    b.fern(19, 41, 8, greens[1], rnd)
    for (let x = 6; x < 55; x++) {
      const y = 41 - Math.round(1.6 * Math.sin(x / 6 + 1) + (Math.abs(x - 30) / 24) ** 2 * 3)
      for (let j = y; j <= 48; j++) {
        const d = j - y
        inside(
          x,
          j,
          d === 0 ? p[4] : d === 1 ? p[3] : d === 2 ? p[2] : d === 3 ? p[1] : j < 47 ? '#7a4e41' : '#54383b',
        )
      }
      if (x % 7 === 3) inside(x, y - 1, p[3])
    }
    for (const [x, y] of [
      [13, 46],
      [24, 46],
      [37, 46],
      [46, 45],
    ]) {
      b.tile(x, y, 3, 1, '#a16846')
      b.dot(x + 1, y + 1, '#54383b')
    }
    b.ball(47, 40, 4, 2, stone)
    b.tile(12, 34, 1, 5, cream[2])
    b.ball(12, 34, 2, 1, blooms[0])
    b.bloom(18, 38, 5)
    b.bloom(42, 39, 2)
  } else {
    // Pelo dell'acqua, raggi, alghe ondeggianti, sabbia e bollicine.
    for (let x = 7; x < 54; x++) {
      inside(x, 16, '#c9fbff')
      inside(x, 17, x % 9 < 6 ? '#6fd6ec' : '#3ba2c9')
    }
    for (const a of [20, 24, 37])
      for (let y = 18; y < 40; y++) inside(a - (y >> 2), y, 'rgba(160,240,255,0.16)')
    for (const [x, h, k] of [
      [10, 22, 0],
      [14, 15, 2],
      [18, 9, 1],
      [50, 25, 2],
      [46, 17, 0],
      [42, 9, 1],
    ]) {
      const p = greens[k]
      for (let i = 0; i < h; i++) {
        const u = x + Math.round(1.5 * Math.sin(i / 3 + x)),
          w = i > h - 3 ? 1 : 2
        for (let j = 0; j < w; j++) inside(u + j, 44 - i, p[j ? 1 : 3])
        if (i % 4 === 2 && i < h - 3) {
          inside(u - 1, 44 - i, p[4])
          inside(u + 2, 43 - i, p[2])
        }
      }
    }
    for (let x = 5; x < 56; x++) {
      const y = 43 - Math.round(1.2 * Math.sin(x / 5) + (Math.abs(x - 30) / 25) ** 2 * 2)
      for (let j = y; j <= 48; j++)
        inside(x, j, j === y ? straw[4] : j < y + 3 ? straw[3] : tone(straw, 0.45, x, j))
    }
    b.ball(45, 42, 3, 2, stone)
    b.ball(40, 43, 2, 1, stone)
    b.tile(14, 43, 5, 2, blooms[4][1])
    b.tile(15, 42, 3, 1, blooms[4][2])
    for (const [x, y] of [
      [22, 21],
      [23, 27],
      [37, 20],
      [39, 24],
      [38, 31],
    ]) {
      b.tile(x, y, 2, 2, '#7fdcf0')
      b.dot(x, y, '#ffffff')
    }
  }

  // Davanti: filo del vetro, riflessi in diagonale, coperchio e base.
  const edge = land ? 8 : 11
  for (let y = edge; y <= 48; y++) {
    const w = half(y),
      prev = y > edge ? half(y - 1) : 0
    for (const side of [-1, 1])
      for (let i = Math.min(prev, w); i <= w; i++) {
        if (i < w && i <= prev) continue
        const x = 30 + side * i
        f.dot(x + side, y, ink)
        f.dot(x, y, side < 0 ? '#d9f7ee' : '#7fb3bd')
        f.dot(x - side, y, side < 0 ? 'rgba(179,226,232,0.5)' : 'rgba(110,170,190,0.45)')
      }
    if (y === edge && land) f.tile(30 - w, y - 1, w * 2 + 1, 1, ink)
  }
  const top = land ? 16 : 20
  for (let y = top; y < 40; y++) {
    const w = half(y)
    if (y < 31 || y > 33) {
      f.tile(30 - w + 4, y, y < top + 3 ? 2 : 3, 1, 'rgba(233,255,250,0.42)')
      f.dot(30 - w + 4, y, 'rgba(255,255,255,0.8)')
    }
    if (y > 19 && y < 36) f.dot(30 + w - 4, y, 'rgba(214,247,240,0.45)')
  }
  for (let i = 0; i < 9; i++) {
    f.tile(42 + (i >> 1), top + 1 + i, 2, 1, i < 5 ? 'rgba(255,255,255,0.7)' : 'rgba(233,255,250,0.35)')
  }
  if (land) {
    f.tile(27, 6, 7, 2, brass[1])
    f.tile(27, 6, 4, 1, brass[3])
    f.ball(30, 4, 2, 1, brass)
    f.dot(29, 3, brass[4])
  } else {
    f.tile(11, 6, 39, 4, wood[2])
    f.tile(11, 6, 39, 1, wood[4])
    f.tile(11, 7, 39, 2, wood[3])
    for (const [x, n] of [
      [16, 8],
      [31, 11],
    ])
      f.tile(x, 8, n, 1, wood[2])
    f.tile(27, 3, 7, 3, wood[2])
    f.tile(27, 3, 7, 1, wood[4])
  }
  for (let x = 4; x < 57; x++) {
    f.tile(x, 48, 1, 1, x < 34 ? brass[3] : brass[2])
    f.dot(x, 49, brass[1])
  }
  f.plank({ x: 3, y: 50, w: 55, h: 3 }, wood, rnd, 3)
  f.plank({ x: 5, y: 53, w: 51, h: 2 }, wood, rnd, 1)
  for (const x of [8, 51]) f.dot(x, 51, wood[0])
  // Contorno solo attorno a coperchio e base: il vetro ha gia il suo filo.
  f.tile(3, 49, 1, 1, ink)
  f.tile(57, 49, 1, 1, ink)
  f.tile(2, 50, 1, 3, ink)
  f.tile(58, 50, 1, 3, ink)
  f.tile(3, 53, 2, 1, ink)
  f.tile(56, 53, 2, 1, ink)
  f.tile(4, 54, 1, 1, ink)
  f.tile(56, 54, 1, 1, ink)
  f.tile(5, 55, 51, 1, ink)
  if (land) {
    f.tile(28, 2, 5, 1, ink)
    f.tile(27, 3, 1, 3, ink)
    f.tile(33, 3, 1, 3, ink)
    f.tile(26, 6, 1, 2, ink)
    f.tile(34, 6, 1, 2, ink)
  } else {
    f.tile(10, 6, 1, 4, ink)
    f.tile(50, 6, 1, 4, ink)
    f.tile(11, 5, 16, 1, ink)
    f.tile(34, 5, 16, 1, ink)
    f.tile(27, 2, 7, 1, ink)
    f.tile(26, 3, 1, 3, ink)
    f.tile(34, 3, 1, 3, ink)
    f.tile(11, 10, 39, 1, ink)
  }
  // Le fronde che sporgono dal vetro si tagliano sul filo interno.
  for (let y = 0; y < 56; y++) {
    const w = y < 8 || y > 48 ? -1 : half(y)
    b.g.clearRect(0, y, w < 0 ? 60 : 30 - w, 1)
    b.g.clearRect(31 + w, y, 60, 1)
  }
  return { back: b.canvas, front: f.canvas }
}

export function nest(): HTMLCanvasElement {
  const s = sheet(32, 14)
  const rnd = dice(8)
  s.oval(16, 6, 13, 3, straw[1])
  s.oval(16, 6, 10, 2, dark[1])
  s.tile(8, 6, 17, 2, dark[2])
  for (let y = 6; y < 13; y++) {
    const w = Math.round(14 * Math.sqrt(1 - ((y - 6) / 8) ** 2))
    const rim = y < 9 ? 2 : 0
    for (let x = -w; x <= w; x++) {
      if (rim && Math.abs(x) < 11 - (y - 6) * 4) continue
      s.dot(16 + x, y, tone(straw, 0.7 - (y - 6) * 0.08 - x * 0.012, x + 20, y))
    }
  }
  // Rametti intrecciati e qualche piuma.
  for (let i = 0; i < 13; i++) {
    const x = 4 + rnd(20),
      y = 9 + rnd(3),
      n = 3 + rnd(4)
    s.line(x, y, x + n, y + (i % 2 ? 1 : -1), straw[[0, 4, 1, 3][i % 4]])
  }
  for (const [x, y, u, v] of [
    [2, 6, 5, 9],
    [29, 5, 26, 8],
    [7, 3, 11, 4],
    [23, 3, 20, 4],
  ])
    s.line(x, y, u, v, straw[4])
  s.tile(24, 9, 4, 2, cream[4])
  s.dot(27, 10, cream[1])
  s.leaf(6, 11, -1, greens[1], 2)
  s.outline()
  return s.canvas
}

// --- Venditori -------------------------------------------------------------------------------------------

const skins: readonly Ramp[] = [
  ['#a85a4e', '#e09a78', '#f8c9a0', '#ffe0bd'],
  ['#7a4240', '#b4704f', '#d99a68', '#f0bd86'],
  ['#4d2f3a', '#7a4a42', '#9f6a4d', '#c48b60'],
  ['#8f4a45', '#c98260', '#eab085', '#fbd0a4'],
]
const hairs: readonly Ramp[] = [
  ['#3b2636', '#5c3a3c', '#8a5642', '#b57a4d'],
  ['#1d2238', '#2f3853', '#475676', '#6d83a0'],
  ['#8f4037', '#c9633c', '#f09450', '#ffc47e'],
  ['#8f8390', '#bfb8ba', '#e6e6dc', '#ffffff'],
  ['#a4713a', '#d9a441', '#f6d060', '#fff0a4'],
  ['#5a2b55', '#8d3f6d', '#c65f86', '#f09aa8'],
]
type Look = {
  hat: 'straw' | 'pith' | 'beret' | 'beanie' | 'witch' | 'scarf' | 'bucket' | 'cap' | 'flowers' | 'goggles'
  cloth: number
  hair: number
  cut: 'short' | 'bob' | 'braids' | 'beard' | 'curly' | 'bun' | 'long' | 'moustache'
  skin: number
  specs: 'round' | 'none' | 'monocle' | 'half'
  wear: 'vest' | 'apron' | 'cloak' | 'jumper'
  coat: number
  scarf: number
}
const looks: readonly Look[] = [
  {
    hat: 'straw',
    cloth: 0xd45a4a,
    hair: 2,
    cut: 'braids',
    skin: 0,
    specs: 'round',
    wear: 'apron',
    coat: 0x4a8a5e,
    scarf: 0xf0c050,
  },
  {
    hat: 'pith',
    cloth: 0x4a8a5e,
    hair: 3,
    cut: 'moustache',
    skin: 3,
    specs: 'monocle',
    wear: 'vest',
    coat: 0xa8804c,
    scarf: 0xc94f45,
  },
  {
    hat: 'witch',
    cloth: 0x6a55b0,
    hair: 1,
    cut: 'long',
    skin: 0,
    specs: 'none',
    wear: 'cloak',
    coat: 0x5a4a9c,
    scarf: 0x50c9a0,
  },
  {
    hat: 'beanie',
    cloth: 0x3f86b8,
    hair: 0,
    cut: 'beard',
    skin: 1,
    specs: 'none',
    wear: 'jumper',
    coat: 0xd8a848,
    scarf: 0x3f86b8,
  },
  {
    hat: 'scarf',
    cloth: 0xe08a3c,
    hair: 1,
    cut: 'curly',
    skin: 2,
    specs: 'none',
    wear: 'apron',
    coat: 0xb0487c,
    scarf: 0xf0c050,
  },
  {
    hat: 'bucket',
    cloth: 0x7a9a48,
    hair: 4,
    cut: 'bob',
    skin: 0,
    specs: 'round',
    wear: 'vest',
    coat: 0x3f7890,
    scarf: 0xe08a3c,
  },
  {
    hat: 'goggles',
    cloth: 0x8a5642,
    hair: 5,
    cut: 'short',
    skin: 3,
    specs: 'none',
    wear: 'cloak',
    coat: 0x8a5642,
    scarf: 0x50c9a0,
  },
  {
    hat: 'beret',
    cloth: 0xb8405a,
    hair: 0,
    cut: 'bun',
    skin: 1,
    specs: 'half',
    wear: 'jumper',
    coat: 0x4a8a8a,
    scarf: 0xf0e0c0,
  },
  {
    hat: 'flowers',
    cloth: 0x4a8a5e,
    hair: 3,
    cut: 'long',
    skin: 2,
    specs: 'half',
    wear: 'cloak',
    coat: 0x4a8a5e,
    scarf: 0xc65f86,
  },
  {
    hat: 'cap',
    cloth: 0x3f5c9c,
    hair: 1,
    cut: 'beard',
    skin: 0,
    specs: 'none',
    wear: 'jumper',
    coat: 0x3f5c9c,
    scarf: 0xd45a4a,
  },
]

export function keeper(seed: number, frame: 0 | 1): HTMLCanvasElement {
  const s = sheet(30, 40)
  const n = Math.abs(Math.floor(seed))
  const look = looks[n % looks.length]
  const skin = skins[look.skin],
    hair = hairs[look.hair]
  const coat = rampOf(look.coat),
    hat = rampOf(look.cloth),
    scarf = rampOf(look.scarf)
  const { tile, dot } = s
  // Nel respiro scende solo la testa: le spalle restano appoggiate al banco.
  const k = frame,
    cx = 15
  const span = (y: number, w: number, ramp: Ramp, light = 0.6, x = cx) => {
    for (let i = -w; i <= w; i++) dot(x + i, y, tone(ramp, light - (i / Math.max(1, w)) * 0.24, x + i, y))
  }

  // Capelli dietro la testa.
  if (look.cut === 'long') for (let y = 13; y < 31; y++) span(y + k, y < 26 ? 9 : 8, hair, 0.42)
  if (look.cut === 'bob') for (let y = 13; y < 26; y++) span(y + k, y > 22 ? 8 : 9, hair, 0.42)
  if (look.cut === 'curly')
    for (const [x, y, r] of [
      [7, 16, 3],
      [23, 16, 3],
      [6, 21, 3],
      [24, 21, 3],
    ])
      s.ball(x, y + k, r, r, hair)

  // Busto e braccia appoggiate.
  for (let y = 26; y < 39; y++) span(y, Math.min(11, 6 + (y - 26) * 2), coat, y < 29 ? 0.72 : 0.56)
  for (const [x, side] of [
    [7, -1],
    [23, 1],
  ]) {
    for (let y = 31; y < 39; y++) dot(x, y, coat[0])
    dot(x + side * -1, 35, coat[0])
  }
  if (look.wear === 'vest') {
    for (let y = 27; y < 39; y++) tile(cx - 2, y, 5, 1, y % 4 ? cream[3] : cream[2])
    for (let y = 29; y < 39; y++) {
      dot(cx - 3, y, coat[4])
      dot(cx + 3, y, coat[1])
    }
    for (const x of [9, 19]) {
      tile(x, 33, 3, 4, coat[1])
      tile(x, 33, 3, 1, coat[4])
    }
    dot(cx, 32, brass[1])
    dot(cx, 36, brass[1])
  } else if (look.wear === 'apron') {
    for (let y = 30; y < 39; y++) tile(cx - 5, y, 11, 1, cream[3])
    tile(cx - 5, 30, 11, 1, cream[4])
    tile(cx + 4, 31, 2, 8, cream[2])
    tile(cx - 3, 34, 7, 4, cream[2])
    tile(cx - 3, 34, 7, 1, cream[1])
    s.leaf(cx, 35, 1, greens[0], 1)
    for (const x of [cx - 5, cx + 5]) tile(x, 27, 1, 3, cream[2])
  } else if (look.wear === 'cloak') {
    for (let y = 29; y < 39; y++) {
      const w = 1 + ((y - 29) >> 2)
      tile(cx - w, y, 1 + w * 2, 1, dark[1])
      dot(cx - w - 1, y, coat[4])
      dot(cx + w + 1, y, coat[0])
    }
    s.ball(cx, 30, 1, 1, brass)
  } else {
    for (let x = 6; x < 24; x += 4) {
      tile(x, 32, 2, 1, coat[4])
      tile(x + 2, 33, 2, 1, coat[4])
      tile(x, 35, 2, 1, coat[1])
      tile(x + 2, 36, 2, 1, coat[1])
    }
  }
  for (const x of [6, 21]) {
    tile(x, 36, 4, 3, skin[2])
    tile(x, 36, 3, 1, skin[3])
    tile(x, 38, 4, 1, skin[1])
  }

  // Sciarpa.
  for (let y = 25; y < 29; y++) span(y, y === 25 || y === 28 ? 6 : 7, scarf, 0.66 - (y - 25) * 0.1)
  for (let x = 10; x < 22; x += 4) dot(x, 27, scarf[0])
  tile(18, 28, 4, 6, scarf[2])
  tile(18, 28, 1, 6, scarf[3])
  tile(18, 32, 4, 1, scarf[4])
  for (const x of [18, 20]) dot(x, 34, scarf[1])

  // Testa.
  for (let y = 10; y < 26; y++) {
    const w = y < 12 ? 6 : y < 22 ? 7 : y < 24 ? 6 : y < 25 ? 5 : 3
    for (let x = -w; x <= w; x++)
      dot(cx + x, y + k, x > w - 2 || y > 23 ? skin[1] : x < -3 && y < 20 ? skin[3] : skin[2])
  }
  tile(7, 18 + k, 1, 3, skin[2])
  tile(23, 18 + k, 1, 3, skin[1])
  for (const x of [11, 18]) {
    tile(x, 17 + k, 2, 3, '#22263f')
    dot(x, 17 + k, '#ffffff')
    tile(x - 1, 21 + k, 2, 1, look.skin === 2 ? '#b9635a' : '#f2907c')
  }
  tile(19, 21 + k, 2, 1, look.skin === 2 ? '#b9635a' : '#f2907c')
  tile(15, 20 + k, 1, 1, skin[1])
  tile(14, 22 + k, 3, 1, skin[0])
  dot(13, 21 + k, skin[0])
  dot(17, 21 + k, skin[0])

  // Frangia, barba e acconciature davanti.
  const fringe = (rows: [number, number, number][]) =>
    rows.forEach(([x, y, w]) => tile(x, y + k, w, 1, hair[2]))
  if (look.cut === 'short') {
    for (const [x, y, r] of [
      [9, 11, 3],
      [14, 9, 4],
      [20, 10, 3],
      [22, 13, 2],
    ])
      s.ball(x, y + k, r, r, hair)
  } else {
    fringe([
      [8, 12, 14],
      [8, 13, 10],
      [8, 14, 5],
      [21, 13, 2],
      [21, 14, 2],
    ])
    tile(9, 12 + k, 5, 1, hair[3])
    tile(7, 13 + k, 1, 5, hair[1])
    tile(23, 13 + k, 1, 5, hair[1])
  }
  if (look.cut === 'braids')
    for (const x of [6, 24]) {
      for (let y = 18; y < 32; y += 3) s.ball(x, y + k, 1, 1, [hair[1], hair[2], hair[3]])
      tile(x - 1, 31 + k, 3, 1, scarf[3])
      dot(x, 32 + k, hair[2])
    }
  if (look.cut === 'beard') {
    for (let y = 20; y < 29; y++) {
      const w = y < 25 ? 7 : 7 - (y - 24)
      for (let x = -w; x <= w; x++) {
        if (y < 23 && Math.abs(x) < 6 - (y - 20)) continue
        if (y === 23 && Math.abs(x) < 2) continue
        dot(cx + x, y + k, tone(hair, 0.66 - x * 0.04 - (y - 20) * 0.03, x + 9, y))
      }
    }
    tile(13, 21 + k, 5, 1, hair[2])
    tile(14, 23 + k, 3, 1, '#a34a4c')
  }
  if (look.cut === 'moustache') {
    tile(11, 21 + k, 4, 2, hair[2])
    tile(16, 21 + k, 4, 2, hair[2])
    tile(11, 21 + k, 3, 1, hair[3])
    dot(10, 20 + k, hair[2])
    dot(20, 20 + k, hair[2])
    dot(15, 21 + k, hair[1])
  }
  if (look.cut === 'bun') {
    s.ball(23, 6 + k, 3, 3, hair)
    tile(20, 8 + k, 2, 2, hair[1])
  }

  // Occhiali.
  const ring = (x: number, y: number) => {
    const c = '#d18a3c'
    tile(x, y - 1, 2, 1, c)
    tile(x, y + 3, 2, 1, c)
    tile(x - 1, y, 1, 3, c)
    tile(x + 2, y, 1, 3, c)
  }
  if (look.specs === 'round') {
    ring(11, 17 + k)
    ring(18, 17 + k)
    tile(14, 18 + k, 3, 1, '#d18a3c')
  } else if (look.specs === 'monocle') {
    ring(18, 17 + k)
    for (let y = 21; y < 27; y++) dot(21 + (y > 23 ? 1 : 0), y + k, y % 2 ? brass[3] : brass[1])
  } else if (look.specs === 'half') {
    for (const x of [10, 17]) {
      tile(x, 20 + k, 4, 1, brass[2])
      dot(x, 19 + k, brass[2])
      dot(x + 3, 19 + k, brass[2])
    }
    tile(14, 19 + k, 3, 1, brass[1])
  }

  // Cappelli.
  const brim = (y: number, w: number, ramp: Ramp) => {
    span(y + k, w - 1, ramp, 0.82)
    span(y + 1 + k, w, ramp, 0.62)
    span(y + 2 + k, w - 2, ramp, 0.28)
  }
  const crown = (y: number, h: number, w: number, ramp: Ramp) => {
    for (let j = 0; j < h; j++) {
      const t = 1 - (j + 0.8) / (h + 1)
      span(y + j + k, Math.round(w * Math.sqrt(1 - t * t * 0.86)), ramp, 0.76 - j * 0.03)
    }
  }
  if (look.hat === 'straw') {
    crown(3, 8, 7, straw)
    for (let i = 0; i < 9; i++) dot(9 + ((i * 5) % 12), 4 + (i % 4) + k, straw[i % 2 ? 1 : 4])
    span(8 + k, 7, hat, 0.6)
    span(9 + k, 7, hat, 0.5)
    brim(10, 13, straw)
    s.bloom(20, 8 + k, 5)
  } else if (look.hat === 'pith') {
    crown(2, 9, 8, cream)
    tile(13, 2 + k, 1, 6, cream[2])
    tile(17, 3 + k, 1, 5, cream[1])
    span(9 + k, 8, hat, 0.58)
    brim(10, 11, cream)
    s.ball(cx, 1 + k, 1, 0, brass)
  } else if (look.hat === 'witch') {
    for (let j = 0; j < 10; j++)
      span(1 + j + k, 1 + Math.round(j * 0.72), hat, 0.62, cx + (j < 4 ? 3 - j : 0))
    span(9 + k, 7, brass, 0.6)
    tile(14, 8 + k, 3, 3, brass[3])
    dot(15, 9 + k, hat[0])
    brim(10, 13, hat)
    s.leaf(9, 8 + k, -1, greens[1], 2)
  } else if (look.hat === 'beanie') {
    crown(4, 8, 8, hat)
    for (let x = 9; x < 22; x += 3) tile(x, 5 + k, 1, 5, hat[1])
    for (let x = 7; x < 24; x++) tile(x, 10 + k, 1, 3, x % 3 ? cream[x < 17 ? 3 : 2] : cream[1])
    s.ball(cx, 3 + k, 3, 2, cream)
  } else if (look.hat === 'scarf') {
    crown(3, 9, 8, hat)
    span(11 + k, 8, hat, 0.34)
    for (const [x, y] of [
      [10, 7],
      [14, 5],
      [18, 7],
      [13, 9],
      [21, 9],
    ])
      dot(x, y + k, cream[4])
    s.ball(24, 11 + k, 2, 2, hat)
    s.line(25, 13 + k, 26, 17 + k, hat[2], 2)
    for (const x of [7, 23]) s.ball(x, 23 + k, 1, 1, brass)
  } else if (look.hat === 'bucket') {
    crown(3, 7, 7, hat)
    span(8 + k, 8, hat, 0.24)
    for (let j = 0; j < 4; j++) span(9 + j + k, 8 + j, hat, 0.78 - j * 0.13)
    s.line(21, 8 + k, 25, 2 + k, cream[4], 2)
    s.line(22, 8 + k, 25, 4 + k, blooms[0][1])
  } else if (look.hat === 'beret') {
    s.ball(13, 8 + k, 10, 4, hat)
    span(11 + k, 8, hat, 0.24)
    s.line(14, 3 + k, 15, 2 + k, hat[1])
  } else if (look.hat === 'cap') {
    crown(4, 8, 8, hat)
    span(10 + k, 8, cream, 0.62)
    for (let j = 0; j < 3; j++) span(11 + j + k, 8 - j, dark, 0.5 - j * 0.14)
    s.ball(cx, 8 + k, 2, 2, brass)
    dot(cx, 8 + k, brass[0])
  } else if (look.hat === 'flowers') {
    crown(6, 6, 8, hair)
    for (let x = 7; x < 24; x += 2)
      s.leaf(x, 11 + (x % 4 ? 0 : 1) + k, x % 4 ? 1 : -1, greens[0], x % 3 ? 1 : 2)
    for (const [x, c] of [
      [8, 4],
      [12, 5],
      [16, 2],
      [20, 4],
    ])
      s.bloom(x, 10 + k, c)
  } else {
    tile(8, 10 + k, 15, 2, dark[1])
    for (const x of [11, 19]) {
      s.ball(x, 10 + k, 3, 2, brass)
      tile(x - 1, 10 + k, 3, 1, mint[3])
      tile(x - 1, 9 + k, 2, 1, mint[4])
    }
  }
  s.outline()
  return s.canvas
}

// --- Bacheca, cartello e oggetti di scena ----------------------------------------------------------------

// Tettuccio di scandole, piu largo in basso.
function roof(s: Sheet, cx: number, y: number, from: number, to: number, h: number, ramp: Ramp) {
  for (let j = 0; j < h; j++) {
    const row = Math.floor(j / 4),
      w = Math.round(from + ((to - from) * (row * 4 + 3)) / h)
    for (let x = -w; x <= w; x++) {
      const u = (((x + w + row * 3) % 6) + 6) % 6,
        b = j % 4
      const c =
        b === 3 || u === 5 ? ramp[0] : b === 0 ? ramp[3] : tone(ramp, 0.62 - x * 0.006 - b * 0.07, x + 80, j)
      s.dot(cx + x, y + j, u === 5 && b < 2 ? ramp[1] : u === 0 && b === 0 ? ramp[4] : c)
    }
  }
  s.tile(cx - from, y - 2, from * 2 + 1, 2, ramp[3])
  s.tile(cx - from, y - 1, from * 2 + 1, 1, ramp[1])
}

const slate = rampOf(0x3f8790)

export function board(): HTMLCanvasElement {
  const s = sheet(72, 78)
  const rnd = dice(4)
  const { tile, dot } = s
  for (const x of [8, 58]) {
    s.tube(x, 14, 6, 62, wood)
    for (let y = 58; y < 74; y += 6) tile(x + 3, y, 1, 4, wood[1])
  }
  s.plank({ x: 5, y: 21, w: 62, h: 36 }, wood, rnd, 2)
  tile(5, 55, 62, 2, wood[1])
  tile(8, 24, 56, 30, '#7a4e41')
  for (let y = 24; y < 54; y++)
    for (let x = 8; x < 64; x++) if ((x * 7 + y * 13) % 23 === 0) dot(x, y, y % 3 ? '#8f5f48' : '#654039')
  tile(8, 24, 56, 2, wood[0])
  tile(8, 24, 1, 30, wood[0])
  for (const [x, y] of [
    [6, 22],
    [64, 22],
    [6, 54],
    [64, 54],
  ])
    s.nail(x, y)
  // Foglietti: ritratti di creature, una foglia, una mappa. Nessuna scritta.
  const note = (x: number, y: number, w: number, h: number, p: Ramp, pin: number) => {
    tile(x + 1, y + 1, w, h, '#54383b')
    tile(x, y, w, h, p[3])
    tile(x, y, w, 1, p[4])
    tile(x, y + h - 1, w - 2, 1, p[2])
    dot(x + w - 1, y + h - 1, '#54383b')
    dot(x + w - 2, y + h - 1, p[1])
    dot(x + w - 1, y + h - 2, p[1])
    const u = x + (w >> 1)
    tile(u, y, 2, 2, blooms[pin][1])
    dot(u, y, blooms[pin][2])
  }
  note(11, 28, 14, 18, cream, 0)
  s.ball(18, 37, 4, 3, blooms[4])
  tile(18, 36, 2, 2, '#ffffff')
  dot(19, 37, ink)
  s.line(12, 39, 14, 38, blooms[4][0])
  note(28, 27, 13, 12, mint, 2)
  s.leaf(34, 33, 1, greens[0], 0)
  s.leaf(33, 35, -1, greens[0], 0)
  tile(34, 32, 1, 6, greens[0][1])
  note(29, 41, 16, 11, cream, 3)
  s.line(31, 48, 36, 45, '#c9633c')
  s.line(38, 46, 42, 49, '#c9633c')
  tile(31, 45, 3, 2, blooms[3][1])
  tile(41, 48, 2, 2, blooms[0][1])
  note(47, 28, 14, 16, straw, 1)
  s.ball(54, 36, 3, 4, cream)
  dot(53, 37, blooms[4][1])
  dot(55, 34, blooms[4][1])
  note(49, 46, 9, 7, cream, 0)
  roof(s, 36, 4, 23, 34, 16, slate)
  for (const [x, y, w] of [
    [12, 19, 9],
    [15, 16, 6],
    [48, 7, 8],
  ]) {
    s.oval(x, y, w >> 1, 1, greens[1][2])
    tile(x - (w >> 1), y - 1, w - 2, 1, greens[1][4])
  }
  s.outline()
  for (const [x, r, g] of [
    [8, 9, 1],
    [16, 6, 0],
    [58, 8, 0],
    [65, 7, 1],
  ])
    s.fern(x, 76, r, greens[g], rnd)
  s.bloom(13, 70, 5)
  s.bloom(62, 71, 2)
  return s.canvas
}

export function sign(w: number): HTMLCanvasElement {
  const s = sheet(w, 20)
  const rnd = dice(w + 3)
  const { tile, dot } = s
  // Due assi un po' irregolari, corde ai lati, bordo in luce.
  tile(2, 5, w - 4, 7, wood[3])
  tile(2, 5, w - 4, 1, wood[4])
  tile(1, 12, w - 2, 6, wood[3])
  tile(1, 12, w - 2, 1, wood[4])
  // Venature corte e chiare: qui sopra va una scritta.
  for (let i = 0; i < w / 9; i++) {
    const x = 8 + rnd(Math.max(1, w - 24)),
      y = [7, 9, 14, 15][i % 4]
    tile(x, y, 4 + rnd(6), 1, '#c99a5c')
  }
  for (const x of [2, w - 8]) {
    tile(x, 10, 5, 1, wood[2])
    tile(x + 1, 16, 4, 1, wood[2])
  }
  tile(2, 11, w - 4, 1, wood[2])
  tile(1, 17, w - 2, 1, wood[1])
  for (const y of [7, 14]) {
    s.g.clearRect(w - 3 - (y & 1), y, 4, 1)
    s.g.clearRect(0, y + 1, 2 + (y & 1), 1)
  }
  for (const x of [5, w - 7]) {
    for (let y = 0; y < 6; y++) dot(x + (y % 2), y, y % 2 ? straw[3] : straw[1])
    tile(x, 6, 2, 2, ink)
    s.nail(x, 14)
  }
  s.outline()
  return s.canvas
}

function crate() {
  const s = sheet(30, 26)
  const rnd = dice(3)
  s.tile(3, 9, 24, 4, wood[0])
  const fruit = [blooms[0], blooms[2], [greens[0][2], greens[0][3], greens[0][4]]]
  for (const [x, y, k] of [
    [8, 6, 0],
    [15, 4, 1],
    [22, 6, 0],
    [5, 9, 1],
    [11, 9, 2],
    [18, 8, 0],
    [25, 9, 2],
  ]) {
    s.ball(x, y, 3, 3, fruit[k])
    s.dot(x - 1, y - 2, '#fffbe4')
    s.dot(x + 1, y - 3, greens[0][1])
  }
  for (const y of [11, 16, 21]) {
    s.tile(2, y - 1, 26, 1, wood[0])
    s.plank({ x: 2, y, w: 26, h: 4 }, wood, rnd, y === 21 ? 2 : 3)
  }
  for (const x of [2, 24]) {
    s.plank({ x, y: 10, w: 4, h: 15 }, wood, rnd, 2)
    for (const y of [12, 17, 22]) s.nail(x + 1, y)
  }
  s.outline()
  return s.canvas
}

function barrel() {
  const s = sheet(26, 32)
  s.tube(5, 4, 16, 27, wood, 3)
  for (const x of [7, 10, 13, 16, 19])
    for (let y = 5; y < 31; y++) {
      const b = Math.round(((x - 13) / 8) * 3 * Math.sin((Math.PI * (y - 3.5)) / 27))
      s.dot(x + b, y, x > 13 ? wood[0] : wood[1])
    }
  for (const y of [9, 24]) {
    const w = 10
    for (let j = 0; j < 3; j++)
      for (let x = -w; x <= w; x++)
        s.dot(13 + x, y + j, j === 2 ? iron[0] : tone(iron, 0.7 - Math.abs(x + 4) * 0.05, x + 13, y))
    s.dot(8, y + 1, iron[4])
  }
  s.oval(13, 4, 8, 2, wood[3])
  s.oval(13, 4, 6, 1, '#2a86b4')
  s.tile(9, 4, 4, 1, '#c9fbff')
  s.outline()
  return s.canvas
}

function pots() {
  const s = sheet(46, 36)
  const rnd = dice(17)
  s.fern(23, 20, 15, greens[2], rnd)
  flowerpot(s, 23, 31, mint, rnd, -1, 11)
  flowerpot(s, 9, 34, clay, rnd, 1, 11)
  flowerpot(s, 37, 34, brass, rnd, 0, 9)
  s.outline()
  return s.canvas
}

function lamp(hour: Hour) {
  const s = sheet(24, 84)
  const { tile, dot } = s
  s.tube(10, 22, 4, 56, iron)
  for (const y of [28, 52, 68]) {
    tile(9, y, 6, 2, iron[2])
    tile(9, y, 3, 1, iron[4])
  }
  s.tube(8, 73, 8, 5, iron)
  s.tube(6, 78, 12, 5, iron)
  tile(6, 78, 7, 1, iron[4])
  // Riccioli del braccio e cestino fiorito.
  s.line(6, 31, 17, 31, iron[2])
  tile(4, 32, 2, 2, iron[2])
  tile(18, 32, 2, 2, iron[2])
  // Testa di vetro.
  tile(6, 20, 12, 2, iron[2])
  tile(6, 20, 7, 1, iron[4])
  for (let j = 0; j < 5; j++) {
    tile(10 - j - (j ? 1 : 0), 3 + j, 4 + j * 2 + (j ? 2 : 0), 1, iron[j < 4 ? 2 : 1])
    tile(10 - j - (j ? 1 : 0), 3 + j, 3, 1, iron[4])
  }
  s.ball(12, 2, 1, 1, brass)
  tile(6, 8, 12, 12, iron[0])
  s.outline()
  const rnd = dice(5)
  s.bush(12, 35, 5, 3, greens[0], rnd)
  for (const [x, y, k] of [
    [8, 34, 4],
    [13, 33, 5],
    [16, 36, 4],
    [11, 37, 2],
  ])
    s.bloom(x, y, k)
  mood(s, hour, { x: 12, y: 14, r: 58 })
  const lit = hour !== 'day'
  tile(7, 9, 10, 10, lit ? '#ffb347' : '#4e7480')
  tile(8, 10, 8, 8, lit ? '#ffe471' : '#7fa9a5')
  if (lit) {
    tile(9, 11, 6, 6, '#fffbd0')
    tile(11, 12, 2, 5, '#ffffff')
  } else {
    s.line(8, 16, 13, 11, '#d9f1df')
    s.line(9, 17, 11, 15, '#c0e0d2')
    tile(12, 14, 1, 4, '#fff7dc')
  }
  tile(11, 9, 1, 10, lit ? '#d98a3c' : iron[1])
  for (const x of [6, 17]) tile(x, 8, 1, 12, lit ? '#7d4a3c' : iron[1])
  dot(7, 9, iron[1])
  dot(16, 9, iron[1])
  return s.canvas
}

function well() {
  const s = sheet(60, 70)
  const rnd = dice(9)
  const { tile, dot } = s
  s.oval(30, 42, 24, 5, stone[2])
  s.oval(30, 42, 19, 3, '#1d2a3d')
  tile(14, 43, 33, 2, '#22709f')
  tile(18, 43, 12, 1, '#6fd6ec')
  // Pali, traversa con corda, secchio.
  for (const x of [7, 48]) s.tube(x, 14, 5, 34, wood)
  s.tube(5, 23, 50, 4, dark)
  tile(5, 23, 50, 1, dark[4])
  s.tube(25, 21, 11, 8, straw)
  for (let x = 26; x < 36; x += 2) tile(x, 21, 1, 8, straw[1])
  tile(30, 28, 1, 6, straw[3])
  s.line(27, 36, 30, 33, iron[3])
  s.line(34, 36, 31, 33, iron[3])
  s.tube(26, 36, 9, 7, wood)
  tile(26, 38, 9, 1, iron[1])
  tile(26, 36, 9, 1, wood[4])
  tile(55, 22, 2, 6, iron[2])
  tile(55, 28, 4, 2, wood[3])
  // Muro tondo di pietre: file sfalsate, orlo piu chiaro.
  for (let y = 43; y < 69; y++) {
    const j = y - 43
    for (let x = -24; x <= 24; x++) {
      const drop = Math.round(5 * Math.sqrt(1 - (x / 24.4) ** 2))
      const v = j - drop
      if (v < 0 || v > 20) continue
      const row = Math.floor((v - 4) / 5.4),
        u = Math.asin(x / 24.5) * 15
      const cell = (((u + (row % 2 ? 4 : 0) + 100) % 9) + 9) % 9
      let c = tone(stone, 0.62 - x * 0.013 - v * 0.008, x + 40, y)
      if (v < 4) c = v === 3 ? stone[0] : tone(stone, 0.84 - x * 0.012, x + 40, y)
      else if (cell < 1.1 || (v - 4) % 5.4 < 1) c = stone[0]
      else if (cell < 2.4 || (v - 4) % 5.4 < 2) c = tone(stone, 0.8 - x * 0.012, x + 40, y)
      dot(30 + x, y, c)
    }
  }
  roof(s, 30, 3, 10, 28, 16, clay)
  for (const [x, y, w] of [
    [12, 60, 7],
    [17, 63, 9],
    [44, 52, 7],
    [40, 65, 8],
    [14, 17, 8],
  ]) {
    s.oval(x, y, w >> 1, 1, greens[0][1])
    tile(x - (w >> 1), y - 1, w - 1, 1, greens[0][3])
  }
  s.outline()
  for (const [x, r, k] of [
    [8, 9, 1],
    [14, 6, 0],
    [51, 8, 0],
    [45, 5, 1],
  ])
    s.fern(x, 68, r, greens[k], rnd)
  return s.canvas
}

function cart() {
  const s = sheet(70, 50)
  const rnd = dice(22)
  const { tile, dot } = s
  // Fiori a mazzi, un colore per gruppo.
  for (const [x, y, w, h, k] of [
    [14, 17, 9, 8, 1],
    [44, 17, 10, 8, 0],
    [29, 13, 10, 9, 2],
  ])
    s.bush(x, y, w, h, greens[k], rnd)
  const heads = [
    [8, 14, 4],
    [13, 11, 4],
    [18, 14, 4],
    [11, 18, 4],
    [16, 19, 4],
    [25, 9, 2],
    [30, 6, 2],
    [35, 9, 2],
    [28, 14, 2],
    [33, 15, 2],
    [41, 12, 1],
    [46, 10, 1],
    [51, 14, 1],
    [44, 17, 1],
    [49, 19, 1],
    [22, 18, 5],
    [38, 19, 5],
    [5, 20, 5],
  ]
  for (const [x, y, k] of heads) s.bloom(x, y, k)
  // Stanga, cassone, ruote a raggi.
  s.line(52, 32, 65, 25, wood[1], 3)
  s.line(52, 31, 65, 24, wood[3], 2)
  tile(64, 23, 4, 4, dark[2])
  tile(64, 23, 3, 1, dark[4])
  tile(5, 22, 49, 2, wood[0])
  for (const y of [23, 28, 33])
    s.plank({ x: y > 32 ? 6 : 4, y, w: y > 32 ? 47 : 51, h: 5 }, wood, rnd, y === 23 ? 3 : 2)
  for (const x of [6, 29, 50]) {
    s.plank({ x, y: 22, w: 4, h: 16 }, dark, rnd)
    s.nail(x + 1, 25)
    s.nail(x + 1, 34)
  }
  tile(57, 30, 3, 18, wood[1])
  tile(57, 31, 1, 17, wood[3])
  for (const cx of [17, 43]) {
    for (let y = -9; y <= 9; y++)
      for (let x = -9; x <= 9; x++) {
        const d = Math.hypot(x, y)
        if (d < 9.5 && d > 9) dot(cx + x, 39 + y, ink)
        if (d <= 9 && d > 6.3) dot(cx + x, 39 + y, tone(wood, 0.62 - (x + y) * 0.03, cx + x, y + 9))
        if (d <= 6.3) dot(cx + x, 39 + y, d > 5.5 ? ink : '#2a2e40')
      }
    for (const [a, b] of [
      [0, 6],
      [6, 0],
      [4, 4],
      [4, -4],
    ])
      s.line(cx - a, 39 - b, cx + a, 39 + b, wood[3])
    s.ball(cx, 39, 2, 2, brass)
  }
  s.outline()
  return s.canvas
}

function signpost() {
  const s = sheet(38, 58)
  const rnd = dice(41)
  s.tube(16, 4, 5, 52, wood)
  s.tile(15, 2, 7, 2, wood[4])
  s.tile(15, 4, 7, 1, wood[1])
  const arrow = (x: number, y: number, w: number, side: number, p: Ramp) => {
    s.plank({ x, y, w, h: 9 }, p, rnd, 3)
    for (let i = 0; i < 5; i++) {
      const u = side > 0 ? x + w + i : x - 1 - i
      s.tile(u, y + i, 1, 9 - i * 2, p[3])
      s.dot(u, y + i, p[4])
      s.dot(u, y + 8 - i, p[1])
    }
    s.nail(17, y + 2)
    s.nail(17, y + 6)
  }
  arrow(7, 9, 23, 1, wood)
  arrow(9, 22, 21, -1, [...mint.slice(0, 1), mint[0], mint[1], mint[2], mint[3]])
  s.ball(18, 54, 7, 2, stone)
  s.outline()
  s.fern(12, 56, 8, greens[1], rnd)
  s.fern(26, 56, 7, greens[0], rnd)
  s.bloom(27, 51, 2)
  return s.canvas
}

function bench() {
  const s = sheet(48, 28)
  const rnd = dice(13)
  for (const x of [6, 38]) {
    s.tube(x, 4, 4, 22, iron)
    s.tile(x - 2, 24, 8, 2, iron[2])
    s.tile(x - 2, 24, 4, 1, iron[4])
  }
  for (const y of [3, 8]) s.plank({ x: 3, y, w: 42, h: 4 }, wood, rnd, 3)
  s.tile(3, 14, 42, 1, wood[0])
  s.plank({ x: 2, y: 15, w: 44, h: 2 }, wood, rnd, 3)
  s.plank({ x: 1, y: 17, w: 46, h: 3 }, wood, rnd, 2)
  s.tile(1, 17, 46, 1, wood[4])
  for (const x of [7, 39]) for (const y of [4, 9]) s.nail(x, y)
  s.outline()
  return s.canvas
}

function sacks() {
  const s = sheet(42, 26)
  sack(s, 21, 20, clay)
  sack(s, 11, 24, straw)
  sack(s, 31, 24, greens[1])
  s.outline()
  return s.canvas
}

const catPattern = `
 kk    kk
 kpk  kpk
 kookkook
kooodoooook     kkk
kodooooodok    kook
koekoooekook    kok
kwekowoekoookkk kok
kwwwrrwwoodoodokkok
 kwwwwwoooodoodokdk
 kkkwwwooooooooodok
  kwwwoooooooooodok
  kwwwoookoooooodk
  kwwkwwwkodddddk
   kkkkkkkkkkkkk`

export function extras(hour: Hour): Record<string, HTMLCanvasElement> {
  const cat = paint(catPattern, {
    k: ink,
    o: '#f09450',
    d: '#c9633c',
    w: '#fff3d6',
    p: '#ffac96',
    e: '#b9d951',
    r: '#e0637a',
  })
  const all: Record<string, HTMLCanvasElement> = {
    crate: crate(),
    barrel: barrel(),
    pots: pots(),
    well: well(),
    cart: cart(),
    signpost: signpost(),
    bench: bench(),
    sacks: sacks(),
    cat,
  }
  for (const [name, canvas] of Object.entries(all)) {
    const s = sheet(canvas.width, canvas.height)
    s.stamp(canvas, 0, 0)
    mood(s, hour)
    all[name] = s.canvas
  }
  all.lamp = lamp(hour)
  return all
}

// Alone a gradini: ogni fascia sfuma nella successiva con un retino a scacchi.
export function glow(radius: number): HTMLCanvasElement {
  const r = Math.max(4, Math.round(radius))
  const s = sheet(r * 2 + 1, r * 2 + 1)
  const steps = 5
  for (let y = -r; y <= r; y++)
    for (let x = -r; x <= r; x++) {
      const f = (1 - Math.hypot(x, y) / (r + 0.5)) * steps
      if (f <= 0) continue
      const level = Math.floor(f) + (f % 1 > 0.5 && (x + y) % 2 === 0 ? 1 : 0)
      if (level)
        s.dot(x + r, y + r, `rgba(255,${158 + level * 14},${58 + level * 18},${(level * 0.055).toFixed(3)})`)
    }
  return s.canvas
}
