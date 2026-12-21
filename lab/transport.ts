// Laboratorio anatomia, passo 1: trasporto di una risorsa lungo i contatti tra cellule.
// Fuori dal gioco: nessun file del motore importa questo modulo.

// Contatti dai legami, non dai sei vicini esagonali. Funziona con entrambi i corpi:
// - griglia esagonale (integrazione-fase3): coordinate assiali intere, convertite in cartesiane;
// - cellule libere con legami elastici (grafica-chatgpt): coordinate continue e raggio per cellula.
// La regola del legame è quella del motore nuovo (src/engine/body.ts `adjacent`, src/engine/soft.ts):
// due cellule sono legate se la distanza a riposo non supera 1,28 volte la somma dei raggi.
type Body = { x: number; y: number; radius?: number; bonds?: number; adhesion?: number }
const BOND = 1.28
const radiusOf = (c: Body) => c.radius ?? 0.5

/** Coordinate cartesiane a riposo. I corpi esagonali (interi, senza raggio) vengono convertiti come nel motore nuovo. */
export function rest(cells: readonly Body[]): Body[] {
  const hex = cells.every((c) => c.radius === undefined && c.bonds === undefined && Number.isInteger(c.x) && Number.isInteger(c.y))
  return hex ? cells.map((c) => ({ ...c, x: c.x + c.y / 2, y: (c.y * Math.sqrt(3)) / 2 })) : cells.map((c) => ({ ...c }))
}

export function bonded(p: Body, q: Body) {
  return (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= ((radiusOf(p) + radiusOf(q)) * BOND) ** 2
}

/** Contatto tra due cellule legate: indici dei nodi e conduttanza k. */
export type Edge = { a: number; b: number; k: number }

/**
 * Un collegamento per ogni legame. Se il corpo espresso porta la maschera `bonds` (motore nuovo)
 * si usa quella; altrimenti si ricava dalla forma a riposo. Due cellule separate da un vuoto non scambiano.
 */
export function contacts(cells: readonly Body[], k: number, cut: ReadonlySet<string> = new Set()): Edge[] {
  const at = rest(cells)
  const edges: Edge[] = []
  for (let b = 1; b < at.length; b++)
    for (let a = 0; a < b; a++) {
      const mask = cells[b].bonds
      const linked = mask === undefined ? bonded(at[a], at[b]) : !!(mask & (1 << a))
      if (linked && !cut.has(edgeName(a, b))) edges.push({ a, b, k })
    }
  return edges
}
export const edgeName = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/**
 * Superficie esterna di ogni cellula, in "facce" (0-6) per restare confrontabile con la griglia:
 * 6 × la frazione di 48 direzioni attorno alla cellula non coperte da una cellula legata.
 */
export function exposure(cells: readonly Body[]) {
  const at = rest(cells)
  const SAMPLES = 48
  return at.map((c, i) => {
    let free = 0
    for (let s = 0; s < SAMPLES; s++) {
      const angle = (2 * Math.PI * (s + 0.5)) / SAMPLES
      const blocked = at.some((d, j) => {
        if (j === i || !bonded(c, d)) return false
        const dist = Math.hypot(d.x - c.x, d.y - c.y)
        const diff = Math.abs(Math.atan2(Math.sin(Math.atan2(d.y - c.y, d.x - c.x) - angle), Math.cos(Math.atan2(d.y - c.y, d.x - c.x) - angle)))
        // Il vicino copre l'arco sotto cui è visto (su griglia esagonale: 60°, una faccia).
        return diff < Math.asin(Math.min(1, radiusOf(d) / Math.max(dist, 1e-9)))
      })
      if (!blocked) free++
    }
    return (6 * free) / SAMPLES
  })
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
