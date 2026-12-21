import { blend as mix, detail, raster } from './gel.ts'
import type { Creature } from '../engine/simulation.ts'
import { ecology } from '../engine/config.ts'
import { limbsOf, place } from '../engine/body.ts'
import { paint } from './icons.ts'
import { adaptationArt, camouflageDraw, drawTraits, hasTraits, type Adaptations } from './adaptations.ts'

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
 kraark
krarwrk
kraakk
krakk
krakk
kraakk
kraorrk
 kraark
  kkkk`,
  bite: `
  kkkkk
 krrwwk
krakk
kak
kak
kaakk
 karwwk
  kkkkk`,
  iris: `
    kkkkk
  kkkkkkkkk
 kkwwwwwwwkk
 kwwwwwwwwwk
kwwwwwwwwwwwk
kwwwwwwwwwwwk
kwwwwwwwwwwwk
kwwwwwwwwwwwk
kswwwwwwwwwsk
 ksswwwwwssk
 kkssssssskk
  kkkkkkkkk
    kkkkk`,
  gaze: `
  kkk
 kwkkk
kwwkkkk
kkkkkkk
kkkkkkk
 kkkkk
  kkk`,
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
  shard: `
kw  k
kwwsk
 kiis
  kk`,
  far: ` kkkk
kkkkkk
kkkkkk
kkkkkk
 kkkk`,
}
export const art = Object.fromEntries(Object.entries(patterns).map(([k, p]) => [k, paint(p, tones)]))
// Il pool ruota la coda assieme al corpo. La punta segue la base in ritardo.
for (const fin of [false, true])
  for (let f = 0; f < 12; f++) {
    const rows = Array.from({ length: 24 }, () => Array<string>(44).fill(' '))
    for (const border of [true, false])
      for (let i = 0; i <= 38; i += 0.5) {
        const t = i / 38,
          wave = (f * Math.PI) / 6 - 7.5 * t
        const width = fin ? Math.max(0, (t - 0.63) * 12) : 0
        for (let j = -width; j <= width; j += 0.5) {
          const x = Math.round(41 - i + t * Math.cos(wave))
          const y = Math.round(11 + (2.1 + 2.8 * t) * Math.sin(wave) * Math.min(1, t * 4) + j)
          const r = border ? 1 : 0
          for (let dx = -r; dx <= r; dx++)
            for (let dy = -r; dy <= r + (t < 0.9 ? 1 : 0); dy++)
              rows[y + dy][x + dx] = border
                ? 'k'
                : fin
                  ? j < 0
                    ? 'c'
                    : 'b'
                  : dy
                    ? 'o'
                    : t > 0.88 || Math.sin(wave) < -0.55
                      ? 'h'
                      : 'y'
        }
      }
    art[(fin ? 'fin' : 'tail') + f] = paint(rows.map((row) => row.join('')).join('\n'), tones)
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
export type Draw = (
  key: string,
  x: number,
  y: number,
  scale: number,
  color?: number,
  alpha?: number,
  rotation?: number,
  surface?: HTMLCanvasElement,
) => void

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

// Allontana (k > 1) o avvicina (k < 1) ogni canale alla luminosità media.
const saturate = (color: number, k: number) => {
  const r = color >> 16,
    g = (color >> 8) & 255,
    b = color & 255
  const luma = 0.3 * r + 0.59 * g + 0.11 * b
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(luma + (v - luma) * k)))
  return (ch(r) << 16) | (ch(g) << 8) | ch(b)
}
// Chiave strutturale: lo snapshot ricrea gli oggetti anche a genoma invariato.
function bake(c: Appearance, look: ReturnType<typeof lifeLook>) {
  const color = look.young
    ? mix(c.color, 0xffffff, 0.2)
    : look.specks
      ? mix(c.color, 0x939daa, 0.16 * look.specks)
      : c.color
  const { pixels, w, h, cx, cy, mouths } = raster(c.cells, color, look.young, look.specks)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, w, h), 0, 0)
  return { canvas, cx, cy, mouths }
}
const cache = new Map<string, ReturnType<typeof bake>>()
function bodyOf(c: Appearance, look: ReturnType<typeof lifeLook>) {
  let key = c.color + '|' + c.stage + '|' + look.specks
  for (const cell of c.cells) key += '|' + cell.type + cell.x + ',' + cell.y
  let body = cache.get(key)
  if (body) cache.delete(key)
  else body = bake(c, look)
  cache.set(key, body)
  if (cache.size > 1024) cache.delete(cache.keys().next().value!)
  return body
}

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
  moving = true,
) {
  const { mood = 'Calma', id = 1, angle = 0 } = c
  const sleeping = mood === 'Dorme'
  const look = lifeLook(c)
  // L'arto dipende solo dal corpo e dal gene `aquatic` (come nel motore), mai dal terreno.
  // Le zampe delle terrestri usano per ora la coda ondulata, in attesa di un disegno proprio.
  const limbs = limbsOf(c.cells, c.aquatic)
  const phase = seconds * (sleeping ? 1.8 : mood === 'Calma' ? 4 : 7) * look.rate + id
  if (!portrait && z < 1.6) {
    const scale = z < 0.8 ? 1 : 2
    draw('far', x, y, scale)
    draw('disc', x, y, scale / 3, look.membrane)
    draw('pixel', x + scale, y - scale, scale, look.specks ? 0xc4cbd2 : 0xffffff)
    return
  }
  if (!portrait) draw = camouflageDraw(draw, c as Adaptations)
  z *= c.growth ?? 1
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const body = bodyOf(c, look)
  const pulse = Math.sin(phase)
  const unit = (z / detail) * (1 + Math.round(2 * pulse) * 0.009)
  const parts = c.cells.map(({ type: key, x: q, y: r }) => {
    const u = (6 * q + 3 * r) * detail * unit,
      v = 5 * r * detail * unit
    return { key, x: x + u * cos - v * sin, y: y + v * cos + u * sin }
  })
  // Ogni arto parte dalla sua cellula motoria, dal lato libero più arretrato:
  // la spinta nasce dove sta la cellula, come nella fisica del corpo.
  let motor = 0
  const still = !moving || sleeping
  parts.forEach((p, i) => {
    const limb = limbs[i]
    if (!limb) return
    const face = limbFace(c.cells, i)
    if (face === null) return
    const step = still ? 0 : (((Math.floor(phase * 2) + motor * 2) % 12) + 12) % 12
    motor++
    const a = angle + face
    const kind = limb === 'fin' ? 'fin' : 'tail'
    draw(
      kind + step,
      p.x + 19.5 * unit * Math.cos(a),
      p.y + 19.5 * unit * Math.sin(a),
      unit,
      look.tint,
      1,
      a + Math.PI,
    )
  })
  const bx = x + (body.cx * cos - body.cy * sin) * unit,
    by = y + (body.cx * sin + body.cy * cos) * unit
  draw('gel', bx, by, unit, 0xffffff, 1, angle, body.canvas)
  const capacity = c.cells.filter((cell) => cell.type === 'reserve').length * ecology.reserveCapacity
  for (const p of parts) {
    if (p.key === 'core') {
      draw('disc', p.x, p.y, (pulse > 0.52 ? 0.43 : 0.29) * unit, moodColor[mood] ?? c.color)
    } else if (p.key === 'reserve') {
      draw(
        'disc',
        p.x,
        p.y,
        (0.12 + 0.4 * Math.min(1, (c.reserve ?? capacity / 2) / capacity)) * unit,
        0xffeb93,
      )
    } else if (p.key === 'signal' && pulse > 0.52) draw('pixel', p.x, p.y, unit * 3, 0xeaffff)
    else if (p.key === 'eye') {
      if (sleeping || (seconds + id * 0.87) % 4.5 < 0.16) draw('blink', p.x, p.y, unit * 1.45)
      else {
        // Ogni occhio guarda dalla sua posizione rispetto al nucleo, come nel cervello.
        const cell = c.cells[parts.indexOf(p)]
        const at = place(cell)
        const gaze = angle + (at.u || at.v ? Math.atan2(at.v, at.u) : 0)
        draw('iris', p.x, p.y, unit, look.tint)
        draw('gaze', p.x + 2 * Math.cos(gaze) * unit, p.y + 2 * Math.sin(gaze) * unit, unit)
      }
    }
  }
  for (const [index, face] of body.mouths) {
    const p = parts[index],
      outward = angle + (face ?? 0)
    const reach = face === null ? 0 : (c.biting ? 14 : 11) * unit
    draw(
      c.biting ? 'bite' : 'mouth',
      p.x + Math.cos(outward) * reach,
      p.y + Math.sin(outward) * reach,
      unit * (c.biting ? 1.45 : 1.15),
      look.tint,
      1,
      outward,
    )
  }
  // Segni dei tratti (spine, veleno, malattia, parassiti, corteggiamento, semi):
  // compaiono da soli quando il motore mette questi campi sulla creatura.
  const traits = c as Adaptations
  // I segni si ancorano al profilo delle cellule, anche su corpi asimmetrici.
  if (hasTraits(traits)) drawTraits(draw, traits, x, y, z, seconds, 6, parts)
}

const faces = [0, 1, 2, 3, 4, 5].map((i) => {
  const [q, r] = [
    [1, 0],
    [0, 1],
    [-1, 1],
    [-1, 0],
    [0, -1],
    [1, -1],
  ][i]
  const { u, v } = place({ x: q, y: r })
  return { q, r, angle: Math.atan2(v, u) }
})
// Lato libero di una cellula motoria da cui parte l'arto: il più arretrato fra quelli
// che non toccano altre cellule. Una cellula tutta circondata non ha arto visibile.
export function limbFace(cells: readonly { x: number; y: number }[], index: number) {
  const cell = cells[index]
  let best = -Infinity,
    face: number | null = null
  for (const f of faces) {
    if (cells.some((o) => o.x === cell.x + f.q && o.y === cell.y + f.r)) continue
    const score = -Math.cos(f.angle)
    if (score > best + 1e-9) {
      best = score
      face = f.angle
    }
  }
  return face
}

// Stessa interfaccia di disegno della scena, ma su un canvas 2D.
export function canvasDraw(ctx: CanvasRenderingContext2D): Draw {
  return (key, x, y, scale, color = 0xffffff, alpha = 1, rotation = 0, surface) => {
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
      const img = surface ?? art[key] ?? adaptationArt[key],
        w = Math.round(img.width * scale),
        h = Math.round(img.height * scale)
      // Le tinte grigie degli organelli anziani diventano un filtro sul canvas.
      const faded = color !== 0xffffff && key !== 'outline'
      if (faded) {
        const f = Math.min(1, (255 - (color & 255)) / 59)
        ctx.filter = `saturate(${100 - 55 * f}%) brightness(${100 - 14 * f}%)`
      }
      if (rotation) {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(rotation)
        ctx.drawImage(img, -w / 2, -h / 2, w, h)
        ctx.restore()
      } else ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), w, h)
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
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0
  const model = { ...c, angle: 0 }
  const measure: Draw = (key, x, y, scale, _color, _alpha, rotation = 0, surface) => {
    const img = surface ?? (key === 'disc' ? disc : (art[key] ?? adaptationArt[key]))
    const u = ((img?.width ?? 1) * scale) / 2,
      v = ((img?.height ?? 1) * scale) / 2
    const a = Math.abs(Math.cos(rotation)),
      b = Math.abs(Math.sin(rotation))
    const w = a * u + b * v,
      h = b * u + a * v
    left = Math.min(left, x - w)
    right = Math.max(right, x + w)
    top = Math.min(top, y - h)
    bottom = Math.max(bottom, y + h)
  }
  drawCreature(measure, model, 0, 0, 1, seconds, true)
  const z = Math.min(
    (canvas.width - 2) / Math.max(1, right - left),
    (canvas.height - 2) / Math.max(1, bottom - top),
    Math.min(canvas.width, canvas.height) / 14,
  )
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
