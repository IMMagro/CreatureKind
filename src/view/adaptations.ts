import type { Draw } from './cells.ts'
import { paint } from './icons.ts'
import { calm } from './motion.ts'
import { cuts, type Ailments, type Sufferer } from './condition.ts'

export type Adaptations = {
  aquatic?: number
  camouflage?: number
  parasite?: boolean
  spines?: boolean
  venom?: boolean
  courting?: boolean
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
  // Ferite: v labbro scuro, R sangue vivo, b c q crosta.
  v: '#4a0d1e',
  R: '#ff3b4e',
  b: '#3d1a17',
  c: '#6e3527',
  q: '#94523a',
  S: '#d9fbff',
  L: '#8fd6ea80',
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
  // Ferite, alla scala della membrana. La prima cifra è la grandezza, la seconda lo stato: viva, che coagula, crosta.
  cut00: `
 vv
vrRv
vRrv
 vv`,
  cut01: `
 vv
vaav
vrav
 vv`,
  cut02: `
 nbn
nbcqn
 nbn`,
  cut10: `
   vv
 vvaav
varRrav
varfRrv
 varrv
  vvv`,
  cut11: `
   vv
 vvaav
vaarbav
vabraav
 vaavv
  vv`,
  cut12: `
  nnbn
 nbbqcbn
nbcqbbcqn
 nbbccbn
  nbnn`,
  cut20: `
    vvv
  vvaaavv
 vaarRRrav
varRfwRrrav
varrRfRRrav
 vaarrrravv
  vvaaavv
    vvv`,
  cut21: `
    vvv
  vvaaavv
 vaaabraav
vaabrrrbaav
vaarrbraaav
 vaaabaaavv
  vvaaavv
    vvv`,
  cut22: `
   nnbnn
 nnbbcbbnn
nbbcqqcbcbn
nbcqcbbqccbn
 nbbccbcqbbn
  nnbbbbnnn
    nnn`,
  // Palpebra a mezz'asta, alla scala dell'iride.
  lid: `
    kkkkk
  kkiiiiikk
 kiiiiiiiiik
 kiiiiiiiiik
kiiiiiiiiiiik
kddddddddddkk
kkkkkkkkkkkkk`,
  gasp0: `
 SS
SwLS
SLLS
 SS`,
  gasp1: `
  SSS
 SwLLS
SwLLLLS
SLLLLLS
SLLLLSS
 SLLSS
  SSS`,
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
  return !!(a.spines || a.parasite || a.venom || a.courting)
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
  if (a.courting) {
    const dx = right + 5
    const dy = top - (a.spines ? 15 : 10) - (frame % 4 === 1 ? 1 : 0)
    place('affection', dx, dy)
    dot(dx - 8, dy, 0xff98c2)
    dot(dx + 5, dy + 7, 0xff98c2)
  }
  if (a.parasite) {
    const dx = right + 4
    place('tickBug', dx, contour(dx, 1) + (frame % 5 === 1 ? 1 : 0))
  }
  if (a.venom) {
    const dx = a.parasite ? (left + right) / 2 : right + 2
    const dy = a.parasite ? bottom + 12 : contour(dx, 1) + 3
    place('toxin', dx, dy)
    const drip = dy + 6 + (frame % 4)
    dot(dx, drip, 0xa747e2, 2)
    dot(dx - 1, drip - 1, 0xffbded)
  }
}

/** Ferite e affanno. Le ferite stanno sulla cellula colpita (`parts`, con il verso libero in `out`) e ruotano con
 * essa; `unit` è la scala della membrana. Le bolle salgono da `mouth`. */
export function drawAilments(
  draw: Draw,
  c: Sufferer,
  a: Ailments,
  unit: number,
  seconds: number,
  parts: readonly { x: number; y: number; out: number }[],
  mouth: { x: number; y: number },
) {
  const still = calm()
  for (const w of cuts(c)) {
    const p = parts[w.cell]
    const x = p.x + 5 * unit * Math.cos(p.out),
      y = p.y + 5 * unit * Math.sin(p.out)
    draw(`cut${w.size}${w.stage}`, x, y, unit, 0xffffff, 1, p.out + Math.PI / 2)
    if (w.stage === 2) continue
    // Poche gocce che si staccano, scivolano verso l'esterno e svaniscono.
    const drops = w.stage ? 1 : 1 + w.size
    for (let i = 0; i < drops; i++) {
      const u = still ? 0.35 + 0.25 * i : (seconds * 0.55 + i / drops + w.cell * 0.37) % 1
      const way = p.out + (i - (drops - 1) / 2) * 0.55
      const far = (4 + 13 * u) * unit
      const size = (u < 0.6 ? 2.6 : 1.8) * unit
      const dx = x + Math.cos(way) * far,
        dy = y + Math.sin(way) * far
      draw('pixel', dx, dy, size, u < 0.3 ? 0xff3b4e : 0xb3142f, Math.min(1, 2.4 * (1 - u)))
    }
  }
  if (!a.choking) return
  // Bolle piccole che spuntano sopra il corpo, all'altezza della bocca, e salgono a scatti.
  let top = mouth.y
  for (const p of parts) if (Math.abs(p.x - mouth.x) < 16 * unit) top = Math.min(top, p.y)
  for (let i = 0; i <= a.choking; i++) {
    const u = still ? 0.2 + 0.3 * i : (seconds * 0.42 + i * 0.37) % 1
    const sway = Math.round(Math.sin(u * 9 + i * 2)) * 1.5
    draw(
      i % 2 ? 'gasp0' : 'gasp1',
      mouth.x + ((i - 1) * 8 + sway) * unit,
      top - (12 + 22 * u) * unit,
      unit,
      0xffffff,
      Math.min(1, 3 * (1 - u)),
    )
  }
}
