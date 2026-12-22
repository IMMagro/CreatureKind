import { paint } from './icons.ts'

// Il fondale ha le ciotole piene; terrarium.ts ne ridisegna l'interno quando le scorte calano.
function bowl(water: boolean) {
  const rim = water
    ? { s: '#234b83', b: '#478dd1', l: '#8fddfb', w: '#e1ffff', d: '#304261' }
    : { s: '#8f4037', b: '#d86c3b', l: '#ffb85d', w: '#ffe6ad', d: '#693d38' }
  const contents = water
    ? `      kkkkkkkkkkkk
   kkkwwwwwwwwwwllkkk
  kwaattttttttttttaalk
 kwattffftttttttttttabk
 kwattttttttttttffttabk
 kllaattttttttttttaalbk
  kllllddaaaaaaaalllsk`
    : `      kkkkkhhkkkkk
   kkkwhh gghg yywkkk
  kwwhgghhggyghhrglllk
 kwlghhggyyrrgghhhgdlbk
 kwgghygggrrgghgggrrgbk
 kllgggghhgghhygggrglbk
  klllldggggggggggllsk`
  return paint(contents + `
  kbllwwwwwwwwllllbbsk
   kbbllllllllllbbssk
   ksbbbbbbbbbbbssssk
    kssbbbbbbbsssssk
     kksssssssssskk
       kkkkkkkkkk`, {
    ...rim,
    k: '#182537', a: '#238cce', t: '#56dafa', f: '#f7ffff',
    g: '#489338', h: '#a4dd46', y: '#ffda58', r: '#f06640',
  })
}

// Una sola texture a risoluzione nativa. Il seme decorativo non influisce sul mondo.
export function paintGreenhouse(bowls: { water?: number; food: number }) {
  const forest = document.createElement('canvas')
  forest.width = 324
  forest.height = 128
  const g = forest.getContext('2d')!
  g.imageSmoothingEnabled = false
  let seed = 269
  const rnd = (n: number) => {
    seed = (seed * 16807) % 2147483647
    return Math.floor((seed * n) / 2147483647)
  }
  function tile(x: number, y: number, w: number, h: number, color: string) {
    g.fillStyle = color
    g.fillRect(Math.floor(x), Math.floor(y), w, h)
  }
  function oval(x: number, y: number, w: number, h: number, color: string) {
    for (let dy = -h; dy <= h; dy++) {
      const dx = Math.round(w * Math.sqrt(1 - (dy * dy) / (h * h)))
      tile(x - dx, y + dy, dx * 2 + 1, 1, color)
    }
  }

  // Bosco su tre piani dietro la vetrata.
  const light = ['#205369', '#256570', '#2b7979', '#398e81', '#57a58a', '#88bd87', '#a0d587', '#c6df88', '#b1cb76']
  light.forEach((c, i) => tile(0, i * 10, 324, 10, c))
  const trees = [
    ['#286873', '#3d8b7e'],
    ['#20576a', '#29756d'],
    ['#12445a', '#165866'],
  ]
  trees.forEach(([dark, green], k) => {
    for (let x = -15; x < 350; x += 14 + rnd(26)) {
      const y = 45 + k * 8 + rnd(15)
      if (k === 2 && x > 54 && x < 220) continue
      const w = 4 + rnd(6)
      tile(x, 0, w, y, dark)
      tile(x, 0, 2, y, green)
      const h = rnd(22), side = rnd(2) ? -1 : 1
      for (let j = 0; j < 14; j++) tile(x + w / 2 + j * side, h + 12 - j, 3, 3, dark)
      for (let j = 0; j < 24; j++) {
        const a = x + rnd(46) - 24, b = y - rnd(9), r = 4 + rnd(6)
        oval(a, b, r, 6, green)
        oval(a, b + 2, r, 6, dark)
      }
    }
  })
  for (let x = 0; x <= 324; x += 54) {
    tile(x - 1, 0, 3, 72, '#12414d')
    tile(x - 1, 0, 1, 72, '#529599')
    for (let j = 0; j < 20; j++) {
      tile(x - j, 38 - j, 2, 2, '#17464d')
      tile(x + j, 38 - j, 2, 2, '#17464d')
    }
  }
  tile(0, 17, 324, 3, '#163e4d')
  tile(0, 17, 324, 1, '#558e93')
  for (let i = 0; i < 144; i++) {
    const x = rnd(324), y = 58 + rnd(12), r = 5 + rnd(8)
    oval(x, y, r, 5, '#449466')
    oval(x, y + 2, r, 5, '#2c7858')
  }
  for (const j of [43, 59, 91, 157, 221, 240, 290, 301])
    for (let y = 0; y < 68; y++) tile(j - Math.floor(y * 0.6), y, j === 59 ? 4 : 11, 1, '#e6ffac10')
  for (let i = 0; i < 40; i++) {
    const x = rnd(324), y = rnd(55) + 11
    tile(x, y, 1, 1, '#fbffa6')
    if (i % 6 === 0) oval(x, y, 2, 2, '#eeff9933')
  }

  // Sentiero asciutto e sezione del terreno.
  for (let x = 0; x < 324; x++) {
    const y = 65 + Math.round(3 * Math.sin(x / 17) + 2 * Math.sin(x / 7)) + rnd(2)
    tile(x, y, 1, 63, '#7cb34f')
    tile(x, y, 1, 2, '#b3d767')
    tile(x, y + 6 + rnd(5), 1, 53, '#559341')
    tile(x, y + 11 + rnd(4), 1, 50, '#386a43')
    const a = 78 + Math.round(2 * Math.sin(x / 19) + 2 * Math.sin(x / 6)) + rnd(2)
    tile(x, a, 1, 47, '#d7ad69')
    tile(x, a, 1, 2, '#a78155')
    tile(x, a + 4 + rnd(3), 1, 20, '#ebc882')
    const b = 104 + Math.round(2 * Math.sin(x / 8) + 3 * Math.sin(x / 21)) + rnd(2)
    tile(x, b, 1, 30, '#54383b')
    tile(x, b, 1, 12 + rnd(5), '#7a4e41')
    tile(x, b, 1, 6 + rnd(5), '#a16846')
    tile(x, b, 1, 3 + rnd(2), '#325539')
    tile(x, b - 2, 1, 3, '#549344')
    tile(x, b - 2, 1, 1, '#9ccf56')
  }
  for (let i = 0; i < 170; i++) {
    tile(rnd(324), 68 + rnd(8), 1 + rnd(3), 1, ['#a5cf61', '#7fbc52', '#418349'][rnd(3)])
    tile(rnd(324), 86 + rnd(14), 1 + rnd(3), 1, ['#d9b36f', '#ba915c', '#fbe19e'][rnd(3)])
    tile(rnd(324), 110 + rnd(16), 1 + rnd(4), 1 + rnd(2), ['#35273366', '#f0a96455', '#33253a55'][rnd(3)])
  }
  for (const [x, y, w, h] of [
    [9, 83, 12, 16], [22, 85, 7, 8], [281, 83, 17, 18], [300, 87, 11, 12],
    [264, 85, 7, 8], [94, 101, 5, 4], [147, 100, 4, 4], [58, 105, 6, 4],
  ]) {
    oval(x, y, w + 1, 2, '#2a433a99')
    oval(x, y - h / 2, w, h / 2, '#354658')
    oval(x - 1, y - h / 2 - 1, w - 1, h / 2, '#567282')
    oval(x - 2, y - h / 2 - 2, w - 2, h / 2 - 1, '#8ba69d')
    tile(x - w + 4, y - h - 1, w - 2, 1, '#c9d6ac')
  }

  // Felci e vasi sospesi.
  const greens = [
    ['#1b6751', '#32945e', '#71c467'],
    ['#387443', '#79af41', '#b9d951'],
    ['#155652', '#277d5f', '#46aa69'],
  ]
  function fern(x: number, y: number, r: number, p: number) {
    const pal = greens[p]
    for (let i = 0; i < 9; i++) {
      const d = (i % 2 ? 1 : -1) * (0.18 + 0.82 * (1 - i / 9)), h = r * (0.45 + i * 0.07) + rnd(3)
      for (let j = 0; j < h; j++) {
        const t = j / h, fx = x + d * (j + j * t * 0.8), fy = y - j + (1 - i / 9) * j * t * 0.55
        const w = Math.max(1, Math.round(r * 0.095 * Math.sin(t * Math.PI)))
        tile(fx - w, fy, w * 2, 1, pal[0])
        tile(fx - w, fy, w, 1, t > 0.72 ? pal[2] : pal[1])
      }
    }
  }
  for (const [x, y, r, p] of [
    [11,77,32,2], [32,78,17,0], [44,79,8,1], [312,81,39,2], [294,82,27,0], [263,80,16,1],
    [249,81,8,0], [240,81,6,0], [311,104,27,1], [288,101,12,0], [272,107,9,2], [322,106,38,2],
    [222,83,11,1], [83,81,10,0], [88,83,7,1], [3,86,17,1], [24,87,7,1], [249,100,19,2],
    [229,99,10,1], [214,104,10,0], [12,109,15,2], [29,110,8,1], [61,107,6,0], [149,104,6,1],
    [92,105,4,0], [254,107,25,0],
  ]) fern(x, y, r, p)
  for (const [x, y] of [[34,82],[40,80],[242,84],[261,81],[226,100],[218,101],[94,82],[99,83],[304,91],[292,93],[284,99],[312,104],[22,106]]) {
    tile(x,y-5,1,5,'#519345')
    tile(x-1,y-6,3,3,'#fff7c0')
    tile(x,y-5,1,1,'#f98b46')
  }
  for (let i = 0; i < 16; i++) {
    const x = rnd(324), h = 5 + rnd(19)
    if (x > 85 && x < 238) continue
    tile(x, 0, 1, h, '#134c43')
    for (let j = 1; j < h; j += 3) {
      const side = j % 2 ? 1 : -1
      tile(x + side, j, 2, 2, '#226949')
      tile(x + 2 * side, j + 1, 1, 2, '#60a54d')
    }
  }
  for (let i = 0; i < 70; i++) {
    const x = rnd(324), y = rnd(9) - 4
    oval(x, y, 4 + rnd(6), 6, '#123f41')
    oval(x, y - 2, 4 + rnd(5), 4, '#1b6350')
  }
  for (const x of [43, 109, 270, 297]) {
    const l = 6 + rnd(12)
    tile(x, 19, 1, l, '#172f3a')
    for (let i = 0; i < 5; i++) tile(x - 6 + i, 19 + l + i, 13 - 2 * i, 1, i < 2 ? '#f7a460' : '#a35e45')
    fern(x, 18 + l, 8, 0)
    for (let i = 0; i < 10; i++) tile(x + 4 + (i % 2), 19 + l + i, 2, 1, i % 2 ? '#568f46' : '#abd156')
  }
  // Lanterne spente: la loro luce arriva con la sera.
  for (const { x, y } of lamps) {
    const top = y + 8
    tile(x, 19, 1, top - 22, '#172f3a')
    tile(x - 1, top - 4, 3, 1, '#172f3a')
    tile(x - 3, top - 3, 7, 1, '#2b4650')
    tile(x - 2, top - 2, 5, 5, '#c9a35e')
    tile(x - 2, top - 2, 1, 5, '#2b4650')
    tile(x + 2, top - 2, 1, 5, '#2b4650')
    tile(x - 3, top + 3, 7, 1, '#2b4650')
  }
  for (const [x, water] of [[bowls.water, true], [bowls.food, false]] as const) {
    if (x === undefined) continue
    tile(x - 13, 98, 26, 3, '#3c262954')
    tile(x - 9, 101, 18, 1, '#3c262938')
    g.drawImage(bowl(water), x - 16, 83, 32, 17)
  }
  return forest
}

/** Centro delle lanterne sulla tela della serra, che parte 8 pixel più in basso del fondale. */
export const lamps = [{ x: 81, y: 27 }, { x: 162, y: 23 }, { x: 243, y: 27 }]

/** La vasca delle specie d'acqua: il livello dell'acqua è la scorta stessa. */
export const pool = { x: 130, y: 81, rx: 64, ry: 12 }
/** Semiassi dello specchio d'acqua a un certo livello, da 0 a 1. */
export function surface(level: number) {
  const k = level <= 0 ? 0 : 0.35 + 0.65 * level
  return { rx: Math.round((pool.rx - 4) * k), ry: Math.max(0, Math.round((pool.ry - 2) * k)), y: pool.y + 1 }
}
export function paintPool(level: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 324
  canvas.height = 108
  const g = canvas.getContext('2d')!
  // Il bordo ondeggia un poco, così non sembra un'ellisse perfetta.
  const blob = (y: number, rx: number, ry: number, color: string, from = -ry, to = ry) => {
    g.fillStyle = color
    for (let dy = from; dy <= to; dy++) {
      const dx = rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / ((ry + 0.5) * (ry + 0.5))))
      const a = Math.round(dx + 1.5 * Math.sin(dy * 0.9)),
        b = Math.round(dx + 1.5 * Math.sin(dy * 0.7 + 2))
      g.fillRect(pool.x - a, y + dy, a + b + 1, 1)
    }
  }
  blob(pool.y, pool.rx + 2, pool.ry + 1, '#a78155')
  blob(pool.y, pool.rx, pool.ry, '#7a4e41')
  blob(pool.y + 1, pool.rx - 2, pool.ry - 1, '#94644a')
  // Fango crepato, visibile quando l'acqua cala.
  g.fillStyle = '#6b4239'
  for (const [x, y] of [[-46, 2], [-31, -4], [-22, 5], [-8, -1], [6, 6], [14, -5], [27, 2], [41, -2], [49, 3]])
    for (let i = 0; i < 7; i++) g.fillRect(pool.x + x + i, pool.y + y + [0, 0, 1, 1, 0, -1, -1][i], 1, 1)
  const { rx, ry, y } = surface(level)
  if (level > 0) {
    blob(y, rx + 1, ry, '#1b5f9c')
    blob(y, rx, ry, '#2f9ed6', -ry + 1)
    blob(y, rx - 4, ry - 2, '#49b8ee')
    g.fillStyle = '#8fe4fb'
    for (const [u, v, w] of [[-0.6, -0.3, 9], [-0.2, -0.65, 13], [0.35, -0.4, 8], [0.62, 0.1, 6], [-0.42, 0.4, 7], [0.1, 0.55, 11]])
      g.fillRect(Math.round(pool.x + u * rx), Math.round(y + v * ry), Math.max(2, Math.round(w * (rx / pool.rx))), 1)
  }
  // Sassi e canne sul bordo.
  for (const [x, y, r] of [[-63, 4, 4], [-55, 9, 3], [58, 8, 4], [63, 1, 3], [-30, 12, 3]]) {
    const u = pool.x + x, v = pool.y + y
    g.fillStyle = '#354658'
    g.fillRect(u - r, v - 1, r * 2 + 1, 3)
    g.fillStyle = '#567282'
    g.fillRect(u - r + 1, v - 2, r * 2 - 1, 3)
    g.fillStyle = '#8ba69d'
    g.fillRect(u - r + 1, v - 2, r, 1)
  }
  for (const [x, h] of [[-58, 17], [-55, 23], [-51, 14], [-48, 19]]) {
    g.fillStyle = '#32945e'
    g.fillRect(pool.x + x, pool.y - 6 - h, 1, h + 3)
    g.fillStyle = '#71c467'
    g.fillRect(pool.x + x + 1, pool.y - 2 - h / 2, 1, 5)
    if (h > 16) {
      g.fillStyle = '#7a4e41'
      g.fillRect(pool.x + x - 1, pool.y - 6 - h, 3, 6)
    }
  }
  return canvas
}
