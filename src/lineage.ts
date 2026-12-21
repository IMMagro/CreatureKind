import type { Cell } from './engine/body.ts'
import type { Creature } from './engine/simulation.ts'
import { HZ } from './engine/config.ts'

// Registro compatto degli antenati: basta a disegnare l'albero genealogico
// e a riaprire la scheda storica di chi non c'è più.
export type Ancestor = {
  id: number
  parent: number
  father: number
  species: string
  color: number
  generation: number
  cells: Cell[]
  born: number
  died?: number
  // Uscita dal mondo nel retino, non morta.
  caught?: boolean
}
export type Lineage = Map<number, Ancestor>
type Specimen = Pick<
  Creature,
  'id' | 'parent' | 'father' | 'species' | 'color' | 'generation' | 'genome' | 'age'
>

// Aggiunge i nuovi nati e segna chi non è più tra i vivi.
export function record(lineage: Lineage, creatures: readonly Specimen[], tick: number) {
  const alive = new Set<number>()
  for (const c of creatures) {
    alive.add(c.id)
    const known = lineage.get(c.id)
    if (known) {
      // Una varietà confermata come specie cambia nome e colore a tutti i suoi individui.
      known.species = c.species
      known.color = c.color
      // È nel mondo: se era nel terrario è stata liberata (ripara anche i vecchi salvataggi).
      delete known.died
      delete known.caught
      continue
    }
    lineage.set(c.id, {
      id: c.id,
      parent: c.parent,
      father: c.father,
      species: c.species,
      color: c.color,
      generation: c.generation,
      cells: c.genome.map((cell) => ({ ...cell })),
      born: Math.max(0, Math.round(tick - c.age * HZ)),
    })
  }
  for (const a of lineage.values())
    if (a.died === undefined && !a.caught && !alive.has(a.id)) a.died = tick
}

// Tiene solo gli antenati dei vivi (e di chi è protetto) entro un certo numero di generazioni.
export function prune(lineage: Lineage, keep: Iterable<number>, depth = 10) {
  const reached = new Set<number>()
  let level = [...keep]
  for (const a of lineage.values()) if (a.died === undefined) level.push(a.id)
  for (let d = 0; d <= depth && level.length; d++) {
    const next: number[] = []
    for (const id of level) {
      const a = lineage.get(id)
      if (!a || reached.has(id)) continue
      reached.add(id)
      if (a.parent) next.push(a.parent)
      if (a.father) next.push(a.father)
    }
    level = next
  }
  for (const id of lineage.keys()) if (!reached.has(id)) lineage.delete(id)
}

// Il ramo sopra un individuo: lui, i genitori, i nonni e così via.
export function family(lineage: Pick<Lineage, 'get'>, id: number, depth = 3) {
  const nodes: Ancestor[] = []
  const seen = new Set<number>()
  let level = [id]
  for (let d = 0; d <= depth; d++) {
    const next: number[] = []
    for (const key of level) {
      const a = lineage.get(key)
      if (!a || seen.has(key)) continue
      seen.add(key)
      nodes.push(a)
      next.push(a.parent, a.father)
    }
    level = next.filter(Boolean)
  }
  return nodes
}
