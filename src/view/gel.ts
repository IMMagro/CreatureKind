import { cartesian, radius as cellRadius, type Cell, type Kind } from '../engine/body.ts'
import { anatomyView } from './anatomy.ts'

// Due pixel e mezzo di disegno per unità della scena. Le posizioni coincidono
// con la proiezione cartesiana usata dalla lente e dal motore.
export const detail = 2.5
const ink = 0x061126
const tones: Partial<Record<Kind, number[]>> = {
  armor: [0x142238, 0x556879, 0x8ca3b7, 0xb2c7d7, 0xdfeaef, 0xffffff],
  motor: [0x69450c, 0xbe7114, 0xefa426, 0xffdd46, 0xfff285, 0xffffba],
  repro: [0x6b193d, 0xae3869, 0xe9609c, 0xff8ac2, 0xffc3de, 0xffffff],
  meat: [0x67172e, 0xac1b41, 0xe83452, 0xff5567, 0xff9186, 0xffddbf],
  signal: [0x073f5b, 0x057c98, 0x12bacc, 0x38e6e5, 0x97fcf1, 0xdafff6],
  gut: [0x19432b, 0x39852c, 0x64bb28, 0x92e53c, 0xc9f863, 0xedffaf],
  brain: [0x392063, 0x642a9f, 0x974ed5, 0xc179f3, 0xe5acff, 0xfff0ff],
  reserve: [0x683218, 0xb45b18, 0xe99123, 0xffbd40, 0xffe287, 0xfff5c3],
  core: [0x67172e, 0xac1b41, 0xe83452, 0xff5567, 0xff9186, 0xffddbf],
}
export function blend(a: number, b: number, t: number) {
  let out = 0
  for (let n = 0; n < 24; n += 8) out |= Math.round(((a >> n) & 255) * (1 - t) + ((b >> n) & 255) * t) << n
  return out
}

type Point = { x: number; y: number }
function merge(a: number, b: number, k: number) {
  const h = Math.max(0, 1 - Math.abs(a - b) / k)
  return Math.min(a, b) - k * h * h * 0.25
}

// Campo di distanza dalla superficie. I raccordi si disegnano solo fra
// celle adiacenti, prima di calcolare il bordo e la luce della forma intera.
// `thin` (fame) assottiglia la membrana attorno agli organi e strozza i raccordi; `dry` (sete) la ritira e la
// raggrinza a smerli, come una cellula che perde acqua. Entrambi da 0 a 2.
export function raster(input: readonly Cell[], color: number, young: boolean, age: number, thin = 0, dry = 0) {
  const cells = cartesian(input)
  const anatomy = anatomyView(cells)
  const nodes = cells.map((c) => ({
    x: 6 * c.x * detail,
    y: 6 * c.y * detail,
    type: c.type,
    size: 2 * cellRadius(c),
  }))
  const xs = nodes.map((n) => n.x),
    ys = nodes.map((n) => n.y)
  const left = Math.floor(Math.min(0, ...xs)) - 19,
    top = Math.floor(Math.min(0, ...ys)) - 19
  const w = Math.ceil(Math.max(0, ...xs)) + 20 - left,
    h = Math.ceil(Math.max(0, ...ys)) + 20 - top
  for (const n of nodes) {
    n.x -= left
    n.y -= top
  }
  const pixels = new Uint8ClampedArray(w * h * 4)
  const field = new Float32Array(w * h).fill(100)
  function put(x: number, y: number, c: number) {
    const i = 4 * (Math.round(x) + Math.round(y) * w)
    pixels[i] = c >> 16
    pixels[i + 1] = (c >> 8) & 255
    pixels[i + 2] = c & 255
    pixels[i + 3] = 255
  }
  function capsule(a: Point, b: Point, r: number, crimp = 0) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      len = dx * dx + dy * dy || 1
    for (let y = Math.floor(Math.min(a.y, b.y)) - 17; y <= Math.max(a.y, b.y) + 17; y++)
      for (let x = Math.floor(Math.min(a.x, b.x)) - 17; x <= Math.max(a.x, b.x) + 17; x++) {
        const u = x - a.x,
          v = y - a.y,
          t = Math.max(0, Math.min(1, (u * dx + v * dy) / len))
        const i = x + y * w
        const edge = crimp ? crimp * (0.5 + 0.5 * Math.cos(6 * Math.atan2(v, u) + a.x)) : 0
        field[i] = merge(field[i], Math.sqrt((u - t * dx) ** 2 + (v - t * dy) ** 2) - r + edge, 6)
      }
  }
  const lean = 1.5 * thin + 0.9 * dry
  for (const n of nodes)
    capsule(n, n, Math.max(7.5, (n.type === 'motor' ? 10 : 12) - lean) + 5 * (n.size - 1), 1.2 * dry)
  for (const [a, b] of anatomy.contacts) capsule(nodes[a], nodes[b], 9 - 2 * thin - dry)
  const base = blend(color, 0x0b263e, 0.38)
  const shades = [
    blend(base, ink, 0.45),
    blend(base, ink, 0.22),
    base,
    blend(base, color, 0.55),
    color,
    blend(color, 0xc4fffa, 0.36),
    blend(color, 0xeaffff, 0.68),
    0xf1ffff,
  ]
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = x + y * w,
        d = -field[i]
      if (d < -1.35) continue
      const light = (field[i - w - 1] - field[i + w + 1]) * 0.35
      const band =
        d < 1.6 ? 4 + 3 * light : d < 3 ? 3 + 3 * light : d < 5 ? 2 + 2 * light : 2.6 - y / h + 0.45 * light
      const shine = d > 1 && d < (young ? 3.6 : 2.6) && light > 0.84 && thin + dry < 2
      let tint = d < 0 ? ink : shine ? 0xf1ffff : shades[Math.max(0, Math.min(7, Math.round(band)))]
      if (d > 3 && d < 7 && (x * 43 + y * 17) % 137 === 1) tint = shades[5]
      if (age && d > 1 && d < 4 && (x * 11 + y * 7) % 27 < age) tint = 0xb4bcc5
      put(x, y, tint)
    }
  // Tracce dei contatti, senza attribuire direzione o portata al trasporto.
  for (const [i, j] of anatomy.contacts) {
    const a = nodes[i],
      b = nodes[j]
    const motor = a.type === 'motor' || b.type === 'motor'
    for (let k = 0; k <= 24; k++) {
      const q = k / 24,
        bend = Math.sin(Math.PI * q) * 0.075
      const x = a.x + (b.x - a.x) * q - (b.y - a.y) * bend,
        y = a.y + (b.y - a.y) * q + (b.x - a.x) * bend
      put(x, y + 1, motor ? 0xab651e : 0x863050)
      put(x, y, motor ? 0xffdc4f : 0xff766f)
    }
  }
  for (const [i, face] of anatomy.mouths) {
    if (face === null) continue
    const m = nodes[i]
    for (let k = 0; k <= 12; k++) put(m.x + k * Math.cos(face), m.y + k * Math.sin(face), 0xff966d)
  }
  // Le cellule dello stesso tipo formano un unico campo con ombreggiatura
  // continua. La distanza dall'asse del raccordo ne determina lo spessore.
  for (const kind of Object.keys(tones) as Kind[]) {
    const group = nodes.filter((n) => n.type === kind)
    if (!group.length) continue
    const pal = tones[kind]!
    const links = anatomy.links.filter((l) => nodes[l.a].type === kind && nodes[l.b].type === kind)
    const radius = kind === 'motor' ? 3.7 : kind === 'core' ? 5.8 : kind === 'gut' ? 4.7 : 5.2
    const xmin = Math.floor(Math.min(...group.map((n) => n.x))) - 8,
      xmax = Math.max(...group.map((n) => n.x)) + 8
    const ymin = Math.floor(Math.min(...group.map((n) => n.y))) - 8,
      ymax = Math.max(...group.map((n) => n.y)) + 8
    for (let y = ymin; y <= ymax; y++)
      for (let x = xmin; x <= xmax; x++) {
        let d = 100,
          nearest = 100,
          u = 0,
          v = 0
        for (const n of group) {
          const dx = x - n.x,
            dy = y - n.y
          const s = Math.sqrt(dx * dx + dy * dy) - radius * n.size
          if (s < nearest) {
            nearest = s
            u = dx
            v = dy
          }
          d = merge(d, s, 1.5)
        }
        for (const { a, b } of links) {
          const m = nodes[a],
            n = nodes[b],
            dx = n.x - m.x,
            dy = n.y - m.y
          const t = ((x - m.x) * dx + (y - m.y) * dy) / (dx * dx + dy * dy)
          if (t <= 0 || t >= 1) continue
          const r = radius * (kind === 'brain' ? 0.48 : kind === 'gut' ? 0.72 : 0.6)
          d = merge(d, Math.sqrt((x - m.x - t * dx) ** 2 + (y - m.y - t * dy) ** 2) - r, 1.5)
        }
        if (d > 0.64) continue
        const light = (v + 0.48 * u) / radius
        let band = light > 0.43 ? 1 : light > 0.04 ? 2 : light > -0.55 ? 3 : 4
        if (nearest - d > 0.9) band = d > -0.9 ? 1 : 3
        else if (d < -0.95) {
          const a = Math.round(u),
            b = Math.round(v)
          if (kind === 'brain') {
            const fold = (a + Math.round(1.3 * Math.sin(b * 1.1)) + 13) % 4
            if (fold === 0) band = Math.max(1, band - 2)
            if (fold === 1 && b <= 0) band = 4
          } else if (kind === 'signal' && (a + Math.round(v * 0.44) + 20) % 3 === 0) band = 2
          else if (kind === 'gut' && b === Math.round(Math.sin(a * 0.84) * 0.65) + 1) band = 2
          else if (kind === 'reserve' && u * u + v * v < 5) band = 1
          else if (kind === 'armor' && Math.abs(a + b) < 2) band = 4
        }
        if (Math.abs(v + radius * 0.46) < 0.55 && Math.abs(u + radius * 0.31) < 0.7) band = 5
        const tint = pal[d > -0.36 ? 0 : band]
        put(x, y, age ? blend(tint, 0x9599a9, 0.09 * age) : tint)
      }
  }
  return { pixels, w, h, cx: left + w / 2 - 0.5, cy: top + h / 2 - 0.5, mouths: anatomy.mouths }
}
