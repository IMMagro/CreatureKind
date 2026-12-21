import type { Draw } from './cells.ts'
import { paint } from './icons.ts'

export type Adaptations = {
  aquatic?: number
  camouflage?: number
  sick?: boolean
  parasite?: boolean
  spines?: boolean
  venom?: boolean
  courting?: boolean
  carryingSeed?: boolean
}

const colors = {
  k: '#10192e',
  w: '#fffde6',
  s: '#cde6ef',
  i: '#98b2ca',
  d: '#536682',
  l: '#dfff80',
  g: '#71e741',
  e: '#138a57',
  p: '#d883ff',
  h: '#fff591',
  y: '#ffcd3c',
  o: '#ed803c',
  r: '#ff5368',
  a: '#b12953',
  f: '#ff98c2',
  t: '#ffbded',
  m: '#a747e2',
  u: '#672daf',
  z: '#ff883f',
  n: '#8d452b',
}

const shapes = {
  thorn: `
   k
  kwk
  kwk
 kwsk
 kwisk
kwsidk
ksiddk
 kkkk`,
  thornLeft: `
kk
kwwkk
 kswskk
  kiswsk
   kdssk
    kdk
     k`,
  fever: `
 z
hy
y
 z
 zz
r
a`,
  tickBug: `
 k  k  k
  krrak
 kfrraakk
kkrkwkark
 kzrraak
kkrrraak
 kkaaaakk
 k kkk k`,
  toxin: `
   k
  kmk
  kpk
 ktpmk
 kwpmk
kwttmmk
kwtpmmk
kpppmuk
 kmmuk
  kkk`,
  affection: `
  kkk   kkk
 kfffkkkfffk
kfwfffrffrrrk
kfwwrrrrrrrak
kfrrrrrrrrrak
 krrrrrrrraak
  krrrrrraak
   krrrraak
    krraak
     kaak
      kk`,
  sprout: `
        kkk
 kk    kllgk
klgkk klgek
kglggkgeek
 keggegkk
   kkggk
   kyyok
  kwhyyok
  khyyook
  kyyoonk
   koonk
    kkk`,
}

export const adaptationArt: Record<string, HTMLCanvasElement> = Object.fromEntries(
  Object.entries(shapes).map(([key, pattern]) => [key, paint(pattern, colors)]),
)

export function hasTraits(a: Adaptations) {
  return !!(a.spines || a.sick || a.parasite || a.venom || a.courting || a.carryingSeed)
}

// La scena lascia trasparire il terreno. Nei ritratti i colori restano leggibili.
export function camouflageDraw(draw: Draw, a: Adaptations): Draw {
  if (!a.camouflage || a.camouflage <= 0) return draw
  const opacity = 1 - 0.82 * Math.min(a.camouflage, 1)
  return (key, x, y, scale, color, alpha = 1, rotation, surface) =>
    draw(key, x, y, scale, color, alpha * opacity, rotation, surface)
}

// I segni si ancorano al margine delle cellule, anche su corpi asimmetrici.
// Il ritratto usa la stessa sequenza di comandi della scena a qualunque scala.
export function drawTraits(
  draw: Draw,
  a: Adaptations,
  x: number,
  y: number,
  z: number,
  seconds: number,
  span: number,
  parts?: readonly { x: number; y: number }[],
): void {
  if (!hasTraits(a)) return
  const radius = Math.max(6, span)
  let left = -radius + 6,
    right = radius - 6,
    top = left,
    bottom = right
  if (parts?.length) {
    left = right = top = bottom = 0
    for (const p of parts) {
      const px = (p.x - x) / z,
        py = (p.y - y) / z
      left = Math.min(left, px)
      right = Math.max(right, px)
      top = Math.min(top, py)
      bottom = Math.max(bottom, py)
    }
  }

  // Profilo superiore o inferiore della membrana nella colonna del segno.
  const contour = (dx: number, side: -1 | 1) => {
    let edge = -Infinity
    if (parts)
      for (const p of parts) {
        const d = Math.abs((p.x - x) / z - dx)
        if (d <= 6) edge = Math.max(edge, (side * (p.y - y)) / z + (d <= 3 ? 6 : d <= 5 ? 5 : 3))
      }
    return edge === -Infinity ? side * radius : side * edge
  }
  const place = (key: string, dx: number, dy: number, scale = 1) =>
    draw(key, x + Math.round(dx) * z, y + Math.round(dy) * z, scale * z)
  const dot = (dx: number, dy: number, color: number, width = 1) =>
    draw('pixel', x + Math.round(dx) * z, y + Math.round(dy) * z, width * z, color)

  if (a.spines) {
    const count = Math.min(4, 2 + Math.floor((right - left) / 6))
    for (let i = 0; i < count; i++) {
      const dx = left - 3 + (i * (right - left + 6)) / (count - 1)
      const lean = i < count / 2
      place(lean ? 'thornLeft' : 'thorn', dx - (lean ? 2 : 0), contour(dx, -1) - 2)
    }
  }
  const frame = Math.floor(seconds * 5)
  if (a.sick) {
    const y0 = top - (a.spines ? 16 : 11)
    for (let i = 0; i < 3; i++) place('fever', left - 5 + i * 5, y0 - ((frame + i * 2) % 4))
    dot(left - 4, contour(left - 4, -1), 0xff883f, 2)
    dot(left - 5, contour(left - 4, -1) + 1, 0xffef89)
  }
  if (a.courting) {
    const dx = right + (a.sick ? 9 : 5)
    const dy = top - (a.spines ? 15 : 10) - (frame % 4 === 1 ? 1 : 0)
    place('affection', dx, dy)
    dot(dx - 8, dy, 0xff98c2)
    dot(dx + 5, dy + 7, 0xff98c2)
  }
  if (a.carryingSeed) {
    const dx = left - 4
    place('sprout', dx, contour(dx, 1) + 1)
  }
  if (a.parasite) {
    const dx = right + 4
    place('tickBug', dx, contour(dx, 1) + (frame % 5 === 1 ? 1 : 0))
  }
  if (a.venom) {
    const dx = a.parasite ? (left + right) / 2 : right + 2
    const dy = a.parasite || a.carryingSeed ? bottom + 12 : contour(dx, 1) + 3
    place('toxin', dx, dy)
    const drip = dy + 6 + (frame % 4)
    dot(dx, drip, 0xa747e2, 2)
    dot(dx - 1, drip - 1, 0xffbded)
  }
}
