import { rng } from '../engine/terrain.ts'
import { blend } from './gel.ts'
import type { Flora as FloraRow } from '../protocol.ts'

/** Tratti di una stirpe vegetale, da 0 a 1: la riga `Flora` del protocollo; qui `grow` può mancare. */
export type Flora = Omit<FloraRow, 'grow'> & { grow?: number }

export const berries = [0xe8483f, 0xf28a2e, 0xf7d046, 0x4a56c8]
const channels = (c: number) => [c >> 16, (c >> 8) & 255, c & 255]
const luma = (c: number) => channels(c).reduce((n, v, i) => n + v * [0.3, 0.59, 0.11][i], 0)
const apart = (a: number, b: number) => Math.hypot(...channels(a).map((v, i) => v - channels(b)[i]))

export const plantWidth = 30
export const plantHeight = 28
const base = plantHeight - 5
const middle = plantWidth / 2
export const variants = 3
// Quanto manca alla pianta: intera, brucata, quasi rasa.
export const bites = 3

/** Pixel 0xRRGGBBAA della pianta. La forma nasce dai tratti, senza tipi scritti a mano. */
export function growPlant(t: Flora, stage: 1 | 2, variant: number, bite = 0): Uint32Array {
  const pixels = new Uint32Array(plantWidth * plantHeight)
  const random = rng(Math.imul(t.id + 1, 7919) + variant * 131 + 17)
  const between = (a: number, b: number) => a + (b - a) * random()
  const grown = stage === 1 ? 0.5 : 1
  const deep = blend(0x12343c, 0x35184f, t.toxin)
  const ramp = [
    blend(t.color, deep, 0.72),
    blend(t.color, deep, 0.46),
    blend(t.color, deep, 0.18),
    blend(t.color, 0xf6ff9a, 0.24),
    blend(t.color, 0xfdffc4, 0.56),
  ]
  const put = (x: number, y: number, color: number, alpha = 255) => {
    x = Math.round(x)
    y = Math.round(y)
    if (x < 0 || y < 0 || x >= plantWidth || y >= plantHeight) return
    pixels[y * plantWidth + x] = ((color << 8) | alpha) >>> 0
  }
  const filled = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < plantWidth && y < plantHeight && (pixels[y * plantWidth + x] & 255) === 255

  // Chi è grande e vive all'asciutto fa legno e chioma; gli altri restano steli e nastri.
  const woody = Math.min(1, Math.max(0, (t.size - 0.3) * 3)) * (1 - t.aquatic) * (1 - 0.65 * t.toxin)
  const reach = (4 + 7 * t.size) * grown

  // Le piante d'acqua minute non hanno radici: galleggiano a grappoli, viste dall'alto e senza ombra sul fondo.
  const afloat = t.aquatic * Math.min(1, Math.max(0, (0.35 - t.size) * 5)) > 0.5
  if (afloat) {
    const count = Math.round((5 + 14 * t.size) * (0.35 + 0.65 * grown) * [1, 0.6, 0.35][bite])
    for (let n = 0; n < count; n++) {
      const a = n * 2.4 + between(-0.5, 0.5) + variant
      const d = Math.sqrt(n / count) * (5.5 + 8 * t.size)
      const x = middle + Math.cos(a) * d
      const y = base - 5 + Math.sin(a) * d * 0.6
      const tone = n % 3
      put(x, y, ramp[tone + 2])
      if (n % 4 !== 3) {
        put(x + 1, y, ramp[tone + 1])
        put(x, y + 1, ramp[tone])
      }
      if (n % 5 === 0) put(x - 1, y, ramp[tone + 1])
    }
  }

  const rx = Math.round(3 + 6 * t.size * grown)
  for (let y = -2; !afloat && y <= 2; y++)
    for (let x = -rx; x <= rx; x++)
      if ((x / rx) ** 2 + (y / 2.4) ** 2 <= 1) put(middle + x + 1, base + y, 0x0d2f3a, 96)

  // Steli: dritti a riva, ondulati e larghi nell'acqua.
  const stems = afloat
    ? 0
    : Math.round((5 + 5 * t.size) * (1 - 0.8 * woody) * (1 - 0.7 * t.toxin) * (0.4 + 0.6 * grown))
  const tips: [number, number][] = []
  for (let n = 0; n < stems; n++) {
    const side = stems > 1 ? (n / (stems - 1)) * 2 - 1 : 0
    const height = (reach + 4 * grown) * (1 - 0.42 * side * side) * between(0.72, 1.08)
    const wave = between(0, 6.3)
    let x = 0
    for (let k = 0; k <= height; k += 0.5) {
      const u = k / height
      x = middle + side * (1.6 + 2.2 * t.size) + side * (2.5 + 2.5 * t.size) * u * u
      x += t.aquatic * Math.sin(u * 5 + wave) * 1.5 * u
      const tone = Math.min(4, Math.floor(u * 3.6 + (n % 2) * 0.7 + 0.3))
      if (t.aquatic > 0.5 && u > 0.15 && u < 0.85) put(x + 1, base - k, ramp[Math.max(0, tone - 1)])
      put(x, base - k, ramp[tone])
    }
    tips.push([x, base - height])
  }

  // Chioma: grumi di foglie dal fondo al davanti, luce da nord-ovest.
  if (woody > 0.05) {
    const count = Math.round(4 + 5 * t.size)
    const lumps = Array.from({ length: count }, (_, n) => {
      const a = n * 2.4 + variant
      const d = Math.sqrt((n + 0.3) / count)
      const r = (2 + 2.1 * t.size) * between(0.85, 1.15) * woody * (0.55 + 0.45 * grown)
      return {
        x: middle + Math.cos(a) * d * reach * 0.72,
        y: base - reach * 0.55 + Math.sin(a) * d * reach * 0.4,
        r,
      }
    }).sort((a, b) => a.y - b.y)
    for (const { x: cx, y: cy, r } of lumps)
      for (let y = Math.ceil(cy - r); y <= cy + r; y++)
        for (let x = Math.ceil(cx - r); x <= cx + r; x++) {
          const u = (x - cx) / r
          const v = (y - cy) / r
          const d = u * u + v * v
          if (d > 1) continue
          const leaf = ((x * 5 + y * 3) & 3) === 0 ? 0.7 : 0
          const lit = 2.1 - 1.5 * v - 0.8 * u - (d > 0.72 && v > -0.2 ? 1.1 : 0) + leaf
          put(x, y, ramp[Math.max(0, Math.min(4, Math.floor(lit)))])
        }
  }

  // Il veleno apre foglie larghe a punta, macchiate: si riconoscono dalla sagoma prima che dal colore.
  const blades = Math.round(5.6 * t.toxin * (0.6 + 0.4 * grown))
  for (let n = 0; n < blades; n++) {
    const a = Math.PI * (1.08 + (0.84 * (n + 0.5)) / blades) + between(-0.08, 0.08)
    const length = (reach + 4.5) * between(0.85, 1.08)
    for (let k = 0; k <= length; k += 0.5) {
      const u = k / length
      const w = Math.sin(Math.PI * Math.min(1, u * 0.86 + 0.14)) * (0.7 + 1.1 * t.size) * t.toxin
      for (let s = -w; s <= w; s += 0.5) {
        const x = middle + Math.cos(a) * k - Math.sin(a) * s
        const y = base - 1 + Math.sin(a) * k * 0.95 + Math.cos(a) * s + 2.2 * u * u * Math.abs(Math.cos(a))
        // Bordo scuro su un lato: le foglie vicine restano separate.
        put(x, y, Math.abs(s) < 0.4 ? ramp[u > 0.75 ? 4 : 3] : s * Math.cos(a) > 0 ? ramp[0] : ramp[2])
      }
    }
  }
  // Macchie sempre in contrasto col colore della stirpe.
  const spot = luma(t.color) > 150 ? 0x6a2456 : 0xffe25e
  if (t.toxin > 0.25)
    for (let n = Math.round(9 * t.toxin * grown); n > 0; n--) {
      const x = Math.round(between(4, plantWidth - 4))
      const y = Math.round(between(6, base - 2))
      if (filled(x, y)) put(x, y, spot)
    }

  // Spine: partono dal bordo della sagoma verso l'esterno.
  const edges: [number, number, number, number][] = []
  for (let y = 2; y < base - 1; y++)
    for (let x = 2; x < plantWidth - 2; x++) {
      if (!filled(x, y)) continue
      const dx = +filled(x - 1, y) - +filled(x + 1, y)
      const dy = +filled(x, y - 1) - +filled(x, y + 1)
      if ((dx || dy) && !filled(x + dx, y + dy) && dy <= 0) edges.push([x, y, dx, dy])
    }
  const step = 4.2 - 1.6 * t.thorns
  if (t.thorns > 0.12)
    for (let n = random() * step; n < edges.length; n += step) {
      const [x, y, dx, dy] = edges[Math.floor(n)]
      const long = stage === 2 && t.thorns > 0.5 ? 3 : 2
      for (let k = 1; k <= long; k++) put(x + dx * k, y + dy * k, k === long ? 0xfff1d6 : 0xc99c70)
    }

  // Soffioni per chi si affida al vento, baccelli galleggianti per chi si affida all'acqua.
  if (stage === 2) {
    const puffs = Math.round(4 * Math.max(0, t.spread.wind - 0.35) * 1.6)
    for (let n = 0; n < puffs; n++) {
      const [tx, ty] = tips[Math.floor(((n + 0.5) * tips.length) / puffs)] ?? [
        middle + between(-5, 5),
        base - reach,
      ]
      for (const [dx, dy] of [
        [0, -1],
        [-1, 0],
        [1, 0],
        [0, 1],
      ])
        put(tx + dx, ty + dy, dy > 0 ? 0xc9d3c4 : 0xf7faf0)
      put(tx, ty, 0xffffff)
    }
    const pods = afloat ? 0 : Math.round(4 * Math.max(0, t.spread.water - 0.35) * 1.6 * t.aquatic)
    for (let n = 0; n < pods; n++) {
      const x = middle + (n % 2 ? 1 : -1) * between(5, 7 + 3 * t.size)
      const y = base - between(-1, 4)
      put(x, y, ramp[4])
      put(x + 1, y, ramp[3])
      put(x, y + 1, ramp[1])
      put(x + 1, y + 1, ramp[0])
    }
    // Frutti: più energia ci mette la stirpe, più sono grandi e numerosi.
    // Fra i colori possibili quello più lontano dalle foglie: un frutto deve farsi vedere.
    const berry = berries.reduce((a, b) => (apart(b, t.color) > apart(a, t.color) ? b : a))
    const wide = t.fruit > 0.55 ? 3 : 2
    const placed: [number, number][] = []
    for (let tries = 0; tries < 90 && placed.length < Math.round(1 + 7 * t.fruit); tries++) {
      if (t.fruit < 0.12) break
      const x = Math.round(between(4, plantWidth - 6))
      const y = Math.round(between(4, base - 3))
      if (!filled(x, y) || !filled(x + wide - 1, y + wide - 1)) continue
      if (placed.some(([a, b]) => Math.abs(a - x) < wide + 1 && Math.abs(b - y) < wide + 1)) continue
      placed.push([x, y])
      for (let v = 0; v < wide; v++)
        for (let u = 0; u < wide; u++)
          if (wide === 2 || (u !== 1 && v !== 1 ? false : true) || (u === 0 && v === 0))
            put(x + u, y + v, u + v >= wide ? blend(berry, 0x4a1030, 0.4) : berry)
      put(x + (wide > 2 ? 1 : 0), y, blend(berry, 0xffffff, 0.65))
    }
  }

  // I morsi tolgono dall'alto, a mezzelune: restano steli e foglie basse.
  if (bite && !afloat) {
    const cut = base - reach * (bite === 1 ? 0.75 : 0.32)
    for (let y = 0; y < base; y++)
      for (let x = 0; x < plantWidth; x++) {
        const edge = cut + 1.8 * Math.abs(Math.sin(x * 0.75 + variant * 2 + t.id))
        if (y < edge) pixels[y * plantWidth + x] = 0
        else if (y < edge + 1 && filled(x, y)) put(x, y, blend(ramp[4], 0xe9dfa0, 0.5))
      }
  }
  return pixels
}

const shelf = new Map<number, { traits: Flora; art: Map<number, HTMLCanvasElement> }>()

/** Disegno di una stirpe, cotto alla prima richiesta. */
export function plantArt(t: Flora, stage: 1 | 2, variant: number, bite: number) {
  let entry = shelf.get(t.id)
  if (!entry || entry.traits !== t) {
    // La tabella arriva di nuovo a ogni cambio: si ricuoce solo se i tratti sono davvero diversi.
    if (entry && JSON.stringify(entry.traits) === JSON.stringify(t)) entry.traits = t
    else shelf.set(t.id, (entry = { traits: t, art: new Map() }))
  }
  const key = (stage * variants + variant) * bites + bite
  let canvas = entry.art.get(key)
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = plantWidth
    canvas.height = plantHeight
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(plantWidth, plantHeight)
    const view = new DataView(image.data.buffer)
    growPlant(t, stage, variant, bite).forEach((c, i) => view.setUint32(i * 4, c))
    ctx.putImageData(image, 0, 0)
    entry.art.set(key, canvas)
  }
  return canvas
}

/** Dimentica le stirpi estinte. */
export function pruneFlora(alive: ReadonlyMap<number, Flora>) {
  for (const id of shelf.keys()) if (!alive.has(id)) shelf.delete(id)
}
