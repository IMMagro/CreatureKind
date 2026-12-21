import { anatomyView } from './anatomy.ts'
import type { Creature } from '../engine/simulation.ts'
import { ecology } from '../engine/config.ts'
import { paint } from './icons.ts'
import { adaptationArt, drawTraits, type Adaptations } from './adaptations.ts'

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
  r: '#ff685b',
  a: '#a63652',
  b: '#408ed4',
  d: '#61708d',
  i: '#a4b7c8',
}
const patterns: Record<string, string> = {
  meat: `
 k kk k
 krhhak
khrarrak
kraraaak
karrrrak
krarrark
 karrrk
 k kk k`,
  mouth: `
  kkkk
 karrwk
karrrkk
karkkk
karkkk
kaarrrk
 kaark
  kkk`,
  bite: `
  kkkkk
 krrwwk
krakk
kak
kak
kaakk
 karwwk
  kkkkk`,
  glint: `
............
    sww
   s
  s
 s
 s



        s
     sss
............`,
  armor: `
   kk
  kwwk
 kwiiik
kwiididk
ksiddiik
 kiiiddk
  kddk
   kk`,
  signal: `
  kkkk
 kwccck
kcbbbwck
kcbwwbck
kcbwwbck
kcbbbcck
 kbccbk
  kkkk`,
  reserve: `
  kkkk
 khhyyk
khwhyyyk
khhyyyok
kyyyyook
kyyyoook
 kooaak
  kkkk`,
  repro: `
  kkkk
 kffpfk
kfwfvffk
kpfvvwwk
kvvfwffk
kpffpfvk
 kvppvk
  kkkk`,
  egg: `
   kk
  kwwk
 kwwwwk
 kwwswk
kwwwwwsk
kwsssssk
kwsssssk
kswwssik
 ksiidk
  kkkk`,
  crack: `
   kk
  kwwk
 kwwwwk
 kwwkwk
kwwwkwsk
kwsskssk
kwsssssk
kswwssik
 ksiidk
  kkkk`,
  shell: `
   kk
  kwwk
 kwwiwk
 kwwkdk
kwwkwssk
kwswwwsk
kswssisk
ksdwiwsk
 kisidk
  kkkk`,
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
kfppvpfk
kpvfpvpk
kpfvppvk
kvppvpvk
 kvvvvk
  kkkk`,
  gut: `
  kkkk
 klllgk
klwllggk
klgggeek
kggelggk
kgggggek
 keeeek
  kkkk`,
  motor: `
   kk
  khhk
 khhyyk
khyyyook
kyyyoyok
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
// Una sola texture per fotogramma e direzione, invece di uno sprite per pixel.
// La fase dell'onda ritarda verso la punta. La pinna si apre fuori dal corpo.
for (const fin of [false, true]) {
  for (let d = 0; d < 16; d++) {
    const theta = d * Math.PI / 8
    for (let f = 0; f < 8; f++) {
      const rows = Array.from({ length: 32 }, () => Array<string>(32).fill(' '))
      for (const edge of [true, false]) {
        for (let i = 3; i <= 13; i += 0.5) {
          const bend = Math.sin(f * Math.PI / 4 - i * 0.52) * i * 0.22
          const width = fin ? Math.max(0, (i - 8) * 0.58) : 0
          for (let j = -width; j <= width; j += 0.5) {
            const x = Math.round(15.5 - i * Math.cos(theta) - (bend + j) * Math.sin(theta))
            const y = Math.round(15.5 - i * Math.sin(theta) + (bend + j) * Math.cos(theta))
            const r = edge ? 1 : 0
            for (let dy = -r; dy <= r; dy++)
              for (let dx = -r; dx <= r; dx++)
                rows[y + dy][x + dx] = edge ? 'k' : fin ? (j < 0 ? 'c' : 'b') : i < 7 ? 'o' : 'y'
          }
        }
      }
      art[(fin ? 'fin' : 'tail') + d + '_' + f] = paint(rows.map(row => row.join('')).join('\n'), tones)
    }
  }
}
// La mandibola segue la faccia libera della sua cellula.
for (const key of ['mouth', 'bite']) {
  for (let i = 1; i < 4; i++) {
    const tile = document.createElement('canvas')
    tile.width = tile.height = 8
    const ctx = tile.getContext('2d')!
    ctx.translate(4, 4)
    ctx.rotate((i * Math.PI) / 2)
    ctx.drawImage(art[key], -4, -4)
    art[key + i] = tile
  }
}
export const disc = paint(patterns.outline, { k: '#ffffff' })
export const cellNames: Record<string, string> = {
  core: 'Nucleo',
  motor: 'Motoria',
  eye: 'Sensoriale',
  brain: 'Cerebrale',
  gut: 'Digestiva',
  meat: 'Carnivora',
  mouth: 'Bocca',
  armor: 'Corazza',
  reserve: 'Riserva',
  signal: 'Comunicativa',
  repro: 'Riproduttiva',
}
export type Draw = (key: string, x: number, y: number, scale: number, color?: number, alpha?: number) => void

// I centri ruotano con il corpo, mentre gli sprite restano sulla griglia.
const moodColor: Record<string, number> = {
  Affamata: 0xffba39,
  Assetata: 0x5abaff,
  Spaventata: 0xff6774,
  'In fuga': 0xff9461,
  Beve: 0x54faff,
  'Si nutre': 0xcaff5c,
  'In caccia': 0xff6756,
  Morde: 0xff6756,
  'In cerca di partner': 0xffadfb,
  Dorme: 0x9cafec,
}

type Appearance = Pick<Creature, 'cells' | 'color'> & Partial<Creature>

const mix = (a: number, b: number, t: number) => {
  let out = 0
  for (let shift = 16; shift >= 0; shift -= 8) {
    const u = (a >> shift) & 255,
      v = (b >> shift) & 255
    out |= Math.round(u + (v - u) * t) << shift
  }
  return out
}
// Allontana (k > 1) o avvicina (k < 1) ogni canale alla luminosità media.
const saturate = (color: number, k: number) => {
  const r = color >> 16,
    g = (color >> 8) & 255,
    b = color & 255
  const luma = 0.3 * r + 0.59 * g + 0.11 * b
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(luma + (v - luma) * k)))
  return (ch(r) << 16) | (ch(g) << 8) | ch(b)
}
const grey = [0xd3d9de, 0x8d97a3, 0xb4bcc5]

// L'età si legge dal colore: i giovani hanno la membrana chiara e accesa, gli
// anziani sbiadiscono, si coprono di pixel grigi e rallentano con il vigore.
// Il ritmo procede a gradini perché la fase dell'animazione non salti.
export function lifeLook(c: Pick<Appearance, 'color' | 'stage' | 'vigor'>) {
  const vigor = c.vigor ?? 1
  if (c.stage === 'Giovane') {
    const t = Math.min(1, Math.max(0, (1 - vigor) / 0.3))
    return {
      membrane: mix(saturate(c.color, 1 + 0.4 * t), 0xffffff, 0.16 + 0.22 * t),
      tint: 0xffffff,
      rate: 1.25,
      specks: 0,
      young: true,
    }
  }
  if (c.stage === 'Anziana') {
    const t = Math.min(1, Math.max(0, (1 - vigor) / 0.45))
    return {
      membrane: mix(saturate(c.color, 1 - 0.7 * t), 0x8e96a3, 0.12 + 0.2 * t),
      tint: mix(0xffffff, 0xb3b7c4, 0.35 + 0.65 * t),
      rate: Math.max(0.4, Math.ceil(vigor * 5) / 5),
      specks: 1 + Math.round(t * 2),
      young: false,
    }
  }
  return {
    membrane: c.color,
    tint: 0xffffff,
    rate: 1,
    specks: 0,
    young: false,
  }
}
export function drawCreature(
  draw: Draw,
  c: Appearance,
  x: number,
  y: number,
  z: number,
  seconds: number,
  portrait = false,
  wet = false,
) {
  const { mood = 'Calma', id = 1, angle = 0 } = c
  const sleeping = mood === 'Dorme'
  const look = lifeLook(c)
  const aquatic = c.aquatic ?? 0
  const limb = aquatic > 0.6 || (aquatic >= 0.4 && wet) ? 'fin' : 'tail'
  const phase = seconds * (sleeping ? 1.8 : mood === 'Calma' ? 4 : 7) * look.rate + id
  if (!portrait && z < 1.6) {
    const scale = z < 0.8 ? 1 : 2
    draw('far', x, y, scale)
    draw('disc', x, y, scale / 3, look.membrane)
    draw('pixel', x + scale, y - scale, scale, look.specks ? 0xc4cbd2 : 0xffffff)
    return
  }
  z *= c.growth ?? 1
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const parts = c.cells.map(({ type: key, x: q, y: r }) => {
    let u = 6 * q + 3 * r
    const v = 5 * r
    if (key === 'motor') u += Math.sin(phase * 2) > 0.4 ? 1 : 0
    return { key, x: x + Math.round(u * cos - v * sin) * z, y: y + Math.round(v * cos + u * sin) * z }
  })
  const { links, mouths } = anatomyView(c.cells)
  const heading = Math.round(angle * 8 / Math.PI) & 15
  const step = Math.floor(phase * 2) & 7
  for (const p of parts) {
    draw('outline', p.x, p.y + 2 * z, z, 0x07121b, 0.46)
    if (p.key === 'motor') draw(limb + heading + '_' + step, p.x, p.y, z, look.tint)
  }
  for (const p of parts) draw('outline', p.x, p.y, z)
  const pulse = Math.sin(phase) > 0.52
  const capacity = c.cells.filter((cell) => cell.type === 'reserve').length * ecology.reserveCapacity
  for (const p of parts) draw('disc', p.x, p.y, z * (pulse ? 0.91 : 0.84), look.membrane)
  // Ombra interna comune e riflessi sul lato illuminato.
  const inside = mix(look.membrane, 0x103246, 0.36)
  for (const p of parts) draw('disc', p.x, p.y + z * 0.5, z * 0.69, inside)
  for (const p of parts)
    if (p.y <= y || p.x <= x) draw('glint', p.x, p.y, z, 0xffffff, look.specks ? 0.25 : 0.68)
  // Riflesso chiaro sulla membrana tenera dei giovani.
  if (look.young)
    for (const p of parts) {
      draw('pixel', p.x - 3 * z, p.y - 4 * z, z, 0xffffff, 0.85)
      draw('pixel', p.x - 4 * z, p.y - 3 * z, z, 0xffffff, 0.55)
    }
  // Pixel grigi fissi sulla membrana degli anziani, in punti che dipendono dall'individuo.
  for (let n = 0; n < look.specks; n++)
    parts.forEach((p, i) => {
      const spot = (id * 7 + i * 5 + n * 3) % 12
      const a = (spot * Math.PI) / 6
      draw(
        'pixel',
        p.x + Math.round(Math.cos(a) * 4) * z,
        p.y + Math.round(Math.sin(a) * 4) * z,
        z,
        grey[(i + n) % 3],
      )
    })
  for (const p of parts) {
    if (p.key === 'eye' || p.key === 'mouth') continue
    const scale =
      p.key === 'reserve'
        ? 0.66 + Math.min(1, (c.reserve ?? capacity / 2) / capacity) * 0.3
        : p.key === 'signal' && pulse
          ? 0.95
          : p.key === 'core'
            ? 0.8
            : 0.72
    draw(p.key, p.x, p.y, z * scale, look.tint)
    if (p.key === 'core') draw('pixel', p.x, p.y, 2 * z, pulse ? (moodColor[mood] ?? c.color) : c.color)
  }
  // Un ponte di tessuto copre i bordi a contatto, anche nelle biforcazioni.
  for (const { a, b, color } of links) {
    const u = parts[a], v = parts[b]
    const cx = (u.x + v.x) / 2, cy = (u.y + v.y) / 2
    const duct = u.key === 'mouth' || v.key === 'mouth'
    draw('disc', cx, cy, z * (duct ? 0.19 : 0.31), look.specks ? mix(color, 0x8992a1, 0.35) : color)
  }
  for (const [index, face] of mouths) {
    const p = parts[index]
    const outward = angle + (face ?? 0)
    const reach = face === null ? 0 : (c.biting ? 5 : 3) * z
    const direction = Math.round(outward * 2 / Math.PI) & 3
    const jaw = (c.biting ? 'bite' : 'mouth') + (direction || '')
    draw(jaw, p.x + Math.cos(outward) * reach, p.y + Math.sin(outward) * reach,
      z * (c.biting ? 1 : 0.8), look.tint)
  }
  for (const p of parts)
    if (p.key === 'eye') {
      if (sleeping || (seconds + id * 0.87) % 4.5 < 0.16) draw('blink', p.x, p.y, z)
      else {
        draw('eye', p.x, p.y, z, look.tint)
        draw('pupil', p.x + Math.round(cos) * z, p.y + Math.round(sin) * z, z)
      }
    }
  // Segni dei tratti (spine, veleno, malattia, parassiti, corteggiamento, semi):
  // compaiono da soli quando il motore mette questi campi sulla creatura.
  const traits = c as Adaptations
  if (
    traits.spines ||
    traits.sick ||
    traits.parasite ||
    traits.venom ||
    traits.courting ||
    traits.carryingSeed
  ) {
    // Attorno al centro del corpo, non al nucleo: i segni restano sul bordo di ogni forma.
    const cx = parts.reduce((sum, p) => sum + p.x, 0) / parts.length,
      cy = parts.reduce((sum, p) => sum + p.y, 0) / parts.length
    const span = parts.reduce((max, p) => Math.max(max, Math.hypot(p.x - cx, p.y - cy) / z), 0) + 6
    drawTraits(draw, traits, cx, cy, z, seconds, span)
  }
}

// Stessa interfaccia di disegno della scena, ma su un canvas 2D.
export function canvasDraw(ctx: CanvasRenderingContext2D): Draw {
  return (key, x, y, scale, color = 0xffffff, alpha = 1) => {
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#' + color.toString(16).padStart(6, '0')
    if (key === 'pixel')
      ctx.fillRect(Math.round(x - scale / 2), Math.round(y - scale / 2), Math.ceil(scale), Math.ceil(scale))
    else if (key === 'disc') {
      // Maschera pixelata della membrana.
      for (let j = 0; j < 12; j++) {
        const pad = [4, 2, 1, 1, 0, 0, 0, 0, 1, 1, 2, 4][j]
        ctx.fillRect(
          Math.round(x + (pad - 6) * scale),
          Math.round(y + (j - 6) * scale),
          Math.ceil((12 - 2 * pad) * scale),
          Math.ceil(scale),
        )
      }
    } else {
      const img = art[key] ?? adaptationArt[key],
        w = Math.round(img.width * scale),
        h = Math.round(img.height * scale)
      // Le tinte grigie degli organelli anziani diventano un filtro sul canvas.
      const faded = color !== 0xffffff && key !== 'outline'
      if (faded) {
        const f = Math.min(1, (255 - (color & 255)) / 59)
        ctx.filter = `saturate(${100 - 55 * f}%) brightness(${100 - 14 * f}%)`
      }
      ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), w, h)
      if (faded) ctx.filter = 'none'
    }
  }
}

// Il ritratto usa la stessa sequenza di sprite della scena. Misuriamo il corpo
// in coordinate locali, includendo la coda, per non tagliare genomi asimmetrici.
export function drawPortrait(canvas: HTMLCanvasElement, c: Appearance, seconds = 0, silhouette = false) {
  const ctx = canvas.getContext('2d')!
  ctx.save()
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = false
  let left = 0, right = 0, top = 0, bottom = 0
  const model = { ...c, angle: 0 }
  const measure: Draw = (key, x, y, scale) => {
    const img = key === 'disc' ? disc : art[key] ?? adaptationArt[key]
    if (key.startsWith('tail') || key.startsWith('fin')) {
      // Il ritratto ha angolo zero. Ignora la zona trasparente della texture ruotabile.
      left = Math.min(left, x - 16 * scale)
      top = Math.min(top, y - 8 * scale)
      bottom = Math.max(bottom, y + 8 * scale)
      return
    }
    const w = (img?.width ?? 1) * scale / 2, h = (img?.height ?? 1) * scale / 2
    left = Math.min(left, x - w)
    right = Math.max(right, x + w)
    top = Math.min(top, y - h)
    bottom = Math.max(bottom, y + h)
  }
  drawCreature(measure, model, 0, 0, 1, seconds, true)
  const z = Math.min((canvas.width - 2) / Math.max(1, right - left),
    (canvas.height - 2) / Math.max(1, bottom - top), Math.min(canvas.width, canvas.height) / 14)
  const x = (canvas.width - (left + right) * z) / 2
  const y = (canvas.height - (top + bottom) * z) / 2
  drawCreature(canvasDraw(ctx), model, x, y, z, seconds, true)
  if (silhouette) {
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#58677f'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.restore()
}
