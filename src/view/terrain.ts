import { COLS as W, ROWS as H, rng, type Terrain } from '../engine/terrain.ts'
import { contours, depth, moisture, noise, type Random } from './terrain-fields.ts'
import * as flora from './terrain-flora.ts'
import type { Shape } from './terrain-flora.ts'

// Rampe dal buio alla luce: ombre verso il blu, luci verso il giallo.
const grass = [
  [0x24604f, 0x2b6d50, 0x357b53, 0x458957, 0x5b985a],
  [0x37734a, 0x43814b, 0x528f4d, 0x669d51, 0x7eab58],
  [0x69894a, 0x82964a, 0x9ba34f, 0xb4b157, 0xcbc165],
]
const sand = [0xc29463, 0xd0a56d, 0xddb678, 0xe7c586, 0xf0d396]
const shallow = [0x62c0b3, 0x46b0ad, 0x34a0a6, 0x298f9e]
const deep = [0x1f7698, 0x1b668c, 0x19577f, 0x184a72]
const rock = [0x3c4a58, 0x54636c, 0x758284, 0x9aa29a, 0xbfc1ac]
const pebble = [0x80685a, 0x9a8069, 0xb59b7e, 0xd2bb98, 0xeedcb6]
const sunken = [0x23808f, 0x2a8b96, 0x389b9f, 0x52adaa, 0x6cbdb3]
const rush = [0x24564b, 0x2f6b4a, 0x4b8650, 0x7ba359, 0x7d4c38]
const pad = [0x1e6a62, 0x27775c, 0x388a5b, 0x55a064, 0x7db56f]
const blooms = [
  [0xf3ead0, 0xd9a94c],
  [0xd98fa0, 0xf0d9b0],
  [0xe2b75a, 0xb87a3a],
  [0xa793cf, 0xe8d8e4],
]

const bayer = Float32Array.from(
  [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
  (n) => (n + 0.5) / 16 - 0.5,
)
// Pixel a 32 bit, opaco (byte nell'ordine rosso, verde, blu, alfa).
const pack = (c: number) => ((255 << 24) | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0
const packed = (list: number[]) => Uint32Array.from(list, pack)
const clamp = (v: number, max: number) => (v < 0 ? 0 : v > max ? max : v | 0)
// Ombra trasparente: scurisce ciò che c'è sotto e lo vira al blu.
const shade = (c: number) =>
  ((255 << 24) |
    ((((c >> 16) & 255) * 0.8 + 6) << 16) |
    ((((c >> 8) & 255) * 0.72) << 8) |
    ((c & 255) * 0.62)) >>>
  0

/** Il terreno intero come pixel RGBA a 32 bit: dipende solo dalla mappa e dal suo seed. */
export function cookTerrain(map: Terrain): Uint32Array {
  const pixels = new Uint32Array(W * H)
  // Sequenza decorativa separata da quella del motore.
  const random = rng(map.seed ^ 0x54ef)
  const land = contours(map.tiles)
  const look = paintGround(map, pixels, random, land)
  plant(map, pixels, random, land, look)
  return pixels
}

type Land = ReturnType<typeof contours>

// Restituisce famiglia*8+luce del prato, per intonare i ciuffi al fondo.
function paintGround({ tiles }: Terrain, pixels: Uint32Array, random: Random, { distance, other }: Land) {
  const look = new Uint8Array(tiles.length)
  const ramps = grass.map(packed),
    sands = packed(sand),
    lows = packed(shallow),
    highs = packed(deep)
  const [lip, lipLight, soil1, soil2, soil3] = [0x3d6b43, 0xa6ba62, 0x9a7048, 0x7f583f, 0x65463b].map(pack)
  const [sandShade, sandSide, wet, wetLight, step] = [0xb0835d, 0xc4955f, 0xbd9367, 0xcca577, 0x8f7058].map(
    pack,
  )
  const [edge, edgeShade, edgeShade2, sill, bed] = [0x9ee0c8, 0x2c8f99, 0x43abab, 0x31a0a7, 0x68c4b0].map(
    pack,
  )
  const row = () => new Float32Array(W)
  const [damp, sea, broad, patch, mid, fine, wave, relief] = [
    row(),
    row(),
    row(),
    row(),
    row(),
    row(),
    row(),
    row(),
  ]
  const fields = [
    [moisture({ tiles } as Terrain), damp],
    [depth({ tiles } as Terrain), sea],
    [noise(random, 128, 96), broad],
    [noise(random, 64, 40), patch],
    [noise(random, 32, 24), mid],
    [noise(random, 8, 6), fine],
    [noise(random, 20, 4), wave],
    [noise(random, 80, 48), relief],
  ] as const
  // Righe trascorse dall'ultimo prato e dall'ultima terra lungo ogni colonna: danno spessore alle sponde.
  const turf = new Uint8Array(W).fill(99),
    ground = new Uint8Array(W).fill(99)
  const fall = (x: number, tile: number) => {
    turf[x] = tile === 3 ? 0 : Math.min(99, turf[x] + 1)
    ground[x] = tile > 1 ? 0 : Math.min(99, ground[x] + 1)
  }
  for (let y = H - 12; y < H; y++) for (let x = 0; x < W; x++) fall(x, tiles[y * W + x])

  for (let y = 0, i = 0; y < H; y++) {
    for (const [fill, out] of fields) fill(y, out)
    const below = y < H - 1 ? W : W - W * H
    for (let x = 0; x < W; x++, i++) {
      const tile = tiles[i],
        d = distance[i],
        near = other[i]
      fall(x, tile)
      const b = bayer[(y & 3) * 4 + (x & 3)]
      if (tile === 3) {
        const v = damp[x] + 0.3 * broad[x] + 0.24 * patch[x] + 0.13 * mid[x] + 0.09 * fine[x] + 0.035 * b
        const family = v > 0.46 ? 0 : v > 0.07 ? 1 : 2
        const light = clamp(2.4 + 2.3 * relief[x] + 1.9 * mid[x] + 1.1 * fine[x] + 0.3 * b, 4)
        look[i] = family * 8 + light
        let c = ramps[family][light]
        // Orlo illuminato dove il prato si affaccia sulla sabbia.
        if (near === 2) {
          if (d === 0) c = tiles[i + below] === 2 || fine[x] > -0.1 ? lipLight : ramps[family][4]
          else if (d === 1) c = ramps[family][Math.min(4, light + 1)]
        }
        pixels[i] = c
      } else if (tile === 2) {
        const g = turf[x],
          thick = fine[x] > 0 ? 4 : 3
        const v = 2.2 + 1.5 * relief[x] + 1.5 * mid[x] + 1.2 * fine[x]
        let c = sands[clamp(v + 0.45 * b, 4)]
        if (g <= thick)
          c =
            g === 1 && fine[x] < 0.12 ? lip : g === thick ? soil3 : g === 2 ? soil1 : g === 1 ? soil1 : soil2
        else if (g <= thick + 2) c = g === thick + 1 || b > 0 ? sandShade : c
        else if (near === 3 && d < 2) c = d === 0 || b > 0 ? sandSide : c
        else if (near < 2 && d < 5) {
          if (tiles[i + below] < 2) c = step
          else if (d < 3 + 3 * mid[x]) c = wet
          else if (d < 4 + 3 * mid[x] + 2 * b) c = wetLight
        } else if (d > 2 && relief[x] + 0.5 * mid[x] > -0.06) {
          // Increspature del vento: cresta chiara e solco sotto, spezzate dal rumore.
          const crest = (y + Math.floor(7 * mid[x] + 5 * relief[x] + 42)) % 6
          if (wave[x] + 0.3 * fine[x] > 0.02) {
            if (crest === 0) c = sands[clamp(v + 1.1, 4)]
            else if (crest === 1) c = sands[clamp(v - 0.9, 4)]
          }
        }
        pixels[i] = c
      } else if (tile === 1) {
        const s = ground[x]
        const v = 4.6 * sea[x] - 0.55 + 0.7 * mid[x] + 0.5 * wave[x]
        const band = clamp(v + 0.55 * b, 3)
        let c = lows[band]
        // Lingue di sabbia chiara sul fondo basso.
        if (band && band < 3 && relief[x] + 0.6 * mid[x] + 0.3 * fine[x] + 0.05 * b > 0.27) c = lows[band - 1]
        if (near > 1) {
          if (s === 1) c = edgeShade
          else if (s === 2) c = b > -0.2 ? edgeShade2 : c
          else if (d === 0) c = edge
          else if (d === 1) c = bed
          else if (d === 2 && b > 0 && band) c = bed
        } else if (near === 0 && d === 0) c = sill
        pixels[i] = c
      } else {
        const v = 7.5 * (sea[x] - 0.64) + 0.5 * mid[x] + 0.6 * wave[x] + 1.3 * relief[x]
        pixels[i] = highs[clamp(v + 0.55 * b, 3)]
      }
    }
  }
  return look
}

type Stamp = { x: number; y: number; shape: Shape; colors: Uint32Array; flip: boolean }

function plant(
  map: Terrain,
  pixels: Uint32Array,
  random: Random,
  { distance, other }: Land,
  look: Uint8Array,
) {
  const { tiles } = map
  const int = (n: number) => Math.floor(random() * n)
  const pick = <T>(list: readonly T[]) => list[int(list.length)]
  const index = (x: number, y: number) => ((y + H) % H) * W + ((x + W) % W)
  const ramps = grass.map(packed),
    leaves = flora.leaf.map(packed),
    fronds = flora.frond.map(packed),
    sands = packed(sand)
  const rocks = packed(rock),
    pebbles = packed(pebble),
    stonesUnder = packed(sunken),
    rushes = packed(rush),
    pads = packed(pad)
  const stamps: Stamp[] = []
  const put = (x: number, y: number, shape: Shape, colors: Uint32Array) =>
    stamps.push({ x, y, shape, colors, flip: random() < 0.5 })
  const family = (i: number) => look[i] >> 3
  // Un punto a caso dentro una chiazza ellittica, più fitta al centro.
  const around = (x: number, y: number, r: number) => {
    const a = random() * 2 * Math.PI,
      q = random() ** 0.7 * r
    return [Math.round(x + Math.cos(a) * q), Math.round(y + Math.sin(a) * q * 0.62)] as const
  }
  const spots = (every: number, tile: number, use: (x: number, y: number, i: number) => void) => {
    for (let n = (W * H) / every; n > 0; n--) {
      const x = int(W),
        y = int(H),
        i = index(x, y)
      if (tiles[i] === tile) use(x, y, i)
    }
  }

  // Fili d'erba a chiazze, una tinta sopra o sotto il fondo: niente puntini sparsi.
  spots(950, 3, (x, y) => {
    const r = 10 + int(22),
      count = 5 + int(r)
    for (let n = 0; n < count; n++) {
      const [px, py] = around(x, y, r)
      const i = index(px, py)
      if (tiles[i] !== 3 || distance[i] < 3) continue
      const ramp = ramps[family(i)],
        light = look[i] & 7
      const up = ramp[Math.min(4, light + 1)],
        down = ramp[Math.max(0, light - 1)]
      pixels[i] = pixels[index(px + 2, py)] = up
      pixels[index(px + 1, py + 1)] = pixels[index(px, py + 1)] = down
      if (n % 3 === 0) pixels[index(px, py - 1)] = up
    }
  })

  const shrubs = [
    [4, 3],
    [5, 3],
    [6, 4],
    [7, 4],
    [8, 5],
    [6, 3],
    [9, 5],
    [5, 4],
  ].map(([rx, ry]) => flora.shrub(random, rx, ry))
  // Boschetti: un cuore di cespugli, felci all'umido o ciuffi alti al secco, poi radura.
  spots(15000, 3, (x, y, home) => {
    const kind = family(home),
      r = 16 + int(34)
    const taken: [number, number][] = []
    for (let n = Math.round(r * (kind === 2 ? 0.3 : 0.5)); n > 0; n--) {
      const [px, py] = around(x, y, r)
      const i = index(px, py)
      if (tiles[i] !== 3 || distance[i] < 9) continue
      if (taken.some(([a, c]) => Math.abs(a - px) < 9 && Math.abs(c - py) < 5)) continue
      taken.push([px, py])
      const dress = leaves[family(i)]
      const roll = random()
      if (family(i) === 2) put(px, py, roll < 0.3 ? pick(shrubs) : pick(flora.tussocks), dress)
      else if (roll < (family(i) ? 0.72 : 0.45)) put(px, py, pick(shrubs), dress)
      else put(px, py, pick(flora.ferns), fronds[family(i)])
    }
  })
  // Ciuffi fra una macchia e l'altra, radi e a coppie.
  spots(2600, 3, (x, y, i) => {
    if (distance[i] < 6) return
    const colors = leaves[family(i)]
    put(x, y, family(i) === 2 && int(2) ? pick(flora.tussocks) : pick(flora.blades), colors)
    if (int(2)) put(x + 5 + int(4), y + int(4), pick(flora.blades), colors)
  })
  // Fiori: ogni chiazza ha un colore solo.
  spots(17000, 3, (x, y, home) => {
    const [petal, heart] = blooms[family(home) === 2 ? pick([0, 2, 2]) : pick([0, 1, 3, 3])]
    const r = 8 + int(18)
    const taken = new Set<number>()
    for (let n = 6 + r; n > 0; n--) {
      const [px, py] = around(x, y, r)
      const i = index(px, py)
      const cell = index(px & ~3, py & ~3)
      if (tiles[i] !== 3 || distance[i] < 6 || taken.has(cell)) continue
      taken.add(cell)
      put(px, py, pick(flora.flowers), packed([0, flora.leaf[family(i)][1], 0, heart, petal]))
    }
  })
  spots(21000, 3, (x, y, i) => {
    if (distance[i] < 9) return
    put(x, y, pick(flora.stones), rocks)
    if (int(2)) put(x + 9, y + 3, flora.stones[2], rocks)
  })

  // Spiaggia: granelli, ciottoli a manciate, qualche conchiglia, di rado un legno.
  spots(160, 2, (x, y, i) => {
    if (distance[i] < 6) return
    pixels[i] = sands[int(3) ? 1 : 4]
  })
  spots(2600, 2, (x, y, i) => {
    if (distance[i] < 5) return
    if (distance[i] > 8 && int(26) === 0) return put(x, y, flora.driftwood, pebbles)
    if (int(4) === 0) return put(x, y, pick(flora.shells), packed([0, 0, 0xb98a72, 0xe3b9a0, 0xf8e8cf]))
    for (let n = 2 + int(5); n > 0; n--) {
      const [px, py] = around(x, y, 9)
      const k = index(px, py)
      if (tiles[k] !== 2 || distance[k] < 4) continue
      pixels[k] = pixels[index(px + 1, py)] = pebbles[3]
      pixels[index(px, py + 1)] = pebbles[1]
      pixels[index(px + 1, py + 1)] = pebbles[0]
    }
  })
  spots(16000, 2, (x, y, i) => {
    if (distance[i] > 7) put(x, y, pick(flora.stones.slice(1)), pebbles)
  })

  // Fondale basso: sassi velati dall'acqua, a gruppetti.
  spots(5200, 1, (x, y) => {
    for (let n = 1 + int(4); n > 0; n--) {
      const [px, py] = around(x, y, 13)
      const i = index(px, py)
      if (tiles[i] === 1 && distance[i] > 5) put(px, py, flora.stones[int(3) ? 2 : 1], stonesUnder)
    }
  })
  // Canneti lungo tratti di riva, ninfee poco più al largo.
  spots(1300, 1, (x, y, home) => {
    if (other[home] < 2 || distance[home] > 8) return
    for (let n = 6 + int(14); n > 0; n--) {
      const [px, py] = around(x, y, 24)
      const i = index(px, py)
      if (tiles[i] !== 1 || (distance[i] < 9 && other[i] < 2)) continue
      if (distance[i] > 1 && distance[i] < 6) put(px, py, pick(flora.reeds), rushes)
      else if (distance[i] > 6 && int(3)) {
        put(px, py, pick(flora.lilies), pads)
        if (int(6) === 0) put(px, py - 2, flora.lotus, packed([0, 0, 0, 0xf2c9cf, 0xf4ece4]))
      }
    }
  })

  // Dal fondo al davanti: chi sta più in basso copre chi sta dietro.
  stamps.sort((a, b) => a.y - b.y)
  for (const { x, y, shape, colors, flip } of stamps) {
    const { w, h, dots } = shape
    const left = x - (w >> 1),
      top = y - h + 1
    for (let j = 0, k = 0; j < h; j++)
      for (let n = 0; n < w; n++, k++) {
        const dot = dots[k]
        if (!dot) continue
        // L'ombra cade sempre a destra, anche nelle sagome specchiate.
        const i = index(left + (flip && dot > 1 ? w - 1 - n : n), top + j)
        if (dot > 1) pixels[i] = colors[dot - 2]
        else pixels[i] = shade(pixels[i])
      }
  }
}

/** Un solo disegno a risoluzione nativa, riutilizzato da Pixi a ogni frame. */
export function paintTerrain(map: Terrain): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!
  const frame = ctx.createImageData(W, H)
  new Uint32Array(frame.data.buffer).set(cookTerrain(map))
  ctx.putImageData(frame, 0, 0)
  return canvas
}

/** Dimezza un disegno: colore prevalente di ogni blocco 2×2, o la media se sono tutti diversi. */
export function halve(source: Uint32Array, width: number, out: Uint32Array) {
  const cols = width / 2
  for (let k = 0; k < out.length; k++) {
    const i = Math.floor(k / cols) * 2 * width + (k % cols) * 2
    const a = source[i],
      b = source[i + 1],
      c = source[i + width],
      d = source[i + width + 1]
    if (a === b || a === c || a === d) out[k] = a
    else if (b === c || b === d) out[k] = b
    else if (c === d) out[k] = c
    else {
      let mean = 0xff000000
      for (let s = 0; s < 24; s += 8)
        mean +=
          ((((a >>> s) & 255) + ((b >>> s) & 255) + ((c >>> s) & 255) + ((d >>> s) & 255) + 2) >> 2) << s
      out[k] = mean
    }
  }
  return out
}

/** Versione dimezzata per la vista lontana. */
export function farTerrain(terrain: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = terrain
  const source = terrain.getContext('2d')!.getImageData(0, 0, width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width / 2
  canvas.height = height / 2
  const ctx = canvas.getContext('2d')!
  const frame = ctx.createImageData(canvas.width, canvas.height)
  halve(new Uint32Array(source.data.buffer), width, new Uint32Array(frame.data.buffer))
  ctx.putImageData(frame, 0, 0)
  return canvas
}
