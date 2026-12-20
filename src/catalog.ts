import type { Creature } from './engine/simulation.ts'
import type { Cell } from './engine/body.ts'
import { HZ } from './engine/config.ts'

export type Entry = {
  name: string
  origin: string
  cells: Cell[]
  color: number
  first: number
  extinct?: number
  discoverer?: string
  discovered?: number
  population: number
  peak: number
  history: [number, number][]
  interval: number
}

export type Catalog = {
  species: Map<string, Entry>
  tick: number
}

export function createCatalog(): Catalog {
  return { species: new Map(), tick: 0 }
}

// Campioni distanziati nel tempo per mantenere anche l'inizio della storia.
// Il valore corrente è conservato separatamente, il picco non viene decimato.
function record(entry: Entry, tick: number) {
  const last = entry.history.at(-1)
  if (last?.[0] === tick) {
    last[1] = entry.population
    return
  }
  if (last && entry.population && tick - last[0] < entry.interval) return
  if (entry.history.length >= 128) {
    entry.history = entry.history.filter((_, i) => i % 2 === 0)
    entry.interval *= 2
  }
  entry.history.push([tick, entry.population])
}

type Specimen = Pick<Creature, 'species' | 'origin' | 'genome' | 'color'>

export function updateCatalog(catalog: Catalog, creatures: readonly Specimen[], tick: number) {
  catalog.tick = tick
  const counts = new Map<string, number>()
  for (const c of creatures) {
    if (!catalog.species.has(c.species)) {
      catalog.species.set(c.species, {
        name: c.species,
        origin: c.origin === c.species ? '' : c.origin,
        cells: c.genome.map((cell) => ({ ...cell })),
        color: c.color,
        first: tick,
        population: 0,
        peak: 0,
        history: [],
        interval: HZ,
      })
    }
    counts.set(c.species, (counts.get(c.species) ?? 0) + 1)
  }
  for (const e of catalog.species.values()) {
    const n = counts.get(e.name) ?? 0
    if (!n && !e.population) continue
    if (n === 0) e.extinct = tick
    else if (e.extinct !== undefined) {
      // Il genoma può riapparire, ad esempio dopo la schiusa di un uovo.
      if (tick > e.extinct + HZ) record(e, tick - HZ)
      delete e.extinct
    }
    e.population = n
    e.peak = Math.max(e.peak, n)
    record(e, tick)
  }
}

export function discover(catalog: Catalog, species: string, tick: number, observer = 'Naturalista locale') {
  const e = catalog.species.get(species)
  if (!e || e.discoverer || !e.population) return false
  e.discoverer = observer.trim() || 'Naturalista locale'
  e.discovered = tick
  return true
}
