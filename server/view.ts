import { W, H, delta, type Point } from '../src/engine/terrain.ts'
import { ZONE_COLS, ZONE_ROWS } from '../src/engine/climate.ts'
import type { Simulation } from '../src/engine/simulation.ts'

/** Rettangolo visto dalla telecamera di un giocatore, in unità del mondo. */
export type Rect = { x: number; y: number; w: number; h: number }

// Vero se il punto cade nel rettangolo allargato del margine, anche oltre la cucitura del toro.
export function inside(p: Point, r: Rect, margin = 0) {
  const cx = r.x + r.w / 2,
    cy = r.y + r.h / 2
  return Math.abs(delta(p.x - cx, W)) <= r.w / 2 + margin && Math.abs(delta(p.y - cy, H)) <= r.h / 2 + margin
}

/** Solo ciò che la telecamera vede (più un margine per non far comparire le cose di colpo). */
export function frame(sim: Simulation, r: Rect, margin = 200) {
  const near = (p: Point) => inside(p, r, margin)
  return {
    tick: sim.tick,
    creatures: sim.creatures.filter(near),
    food: sim.food.filter(near),
    remains: sim.remains.filter(near),
    eggs: sim.eggs.filter(near),
    signals: sim.signals.filter(near),
    births: sim.births,
    deaths: sim.deaths,
    bites: sim.bites,
    hatches: sim.hatches,
    population: sim.creatures.length,
  }
}

/** Visione d'insieme per la minimappa: quante creature per zona e di che colore è la più comune. */
export function overview(sim: Simulation) {
  const counts = new Uint16Array(ZONE_COLS * ZONE_ROWS)
  const colors = new Uint32Array(ZONE_COLS * ZONE_ROWS)
  for (const c of sim.creatures) {
    const i = sim.weather.index(c.x, c.y)
    counts[i]++
    colors[i] = c.color
  }
  const species = new Set(sim.creatures.map((c) => c.species)).size
  return { tick: sim.tick, cols: ZONE_COLS, rows: ZONE_ROWS, counts: [...counts], colors: [...colors], species }
}
