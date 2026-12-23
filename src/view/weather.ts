import type { Storm, Zone } from '../engine/climate.ts'
import { HZ } from '../engine/config.ts'
import { H, W, wrap, type Point, type Terrain } from '../engine/terrain.ts'
import type { Draw } from './cells.ts'
import { skyTint } from './light.ts'
import { calm } from './motion.ts'
import { onLeaf } from './terrain-pond.ts'
import { WaterClock } from './water-field.ts'

export type { Zone }
export type Plant = Point & { stage: 'seed' | 'sprout' | 'bush' }
export type Environment = { cols: number; rows: number; zones: Zone[]; plants: Plant[] }

export function zoneAt(env: Environment, p: Point): Zone {
  const col = Math.floor((wrap(p.x, W) * env.cols) / W)
  const row = Math.floor((wrap(p.y, H) * env.rows) / H)
  return env.zones[row * env.cols + col]
}

type Camera = { screen(p: Point): Point; z: number; scale: number }

// Numero ripetibile fra 0 e 1 da due interi: niente stato, niente sfarfallio.
function chance(a: number, b: number) {
  let n = Math.imul(a ^ 0x5bd1e995, 0x9e3779b1) ^ Math.imul(b + 0x3c6ef372, 0x85ebca6b)
  n = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d)
  n = Math.imul(n ^ (n >>> 12), 0x297a2d39)
  return ((n ^ (n >>> 15)) >>> 0) / 4294967296
}

// Misure dei disegni di clouds.ts, in texel (40 texel = 1 mm).
/** Raggi delle gocce, a passi di un quarto: tre passi sotto è la metà, per lo schermo intero. */
export const DROPS = [5, 6, 8, 10, 13, 16, 20, 25, 32, 40, 50]
/** Raggi dei fiocchi: da 1 a 2,6 mm di diametro. */
export const FLAKES = [20, 25, 32, 41, 52]
/** Raggi delle perturbazioni, in unità del mondo, per cui esiste un'ombra. */
export const GLOOM = [300, 400, 500, 600, 700]
/** Anelli sull'acqua, fino a 5 mm: il primo ha raggio 4, poi uno ogni quattro texel. */
export const RINGS = 26
/** Riquadro, rispetto al centro, dell'arco k (0-2, trenta gradi l'uno) dell'anello i. */
export function ringBox(i: number, k: number) {
  const r = 4 + 4 * i
  const at = (turn: number, reach: number) => reach * Math.cos((turn * Math.PI) / 6)
  const x = Math.floor(at(k + 1, r - 3))
  const y = Math.floor(at(3 - k, r - 3))
  // Lati pari: il centro cade fra due pixel e gli archi combaciano.
  const even = (n: number) => 2 * Math.ceil(n / 2)
  return { r, x, y, w: even(at(k, r + 1) - x + 1), h: even(at(2 - k, r + 1) - y + 1) }
}
/** Raggio massimo delle perle a terra: calano di un texel alla volta, senza scatti. */
export const BEADS = 28

// Pioggia e neve hanno un tempo loro: a velocità 10 non diventano uno sfarfallio, in pausa si fermano.
const clock = new WaterClock()
// Per ogni zona, da quando a quando è caduto cosa: chi è già a terra resta anche se la nube se ne va.
let sky: { kind: Zone['precipitation']; from: number; to: number }[] = []
let arrivals = new Map<number, number>()
let read: Zone[] | undefined
let last = 0
let ground: Terrain | undefined
function observe(env: Environment, storms: readonly Storm[], seconds: number) {
  const now = clock.advance(seconds, performance.now())
  // Mondo appena aperto o salto nel tempo: tutto è già in corso.
  const fresh = !read || sky.length !== env.zones.length || seconds < last || seconds > last + 20
  last = seconds
  if (fresh)
    sky = env.zones.map(({ precipitation }) => ({ kind: precipitation, from: -Infinity, to: Infinity }))
  else if (read !== env.zones)
    env.zones.forEach(({ precipitation }, i) => {
      const zone = sky[i]
      if (precipitation === 'none') zone.to = Math.min(zone.to, now)
      else if (precipitation !== zone.kind || zone.to < now)
        sky[i] = { kind: precipitation, from: now, to: Infinity }
    })
  read = env.zones
  arrivals = new Map(storms.map(({ until }) => [until, fresh ? -Infinity : (arrivals.get(until) ?? now)]))
}

// Da lontano ogni pixel vale due texel e si usano disegni grandi la metà.
const grid = (z: number) =>
  z < 1 ? { half: 2, unit: Math.max(1, Math.round(2 * z)) } : { half: 1, unit: Math.round(z) }

// Tinta del cielo a gradini: il ripiego canvas conserva una copia di ogni sprite per ogni tinta.
function dusk(seconds: number) {
  const { ground } = skyTint(seconds * HZ)
  return [16, 8, 0].reduce((n, s) => n | (Math.min(255, Math.round(((ground >> s) & 255) / 17) * 17) << s), 0)
}

// L'ombra di ogni perturbazione, sopra terreno e creature insieme: è la luce che cala, non una macchia.
function drawGloom(
  draw: Draw,
  storms: readonly Storm[],
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
) {
  const unit = grid(cam.z).unit * (cam.z < 1 ? 1 : 2)
  // Il motore avanza le perturbazioni una volta al secondo.
  const fraction = seconds % 1
  const worldWidth = W * cam.scale
  const worldHeight = H * cam.scale
  for (const storm of storms) {
    const fade = Math.min(
      1,
      (storm.until / HZ - seconds) / 8,
      (clock.time - (arrivals.get(storm.until) ?? 0)) / 4,
    )
    if (fade <= 0) continue
    const size = GLOOM.reduce(
      (a, b, i) => (Math.abs(b - storm.radius) < Math.abs(GLOOM[a] - storm.radius) ? i : a),
      0,
    )
    const margin = GLOOM[size] * 1.7 * cam.scale + unit
    const center = cam.screen({ x: storm.x + storm.vx * fraction, y: storm.y + storm.vy * fraction })
    // Ripeti solo le sagome che attraversano la cucitura a zoom panoramico.
    const left = Math.ceil((-margin - center.x) / worldWidth)
    const top = Math.ceil((-margin - center.y) / worldHeight)
    for (let x = center.x + left * worldWidth; x < width + margin; x += worldWidth)
      for (let y = center.y + top * worldHeight; y < height + margin; y += worldHeight)
        draw('gloom' + size, x, y, unit, 0xffffff, 0.32 * fade)
  }
}

type Fall = Point & { at: Point; age: number; pick: number; id: number; snow: boolean }

// Una goccia ogni quindici secondi circa per zona (2 × 2 mm), un fiocco ogni venti: poche e grandi.
// Durata e punto di caduta si estraggono da zona e ciclo: niente stato, niente file che si ripetono.
const HIT = 0.95
const LAND = 5
function eachFall(env: Environment, cam: Camera, width: number, height: number, visit: (fall: Fall) => void) {
  const { cols, rows } = env
  const origin = cam.screen({ x: 0, y: 0 })
  const zoneW = (W * cam.scale) / cols
  const zoneH = (H * cam.scale) / rows
  const now = clock.time
  // Due zone di margine: gli anelli e gli schizzi arrivano a due millimetri e mezzo.
  for (let j = Math.floor(-origin.y / zoneH) - 2; (j - 1) * zoneH + origin.y < height; j++)
    for (let i = Math.floor(-origin.x / zoneW) - 2; (i - 1) * zoneW + origin.x < width; i++) {
      const index = wrap(j, rows) * cols + wrap(i, cols)
      const { kind, from, to } = sky[index]
      if (kind === 'none') continue
      const snow = kind === 'snow'
      const period = (snow ? 17 : 13) * (1 + 0.35 * chance(index, 1))
      const beat = now / period + chance(index, 2)
      const cycle = Math.floor(beat)
      const age = (beat - cycle) * period
      if (now - age < from || now - age > to) continue
      const id = index * 4093 + cycle
      // Un po' oltre la zona: il margine della pioggia sfuma invece di disegnare quadrati.
      const u = i - 0.25 + 1.5 * chance(id, 3)
      const v = j - 0.25 + 1.5 * chance(id, 4)
      visit({
        x: origin.x + u * zoneW,
        y: origin.y + v * zoneH,
        at: { x: (u * W) / cols, y: (v * H) / rows },
        age,
        pick: chance(id, 5),
        id,
        snow,
      })
    }
}

// Quasi tutte fra 0,5 e 1 mm; di rado un gocciolone da 1,6. Da lontano la scala si dimezza: tre passi sotto.
const dropSize = (pick: number, half: number) =>
  (pick < 0.3 ? 3 : pick < 0.58 ? 4 : pick < 0.8 ? 5 : pick < 0.92 ? 6 : pick < 0.98 ? 7 : 8) - (half - 1) * 3
const flakeSize = (pick: number) =>
  pick < 0.35 ? 0 : pick < 0.65 ? 1 : pick < 0.86 ? 2 : pick < 0.96 ? 3 : 4

// Temperatura sfumata fra i centri delle zone vicine.
function warmth(env: Environment, p: Point) {
  const gx = (p.x * env.cols) / W - 0.5
  const gy = (p.y * env.rows) / H - 0.5
  const i = Math.floor(gx)
  const j = Math.floor(gy)
  const at = (x: number, y: number) => env.zones[wrap(y, env.rows) * env.cols + wrap(x, env.cols)].temperature
  const u = gx - i
  const v = gy - j
  return (
    (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
  )
}

// Brina dove si gela: aghi e felci di ghiaccio ancorati al mondo, che compaiono uno alla volta con il freddo.
function drawFrost(
  draw: Draw,
  env: Environment,
  cam: Camera,
  map: Terrain,
  width: number,
  height: number,
  tint: number,
) {
  if (!env.zones.some((zone) => zone.temperature < 2)) return
  const { z, scale } = cam
  const { half, unit } = grid(z)
  const step = 100 * half
  const size = step * scale
  const origin = cam.screen({ x: 0, y: 0 })
  const p = { x: 0, y: 0 }
  // Mezza larghezza del disegno, in unità del mondo; da lontano restano gli aghi.
  const patch = (name: string, reach: number, id: number) => {
    const cold = -warmth(env, p) + (chance(id, 5) - 0.5) * 4
    if (cold <= 0) return true
    if (map.at(p.x, p.y) < 2 || !onTile(map, p, reach, reach)) return false
    draw(
      name +
        Math.floor(chance(id, 6) * 6) +
        Math.min(2, Math.floor((cold / 1.4) * (0.4 + 0.8 * chance(id, 7)))),
      origin.x + p.x * scale,
      origin.y + p.y * scale,
      unit,
      tint,
      Math.min(0.85, 0.35 + cold * 0.25) / half ** 0.6,
    )
    return true
  }
  for (let j = Math.floor(-origin.y / size) - 1; j * size + origin.y < height + size; j++)
    for (let i = Math.floor(-origin.x / size) - 1; i * size + origin.x < width + size; i++) {
      const id = wrap(j, H / step) * (W / step) + wrap(i, W / step)
      const cx = (i + chance(id, 1)) * step
      const cy = (j + chance(id, 2)) * step
      p.x = cx
      p.y = cy
      if (half === 1 && chance(id, 3) < 0.6) patch('fern', 60, id)
      for (let k = 0; k < 3 - half; k++) {
        p.x = cx + (chance(id, 20 + k) - 0.5) * step * 1.6
        p.y = cy + (chance(id, 30 + k) - 0.5) * step * 1.6
        patch('needle', 22 * half, id * 4 + k)
      }
    }
}

function onTile(map: Terrain, p: Point, rx: number, ry: number, only?: number) {
  // Controlla anche i bordi per non portare ghiaccio sulla spiaggia
  // o crepe sull'acqua lungo la riva.
  for (let i = 0; i < 4; i++) {
    const tile = map.at(p.x + (i & 1 ? rx : -rx), p.y + (i & 2 ? ry : -ry))
    if (only === undefined ? tile < 2 : tile !== only) return false
  }
  return true
}

function onWater(map: Terrain, env: Environment, p: Point) {
  const tile = map.at(p.x, p.y)
  return (tile < 1 || (tile === 1 && !zoneAt(env, p).ice)) && !onLeaf(map, p)
}

// Ciò che è già a terra o sull'acqua, sotto le creature: anelli, perle, terra bagnata, fiocchi posati.
function drawFallen(
  draw: Draw,
  env: Environment,
  cam: Camera,
  map: Terrain,
  width: number,
  height: number,
  tint: number,
) {
  const { half, unit } = grid(cam.z)
  const still = calm()
  // Dodici archi: quelli che toccano la riva si spengono, gli altri brillano dove prendono la luce.
  const ring = (at: Point, x: number, y: number, radius: number, alpha: number, id: number) => {
    const i = Math.max(0, Math.min(RINGS - 1, Math.round((radius / half - 4) / 4)))
    for (let n = 0; n < 12; n++) {
      const angle = (n + 0.5) * 0.5236
      const whole = 1 - (chance(id, 60 + n) * i) / RINGS
      const shine = alpha * whole * (0.45 + 0.55 * Math.abs(Math.cos(angle - 0.9)))
      if (shine < 0.04) continue
      const far = (4 + 4 * i) * half * 2.5
      if (
        ![-0.22, 0.22].every((turn) =>
          onWater(map, env, {
            x: at.x + Math.cos(angle + turn) * far,
            y: at.y + Math.sin(angle + turn) * far,
          }),
        )
      )
        continue
      const box = ringBox(i, n % 3)
      const quarter = Math.floor(n / 3)
      let cx = (box.x + box.w / 2) * unit
      let cy = (box.y + box.h / 2) * unit
      for (let q = 0; q < quarter; q++) [cx, cy] = [-cy, cx]
      draw(
        `ring${i}_${n % 3}`,
        Math.round(x) + cx,
        Math.round(y) + cy,
        unit,
        tint,
        shine,
        (quarter * Math.PI) / 2,
      )
    }
  }
  const bead = (x: number, y: number, radius: number, alpha: number) => {
    const r = Math.min(BEADS, Math.round(radius / half))
    if (r > 0) draw('bead' + r, x, y, unit, tint, alpha)
  }
  eachFall(env, cam, width, height, ({ x, y, at, age, pick, id, snow }) => {
    const wet = onWater(map, env, at)
    const t = age - (snow ? LAND : HIT)
    if (t < 0) return
    // Con meno movimento tutto affiora e svanisce sul posto, senza cadute.
    const gentle = still ? Math.min(1, t) : 1
    if (snow) {
      const size = flakeSize(pick)
      const r = FLAKES[size]
      // Sull'acqua dura un attimo, a terra qualche secondo.
      const melt = wet ? [0.9, 1.5, 2.1, 2.1] : [3.6, 5, 6.4, 8.6]
      if (wet && !still && t < 1.8) ring(at, x, y, r * (1 + 0.5 * t), 0.4 * (1 - t / 1.8), id)
      if (t < melt[2]) {
        const stage = t < melt[0] ? 0 : t < melt[1] ? 1 : 2
        const fade = wet ? Math.min(1, (melt[2] - t) / 1.2) : 1
        draw(`flake${half > 1 ? 'Far' : ''}${size}_${stage}`, x, y, unit, tint, 0.92 * gentle * fade)
      } else if (t < melt[3]) bead(x, y, r * 0.42 * Math.sqrt((melt[3] - t) / (melt[3] - melt[2])), 1)
      return
    }
    const r = DROPS[dropSize(pick, half)] * half
    if (wet) {
      // Un anello che si allarga fino a 3,5-5 mm e, per le gocce più grosse, uno più debole che lo segue.
      const wide = 60 + r * 1.3
      for (let k = 0; k < 3 - half; k++) {
        const u = (t - 0.22 - k * 0.5) / (still ? 5 : 3)
        if (u <= 0 || u >= 1) continue
        const end = wide * (k ? 0.62 : 1)
        if (still) ring(at, x, y, end * 0.6, 0.45 * Math.sin(u * Math.PI), id + k)
        else
          ring(
            at,
            x,
            y,
            r * 1.3 + (end - r * 1.3) * (1 - (1 - u) ** 1.7),
            (k ? 0.55 : 0.95) * (1 - u) ** 0.7,
            id + k,
          )
      }
      return
    }
    // A terra: alone bagnato, goccioline intorno e la perla che si assorbe.
    // Sulla riva la perla scivola subito in acqua.
    const life = onTile(map, at, r * 2.6, r * 2.6) || onLeaf(map, at) ? 6.5 : 0.9
    if (t > life) return
    const left = 1 - t / life
    const damp = DROPS.findIndex((d) => d * half >= r * 1.2)
    draw('dim' + DROPS[damp], x, y, unit, 0xffffff, 0.24 * Math.min(1, left * 3, t * 4))
    for (let k = 0; k < (pick < 0.35 ? 1 : 2) + (id & 1); k++) {
      const long = r * (1.7 + 1.3 * chance(id, 20 + k)) * (still ? 1 : Math.min(1, t / 0.4) ** 0.6)
      const angle = (k + 0.7 * chance(id, 30 + k)) * 2.1
      const small =
        r * (0.08 + 0.14 * chance(id, 40 + k)) * Math.min(1, 1.6 - t / (2 + 3 * chance(id, 50 + k)))
      const dx = Math.cos(angle) * long
      const dy = Math.sin(angle) * long
      if ((t > 0.3 || still) && !onWater(map, env, { x: at.x + dx * 2.5, y: at.y + dy * 2.5 }))
        bead(x + (dx / half) * unit, y + (dy / half) * unit, small, gentle)
    }
    // Il velo schiacciato si ritira e torna tondo.
    if (t > 0.36 || still) bead(x, y, r * (0.88 + 0.3 * Math.max(0, 0.7 - t)) * Math.sqrt(left), gentle)
  })
}

// Una trama ancorata al mondo. Le celle dividono entrambe le dimensioni
// della mappa, così il movimento continua anche oltre la cucitura.
export function drawEnvironment(
  draw: Draw,
  env: Environment,
  cam: Camera,
  map: Terrain,
  seconds: number,
  width: number,
  height: number,
  storms: readonly Storm[] = [],
  // Vero quando lo shader dell'acqua disegna già il ghiaccio.
  live = false,
) {
  observe(env, storms, seconds)
  ground = map
  const { z, scale } = cam
  const { half, unit } = grid(z)
  const origin = cam.screen({ x: 0, y: 0 })
  const tint = dusk(seconds)
  const point = { x: 0, y: 0 }
  const cells = (step: number, visit: (x: number, y: number, id: number) => void) => {
    const size = step * scale
    for (let j = Math.floor(-origin.y / size) - 1; j * size + origin.y < height + size; j++)
      for (let i = Math.floor(-origin.x / size) - 1; i * size + origin.x < width + size; i++) {
        const id = wrap(i, W / step) + wrap(j, H / step) * (W / step)
        point.x = (i + 0.2 + chance(id, 1) * 0.6) * step
        point.y = (j + 0.2 + chance(id, 2) * 0.6) * step
        visit(origin.x + point.x * scale, origin.y + point.y * scale, id)
      }
  }
  // Fango magro che asciuga: rete di crepe fini, più fitta dove la terra è più povera.
  cells(200, (x, y, id) => {
    const { fertility } = zoneAt(env, point)
    if (fertility >= 0.4 || chance(id, 3) < 0.3 + fertility || map.at(point.x, point.y) !== 2) return
    if (onTile(map, point, 45 * half, 40 * half, 2))
      draw('drySoil' + (id % 4), x, y, unit, tint, (half > 1 ? 0.6 : 1) * (1 - fertility))
  })
  // Ghiaccio del ripiego canvas: scaglie di mezzo millimetro fin sotto riva e, sopra, lastre di uno.
  if (!live && env.zones.some((zone) => zone.ice))
    for (const [name, step, reach] of [
      ['iceShard', 25, 9],
      ['floe', 80, 32],
    ] as const)
      cells(step * half, (x, y, id) => {
        if (map.at(point.x, point.y) !== 1 || !zoneAt(env, point).ice) return
        if (onTile(map, point, reach * half, reach * half, 1)) draw(name + (id % 4), x, y, unit, tint, 0.93)
      })
  drawFrost(draw, env, cam, map, width, height, tint)
  drawFallen(draw, env, cam, map, width, height, tint)
  for (const plant of env.plants) {
    if (z < 1 && plant.stage !== 'bush') continue
    const { x, y } = cam.screen(plant)
    const margin = 12 * z
    if (x < -margin || x > width + margin || y < -margin || y > height + margin) continue
    const offset = plant.stage === 'seed' ? 1 : plant.stage === 'sprout' ? 3 : 5
    draw('plant_' + plant.stage, x, y - offset * z, z)
  }
}

// Tutto ciò che sta sopra le creature: l'ombra delle nubi e ciò che sta cadendo.
export function drawSky(
  draw: Draw,
  env: Environment,
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
  storms: readonly Storm[] = [],
) {
  if (!calm()) drawFalling(draw, env, cam, seconds, width, height)
  // Per ultima: vela allo stesso modo ciò che cade e ciò che è già a terra.
  drawGloom(draw, storms, cam, seconds, width, height)
}

function drawFalling(
  draw: Draw,
  env: Environment,
  cam: Camera,
  seconds: number,
  width: number,
  height: number,
) {
  const { half, unit } = grid(cam.z)
  const tint = dusk(seconds)
  // Un texel vero, in pixel dello schermo.
  const texel = unit / half
  eachFall(env, cam, width, height, ({ x, y, at, age, pick, snow }) => {
    if (snow) {
      const left = 1 - age / LAND
      if (left <= 0) return
      const key = `flake${half > 1 ? 'Far' : ''}${flakeSize(pick)}_0`
      const shown = Math.min(1, age * 1.2)
      // Ondeggia sempre meno mentre l'ombra gli si avvicina da sud-est.
      const sx = x + Math.sin(age * 1.3 + pick * 40) * 12 * Math.min(1, left * 2) * texel
      draw(
        key,
        x + left * 30 * texel,
        y + (6 + left * 34) * texel,
        unit,
        0x0a1830,
        0.24 * shown * (1 - 0.6 * left),
      )
      draw(key, sx - left * 24 * texel, y - left * 80 * texel, unit, tint, 0.92 * shown)
      return
    }
    const size = dropSize(pick, half)
    const r = DROPS[size]
    const t = age - HIT
    if (t < 0) {
      const near = age / HIT
      const dim = DROPS[Math.min(DROPS.length - 1, size + Math.round((1 - near) * 2.4))]
      draw(
        'dim' + dim,
        x + (1 - near) * 16 * texel,
        y + (1 - near) * 20 * texel,
        unit,
        0xffffff,
        0.06 + 0.26 * near,
      )
      // Arriva in quattro decimi di secondo; in alto è più vicina all'occhio, quindi più grande.
      const left = -t / 0.42
      if (left < 1)
        draw(
          'drop' + DROPS[size + (left > 0.45 ? 1 : 0)],
          x - left * 14 * texel,
          y - left * 100 * texel,
          unit,
          tint,
          Math.min(1, (1 - left) * 3 + 0.2),
        )
      return
    }
    const wet = !!ground && onWater(ground, env, at)
    const frame = t < 0.1 ? 0 : t < 0.24 ? 1 : 2
    if (t < 0.42)
      draw((wet ? 'crown' : 'splat') + r + '_' + frame, x, y, unit, tint, frame < 2 ? 1 : (0.46 - t) * 4.5)
    // Dal cratere delle gocce grosse rimbalza una perla.
    else if (wet && size > 4 && t < 0.85)
      draw(
        'drop' + DROPS[size - 5],
        x,
        y - Math.sin(((t - 0.42) / 0.43) * Math.PI) * r * 1.1 * unit,
        unit,
        tint,
      )
  })
}
