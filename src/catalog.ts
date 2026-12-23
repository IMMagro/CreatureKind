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
  /** Uova ancora nel mondo e ospiti nei terrari: finché ce ne sono la specie non è persa. */
  eggs?: number
  captive?: number
  discoverer?: string
  discovered?: number
  population: number
  peak: number
  history: [number, number][]
  interval: number
}

export type Standing =
  | 'emergente'
  | 'stabile'
  | 'in declino'
  | 'critica'
  | 'solo uova'
  | 'estinta in natura'
  | 'estinta'

// Una specie appena nata è piccola, non in pericolo: conta quanti individui ha avuto insieme al massimo.
export const thresholds = {
  // Fino a questo picco una specie si sta ancora affermando.
  emerging: 10,
  // Sotto questa parte del picco è in declino.
  decline: 0.25,
  // Con così pochi individui, dopo un passato più numeroso, è critica.
  critical: 5,
}

export function standing(e: Pick<Entry, 'population' | 'peak' | 'eggs' | 'captive'>): Standing {
  const { population: n, peak } = e
  if (!n) return e.eggs ? 'solo uova' : e.captive ? 'estinta in natura' : 'estinta'
  if (peak <= thresholds.emerging) return 'emergente'
  if (n <= thresholds.critical) return 'critica'
  return n < peak * thresholds.decline ? 'in declino' : 'stabile'
}
/** Le ultime di una specie che stava crescendo: salvarle col retino è gratis e non conta nel limite. */
export function rescue(e?: Pick<Entry, 'population' | 'peak' | 'eggs' | 'captive'>) {
  if (!e) return false
  const s = standing(e)
  return s === 'critica' || s === 'solo uova'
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

export function updateCatalog(
  catalog: Catalog,
  creatures: readonly Specimen[],
  tick: number,
  eggs: readonly { species: string }[] = [],
) {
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
  const laid = new Map<string, number>()
  for (const e of eggs) laid.set(e.species, (laid.get(e.species) ?? 0) + 1)
  for (const e of catalog.species.values()) {
    const n = counts.get(e.name) ?? 0,
      left = laid.get(e.name) ?? 0
    if (!n && !left && e.extinct !== undefined) continue
    if (left) e.eggs = left
    else delete e.eggs
    if (!n && !left) e.extinct = tick
    else delete e.extinct
    // La specie torna da un uovo che si schiude o da un ospite liberato: il grafico risale da zero solo adesso.
    const last = e.history.at(-1)
    if (n && last && !last[1] && tick > last[0] + HZ) record(e, tick - HZ)
    e.population = n
    e.peak = Math.max(e.peak, n)
    // A popolazione zero basta il primo campione.
    if (n || last?.[1] || last?.[0] === tick) record(e, tick)
  }
}

/** Segna quanti individui di ogni specie vivono nei terrari. */
export function housed(catalog: Catalog, kept: ReadonlyMap<string, number>) {
  for (const e of catalog.species.values()) {
    const n = kept.get(e.name)
    if (n) e.captive = n
    else if (e.captive) delete e.captive
  }
}

/** Sceglie le specie da mandare a chi ha già ricevuto le altre. Il catalogo cresce per tutta la vita del mondo,
 * ma una specie estinta cambia solo se un ospite torna in natura o muore: basta averla mandata una volta. */
export class News {
  private settled = new Map<string, string>()

  pick(catalog: Catalog) {
    const fresh: Entry[] = []
    for (const e of catalog.species.values()) {
      if (e.extinct !== undefined) {
        const key = e.extinct + ':' + (e.captive ?? 0)
        if (this.settled.get(e.name) === key) continue
        this.settled.set(e.name, key)
      }
      fresh.push(e)
    }
    return fresh
  }
}

/** Il catalogo intero, con le specie arrivate al posto di quelle vecchie e nello stesso ordine. */
export function merge(
  known: Catalog | undefined,
  { species, tick }: { species: Entry[]; tick: number },
): Catalog {
  const all = new Map(known?.species)
  for (const e of species) all.set(e.name, e)
  return { species: all, tick }
}

export function discover(catalog: Catalog, species: string, tick: number, observer = 'Naturalista locale') {
  const e = catalog.species.get(species)
  if (!e || e.discoverer || !e.population) return false
  e.discoverer = observer.trim() || 'Naturalista locale'
  e.discovered = tick
  return true
}
