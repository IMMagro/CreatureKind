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
  gloss: `
    wwww
  ww
 w
 w





          s
        ss
`,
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
  kkkkk
 krrrwk
krwwkkk
krkkkkkk
kakkkkkk
kawwwwk
 kaarrk
  kkkk`,
  bite: `
  kkkkkk
 krrrwwk
krwwkkk
krkk
kakk
kawwkkk
 kaarrwk
  kkkkkk`,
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
 kwwssk
 kwswwk
kwwwwssk
kwwwwwsk
kswwwsik
ksswsidk
 kiiidk
  kkkk`,
  crack: `
   kk
  kwwk
 kwwskk
 kwwkwk
kwwwskwk
kwwwkwsk
kswwwsik
ksswsidk
 kiiidk
  kkkk`,
  shell: `
   kk
  kwsk
 kwkkwk
 kskkwk
kwkkkksk
kwwwwkkk
kswwwwik
ksswsidk
 kiiidk
  kkkk`,
  shard: `
kw  k
kwwsk
 kiis
  kk`,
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
// Il pool usa un solo sprite per cellula motoria. Le pose si costruiscono una volta.
const fan = [
  ' kk', ' kwkk', ' kwcckk', ' kscccbkk', '  kbssccckkk',
  '  kbbcccsscck', '   kbbcccccck', '  kbccsscbkk',
  '  ksscckkk', ' kscbbk', ' kcckk', ' ksk', ' kk',
]
for (let frame = 0; frame <= 8; frame++) {
  for (const limb of ['legs', 'fin']) {
    const grid = Array.from({ length: 36 }, () => Array<string>(36).fill(' '))
    // La nona posa ? a riposo.
    const phase = frame * Math.PI / 4
    if (limb === 'fin') {
      const sway = frame === 8 ? 0 : Math.round(2 * Math.sin(phase))
      fan.forEach((row, i) => [...row].forEach((ch, j) => {
        if (ch !== ' ') grid[11 + i + Math.round(sway * (12 - j) / 12)][4 + j] = ch
      }))
    } else {
      for (const radius of [1, 0]) for (const side of [-1, 1]) {
        let last = 2
        for (let i = 0; i < 14; i++) {
          const wave = frame === 8 ? 0 : Math.sin(i * 0.51 - phase + side * 1.35)
          const h = Math.round(2 + 2.7 * i / 13 * (1 + wave) + Math.sin(i * 0.46) * 0.65)
          for (let v = Math.min(last, h); v <= Math.max(last, h); v++) {
            for (let dx = -radius; dx <= radius; dx++) {
              for (let dy = -radius; dy <= radius + Number(i < 10); dy++) {
                grid[18 + side * (v + dy) - Number(side > 0)][15 - i + dx] =
                  radius ? 'k' : i >= 12 ? 'h' : dy ? 'o' : 'y'
              }
            }
          }
          last = h
        }
      }
    }
    for (let d = 0; d < 8; d++) {
      const a = d * Math.PI / 4, sin = Math.sin(a), cos = Math.cos(a)
      const rows = grid.map((row, y) => row.map((_, x) => {
        const u = x - 17.5, v = y - 17.5
        return grid[Math.round(17.5 + v * cos - u * sin)]?.[Math.round(17.5 + u * cos + v * sin)] ?? ' '
      }).join(''))
      art[limb + d + frame] = paint(rows.join('\n'), tones)
    }
  }
}
// La mandibola segue la direzione di marcia a scatti di 90 gradi.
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
  gloss: `
    wwww
  ww
 w
 w





          s
        ss
`,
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
      membrane: mix(saturate(c.color, 1.28 + 0.28 * t), 0xffffff, 0.22 + 0.14 * t),
      tint: 0xffffff,
      rate: 1.25,
      specks: 0,
      young: true,
    }
  }
  if (c.stage === 'Anziana') {
    const t = Math.min(1, Math.max(0, (1 - vigor) / 0.45))
    return {
      membrane: mix(saturate(c.color, 0.68 - 0.49 * t), 0x8e96a3, 0.12 + 0.2 * t),
      tint: mix(0xffffff, 0xb3b7c4, 0.35 + 0.65 * t),
      rate: vigor > 0.78 ? 0.75 : 0.5,
      specks: 2 + Math.round(t * 2),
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
  moving = true,
) {
  const { mood = 'Calma', id = 1, angle = 0 } = c
  const sleeping = mood === 'Dorme'
  const look = lifeLook(c)
  // Adattamento all'ambiente delle cellule motorie: pinna per le acquatiche, zampe
  // per le terrestri; le anfibie cambiano secondo dove si trovano.
  const aquatic = (c as { aquatic?: number }).aquatic
  const limb = aquatic !== undefined && (aquatic > 0.6 || (aquatic >= 0.4 && wet)) ? 'fin' : 'legs'
  const phase = seconds * (sleeping ? 1.8 : mood === 'Calma' ? 4 : 7) * look.rate + id
  if (!portrait && z < 1.6) {
    const scale = z < 0.8 ? 1 : 2
    draw('far', x, y, scale)
    draw('disc', x, y, scale / 3, look.membrane)
    draw('pixel', x + scale, y - scale, scale, look.specks ? 0xc4cbd2 : 0xffffff)
    return
  }
  z *= c.growth ?? 1
  const membrane = mix(look.membrane, 0xadffe6, look.young ? 0.22 : 0.1)
  const sin = Math.sin(angle),
    cos = Math.cos(angle)
  const parts = c.cells.map(({ type: key, x: q, y: r }) => {
    let u = 6 * q + 3 * r
    const v = 5 * r
    if (moving && !sleeping && key === 'motor') u += Math.sin(phase * 2) > 0.4 ? 1 : 0
    return { key, x: x + Math.round(u * cos - v * sin) * z, y: y + Math.round(v * cos + u * sin) * z }
  })
  // Una membrana colorata lega le cellule. La coda pulsa durante il moto.
  for (const p of parts) {
    draw('outline', p.x, p.y + 2 * z, z, 0x07121b, 0.46)
    if (p.key !== 'motor') continue
    const facing = Math.round(angle * 4 / Math.PI) & 7
    const pose = moving && !sleeping ? Math.floor(seconds * 12 * look.rate + id) & 7 : 8
    draw(limb + facing + pose, p.x, p.y, z, look.tint)
  }
  for (const p of parts) draw('outline', p.x, p.y, z)
  const pulse = Math.sin(phase) > 0.52
  const capacity = c.cells.filter((cell) => cell.type === 'reserve').length * ecology.reserveCapacity
  for (const p of parts) draw('disc', p.x, p.y, z * (pulse ? 0.91 : 0.86), membrane)
  // Luce sul bordo superiore e caustica in basso. Gli organelli coprono i riflessi interni.
  for (const p of parts) draw('gloss', p.x, p.y, z, 0xffffff,
    look.young ? 0.96 : look.specks ? 0.36 : pulse ? 0.83 : 0.66)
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
        p.x + Math.round(Math.cos(a) * 4.5) * z,
        p.y + Math.round(Math.sin(a) * 4.5) * z,
        z,
        grey[(i + n) % 3],
      )
    })
  for (const p of parts) {
    if (p.key === 'eye') continue
    if (p.key === 'mouth') {
      const reach = c.biting ? 2 * z : 0
      const direction = Math.round((angle * 2) / Math.PI) & 3
      const jaw = (c.biting ? 'bite' : 'mouth') + (direction || '')
      draw(jaw, p.x + cos * reach, p.y + sin * reach, z * (c.biting ? 1.16 : 0.91), look.tint)
      continue
    }
    const scale =
      p.key === 'reserve'
        ? 0.66 + Math.min(1, (c.reserve ?? capacity / 2) / capacity) * 0.3
        : p.key === 'signal' && pulse
          ? 0.95
          : p.key === 'core'
            ? 1
            : 0.8
    draw(p.key, p.x, p.y, z * scale, look.tint)
    if (p.key === 'core') draw('pixel', p.x, p.y, 2 * z, pulse ? (moodColor[mood] ?? c.color) : c.color)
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
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0
  for (const { type, x, y } of c.cells) {
    const u = 6 * x + 3 * y,
      v = 5 * y
    left = Math.min(left, u - (type === 'motor' ? 14 : 7))
    right = Math.max(right, u + 7)
    top = Math.min(top, v - 7)
    bottom = Math.max(bottom, v + 8)
  }
  const z = Math.min(canvas.width / (right - left), canvas.height / (bottom - top))
  const x = (canvas.width - (left + right) * z * (c.growth ?? 1)) / 2,
    y = (canvas.height - (top + bottom) * z * (c.growth ?? 1)) / 2
  drawCreature(canvasDraw(ctx), { ...c, angle: 0 }, x, y, z, seconds, true)
  if (silhouette) {
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = '#58677f'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.restore()
}
