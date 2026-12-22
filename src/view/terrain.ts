import { COLS as W, ROWS as H, rng, type Terrain } from '../engine/terrain.ts'

type Random = () => number

// Piccole matrici di colore, ancorate alla base. Le ombre cadono verso il basso.
const bush = [
  '      333',
  '    33444333',
  '  33244333233',
  ' 3433332322323',
  ' 32322323332331',
  '133323344322221',
  '122233332221231',
  ' 1212322123211',
  '  11212211110',
  '    0111000',
]
const fern = [
  '    4   3',
  ' 3  34 32  4',
  '  321323  32',
  '   3212 232',
  ' 43221222133',
  '   3211222',
  '  0111100',
]
const stone = ['   3333', '  344332', ' 34333221', ' 33322221', '122221111', ' 11111110', '  00000']
const blades = [
  ['  3', '3 2 3', ' 212'],
  ['  3   2', '2 23 3', ' 21221', '  110'],
  ['3  2', ' 12'],
]
const flower = ['  4', ' 434', '  4', '2 1 2', ' 212', ' 010']
const reeds = [
  '   4',
  '   4  4',
  '   1  4',
  '  31  1 3',
  '3 21 312',
  ' 321 21  3',
  '  2122132',
  ' 0000000',
  '   000',
]
const lily = ['  3333', ' 344333', ' 322233', '22222', '12222221', ' 1111110', '  00000']
const leaves = [0x20533f, 0x174738, 0x256544, 0x419342, 0x76b94e]
const herbs = [0x296041, 0x225d42, 0x57a14e, 0x86b957, 0xb5d561]
const rock = [0x23543f, 0x384f52, 0x627779, 0x92a19a, 0xbfc4a9]
const rush = [0x1e8486, 0x295a3c, 0x528839, 0xa2c44f, 0x9d542d]
const pad = [0x177688, 0x185d59, 0x4ea553, 0x76bf5c, 0xadd75d]

// I periodi dividono esattamente le dimensioni della texture per evitare stacchi.
function noise(random: Random, dx: number, dy: number) {
  const cols = W / dx,
    rows = H / dy
  const points = Float32Array.from({ length: cols * rows }, () => random() - 0.5)
  return (x: number, y: number) => {
    const i = (x / dx) | 0,
      j = (y / dy) | 0
    const u = x / dx - i,
      v = y / dy - j
    const a = j * cols,
      b = ((j + 1) % rows) * cols,
      k = (i + 1) % cols
    return (
      (points[a + i] * (1 - u) + points[a + k] * u) * (1 - v) +
      (points[b + i] * (1 - u) + points[b + k] * u) * v
    )
  }
}

// Distanza in pixel dal bioma adiacente. Si propagano solo le prime fasce,
// utili per la schiuma, le sponde bagnate e la transizione verso i fondali.
function contours(tiles: Uint8Array) {
  const distance = new Uint8Array(tiles.length).fill(255)
  const other = new Uint8Array(tiles.length)
  let queue: number[] = []
  for (let i = 0; i < tiles.length; i++) {
    const right = i % W === W - 1 ? i - W + 1 : i + 1
    const below = (i + W) % tiles.length
    if (tiles[i] !== tiles[right]) edge(i, right)
    if (tiles[i] !== tiles[below]) edge(i, below)
  }
  function edge(i: number, j: number) {
    distance[i] = distance[j] = 0
    other[i] = tiles[j]
    other[j] = tiles[i]
    queue.push(i, j)
  }
  for (let d = 1; d <= 8; d++) {
    const next: number[] = []
    for (const p of queue) {
      const x = p % W
      visit(x ? p - 1 : p + W - 1, p)
      visit(x === W - 1 ? p - W + 1 : p + 1, p)
      visit((p + W) % tiles.length, p)
      visit(p < W ? p + tiles.length - W : p - W, p)
    }
    function visit(i: number, from: number) {
      if (distance[i] <= d) return
      distance[i] = d
      other[i] = other[from]
      next.push(i)
    }
    queue = next
  }
  return { distance, other }
}

const palette = [
  [0x17537e, 0x195d88, 0x1b638f, 0x1d6a94, 0x1b7299],
  [0x1e90a1, 0x2099a6, 0x21a2aa, 0x27abae, 0x31b4af],
  [0xd2a46a, 0xdbb273, 0xe2bc7c, 0xe8c584, 0xebcc8b],
  [0x286748, 0x2e744c, 0x367f50, 0x418952, 0x509556],
]

/** Un solo disegno a risoluzione nativa, riutilizzato da Pixi a ogni frame. */
export function paintTerrain(map: Terrain): HTMLCanvasElement {
  const { tiles } = map
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const frame = ctx.createImageData(W, H)
  const pixels = frame.data
  const { distance, other } = contours(tiles)
  // Sequenza decorativa separata da quella del motore.
  const random = rng(map.seed ^ 0x54ef)
  const int = (n: number) => Math.floor(random() * n)
  const index = (x: number, y: number) => ((y + H) % H) * W + ((x + W) % W)
  const put = (i: number, c: number) => {
    pixels[i * 4] = c >> 16
    pixels[i * 4 + 1] = (c >> 8) & 255
    pixels[i * 4 + 2] = c & 255
    pixels[i * 4 + 3] = 255
  }
  const clouds = noise(random, 64, 48)
  const patches = noise(random, 16, 10)
  const leavesNoise = noise(random, 5, 4)
  const ripples = noise(random, 20, 3)
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i++) {
      const tile = tiles[i],
        d = distance[i],
        near = other[i]
      const variation =
        clouds(x, y) + 0.55 * patches(x, y) + 0.32 * (tile < 2 ? ripples(x, y) : leavesNoise(x, y))
      const light = Math.min(4, Math.max(0, Math.floor(2.5 + 3.6 * variation + 0.22 * (random() - 0.5))))
      let c = palette[tile][light]
      if (tile === 0) {
        if (d < 3 + variation * 7) c = 0x1c799a
        if (d === 0) c = 0x2189a0
      } else if (tile === 1) {
        if (near === 0 && d < 3 + variation * 5) c = 0x2293a4
        if (near > 1) {
          if (d < 5 + variation * 7) c = 0x38b9b2
          if (d <= 1) c = 0x63cdc0
          if (d === 0 && variation > -0.12) c = 0xbdedd2
        }
      } else if (tile === 2) {
        if (near < 2) {
          if (d < 4 + variation * 4) c = 0xf0d48e
          if (d === 1) c = 0xd8af70
          if (d === 0) c = 0xac895b
        } else {
          if (d < 3 + variation * 4) c = 0xc4995e
          if (d === 0) c = 0x85683f
        }
      } else {
        if (d <= 2 && variation > -0.28) c = 0x69a655
        if (d === 0) c = variation < -0.1 ? 0x3e773e : 0x83b450
      }
      put(i, c)
    }
  }

  function stamp(x: number, y: number, shape: string[], colors: number[]) {
    const flip = random() < 0.5 ? 1 : -1
    const center = Math.floor(Math.max(...shape.map((row) => row.length)) / 2)
    for (let j = 0; j < shape.length; j++) {
      const row = shape[j]
      for (let k = 0; k < row.length; k++) {
        if (row[k] !== ' ') put(index(x + flip * (k - center), y + j - shape.length + 1), colors[+row[k]])
      }
    }
  }

  // Segni minuti a gruppi, allineati orizzontalmente sull'acqua.
  for (let n = 0; n < (W * H) / 93; n++) {
    const x = int(W),
      y = int(H),
      i = index(x, y),
      tile = tiles[i]
    if (tile >= 2) {
      const c = tile === 3 ? (int(2) ? 0x589853 : 0x2d7045) : int(2) ? 0xf6d994 : 0xc89961
      for (let j = 0; j <= 2; j++) {
        const k = index(x + int(7), y + int(4))
        if (tiles[k] === tile) put(k, c)
      }
    } else if (int(4) === 0) {
      const c = tile === 0 ? (int(5) ? 0x267ca2 : 0x4794b6) : int(4) ? 0x3cb7ba : 0x77daca
      const length = 2 + int(6)
      for (let j = 0; j < length; j++) {
        const k = index(x + j, y + +(j > 3 && length > 5))
        if (tiles[k] === tile) put(k, c)
      }
      put(index(x - 2, y + 2), c)
    }
  }
  for (let n = 0; n < (W * H) / 570; n++) {
    const x = int(W),
      y = int(H),
      i = index(x, y)
    if (tiles[i] === 3) {
      stamp(x, y, blades[int(3)], herbs)
      if (int(3) === 0) stamp(x + 5, y + 2, blades[int(3)], herbs)
    } else if (tiles[i] === 1 && other[i] > 1 && distance[i] < 6) {
      stamp(x, y, reeds, rush)
    }
  }
  for (let n = 0; n < (W * H) / 3700; n++) {
    const x = int(W),
      y = int(H),
      i = index(x, y),
      tile = tiles[i]
    if (distance[i] < 4 || tile === 0) continue
    if (tile === 1) {
      if (int(3)) continue
      stamp(x, y, lily, pad)
      stamp(x + 8, y + 3, [' 33', '2222', ' 11'], pad)
    } else if (tile === 2 || int(6) === 0) {
      if (tile === 2 && int(4)) continue
      const colors = tile === 2 ? [0xbb915b, 0x8a6c58, 0xa79172, 0xceb08a, 0xf6d9a8] : rock
      stamp(x, y, stone, colors)
      stamp(x + 6, y + 1, [' 43', '3221', ' 11'], colors)
    } else if (int(2)) {
      if (int(4) === 0 && distance[i] > 8) stamp(x - 9, y - 4, bush, leaves)
      stamp(x, y, int(4) ? bush : fern, leaves)
      if (int(2)) stamp(x + 7, y + 3, fern, herbs)
    } else {
      const colors = [
        0x286246,
        0x23523d,
        0x7caf4e,
        0xe4aa43,
        [0xffe6b1, 0xf48e82, 0xffcb58, 0xdfb2ef][int(4)],
      ]
      stamp(x, y, flower, colors)
      if (int(3)) stamp(x + 5, y + 2, flower, colors)
    }
  }
  ctx.putImageData(frame, 0, 0)
  return canvas
}

/** Versione dimezzata per la vista lontana: il colore prevalente di ogni blocco 2×2. */
export function farTerrain(terrain: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = terrain.width / 2
  canvas.height = terrain.height / 2
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(terrain, 0, 0, canvas.width, canvas.height)
  return canvas
}
