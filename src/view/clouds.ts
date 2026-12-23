import { rng } from '../engine/terrain.ts'
import { BEADS, DROPS, FLAKES, GLOOM, RINGS, ringBox } from './weather.ts'

// Tutto è disegnato in texel del terreno: 1 texel = 0,025 mm, quindi 40 texel fanno un millimetro.
// La luce viene da nord-ovest. I colori sono 0xRRGGBBAA.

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
// Lo stesso, con l'origine al centro.
const around = (half: number, pixel: (x: number, y: number, dither: number) => number) =>
  bitmap(2 * half + 1, 2 * half + 1, (x, y, dither) => pixel(x - half, y - half, dither))

const clear = (color: number, alpha: number) =>
  color * 256 + Math.round(255 * Math.max(0, Math.min(1, alpha)))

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

export const weatherArt: Record<string, HTMLCanvasElement> = {}
const art = weatherArt

// ---- Ombra di una nube: luce che cala, senza contorno. Un pixel copre due texel.

for (const [i, radius] of GLOOM.entries()) {
  const r = radius / 5
  const noise = grain(rng(i * 7919 + 5))
  art['gloom' + i] = around(Math.ceil(r * 1.7), (x, y, dither) => {
    const u = x / r
    const v = y / r
    const d = Math.hypot(u, v) + 0.24 * noise(u * 1.5 + 9, v * 1.5 + 9) + 0.07 * noise(u * 5 + 3, v * 5)
    // Penombra larghissima: da pieno sotto la pioggia a niente ben oltre.
    const k = Math.max(0, Math.min(1, (1.42 - d) / 0.95))
    return clear(0x0b2048, Math.floor(k * k * (3 - 2 * k) * 9 + dither) / 9)
  })
}

// ---- Gocce.

// Una goccia è una lente: scura verso la luce, chiara dalla parte opposta, quasi trasparente in mezzo.
function lens(r: number, laid: boolean) {
  const half = Math.ceil(r * (laid ? 1.35 : 1)) + 1
  return around(half, (x, y, dither) => {
    const u = x / (r + 0.3)
    const v = y / (r + 0.3)
    const d = Math.hypot(u, v)
    if (d > 1) {
      if (!laid) return 0
      const far = Math.hypot(u - 0.16, v - 0.2)
      return far < 1.12 - dither * 0.16 ? 0x0a1a2c58 : 0
    }
    if (r < 3) return x + y < 0 ? 0x2f607890 : x + y > (r > 1 ? 1 : 0) ? 0xd9f2f0d0 : 0xa3cfd670
    // Riflesso del cielo: una finestra tonda e un puntino accanto.
    if (Math.hypot(u + 0.4, (v + 0.44) * 1.15) < 0.17 + 0.3 / r) return 0xffffffff
    if (r > 7 && Math.hypot(u + 0.06, v + 0.66) < 0.07 + 0.2 / r) return 0xf2fcffd0
    const side = u * 0.62 + v * 0.78
    const soft = (dither - 0.5) * 0.09
    if (d > 1 - 1.4 / r) return side > 0.1 + soft ? 0xd4f1eed8 : side > -0.4 + soft ? 0x6fa9bab0 : 0x1a4660b8
    // Falci di luce e d'ombra: quanto si è fuori da un cerchio spostato dalla parte opposta.
    const light = Math.hypot(u + 0.36, v + 0.45) + soft
    const dark = Math.hypot(u - 0.36, v - 0.45) + soft
    if (light > 1.36) return 0xe6faf2b0
    if (light > 1.22) return 0xb9e4e478
    if (light > 1.06) return 0x9fd0da40
    if (dark > 1.36) return 0x0e2f4a70
    if (dark > 1.18) return 0x15405c44
    return 0x8cc0cc20
  })
}
for (const r of DROPS) art['drop' + r] = lens(r, false)
for (let r = 1; r <= BEADS; r++) art['bead' + r] = lens(r, true)
// Ombra tonda che si stringe, e terra bagnata sotto la perla.
for (const r of DROPS)
  art['dim' + r] = around(r + 1, (x, y, dither) =>
    Math.hypot(x, y) / (r + 0.3) < 1 - dither * 0.45 ? 0x0a1830ff : 0,
  )

// Corona di schizzi: un orlo che si apre in punte, ognuna con la sua gocciolina.
// In acqua dentro c'è il cratere; a terra un velo sottile.
for (const r of DROPS.slice(0, 9))
  for (let frame = 0; frame < 3; frame++)
    for (const [name, wet] of [
      ['crown', true],
      ['splat', false],
    ] as const) {
      const random = rng(r * 31 + (wet ? 7 : 19))
      const count = wet ? 9 + Math.floor(random() * 4) : 6 + Math.floor(random() * 3)
      const spikes = Array.from({ length: count }, (_, i) => ({
        angle: ((i + (random() - 0.5) * 0.6) / count) * 6.2832,
        long: wet ? 0.55 + 0.75 * random() : 0.2 + 1.3 * random() ** 1.5,
      }))
      const rim = r * [1.05, 1.4, 1.65][frame]
      const reach = r * [0.3, 0.62, 1][frame]
      const thick = Math.max(0.8, r * [0.17, 0.12, 0.06][frame])
      const half = Math.ceil(rim + reach * 1.4 + r * 0.15) + 2
      art[name + r + '_' + frame] = around(half, (x, y, dither) => {
        const d = Math.hypot(x, y)
        const angle = Math.atan2(y, x)
        const lit = (-x * 0.62 - y * 0.78) / (d || 1) + (dither - 0.5) * 0.3
        for (const s of spikes) {
          let turn = angle - s.angle
          turn -= Math.round(turn / 6.2832) * 6.2832
          const along = Math.cos(turn) * d - rim
          const across = Math.abs(Math.sin(turn) * d)
          const tip = reach * s.long
          if (Math.abs(turn) > 0.7) continue
          // La gocciolina si stacca nell'ultimo fotogramma.
          const ball = Math.max(0.8, r * 0.09)
          const gap = frame ? Math.hypot(along - tip, across) : 9
          if (gap < ball) return lit > -0.2 ? 0xf4fdffee : 0xc4e8eedd
          if (gap < ball + 0.9 && r > 6) return 0x2b617d90
          if (frame < 2 && along > -1 && along < tip && across < thick * 1.1 * (1 - (0.75 * along) / tip))
            return lit > 0 ? 0xe2f8fbdc : 0x9fd3e0c8
        }
        const wave = rim + Math.sin(angle * count) * r * 0.05
        if (Math.abs(d - wave) < thick) {
          if (frame === 2 && Math.sin(angle * 3 + r) + Math.sin(angle * 7) > 0.55) return 0
          return lit > 0.25 ? 0xf2fdffe6 : lit > -0.4 ? 0xb4deead0 : 0x7fbccfc0
        }
        if (d > wave) return 0
        if (wet) {
          // Parete del cratere: buia verso la luce, chiara di fronte.
          const deep = d / wave
          if (lit > 0.1 && deep > 0.5 + dither * 0.25) return 0x07243c90 - frame * 0x20
          if (lit < -0.45 && deep > 0.62 + dither * 0.2) return 0xa5dbe490 - frame * 0x28
          return 0x0b2f4a58 - frame * 0x18
        }
        return dither < 0.35 ? 0xd6f0f058 - frame * 0x14 : 0x9cc8d044 - frame * 0x10
      })
    }

// Anelli sull'acqua: tre archi di trenta gradi, che girati di un quarto alla volta chiudono il cerchio.
for (let i = 0; i < RINGS; i++)
  for (let k = 0; k < 3; k++) {
    const { r, x: left, y: top, w, h } = ringBox(i, k)
    art[`ring${i}_${k}`] = bitmap(w, h, (px, py) => {
      const x = left + px + 0.5
      const y = top + py + 0.5
      if (Math.floor(Math.atan2(y, x) / 0.5236) !== k) return 0
      // Una cresta chiara e, dentro, il cavo scuro che la segue.
      const off = Math.hypot(x, y) - r
      if (Math.abs(off) < 0.75) return 0xe4f8fbff
      return off < 0 && off > (i < 14 ? -2.6 : -1.8) ? 0x08263e70 : 0
    })
  }

// ---- Neve: dendriti a sei rami, da 1 a 2,6 mm. Ogni raggio esiste anche dimezzato, per lo schermo intero.

// Tre fasi: intero, consumato, quasi acqua.
function flake(r: number, kind: number, stage: number) {
  const random = rng(kind * 613 + 77)
  const turn = random() * 1.05
  const bare = 0.16 + 0.1 * random()
  const step = Math.max(3.4, r * (0.12 + 0.05 * random()))
  const wide = 0.42 + 0.26 * random()
  const long = r * [1, 0.86, 0.62][stage]
  const barbs: { at: number; long: number }[] = []
  for (let at = r * bare; at < long - 2; at += step * (0.8 + 0.4 * random()))
    barbs.push({
      at,
      // Rami lunghi a metà braccio, corti alla punta; a fasi alterne come nei fiocchi veri.
      long: Math.min(at * 0.62, (long - at) * wide * (barbs.length % 2 ? 0.7 : 1.25)) * [1, 0.6, 0.25][stage],
    })
  const plate = r * (0.11 + 0.06 * random())
  const thick = r > 28 ? 0.85 : 0.6
  return around(r + 3, (x, y, dither) => {
    const d = Math.hypot(x, y)
    // Sei spicchi specchiati: si disegna mezzo braccio solo.
    let a = Math.atan2(y, x) - turn
    a -= Math.round(a / 1.0472) * 1.0472
    const u = d * Math.cos(a)
    const v = Math.abs(d * Math.sin(a))
    const lit = (-x * 0.62 - y * 0.78) / (d || 1)
    let near = u < long ? v - (u < r * 0.55 ? thick * 0.35 : 0) : Math.hypot(u - long, v)
    for (const b of barbs) {
      const du = u - b.at
      const t = Math.max(0, Math.min(b.long, du * 0.5 + v * 0.866))
      near = Math.min(near, Math.hypot(du - t * 0.5, v - t * 0.866) + 0.12)
    }
    const film = stage && d < long * (stage === 1 ? 0.5 : 0.78) + Math.sin(a * 6) * 1.5
    // La piastra al centro è un esagono sottile, con l'orlo in luce.
    const hex = (u * 0.866 + v * 0.5) / 0.866
    if (hex < plate) return hex > plate - 1.3 ? 0xf6fcffff : v < 0.7 ? 0xeef9fef0 : 0xb5d9e8a8
    // Le nervature brillano, i rami sono ghiaccio trasparente.
    if (near < thick) return v < 0.8 ? 0xf6fcfffa : lit > 0 ? 0xe2f3faec : 0xbcdcebe4
    if (near < thick + 0.8) return lit > 0 ? 0xa9d0e060 : 0x4f86a878
    if (film) return dither < 0.4 ? 0xd2eef270 : 0x8fc0d058
    return 0
  })
}
for (const [i, r] of FLAKES.entries())
  for (let stage = 0; stage < 3; stage++) {
    art[`flake${i}_${stage}`] = flake(r, i, stage)
    art[`flakeFar${i}_${stage}`] = flake(Math.round(r / 2), i, stage)
  }

// ---- Tratti sottili: brina, ghiaccio, crepe.

function strokes(width: number, height: number) {
  const cells = new Uint8Array(width * height)
  return {
    cells,
    line(x: number, y: number, angle: number, long: number, bend: number, tone: (t: number) => number) {
      for (let s = 0; s <= long; s += 0.5) {
        const px = Math.round(x)
        const py = Math.round(y)
        if (px >= 0 && py >= 0 && px < width && py < height) {
          const i = py * width + px
          cells[i] = Math.max(cells[i], tone(s / long))
        }
        x += Math.cos(angle) * 0.5
        y += Math.sin(angle) * 0.5
        angle += bend * 0.5
      }
    },
  }
}

// Brina: aghi corti a ventaglio e felci dal gambo ricurvo, da 0,3 a 2 mm. Più freddo, più barbe.
const rimeTones = [0, 0x8fb9cc70, 0xc2deeaa8, 0xf0fafee8]
for (let shape = 0; shape < 6; shape++)
  for (let level = 0; level < 3; level++)
    for (const [name, size] of [
      ['fern', 80],
      ['needle', 26],
    ] as const) {
      const random = rng(shape * 101 + (size > 40 ? 9 : 23))
      const s = strokes(size, size)
      const aim = (shape / 6) * 6.2832 + random() * 0.8
      const grow = [0.5, 0.75, 1][level]
      if (name === 'needle') {
        const count = 3 + level * 2 + Math.floor(random() * 3)
        for (let i = 0; i < count; i++) {
          const a = aim + ((i + random() * 0.7) / count - 0.5) * 2.6
          s.line(size / 2, size / 2, a, (4 + random() * 9) * (0.7 + 0.3 * grow), 0, (t) =>
            t > 0.65 ? 1 : i % 2 ? 2 : 3,
          )
        }
      } else {
        const stems = 1 + (shape % 3 === 0 ? 1 : 0)
        for (let n = 0; n < stems; n++) {
          const long = size * grow * (n ? 0.55 : 0.86)
          const bend = (random() < 0.5 ? -1 : 1) * (0.008 + random() * 0.022)
          let angle = aim + n * 0.75
          let x = size / 2 - Math.cos(aim) * size * 0.43 * grow
          let y = size / 2 - Math.sin(aim) * size * 0.43 * grow
          for (let at = 0; at < long; at += 4) {
            const t = at / long
            // Barbe corte alla base, lunghe a un terzo, nulle in punta.
            const barb = long * 0.3 * Math.min(1, t * 4 + 0.25) * (1 - t) ** 0.8 * (0.75 + 0.5 * random())
            for (const side of [-1, 1]) {
              if (random() < 0.12) continue
              const lean = angle + side * 1.02
              s.line(x, y, lean, barb, -side * 0.012, (u) => (u > 0.7 ? 1 : 2))
              if (level && barb > 8)
                for (let k = 4; k < barb - 2; k += 4)
                  s.line(x + Math.cos(lean) * k, y + Math.sin(lean) * k, angle, (barb - k) * 0.35, 0, () => 1)
            }
            s.line(x, y, angle, 4, bend, () => (t > 0.85 ? 2 : 3))
            for (let k = 0; k < 8; k++) {
              x += Math.cos(angle) * 0.5
              y += Math.sin(angle) * 0.5
              angle += bend * 0.5
            }
          }
        }
      }
      art[name + shape + level] = bitmap(size, size, (x, y) => rimeTones[s.cells[y * size + x]])
    }

// Fra i due centri più vicini passa una crepa: la distanza vale zero proprio lì.
function mosaic(seed: number, pitch: number, bend = 1.6) {
  const random = rng(seed)
  const points = Array.from({ length: 256 }, () => [random(), random()])
  const warp = grain(random)
  return (x: number, y: number) => {
    x += warp(x / 7, y / 7) * bend
    y += warp(x / 7 + 11, y / 7) * bend
    const i = Math.floor(x / pitch)
    const j = Math.floor(y / pitch)
    let first = 1e9
    let second = 1e9
    let plate = 0
    for (let v = j - 1; v <= j + 1; v++)
      for (let u = i - 1; u <= i + 1; u++) {
        const id = (v & 15) * 16 + (u & 15)
        const d = Math.hypot(
          (u + 0.15 + points[id][0] * 0.7) * pitch - x,
          (v + 0.15 + points[id][1] * 0.7) * pitch - y,
        )
        if (d < first) {
          second = first
          first = d
          plate = id
        } else if (d < second) second = d
      }
    return { gap: second - first, plate }
  }
}

for (let shape = 0; shape < 4; shape++) {
  // Fango che asciuga: crepe di un texel (0,025 mm) attorno a zolle di 0,3-0,5 mm, che si perdono ai bordi.
  // Ruotata a ogni variante e ben ondulata: le crepe non seguono mai la griglia dello schermo.
  const net = mosaic(shape * 71 + 3, 14, 4)
  const [cos, sin] = [Math.cos(0.5 + shape * 0.7), Math.sin(0.5 + shape * 0.7)]
  const mud = (x: number, y: number) => net(x * cos - y * sin + 400, x * sin + y * cos + 400)
  const fray = grain(rng(shape * 37 + 5))
  art['drySoil' + shape] = around(34, (x, y, dither) => {
    const d = Math.hypot(x, y * 1.15) / 33 + 0.3 * fray(x / 11 + 9, y / 11 + 9)
    if (d > 1) return 0
    const { gap } = mud(x, y)
    const open = Math.min(0.95, 0.3 + 0.9 * (1 - d) + 0.7 * fray(x / 8 + 3, y / 8))
    if (gap < open) return gap < 0.3 ? 0x33241c98 : 0x4a352766
    // L'orlo della zolla verso la luce si solleva appena.
    if (mud(x - 1, y - 1).gap < open) return 0xe8d6b02c
    return dither < 0.5 - d * 0.6 ? 0xb09a7424 : 0
  })
  // Ghiaccio del ripiego: lastre sottili cresciute per aghi, tagliate dritte.
  const ice = rng(shape * 53 + 11)
  const sides = Array.from({ length: 6 }, (_, i) => ({
    a: ((i + ice() * 0.6) / 6) * 6.2832,
    r: 15 + ice() * 6,
  }))
  const grainAngle = ice() * 3.14
  const slab = (small: number) => (x: number, y: number, dither: number) => {
    x *= small
    y *= small
    const inside = Math.min(...sides.map((s) => s.r - x * Math.cos(s.a) - y * Math.sin(s.a)))
    if (inside < 0) return 0
    if (inside < small)
      return x + y < 0 ? (small > 1 ? 0xd6eef5e0 : 0xf2fcfff0) : small > 1 ? 0x9cc6dad8 : 0x6fa3c0e0
    const across = x * Math.sin(grainAngle) - y * Math.cos(grainAngle)
    const along = x * Math.cos(grainAngle) + y * Math.sin(grainAngle)
    const needle =
      Math.sin(across * 1.1 + 3 * Math.sin(across * 0.31)) + 0.4 * Math.sin(along * 0.22 + across)
    return needle > 1.05 ? 0xe4f5fae8 : needle + dither * 0.3 < -0.9 ? 0x9cc6dad8 : 0xb9dce9d8
  }
  art['floe' + shape] = around(23, slab(1))
  art['iceShard' + shape] = around(12, slab(2))
}
