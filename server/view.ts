import { W, H, delta, wrap, type Point } from '../src/engine/terrain.ts'
import type { Creature, Simulation } from '../src/engine/simulation.ts'
import { MAX_VIEW } from '../src/protocol.ts'
import { pack, plant, type Packed, type PlantView } from '../src/wire.ts'
import { settle } from '../src/delta.ts'

/** Rettangolo visto dalla telecamera di un giocatore, in unità del mondo. */
export type Rect = { x: number; y: number; w: number; h: number }

// Vero se il punto cade nel rettangolo allargato del margine, anche oltre la cucitura del toro.
export function inside(p: Point, r: Rect, margin = 0) {
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2
  return Math.abs(delta(p.x - cx, W)) <= r.w / 2 + margin && Math.abs(delta(p.y - cy, H)) <= r.h / 2 + margin
}

/** La vista chiesta dal browser, resa sicura: numeri finiti e positivi, angolo riportato dentro il mondo
 * e lato non più grande di MAX_VIEW (tenendo fermo il centro). Senza limite, una vista enorme renderebbe
 * tutto «visibile»: retino e lente ovunque e il mondo intero da codificare a ogni fotogramma.
 * Restituisce undefined se la vista non è valida. */
export function clampView(v: unknown): Rect | undefined {
  if (!v || typeof v !== 'object') return
  const { x, y, w, h } = v as Record<string, unknown>
  if (![x, y, w, h].every((n) => typeof n === 'number' && Number.isFinite(n))) return
  const r = { x, y, w, h } as Rect
  if (r.w <= 0 || r.h <= 0) return
  const cw = Math.min(r.w, MAX_VIEW.w),
    ch = Math.min(r.h, MAX_VIEW.h)
  return {
    x: wrap(r.x + (r.w - cw) / 2, W),
    y: wrap(r.y + (r.h - ch) / 2, H),
    w: cw,
    h: ch,
  }
}

// Una creatura si prepara una volta sola per tick, anche se la guardano più giocatori: solo step() la modifica.
const packed = new WeakMap<Creature, { tick: number; data: Packed }>()
function prepared(c: Creature, tick: number) {
  const known = packed.get(c)
  if (known?.tick === tick) return known.data
  const data = settle(pack(c))
  packed.set(c, { tick, data })
  return data
}

// Una pianta sta ferma: si legge di nuovo solo se cambia uno dei campi da mandare, da confrontare tutti qui
// (stirpe e parte brucata comprese, già arrotondata come la manda `plant`, altrimenti si vedrebbe vecchia).
type Alga = Simulation['food'][number]
const bushes = new WeakMap<Alga, PlantView>()
function bush(f: Alga) {
  const view = plant(f)
  const known = bushes.get(f)
  if (
    known &&
    known.x === view.x &&
    known.y === view.y &&
    known.born === view.born &&
    known.lineage === view.lineage &&
    known.grazed === view.grazed
  )
    return known
  const data = settle(view)
  bushes.set(f, data)
  return data
}

/** Solo ciò che la telecamera vede (più un margine per non far comparire le cose di colpo).
 * La creatura o l'uovo che il giocatore sta seguendo c'è sempre, anche fuori dalla vista. */
export function frame(sim: Simulation, r: Rect, margin = 200, focus = 0) {
  const near = (p: Point) => inside(p, r, margin)
  const chosen = (p: Point & { id: number }) => p.id === focus || near(p)
  return {
    // Corpo a riposo una volta sola, poi solo gli scostamenti delle cellule: vedi `src/wire.ts`.
    creatures: sim.creatures.filter(chosen).map((c) => prepared(c, sim.tick)),
    food: sim.food.filter(near).map(bush),
    // L'energia dei resti si ricava dall'età: non serve ritrasmetterla.
    // `rot` dice al browser a che ritmo si consumano.
    remains: sim.remains.filter(near).map(({ x, y, initial, born, rot }) => ({ x, y, initial, born, rot })),
    droppings: sim.droppings.filter(near).map(({ energy: _, ...d }) => d),
    eggs: sim.eggs.filter(chosen),
    signals: sim.signals.filter(near),
  }
}

/** Sensi e memoria della creatura scelta. JSON scriverebbe i vettori del cervello come oggetti. */
export function activity(sim: Simulation, id: number) {
  const plain = (_: string, value: unknown) =>
    ArrayBuffer.isView(value) ? Array.from(value as Float32Array, (n) => Math.round(n * 1000) / 1000) : value
  const data = sim.activity(id)
  return data && JSON.parse(JSON.stringify(data, plain))
}

/** Contatori del mondo intero, per la barra in alto e il diario. */
export function totals(sim: Simulation) {
  const { births, deaths, bites, hatches, eggsEaten, hybrids, speciations } = sim
  return { births, deaths, bites, hatches, eggsEaten, hybrids, speciations }
}

/** Visione d'insieme per la minimappa: posizione e colore di ogni creatura, in un elenco piatto x, y, colore. */
export function overview(sim: Simulation) {
  const dots: number[] = []
  for (const c of sim.creatures) dots.push(Math.round(c.x), Math.round(c.y), c.color)
  return { dots, eggs: sim.eggs.length }
}
