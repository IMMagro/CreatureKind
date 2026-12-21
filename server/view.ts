import { W, H, delta, type Point } from '../src/engine/terrain.ts'
import type { Simulation } from '../src/engine/simulation.ts'

/** Rettangolo visto dalla telecamera di un giocatore, in unità del mondo. */
export type Rect = { x: number; y: number; w: number; h: number }

// Vero se il punto cade nel rettangolo allargato del margine, anche oltre la cucitura del toro.
export function inside(p: Point, r: Rect, margin = 0) {
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2
  return Math.abs(delta(p.x - cx, W)) <= r.w / 2 + margin && Math.abs(delta(p.y - cy, H)) <= r.h / 2 + margin
}

/** Solo ciò che la telecamera vede (più un margine per non far comparire le cose di colpo).
 * La creatura o l'uovo che il giocatore sta seguendo c'è sempre, anche fuori dalla vista. */
export function frame(sim: Simulation, r: Rect, margin = 200, focus = 0) {
  const near = (p: Point) => inside(p, r, margin)
  const chosen = (p: Point & { id: number }) => p.id === focus || near(p)
  return {
    creatures: sim.creatures.filter(chosen),
    food: sim.food.filter(near).map(({ x, y, born }) => ({ x, y, born })),
    // L'energia dei resti si ricava dall'età: non serve ritrasmetterla.
    remains: sim.remains.filter(near).map(({ x, y, initial, born }) => ({ x, y, initial, born })),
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
