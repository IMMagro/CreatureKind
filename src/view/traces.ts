import { BODY_SCALE, cartesian, type Cell } from '../engine/body.ts'
import { HZ, UNITS_PER_MM, ecology, light } from '../engine/config.ts'
import type { Creature, Egg, Remains } from '../engine/simulation.ts'
import { H, TILE, W, delta, wrap, type Point, type Terrain } from '../engine/terrain.ts'
import type { Snapshot } from '../protocol.ts'
import type { Adaptations } from './adaptations.ts'
import { outward } from './anatomy.ts'
import { silhouette, type Draw } from './cells.ts'
import { blend } from './gel.ts'
import { multiply } from './condition.ts'
import { calm } from './motion.ts'
import { drawTorn } from './eggs.ts'
import { bodyLength } from './ruler.ts'
import { Shelf, corpsePixels, decay, noise, type Corpse } from './traces-art.ts'
import { zoneAt, type Environment } from './weather.ts'

type Camera = { screen(p: Point): Point; z: number; scale: number }
type Kind = 'wake' | 'bubble' | 'dust' | 'grass' | 'drop' | 'ring' | 'shell' | 'soul'
type Mark = {
  kind: Kind
  x: number
  y: number
  // Velocità in unità al secondo e durata in secondi.
  vx: number
  vy: number
  born: number
  life: number
  alpha: number
  color: number
  // Direzione del trattino, verso dell'erba o variante del disegno.
  way: number
}

// Quante tracce vivono insieme al massimo: le nuove prendono il posto delle più vecchie.
export const cap = 900
// Tracce lasciate al massimo da una creatura in un fotogramma, a qualunque velocità del mondo.
export const burst = 3
const step = { water: 10, sand: 15, grass: 12 }

// Il ghiaccio copre solo l'acqua bassa delle zone gelate: lì ombra e passi sono quelli della terraferma.
let climate: Environment | undefined
/** Vero dove un corpo sta sull'acqua libera. */
export const wet = (p: Point, tile: number) =>
  tile === 0 || (tile === 1 && !(climate && zoneAt(climate, p)?.ice))

const octant = (angle: number) => ((Math.round(angle / (Math.PI / 4)) % 4) + 4) % 4
// Di notte le tracce chiare non devono brillare.
const glow = (tick: number) => 0.45 + 0.55 * light(tick)

type Memory = Corpse & { whole: number; born: number; lasts: number; reach: number }
const place = (r: Remains) => r.x + ',' + r.y + ',' + r.born
/** Corpo generico, per chi non si è visto morire. L'energia di un resto dice poco della taglia: nelle prove i corpi
 * hanno 3 o 4 cellule a qualunque energia e crescono appena con lei. */
export function guess(initial: number, seed: number): Cell[] {
  const count = Math.round(Math.max(1, Math.min(initial, 3 + initial / 30, ecology.maxCells)))
  return Array.from({ length: count }, (_, i) => {
    const a = i * 2.4 + 0.5 * noise(seed + i, 4),
      reach = 0.95 * Math.sqrt(i)
    return { type: 'core', x: 1.2 * reach * Math.cos(a), y: 0.85 * reach * Math.sin(a), radius: 0.5 }
  })
}
/** I corpi delle carcasse: lo snapshot dice dove sono e quanto resta, non di chi erano. */
export class Corpses {
  static readonly cap = 512
  known = new Map<string, Memory>()
  private nest: readonly Egg[] = []
  private last = -1

  private remember(r: Remains, body: Omit<Corpse, 'seed'>) {
    let far = 0
    for (const c of cartesian(body.cells)) far = Math.max(far, Math.hypot(c.x, c.y))
    const memory = {
      ...body,
      seed: hash(r) % 997,
      whole: r.initial,
      born: r.born,
      lasts: (ecology.decaySeconds * HZ) / (r.rot ?? 1),
      reach: (far + 1) * BODY_SCALE * body.growth + 20,
    }
    this.known.set(place(r), memory)
    if (this.known.size > Corpses.cap) this.known.delete(this.known.keys().next().value!)
    return memory
  }
  /** Riconosce chi è appena morto e lo restituisce. */
  accept(s: Snapshot, prev: ReadonlyMap<number, Creature>) {
    if (s.tick < this.last) this.known.clear()
    const since = this.last
    this.last = s.tick
    const nest = this.nest
    this.nest = s.eggs ?? []
    for (const [key, m] of this.known) if (s.tick - m.born > m.lasts) this.known.delete(key)
    const fresh = since < 0 ? [] : s.remains.filter((r) => r.born > since && !this.known.has(place(r)))
    if (!fresh.length) return []
    const alive = new Set(s.creatures.map((c) => c.id))
    const dead = new Set([...prev.values()].filter((c) => !alive.has(c.id)))
    const found: { r: Remains; body: Corpse }[] = []
    for (const r of fresh) {
      let best: Creature | undefined,
        near = 60
      for (const c of dead) {
        if (r.color !== undefined && r.color !== c.color) continue
        const d = Math.hypot(delta(r.x - c.x, W), delta(r.y - c.y, H))
        if (d < near) {
          near = d
          best = c
        }
      }
      if (best) {
        dead.delete(best)
        const { growth, angle, color } = best
        // Le cellule vive possono cambiare sul posto: la posa va copiata.
        found.push({
          r,
          body: this.remember(r, { cells: best.cells.map((c) => ({ ...c })), growth, angle, color }),
        })
        continue
      }
      // Un uovo mangiato a metà lascia un embrione, non un corpo adulto.
      const egg = nest.find((e) => e.x === r.x && e.y === r.y)
      if (egg) this.remember(r, { cells: guess(4, egg.id), growth: 0.6, angle: 0, color: egg.color })
    }
    return found
  }
  of(r: Remains) {
    const seed = hash(r) % 997
    return (
      this.known.get(place(r)) ??
      this.remember(r, { cells: guess(r.initial, seed), growth: 1, angle: seed, color: r.color ?? 0xc98d7a })
    )
  }
}

/** Scie, polvere ed eventi brevi lasciati da chi si muove, morde, nasce o muore. */
export class Traces {
  marks: Mark[] = []
  corpses = new Corpses()
  private next = 0
  private last = -1
  private before = 0
  private arrival = 0
  private walked = new Map<number, number>()
  private view?: { x: number; y: number; w: number; h: number }
  private seed = 1

  private random() {
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff
    return this.seed / 0x7fffffff
  }
  private add(
    kind: Kind,
    p: Point,
    vx: number,
    vy: number,
    life: number,
    alpha: number,
    color = 0xffffff,
    way = 0,
  ) {
    const mark = { kind, x: p.x, y: p.y, vx, vy, born: this.last, life, alpha, color, way }
    this.marks[this.next] = mark
    this.next = (this.next + 1) % cap
  }
  private seen(p: Point) {
    const v = this.view!
    return Math.abs(delta(p.x - v.x, W)) < v.w && Math.abs(delta(p.y - v.y, H)) < v.h
  }

  accept(s: Snapshot, prev: ReadonlyMap<number, Creature>, map: Terrain) {
    if (s.climateZones) climate = { ...s.climateZones, plants: [] }
    const dead = this.corpses.accept(s, prev)
    // Un mondo diverso, o ripreso da prima, non eredita le tracce.
    if (s.tick < this.last) this.clear()
    const since = this.last
    if (s.tick !== since) this.before = since < 0 ? s.tick : since
    this.last = s.tick
    this.arrival = performance.now()
    if (!this.view || since < 0 || s.tick === since) return
    const seconds = (s.tick - since) / HZ
    const quiet = calm()
    const walked = new Map<number, number>()
    for (const c of s.creatures) {
      if (!this.seen(c)) continue
      const old = prev.get(c.id)
      if (!old) {
        if (c.age < 1 && c.parent) this.arrive(c, quiet, wet(c, map.at(c.x, c.y)))
        continue
      }
      if (quiet) continue
      if (c.biting && !old.biting) this.bite(c)
      const dx = delta(c.x - old.x, W),
        dy = delta(c.y - old.y, H)
      const distance = Math.hypot(dx, dy),
        speed = distance / seconds
      // Uno spostamento impossibile è un salto (rilascio, ricarica), non un percorso.
      if (speed > 150) continue
      const total = (this.walked.get(c.id) ?? this.random() * step.water) + distance
      walked.set(c.id, this.walk(c, old, dx, dy, total, speed, map))
    }
    this.walked = walked
    if (!quiet) this.farewells(dead)
  }

  // Emette ogni tanti passi e restituisce la distanza che avanza.
  private walk(c: Creature, old: Point, dx: number, dy: number, total: number, speed: number, map: Terrain) {
    const tile = map.at(c.x, c.y)
    const water = wet(c, tile)
    const stride = water ? step.water : tile === 3 ? step.grass : step.sand
    const force =
      Math.min(1, Math.max(0, (speed - 3) / 20)) * (1 - Math.min(1, (c as Adaptations).camouflage ?? 0))
    const count = Math.min(burst, Math.floor(total / stride))
    // Sul ghiaccio non si alza nulla.
    if (count && force > 0.05 && (water || tile > 1)) {
      const angle = Math.atan2(dy, dx),
        cos = Math.cos(angle),
        sin = Math.sin(angle)
      let rear = 0,
        side = 0
      const size = 6 * TILE * c.growth
      for (const p of cartesian(c.cells)) {
        rear = Math.max(rear, -(p.x * Math.cos(c.angle - angle) - p.y * Math.sin(c.angle - angle)))
        side = Math.max(side, Math.abs(p.x * Math.sin(c.angle - angle) + p.y * Math.cos(c.angle - angle)))
      }
      rear = rear * size + 0.4 * size
      side = side * size + 0.75 * size
      for (let i = 0; i < count; i++) {
        const back = i / count
        const at = (along: number, across: number) => ({
          x: wrap(old.x + dx * (1 - back) - along * cos - across * sin, W),
          y: wrap(old.y + dy * (1 - back) - along * sin + across * cos, H),
        })
        if (water) {
          for (const arm of [-1, 1])
            this.add(
              'wake',
              at(rear, arm * side * 0.8),
              -sin * arm * (3 + 5 * force),
              cos * arm * (3 + 5 * force),
              1.5 + force,
              0.35 + 0.4 * force,
              0xffffff,
              octant(angle - arm * 0.45),
            )
          if (this.random() < 0.55 * force)
            this.add(
              'bubble',
              at(rear, (this.random() - 0.5) * side),
              -cos * 2,
              -sin * 2,
              1.3,
              0.75,
              0xffffff,
              this.random() < 0.3 ? 0 : 1,
            )
        } else if (tile === 3) {
          // I fili si piegano nel verso della marcia e si rialzano dietro il corpo.
          this.add(
            'grass',
            at(rear * 0.4, (this.random() - 0.5) * 1.5 * side),
            0,
            0,
            3 + this.random(),
            0.85,
            0xffffff,
            cos >= 0 ? 0 : 1,
          )
        } else if (force > 0.25)
          this.add(
            'dust',
            at(rear, (this.random() - 0.5) * side),
            -cos * 4,
            -sin * 4 - 3,
            0.8 + 0.5 * force,
            0.6 + 0.35 * force,
          )
      }
    }
    return total % stride
  }

  // Schizzo breve davanti a ogni bocca di chi affonda il morso.
  private bite(c: Creature) {
    const cells = cartesian(c.cells)
    const size = TILE * c.growth
    const cos = Math.cos(c.angle),
      sin = Math.sin(c.angle)
    cells.forEach((cell, i) => {
      if (cell.type !== 'mouth') return
      const face = c.angle + (outward(cells, i) ?? 0)
      const u = 6 * cell.x * size,
        v = 6 * cell.y * size
      const p = {
        x: wrap(c.x + u * cos - v * sin + Math.cos(face) * 8 * size, W),
        y: wrap(c.y + v * cos + u * sin + Math.sin(face) * 8 * size, H),
      }
      for (let k = 0; k < 7; k++) {
        const a = face + (k - 3) * 0.36
        const v0 = 38 + 26 * this.random()
        this.add(
          'drop',
          p,
          Math.cos(a) * v0,
          Math.sin(a) * v0 - 14,
          0.32 + 0.16 * this.random(),
          1,
          0xffffff,
          k % 2,
        )
      }
    })
  }

  // Una schiusa (due genitori) lascia il guscio strappato, una nascita per divisione un anello del colore vero che
  // si allarga dal bordo del corpo.
  private arrive(c: Creature, quiet: boolean, water: boolean) {
    if (c.father) return this.add('shell', c, 0, 0, 2.2, 1, c.color, +water)
    if (quiet) return
    const reach = (bodyLength(c.cells, c.growth) * UNITS_PER_MM) / 2
    for (let i = 0; i < 18; i++) {
      const cos = Math.cos((i * Math.PI) / 9),
        sin = Math.sin((i * Math.PI) / 9)
      const p = { x: wrap(c.x + cos * reach, W), y: wrap(c.y + sin * reach, H) }
      this.add('ring', p, cos * 30, sin * 30, 1.1, 0.95, i % 2 ? blend(c.color, 0xffffff, 0.55) : c.color)
    }
  }

  // Dal corpo di chi muore salgono pochi granelli del suo colore, uno o due per cellula, e svaniscono.
  private farewells(dead: ReturnType<Corpses['accept']>) {
    for (const { r, body } of dead) {
      if (!this.seen(r)) continue
      const color = blend(body.color, 0xc9d3dc, 0.35)
      const cells = cartesian(body.cells)
      const cos = Math.cos(body.angle) * BODY_SCALE * body.growth,
        sin = Math.sin(body.angle) * BODY_SCALE * body.growth
      const count = Math.max(6, Math.min(12, cells.length))
      for (let i = 0; i < count; i++) {
        const c = cells[i % cells.length]
        const p = {
          x: wrap(r.x + c.x * cos - c.y * sin + 16 * (this.random() - 0.5), W),
          y: wrap(r.y + c.y * cos + c.x * sin + 16 * (this.random() - 0.5), H),
        }
        this.add('soul', p, 0, -7 - 5 * this.random(), 1.5 + 0.6 * this.random(), 0.75, color)
      }
    }
  }
  private clear() {
    this.marks.length = this.next = 0
    this.walked.clear()
    this.last = -1
  }

  draw(draw: Draw, cam: Camera, tick: number, w: number, h: number, sky = 0xffffff) {
    const { z } = cam
    if (z < 2) {
      // Da lontano non si emette nulla e le tracce rimaste non ricompaiono.
      this.view = undefined
      if (this.marks.length) this.marks.length = this.next = 0
      return
    }
    // Il centro dello schermo si ricava dalla proiezione di un punto noto.
    const origin = cam.screen({ x: 0, y: 0 })
    this.view = {
      x: wrap((w / 2 - origin.x) / cam.scale, W),
      y: wrap((h / 2 - origin.y) / cam.scale, H),
      w: w / 2 / cam.scale + 80,
      h: h / 2 / cam.scale + 80,
    }
    // Stesso ritardo di un fotogramma con cui la scena muove i corpi; in pausa il tempo si ferma.
    const t = Math.min(1, Math.max(0, ((performance.now() - this.arrival) * HZ) / 1000))
    const now = this.before + t * (tick - this.before)
    const shine = glow(tick)
    for (const m of this.marks) {
      const age = Math.max(0, (now - m.born) / HZ),
        u = age / m.life
      if (u >= 1) continue
      // Le tracce stanno sulla griglia dei pixel del terreno.
      const slow = m.kind === 'ring' ? m.life * 0.5 * (1 - (1 - u) ** 2) : age
      let px = m.x + m.vx * slow,
        py = m.y + m.vy * slow
      if (m.kind === 'drop') py += 90 * age * age
      px = Math.round(px / TILE) * TILE
      py = Math.round(py / TILE) * TILE
      const { x, y } = cam.screen({ x: px, y: py })
      const margin = (m.kind === 'shell' ? 18 : 8) * z
      if (x < -margin || y < -margin || x > w + margin || y > h + margin) continue
      const fade = m.alpha * Math.min(1, 2 * (1 - u))
      const third = Math.min(2, Math.floor(u * 3))
      if (m.kind === 'wake') draw('dash' + m.way + third, x, y, z, 0xffffff, m.alpha * (1 - u) * shine)
      else if (m.kind === 'bubble') draw('bubble' + (u > 0.7 ? 1 : m.way), x, y, z, 0xffffff, fade * shine)
      else if (m.kind === 'dust') draw('dust' + third, x, y, z, 0xffffff, m.alpha * (1 - u) * shine)
      else if (m.kind === 'grass')
        draw(
          (m.way ? 'grassL' : 'grassR') + (u < 0.45 ? 0 : u < 0.75 ? 1 : 2),
          x,
          y,
          z,
          0xffffff,
          fade * shine,
        )
      else if (m.kind === 'drop') draw('drop' + m.way, x, y, u < 0.6 ? z : z / 2, 0xffffff, fade)
      else if (m.kind === 'shell') drawTorn(draw, m.color, x, y, z, u, m.born, false, sky, !!m.way)
      else draw('pixel', x, y, m.kind === 'ring' && u < 0.5 ? 2 * z : z, multiply(m.color, sky), fade)
    }
  }
}

const laps = 20
/** Ombra della sagoma vera; in acqua anche la linea chiara spezzata dove il corpo rompe la superficie. */
export function drawShadow(
  draw: Draw,
  c: Creature,
  x: number,
  y: number,
  z: number,
  seconds: number,
  tile: number,
  canvas: boolean,
) {
  // Chi è mimetizzato non va svelato dalla propria ombra: svanisce prima del corpo.
  const shown = 1 - Math.min(1, Math.max(0, (c as Adaptations).camouflage ?? 0))
  if (shown <= 0.02) return
  const water = wet(c, tile)
  const day = glow(seconds * HZ)
  const right = Math.round((water ? 1.5 : 0.6) * z),
    down = Math.round((water ? 4 : 1.6) * z)
  const alpha = (water ? 0.3 : 0.46) * shown * (0.4 + 0.6 * day)
  const body = silhouette(c, x, y, z, seconds)
  if (canvas) {
    // Lo sprite è già scuro: una macchia per cellula, senza tinte.
    for (const p of body.parts) draw('far', p.x + right, p.y + down, 4.7 * body.unit, 0xffffff, alpha)
  } else {
    const tint = water ? 0x08254a : 0x0a1420
    const at = [Math.round(body.x) + right, Math.round(body.y) + down]
    draw('gel', at[0], at[1], body.unit, tint, alpha, c.angle, body.canvas)
  }
  if (!water) return
  // Profilo visto dal centro: per ogni raggio il bordo della cellula più esterna.
  let mx = 0,
    my = 0
  for (const p of body.parts) {
    mx += p.x / body.parts.length
    my += p.y / body.parts.length
  }
  const reach = 5.4 * 2.5 * body.unit + 1.2 * z
  const drift = calm() ? 0 : seconds * 0.55
  const rim = Array.from({ length: laps }, (_, i) => {
    const a = (i * 2 * Math.PI) / laps,
      cos = Math.cos(a),
      sin = Math.sin(a)
    let far = 0
    for (const p of body.parts) {
      const u = (p.x - mx) * cos + (p.y - my) * sin,
        v = (p.y - my) * cos - (p.x - mx) * sin
      if (Math.abs(v) < reach) far = Math.max(far, u + Math.sqrt(reach * reach - v * v))
    }
    return { x: mx + far * cos, y: my + far * sin }
  })
  rim.forEach((p, i) => {
    // Due onde lente e sfasate aprono e chiudono i varchi.
    const swell =
      Math.sin((i * 6 * Math.PI) / laps - drift * 2 + c.id) +
      0.5 * Math.sin((i * 4 * Math.PI) / laps + drift * 1.3)
    if (swell < 0.1) return
    const a = rim[(i + laps - 1) % laps],
      b = rim[(i + 1) % laps]
    const way = octant(Math.atan2(b.y - a.y, b.x - a.x))
    const size = swell > 0.9 ? 0 : swell > 0.45 ? 1 : 2
    draw('dash' + way + size, p.x, p.y, z, 0xffffff, Math.min(0.7, 0.3 + 0.3 * swell) * shown * day)
  })
}

const hash = (p: Point) => (Math.imul(Math.floor(p.x), 73856093) ^ Math.imul(Math.floor(p.y), 19349663)) >>> 0

export function drawDroppings(
  draw: Draw,
  droppings: NonNullable<Snapshot['droppings']>,
  cam: Camera,
  w: number,
  h: number,
  sky = 0xffffff,
) {
  const { z } = cam
  // Da lontano sarebbero solo rumore.
  if (z < 2) return
  for (const d of droppings) {
    const { x, y } = cam.screen(d)
    if (x < -5 * z || y < -5 * z || x > w + 5 * z || y > h + 5 * z) continue
    const left = d.initial > 0 ? d.energy / d.initial : 0
    if (left <= 0) continue
    const size = d.initial < 8 ? 0 : d.initial < 20 ? 1 : 2
    const alpha = 0.9 * Math.min(1, 3 * left)
    draw((d.plant >= 0.5 ? 'dungPlant' : 'dungMeat') + size + (left < 0.5 ? 1 : 0), x, y, z, sky, alpha)
    if (d.seeds > 0) draw('seeds' + size + (d.seeds > 1 ? 1 : 0), x, y, z, sky, alpha)
  }
}

const shelf = new Shelf(96)
/** Carcasse: la membrana sgonfia del corpo morto, nella sua posa e nella sua misura, che si disfa a poco a poco. */
export function drawRemains(
  draw: Draw,
  remains: Snapshot['remains'],
  cam: Camera,
  w: number,
  h: number,
  sky = 0xffffff,
  corpses = new Corpses(),
  water: (p: Point) => boolean = () => false,
) {
  const { z } = cam
  for (const r of remains) {
    const { x, y } = cam.screen(r)
    // Il corpo più lungo sta in 180 unità.
    if (x < -72 * z || y < -72 * z || x > w + 72 * z || y > h + 72 * z) continue
    if (!r.initial || !r.energy) continue
    const body = corpses.of(r)
    const margin = body.reach * cam.scale
    if (x < -margin || y < -margin || x > w + margin || y > h + margin) continue
    // `initial` cala a ogni boccone: la materia rimasta si misura su quella di partenza.
    const fade = Math.min(1, r.energy / body.whole)
    if (z < 1.6) {
      const size = body.cells.length < 4 ? 0 : body.cells.length < 8 ? 1 : 2
      const way = ((Math.round(body.angle / (Math.PI / 4)) % 4) + 4) % 4
      const color = multiply(blend(body.color, 0x3a3338, 0.5), sky)
      draw(`mote${size}${way}`, x, y, z < 0.8 ? 1 : 2, color, 0.3 + 0.55 * fade)
      continue
    }
    const phase = (1 - fade) * decay
    const stage = Math.min(decay - 1, Math.floor(phase))
    const shallow = water(r)
    const show = (stage: number, alpha: number) => {
      const art = shelf.get([place(r), stage, +shallow, body.color].join(), () =>
        corpsePixels(body, stage, shallow),
      )
      draw('gel', x, y, z / 2.5, sky, alpha, 0, art)
    }
    // Ogni stadio svanisce sopra il successivo, e l'ultimo svanisce del tutto prima di sparire.
    const melt = stage < decay - 1 ? Math.max(0, (phase - stage - 0.65) / 0.35) : 0
    const last = Math.min(1, (6 * r.energy) / r.initial)
    if (melt) show(stage + 1, last)
    show(stage, (1 - melt) * last)
  }
}
