import { cartesian, limbsOf, place, type Cell } from '../engine/body.ts'
import { outward } from './anatomy.ts'
import { blend as mix, detail, raster } from './gel.ts'
import { Membranes } from './membrane.ts'
import type { Creature } from '../engine/simulation.ts'
import { ecology } from '../engine/config.ts'
import { paint } from './icons.ts'
import { calm } from './motion.ts'
import { ailments, discolor, multiply, tremble } from './condition.ts'
import { traceArt } from './traces-art.ts'
import { adaptationArt, camouflageDraw, drawAilments, drawTraits, hasTraits, type Adaptations } from './adaptations.ts'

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

Object.assign(art, traceArt)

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
type Look = ReturnType<typeof lookOf>
function bake(cells: readonly Cell[], c: Appearance, look: Look) {
  const color = look.young
    ? mix(c.color, 0xffffff, 0.2)
    : look.specks
      ? mix(c.color, 0x939daa, 0.16 * look.specks)
      : c.color
  const { pixels, w, h, cx, cy, mouths } = raster(
    cells,
    color,
    look.young,
    look.specks,
    look.ill.hunger,
    look.ill.thirst,
  )
  discolor(pixels, w, look.ill)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.putImageData(new ImageData(pixels, w, h), 0, 0)
  return { canvas, cx, cy, mouths }
}
// Chiave strutturale sulla posa a riposo: lo snapshot ricrea gli oggetti anche a
// genoma invariato, e la deformazione di ogni tick non deve ricuocere la membrana.
const membranes = new Membranes<ReturnType<typeof bake>>()
// Il limite di frequenza segue l'orologio reale: a velocità alta la simulazione
// non moltiplica le cotture.
function bodyOf(c: Appearance, look: Look, portrait: boolean) {
  const id = c.id === undefined ? undefined : (portrait ? 'p' : 's') + c.id
  const style = c.color + '|' + c.stage + '|' + look.specks + '|' + look.ill.key
  return membranes.get(id, c.cells, c.genome, style, performance.now() / 1000, (pose) => bake(pose, c, look))
}

// Dimensione, respiro e tremito del corpo in questo istante: ombra e corpo devono muoversi insieme.
function breath(c: Appearance, look: Look, z: number, seconds: number) {
  const { mood = 'Calma', id = 1 } = c
  const phase = seconds * (mood === 'Dorme' ? 1.8 : mood === 'Calma' ? 4 : 7) * look.rate + id
  const pulse = Math.sin(phase)
  const shake = tremble(c, seconds, calm())
  return {
    phase,
    pulse,
    unit: ((z * (c.growth ?? 1)) / detail) * (1 + Math.round(2 * pulse) * 0.009),
    dx: shake.x * z,
    dy: shake.y * z,
  }
}
// La membrana trovata per l'ombra serve subito dopo al corpo: una sola ricerca per fotogramma.
const ready = new WeakMap<object, ReturnType<typeof bake>>()
/** Membrana cotta e centri delle cellule, come li disegnerà `drawCreature`: per ombre e contorni. */
export function silhouette(c: Appearance, x: number, y: number, z: number, seconds: number) {
  const look = lookOf(c)
  const { unit, dx, dy } = breath(c, look, z, seconds)
  x += dx
  y += dy
  const body = bodyOf(c, look, false)
  ready.set(c, body)
  const sin = Math.sin(c.angle ?? 0),
    cos = Math.cos(c.angle ?? 0)
  const at = (u: number, v: number) => ({
    x: x + (u * cos - v * sin) * unit,
    y: y + (v * cos + u * sin) * unit,
  })
  const parts = cartesian(c.cells).map((p) => at(6 * p.x * detail, 6 * p.y * detail))
  return { canvas: body.canvas, ...at(body.cx, body.cy), unit, parts }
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
// Lo stato di salute si aggiunge all'età: la cera cambia, ma specie e stadio restano riconoscibili.
function lookOf(c: Appearance) {
  const age = lifeLook(c),
    ill = ailments(c)
  return { ...age, ill, tint: ill.key ? multiply(age.tint, ill.tint) : age.tint, rate: age.rate * ill.rate }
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
  const look = lookOf(c)
  // L'arto dipende solo dal corpo e dal gene `aquatic` (come nel motore), mai dal terreno.
  // Le zampe delle terrestri usano per ora la coda ondulata, in attesa di un disegno proprio.
  // Dalla forma a riposo, così la deformazione non scambia pinne e zampe.
  const limbs = limbsOf(c.genome?.slice(0, c.cells.length) ?? c.cells, c.aquatic)
  // Da lontano: sagoma nel verso del corpo, col colore della specie, un pixel chiaro sul muso.
  if (!portrait && z < 1.6) {
    const scale = z < 0.8 ? 1 : 2
    const size = c.cells.length < 4 ? 0 : c.cells.length < 8 ? 1 : 2
    const way = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8
    draw(`mote${size}${way % 4}`, x, y, scale, c.color)
    draw(`moteEdge${size}${way}`, x, y, scale)
    return
  }
  const { phase, pulse, unit, dx, dy } = breath(c, look, z, seconds)
  x += dx
  y += dy
  if (!portrait) draw = camouflageDraw(draw, c as Adaptations)
  z *= c.growth ?? 1
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const cells = cartesian(c.cells)
  const body = (!portrait && ready.get(c)) || bodyOf(c, look, portrait)
  if (!portrait) ready.delete(c)
  const parts = cells.map(({ type: key, x: q, y: r }) => {
    const u = 6 * q * detail * unit,
      v = 6 * r * detail * unit
    return { key, x: x + u * cos - v * sin, y: y + v * cos + u * sin }
  })
  // Ogni arto parte dalla sua cellula motoria, dal lato libero:
  // la spinta nasce dove sta la cellula, come nella fisica del corpo.
  let motor = 0
  const still = !moving || sleeping
  parts.forEach((p, i) => {
    const limb = limbs[i]
    if (!limb) return
    const step = still ? 0 : (((Math.floor(phase * 2) + motor * 2) % 12) + 12) % 12
    motor++
    const axis = angle + (outward(cells, i) ?? Math.PI) - Math.PI
    draw(
      (limb === 'fin' ? 'fin' : 'tail') + step,
      p.x - 19.5 * unit * Math.cos(axis),
      p.y - 19.5 * unit * Math.sin(axis),
      unit,
      look.tint,
      1,
      axis,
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
        const cell = cells[parts.indexOf(p)]
        const at = place(cell)
        const gaze = angle + (at.u || at.v ? Math.atan2(at.v, at.u) : 0)
        draw('iris', p.x, p.y, unit, look.tint)
        draw('gaze', p.x + 2 * Math.cos(gaze) * unit, p.y + 2 * Math.sin(gaze) * unit, unit)
        if (look.ill.heavy) draw('lid', p.x, p.y - 3 * unit, unit, mix(look.tint, c.color, 0.35))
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
  if (c.wounds?.length || look.ill.choking) {
    const placed = parts.map((p, i) => ({ x: p.x, y: p.y, out: angle + (outward(cells, i) ?? 0) }))
    const muzzle = placed[body.mouths.keys().next().value ?? 0]
    drawAilments(draw, c, look.ill, unit, seconds, placed, muzzle)
  }
  // Segni dei tratti (spine, veleno, parassiti, corteggiamento, semi):
  // compaiono da soli quando il motore mette questi campi sulla creatura.
  const traits = c as Adaptations
  // I segni si ancorano al profilo delle cellule, anche su corpi asimmetrici.
  if (hasTraits(traits)) drawTraits(draw, traits, x, y, z, seconds, 6, parts)
}

// Il canvas 2D non moltiplica i colori da solo: lo sprite tinto si prepara una volta, come farebbe la GPU.
// Le tinte dell'età variano con continuità: 32 gradini per canale bastano e limitano le copie.
const tints = new Map<string, HTMLCanvasElement>()
function tinted(key: string, img: HTMLCanvasElement, color: number) {
  const hue = '#' + ((color & 0xf8f8f8) | 0x070707).toString(16).padStart(6, '0')
  let copy = tints.get(key + hue)
  if (copy) return copy
  copy = document.createElement('canvas')
  copy.width = img.width
  copy.height = img.height
  const ctx = copy.getContext('2d')!
  ctx.drawImage(img, 0, 0)
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = hue
  ctx.fillRect(0, 0, copy.width, copy.height)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(img, 0, 0)
  if (tints.size >= 512) tints.delete(tints.keys().next().value!)
  tints.set(key + hue, copy)
  return copy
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
      const plain = surface ?? art[key] ?? adaptationArt[key],
        img = surface || color === 0xffffff || key === 'outline' ? plain : tinted(key, plain, color),
        w = Math.round(img.width * scale),
        h = Math.round(img.height * scale)
      if (rotation) {
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(rotation)
        ctx.drawImage(img, -w / 2, -h / 2, w, h)
        ctx.restore()
      } else ctx.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), w, h)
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
  // Gocce, bolle e tremito restano fuori dalla misura: il ritratto non deve cambiare scala né annullarli.
  drawCreature(measure, { ...model, wounds: undefined, choking: undefined }, 0, 0, 1, seconds, true)
  const shake = tremble(model, seconds, calm())
  left -= shake.x
  right -= shake.x
  top -= shake.y
  bottom -= shake.y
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
