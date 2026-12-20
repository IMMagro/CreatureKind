import type { Creature } from '../engine/simulation.ts'
import { paint } from './icons.ts'

const tones = {
  k: '#141a31',
  w: '#fffce5',
  s: '#bee9ec',
  h: '#ffff9b',
  y: '#ffce42',
  o: '#ed813c',
  g: '#7bec54',
  l: '#ceff8d',
  e: '#1d9256',
  t: '#2fae92',
  v: '#7b48bf',
  p: '#c880ff',
  f: '#ffc9ff',
  c: '#56f0ff',
}
const patterns: Record<string, string> = {
  core: `
  kkkk
 kwwwwk
kwsswwwk
kwskkswk
kwskkswk
kwwsswwk
 kssssk
  kkkk`,
  brain: `
  kkkk
 kffppk
kfpvpfpk
kpfffvpk
kvpfpfpk
kpfvvfvk
 kvpvvk
  kkkk`,
  gut: `
  kkkk
 kllggk
klgggeek
klgegggk
kgggglgk
kgeggegk
 keeeek
  kkkk`,
  motor: `
   kk
  khhk
 khhyyk
khyyyook
kyyyyook
 koyyok
  kook
   kk`,
  eye: `
  kkkk
 kwwwwk
kwwwwwwk
kwwwwwwk
kwwwwwwk
kswwwwsk
 kssssk
  kkkk`,
  blink: `
  kkkk
 ksssssk
kssssssk
kkkkkkkk
kkkkkkkk
kssssssk
 kssssk
  kkkk`,
  pupil: `wkk
kkk
kkk`,
  algae: `
  l
 lgg
ggek
 ek`,
  fleck: `lw
gg`,
  outline: `
    kkkk
  kkkkkkkk
 kkkkkkkkkk
 kkkkkkkkkk
kkkkkkkkkkkk
kkkkkkkkkkkk
kkkkkkkkkkkk
kkkkkkkkkkkk
 kkkkkkkkkk
 kkkkkkkkkk
  kkkkkkkk
    kkkk`,
  far: ` kkkk
kkkkkk
kkkkkk
kkkkkk
 kkkk`,
}
export const art = Object.fromEntries(Object.entries(patterns).map(([k, p]) => [k, paint(p, tones)]))
export const disc = paint(patterns.outline, { k: '#ffffff' })
export const cellNames: Record<string, string> = {
  core: 'Nucleo',
  motor: 'Motoria',
  eye: 'Sensoriale',
  brain: 'Cerebrale',
  gut: 'Digestiva',
}
export type Draw = (key: string, x: number, y: number, scale: number, color?: number, alpha?: number) => void

// I centri ruotano con il corpo, mentre gli sprite restano sulla griglia.
const slots = [
  [6, 0],
  [-6, 0],
  [-3, -5],
  [-3, 5],
  [3, -5],
  [3, 5],
  [-9, -5],
  [-9, 5],
  [9, -5],
  [9, 5],
  [0, -10],
]
const preferences: Record<string, number[]> = {
  eye: [0, 4, 5, 8, 9],
  motor: [1, 6, 7, 2, 3],
  gut: [3, 5, 7, 9],
  brain: [2, 4, 10, 8],
}
const layouts = new Map<string, { key: string; x: number; y: number }[]>()
function shape(cells: string[]) {
  const id = cells.join(',')
  const known = layouts.get(id)
  if (known) return known
  const used = new Set<number>()
  const parts = [{ key: 'core', x: 0, y: 0 }]
  for (const key of cells) {
    if (key === 'core') continue
    const index = preferences[key].find((i) => !used.has(i)) ?? slots.findIndex((_, i) => !used.has(i))
    used.add(index)
    const [x, y] = slots[index]
    parts.push({ key, x, y })
  }
  layouts.set(id, parts)
  return parts
}
const moodColor: Record<string, number> = {
  Affamata: 0xffba39,
  Assetata: 0x5abaff,
  Spaventata: 0xff6774,
  Beve: 0x54faff,
  'Si nutre': 0xcaff5c,
}

export function drawCreature(draw: Draw, c: Creature, x: number, y: number, z: number, seconds: number) {
  const phase = seconds * (c.mood === 'Calma' ? 4 : 7) + c.id
  if (z < 1.6) {
    const scale = z < 0.8 ? 1 : 2
    draw('far', x, y, scale)
    draw('disc', x, y, scale / 3, c.color)
    draw('pixel', x + scale, y - scale, scale)
    return
  }
  const sin = Math.sin(c.angle),
    cos = Math.cos(c.angle)
  const parts = shape(c.cells).map(({ key, x: u, y: v }) => {
    if (key === 'motor') u += Math.sin(phase * 2) > 0.4 ? 1 : 0
    return { key, x: x + Math.round(u * cos - v * sin) * z, y: y + Math.round(v * cos + u * sin) * z }
  })
  // Una membrana colorata lega le cellule. La coda pulsa durante il moto.
  for (const p of parts) {
    draw('outline', p.x, p.y + 2 * z, z, 0x07121b, 0.46)
    if (p.key !== 'motor') continue
    for (const border of [true, false]) {
      for (let i = 11; i > 4; i--) {
        const wave = Math.sin(i * 0.49 + Math.floor(phase * 2) * 0.5) * i * 0.19
        const tx = p.x - Math.round(i * cos + wave * sin) * z,
          ty = p.y - Math.round(i * sin - wave * cos) * z
        draw('pixel', tx, ty, (border ? 3.5 : 2) * z, border ? 0x171933 : i < 8 ? 0xff9637 : 0xffe969)
      }
    }
  }
  for (const p of parts) draw('outline', p.x, p.y, z)
  const pulse = Math.sin(phase) > 0.52
  for (const p of parts)
    draw('disc', p.x, p.y, z * (pulse ? 0.91 : 0.84), pulse ? (moodColor[c.mood] ?? c.color) : c.color)
  for (const p of parts) {
    if (p.key === 'eye') continue
    draw(p.key, p.x, p.y, z * (p.key === 'core' ? 1 : 0.76))
    if (p.key === 'core') draw('pixel', p.x, p.y, 2 * z, c.color)
  }
  for (const p of parts)
    if (p.key === 'eye') {
      if ((seconds + c.id * 0.87) % 4.5 < 0.16) draw('blink', p.x, p.y, z)
      else {
        draw('eye', p.x, p.y, z)
        draw('pupil', p.x + Math.round(cos) * z, p.y + Math.round(sin) * z, z)
      }
    }
}
