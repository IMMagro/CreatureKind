import type { Draw } from './cells.ts'
import { paint } from './icons.ts'

export type Adaptations = {
  aquaticity?: number
  camouflage?: number
  sick?: boolean
  parasite?: boolean
  spines?: boolean
  venom?: boolean
  courting?: boolean
  carryingSeed?: boolean
}

const colors = {
  k: '#11192e',
  w: '#fffae8',
  s: '#abc1d5',
  d: '#617391',
  a: '#8b284d',
  r: '#ef485b',
  p: '#ff91b6',
  o: '#ff923e',
  h: '#ffef89',
  g: '#98ea50',
  e: '#29a166',
  l: '#dfff81',
  f: '#ffceff',
  v: '#da66fb',
  b: '#8839c2',
  c: '#5be2ff',
}

// Il bordo scuro separa i dettagli dalle membrane chiare e dal terreno.
const shapes = {
  thorn: `
  k
  kk
 kwsk
 kwsk
kwssdk
 kddk
  kk`,
  thornLeft: `
    k
  kkwk
kkwwsdk
 ksssdk
  kkdk
    k`,
  thornRight: `
  k
 kwkk
kdswwkk
kdsssk
 kdkk
  k`,
  fever: `
  kkk
 kwclk
kcgggekk
klgeeglk
 kegggk
  kkkk`,
  tickBug: `
 k kk k
  kaak
 krrrak
kkwhrrkk
 krrrak
 kaaak
 k kk k`,
  toxin: `
   k
  kvk
  kfk
 kfvbk
kwfvvbk
kfvvvbk
 kvbbk
  kkk`,
  affection: `
 kk   kk
kpwkkkppk
kwpprrrrk
kprrrrrak
 krrrrak
  krrak
   kak
    k`,
  sprout: `
      kk
 kk  klgk
klgkkgek
 keggek
  kkgk
  khok
 kwhook
 khooak
  kakk`,
}

export const adaptationArt: Record<string, HTMLCanvasElement> = Object.fromEntries(
  Object.entries(shapes).map(([key, pattern]) => [key, paint(pattern, colors)]),
)

// Coordinate locali in pixel. Gli attributi hanno posizioni distinte così
// un esemplare può mostrare contemporaneamente più tratti nella scheda.
export function drawTraits(
  draw: Draw,
  a: Adaptations,
  x: number,
  y: number,
  z: number,
  seconds: number,
  span: number,
): void {
  if (z < 1.6) return
  const radius = Math.max(6, span)
  const edge = Math.round(radius * 0.72)
  const place = (key: string, dx: number, dy: number, scale = 1) =>
    draw(key, x + dx * z, y + dy * z, scale * z)
  if (a.spines) {
    place('thorn', 0, -radius)
    place('thornLeft', -radius, 0)
    place('thornRight', radius, 0)
  }
  if (a.sick) {
    const rise = Math.floor((seconds * 4) % 5)
    place('fever', -edge, -edge, 0.85)
    place('fever', -edge - 3, -edge - 3 - rise, 0.5 - rise * 0.06)
  }
  if (a.parasite) place('tickBug', edge, edge + Math.round(Math.sin(seconds * 6)), 0.85)
  if (a.venom) place('toxin', 0, radius + Math.floor((seconds * 3) % 3), 0.9)
  if (a.courting) {
    const beat = Math.sin(seconds * 5)
    place('affection', edge + 2, -edge - 3 - Math.round(beat), beat > 0.55 ? 1 : 0.85)
  }
  if (a.carryingSeed) place('sprout', -edge, edge, 0.9)
}
