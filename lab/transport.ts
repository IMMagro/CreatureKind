// Laboratorio anatomia, passo 1: trasporto di una risorsa lungo i contatti tra cellule.
// Fuori dal gioco: nessun file del motore importa questo modulo.
import type { Point } from '../src/engine/terrain.ts'

// Le sei direzioni esagonali assiali usate da src/engine/body.ts.
export const directions = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
] as const

/** Contatto tra due cellule adiacenti: indici dei nodi e conduttanza k. */
export type Edge = { a: number; b: number; k: number }

const key = (x: number, y: number) => `${x},${y}`

/** Un collegamento per ogni coppia di cellule che si toccano davvero. Due cellule separate da un vuoto non scambiano. */
export function contacts(cells: readonly Point[], k: number, cut: ReadonlySet<string> = new Set()): Edge[] {
  const index = new Map(cells.map((c, i) => [key(c.x, c.y), i]))
  const edges: Edge[] = []
  cells.forEach((c, a) => {
    for (const [dx, dy] of directions) {
      const b = index.get(key(c.x + dx, c.y + dy))
      if (b === undefined || b <= a || cut.has(edgeName(a, b))) continue
      edges.push({ a, b, k })
    }
  })
  return edges
}
export const edgeName = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/** Facce di una cellula che danno sull'esterno (0-6). */
export function exposure(cells: readonly Point[]) {
  const taken = new Set(cells.map((c) => key(c.x, c.y)))
  return cells.map((c) => directions.filter(([dx, dy]) => !taken.has(key(c.x + dx, c.y + dy))).length)
}

/**
 * Un passo di trasporto. Flussi calcolati in simultanea: k·(scorta_a − scorta_b).
 * Con più vicini l'uscita totale di un nodo è ridotta da un unico fattore, così non
 * cede mai più di quanto ha; con una capienza l'entrata è limitata allo spazio libero.
 * Ogni collegamento è visitato due volte per passo (previsione, poi trasferimento).
 * La somma delle scorte non cambia. Restituisce il flusso netto su ogni collegamento (a→b positivo).
 */
export function flow(stores: Float64Array, edges: readonly Edge[], capacity = Infinity) {
  const n = stores.length
  const out = new Float64Array(n),
    into = new Float64Array(n),
    change = new Float64Array(n),
    moved = new Float64Array(edges.length)
  for (const e of edges) {
    const f = e.k * (stores[e.a] - stores[e.b])
    if (f > 0) {
      out[e.a] += f
      into[e.b] += f
    } else if (f < 0) {
      out[e.b] -= f
      into[e.a] -= f
    }
  }
  edges.forEach((e, i) => {
    const f = e.k * (stores[e.a] - stores[e.b])
    if (!f) return
    const from = f > 0 ? e.a : e.b,
      to = f > 0 ? e.b : e.a
    const give = out[from] > stores[from] ? stores[from] / out[from] : 1
    const room = Math.max(0, capacity - stores[to])
    const take = into[to] > room ? room / into[to] : 1
    const m = Math.abs(f) * Math.min(give, take)
    change[from] -= m
    change[to] += m
    moved[i] = f > 0 ? m : -m
  })
  for (let i = 0; i < n; i++) stores[i] += change[i]
  return moved
}
