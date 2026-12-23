import { COLS as W, ROWS as H, rng, type Terrain } from '../engine/terrain.ts'
import { contours, depth, moisture, noise, type Random } from './terrain-fields.ts'
import {
  debris,
  grain,
  minerals,
  moss,
  pack,
  packed,
  shade,
  undergrowth,
  type Shape,
} from './terrain-flora.ts'
import { plantPond } from './terrain-pond.ts'

// Rampe dal buio alla luce: ombre verso il blu, luci verso il giallo.
const sand = [0xbc9366, 0xc49b6c, 0xcba272]
const shallow = [0x62c0b3, 0x46b0ad, 0x34a0a6, 0x298f9e]
const deep = [0x1f7698, 0x1b668c, 0x19577f, 0x184a72]

const bayer = Float32Array.from(
  [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5],
  (n) => (n + 0.5) / 16 - 0.5,
)
// Ombra delle piante d'acqua: abbastanza scura perché lo shader la lasci vedere sul fondale.
const gloom = (c: number) =>
  ((255 << 24) |
    ((((c >> 16) & 255) * 0.8 + 6) << 16) |
    ((((c >> 8) & 255) * 0.72) << 8) |
    ((c & 255) * 0.62)) >>>
  0
const clamp = (v: number, max: number) => (v < 0 ? 0 : v > max ? max : v | 0)

/**
 * Il terreno intero come pixel RGBA a 32 bit: dipende solo dalla mappa e dal suo seed.
 * Un pixel è 0,025 mm: si vedono le foglie del muschio e i granelli di sabbia uno per uno.
 */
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

// Restituisce, per il muschio, specie*32+famiglia*8+luce: ogni piantina prende la tinta dal punto in cui nasce.
// Per la sabbia sotto la zolla: 1 ombra, 2 terra bruna.
function paintGround({ tiles }: Terrain, pixels: Uint32Array, random: Random, { distance, other }: Land) {
  const look = new Uint8Array(tiles.length)
  const sands = packed(sand),
    lows = packed(shallow),
    highs = packed(deep)
  const [humus, humusLight, sill, bed, edge, edgeShade, edgeShade2] = [
    0x54452f, 0x6f5a3c, 0x31a0a7, 0x68c4b0, 0x9ee0c8, 0x2c8f99, 0x43abab,
  ].map(pack)
  const [damp, sea, broad, patch, mid, fine, wave, relief] = Array.from(
    { length: 8 },
    () => new Float32Array(W),
  )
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
  // Le gobbe del tappeto si leggono anche sette righe più sotto: si tengono da parte le ultime otto.
  const swell = noise(random, 40, 32)
  const swells = Array.from({ length: 8 }, () => new Float32Array(W))
  for (let y = 0; y < 7; y++) swell(y, swells[y])
  // Righe trascorse dall'ultimo muschio e dall'ultima terra lungo ogni colonna: danno spessore alle sponde.
  const turf = new Uint8Array(W).fill(99),
    ground = new Uint8Array(W).fill(99)
  const fall = (x: number, tile: number) => {
    turf[x] = tile === 3 ? 0 : Math.min(99, turf[x] + 1)
    ground[x] = tile > 1 ? 0 : Math.min(99, ground[x] + 1)
  }
  for (let y = H - 12; y < H; y++) for (let x = 0; x < W; x++) fall(x, tiles[y * W + x])

  // Una funzione per riga: il motore JavaScript la ottimizza dopo poche chiamate.
  const paintRow = (y: number) => {
    for (const [fill, out] of fields) fill(y, out)
    const hump = swells[y & 7],
      slope = swells[(y + 7) & 7]
    swell((y + 7) % H, slope)
    for (let x = 0, i = y * W; x < W; x++, i++) {
      const tile = tiles[i],
        d = distance[i],
        near = other[i]
      fall(x, tile)
      const b = bayer[(y & 3) * 4 + (x & 3)]
      if (tile === 3) {
        const v = damp[x] + 0.3 * broad[x] + 0.24 * patch[x] + 0.13 * mid[x] + 0.09 * fine[x]
        const family = v > 0.46 ? 0 : v > 0.07 ? 1 : 2
        // Il tappeto è gibboso: in luce i fianchi verso nord-ovest, in ombra gli opposti e gli avvallamenti.
        const lit = 7 * (slope[x < W - 6 ? x + 6 : x + 6 - W] - hump[x])
        const light = clamp(2.5 + lit + 1.6 * hump[x] + 0.9 * relief[x], 4)
        // Tappeto minuto, stelle, foglie larghe: a macchie, come crescono davvero.
        const species = relief[x] - patch[x] + 0.4 * fine[x] > 0.12 ? 0 : family || broad[x] > 0.1 ? 1 : 2
        look[i] = species * 32 + family * 8 + light
        pixels[i] = moss[family][light > 1 ? 1 : 0]
      } else if (tile === 2) {
        const g = turf[x]
        let c = sands[clamp(1.5 + 1.6 * relief[x] + 1.4 * mid[x] + 0.4 * b, 2)]
        // Orlo di zolla: poca terra bruna, spezzata, e l'ombra che si posa sulla sabbia.
        const thick = 2.4 + 5 * fine[x] + 2 * mid[x]
        if (near === 3) {
          if (g <= thick) c = g < 2 || b < 0 ? humus : humusLight
          else if (d < 1 + 3 * fine[x]) c = humusLight
          look[i] = g <= thick ? 2 : g < thick + 3 || d < 1 ? 1 : 0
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
  for (let y = 0; y < H; y++) paintRow(y)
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
  const between = (a: number, b: number) => a + (b - a) * random()
  const pick = <T>(list: readonly T[]) => list[int(list.length)]
  const index = (x: number, y: number) => ((y + H) % H) * W + ((x + W) % W)
  const stamps: Stamp[] = []
  const put = (x: number, y: number, shape: Shape, colors: Uint32Array) =>
    stamps.push({ x, y, shape, colors, flip: random() < 0.5 })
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
  // Un punto per casella, spostato a caso: copertura fitta senza file e senza cuciture.
  const carpet = (step: number, use: (x: number, y: number, i: number) => void) => {
    const cols = Math.round(W / step),
      rows = Math.round(H / step)
    for (let j = 0; j < rows; j++)
      for (let k = 0; k < cols; k++) {
        const x = Math.floor(((k + random()) * W) / cols),
          y = Math.floor(((j + random()) * H) / rows)
        use(x, y, y * W + x)
      }
  }
  const apart = (ax: number, ay: number, bx: number, by: number) => {
    const dx = Math.abs(ax - bx),
      dy = Math.abs(ay - by)
    return Math.hypot(Math.min(dx, W - dx), Math.min(dy, H - dy))
  }
  // Le cose grandi stanno tutte sul muschio e non si ammucchiano.
  const taken: [number, number, number][] = []
  const settle = (
    every: number,
    r: number,
    use: (x: number, y: number, family: number, light: number) => void,
  ) =>
    spots(every, 3, (x, y, i) => {
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4
        if (tiles[index(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r))] !== 3) return
      }
      if (taken.some(([a, b, q]) => apart(a, b, x, y) < q + r)) return
      taken.push([x, y, r])
      use(x, y, (look[i] >> 3) & 3, look[i] & 7)
    })

  // Spiaggia: un letto quieto di granelli minuti, asciutti o bagnati.
  const beach = { pixels, tiles, random }
  carpet(4.6, (x, y, i) => {
    if (tiles[i] !== 2 || look[i]) return
    const wet = other[i] < 2 && distance[i] < 5 + int(3)
    grain(beach, 2, x, y, between(1.7, 3.2), pick(wet ? minerals.wet : minerals.bed))
  })
  // Sopra, granelli grossi e nitidi: quarzo quasi sempre, di rado rosa o scuri.
  const gems = (x: number, y: number, r: number) => {
    const roll = random()
    if (roll < 0.74) grain(beach, 2, x, y, r, pick(minerals.quartz), true)
    else grain(beach, 2, x, y, r * 0.85, pick(roll < 0.87 ? minerals.rose : minerals.dark))
  }
  spots(330, 2, (x, y, i) => {
    if (distance[i] > 3) gems(x, y, 3.4 + 3.4 * random() ** 2)
  })
  spots(1500, 2, (x, y, i) => {
    if (distance[i] < 8) return
    const r = 7 + 11 * random() ** 2
    for (let n = 2 + int(4); n > 0; n--) {
      const [px, py] = around(x, y, r * 2.4)
      gems(px, py, 3 + random() * 0.35 * r)
    }
    gems(x, y, r)
  })
  spots(2600, 2, (x, y, i) => {
    if (distance[i] > 6) debris(beach, x, y, int(3) ? 'diatom' : int(3) ? 'splinter' : 'valve')
  })
  // L'ombra della zolla cade anche sui granelli.
  for (let i = 0; i < tiles.length; i++) if (tiles[i] === 2 && look[i] === 1) pixels[i] = shade(pixels[i])

  const green = undergrowth({ pixels, tiles, distance, other, random })
  // Tappeto: fusticini minuti a macchie, altrove rosette più grandi che si toccano.
  carpet(8.4, (x, y, i) => {
    const v = look[i]
    // Dove è secco le rosette sono piccole: i fusticini riempiono anche fra l'una e l'altra.
    if (tiles[i] !== 3 || (v >= 32 && ((v >> 3) & 3) < 2)) return
    green.rosette(
      x,
      y,
      between(4.6, 6.9),
      (v >> 3) & 3,
      Math.max(0.9, (v & 7) * 0.7) + random() - (v < 32 ? 0 : 0.8),
      false,
    )
  })
  const star = (x: number, y: number, i: number) => {
    const v = look[i],
      species = v >> 5,
      family = (v >> 3) & 3
    if (tiles[i] !== 3 || !species) return
    const r =
      distance[i] < 3 ? 5 : family === 2 ? between(7, 11) : species === 2 ? between(10, 17) : between(8, 14)
    green.rosette(x, y, r, family, Math.max(0.9, (v & 7) * 0.75) + 0.1 + 0.7 * random(), species === 2)
  }
  carpet(13, star)

  // Pochi resti enormi caduti dall'alto: fili d'erba e frammenti di foglia.
  const fallen = (count: number, size: number, drop: (x: number, y: number) => boolean) => {
    for (let n = 0; n < 40 * count && count; n++) {
      const x = int(W),
        y = int(H)
      if (tiles[index(x, y)] !== 3 || taken.some(([a, b]) => apart(a, b, x, y) < 340) || !drop(x, y)) continue
      count--
      taken.push([x, y, size])
    }
  }
  fallen(4, 130, (x, y) => green.fragment(x, y, between(240, 330), between(62, 88)))
  fallen(7, 110, (x, y) => green.blade(x, y, between(300, 520), between(7, 11)))
  // Cuscini, epatiche, fronde e licheni: grandi rispetto a una creatura, ma sempre a terra.
  for (const r of [92, 70, 56, 44, 60, 38])
    settle(60000, r, (x, y, family, light) => green.cushion(x, y, r * 0.92, family, 1.6 + light * 0.4))
  settle(26000, 46, (x, y, family, light) => {
    if (family === 2) green.crust(x, y, between(24, 44))
    else if (family === 0) green.liverwort(x, y, between(34, 46), 0, 1.6 + light * 0.4)
    else if (int(3) === 0) green.feather(x - 20, y, between(70, 130), 1, 1.8 + light * 0.4)
  })
  settle(40000, 26, (x, y) => {
    // Le setole si aprono a ventaglio dal ceppo, così non si incrociano.
    const lean = between(-0.7, 0.7)
    for (let n = 3 + int(4), k = 0; k < n; k++) {
      const px = Math.round(x + (k - n / 2) * between(6, 9)),
        py = y + int(14)
      if (tiles[index(px, py)] === 3) green.sporophyte(px, py, 20 + int(22), lean + (px - x) * 0.018)
    }
  })
  settle(90000, 18, (x, y) => green.moulds(x, y, 5 + int(8)))

  // Fondale basso: granelli velati dall'acqua, a gruppetti.
  spots(5200, 1, (x, y) => {
    for (let n = 1 + int(5); n > 0; n--) {
      const [px, py] = around(x, y, 16)
      if (distance[index(px, py)] > 5) grain(beach, 1, px, py, between(2.4, 6.5), pick(minerals.sunken))
    }
  })
  plantPond({ spots, around, put, int, pick, index, tiles, distance, other })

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
        else pixels[i] = gloom(pixels[i])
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
