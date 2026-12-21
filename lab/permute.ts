// Laboratorio anatomia, passo 2: le stesse cellule disposte diversamente cambiano qualcosa?
// Prende corpi veri da mondi del gioco simulati senza grafica, poi li prova nel modello di trasporto.
// Uso: node --experimental-strip-types lab/permute.ts
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain, rng } from '../src/engine/terrain.ts'
import type { Cell } from '../src/engine/body.ts'
import { contacts, edgeName, flow, type Edge } from './transport.ts'

export const K = 0.35
export const STEPS = 100
const source = (c: Cell) => c.type === 'gut' || c.type === 'meat'

/**
 * Prova di consegna: il cibo (1 per passo) entra diviso tra le cellule digestive,
 * le cellule motorie chiedono in totale `demand` per passo. Le altre cellule fanno solo da via.
 * Restituisce quanto hanno davvero consumato i motori e il flusso cumulato su ogni contatto.
 */
export function deliver(cells: readonly Cell[], demand: number, edges: Edge[] = contacts(cells, K)) {
  const sources = cells.flatMap((c, i) => (source(c) ? [i] : []))
  const motors = cells.flatMap((c, i) => (c.type === 'motor' ? [i] : []))
  const s = new Float64Array(cells.length)
  const used = new Float64Array(edges.length)
  let eaten = 0
  for (let t = 0; t < STEPS; t++) {
    for (const i of sources) s[i] += 1 / sources.length
    const moved = flow(s, edges)
    moved.forEach((m, i) => (used[i] += Math.abs(m)))
    for (const i of motors) {
      const e = Math.min(demand / motors.length, s[i])
      s[i] -= e
      eaten += e
    }
  }
  return { eaten, used, left: s.reduce((a, b) => a + b, 0) }
}

/** Con l'energia globale di oggi la disposizione non conta: i motori pescano da un'unica scorta. */
export function deliverGlobal(demand: number) {
  let pool = 0,
    eaten = 0
  for (let t = 0; t < STEPS; t++) {
    pool += 1
    const e = Math.min(demand, pool)
    pool -= e
    eaten += e
  }
  return eaten
}

/** Stessa forma, stessi tipi, posizioni dei tipi rimescolate. Rete di contatti identica. */
export function shuffle(cells: readonly Cell[], random: () => number): Cell[] {
  const types = cells.map((c) => c.type)
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[types[i], types[j]] = [types[j], types[i]]
  }
  return cells.map((c, i) => ({ x: c.x, y: c.y, type: types[i] }))
}

/** Distanza media (in contatti) da ogni motore alla cellula digestiva più vicina. */
export function reach(cells: readonly Cell[]) {
  const edges = contacts(cells, 1)
  const near: number[][] = cells.map(() => [])
  for (const e of edges) near[e.a].push(e.b), near[e.b].push(e.a)
  const dist = cells.map(() => Infinity)
  const queue = cells.flatMap((c, i) => (source(c) ? [i] : []))
  for (const i of queue) dist[i] = 0
  for (let q = 0; q < queue.length; q++)
    for (const j of near[queue[q]]) if (dist[j] === Infinity) (dist[j] = dist[queue[q]] + 1), queue.push(j)
  const m = cells.flatMap((c, i) => (c.type === 'motor' ? [dist[i]] : []))
  return m.reduce((a, b) => a + b, 0) / m.length
}

function harvest(seed: number, ticks: number) {
  const sim = new Simulation(new Terrain(seed))
  for (let i = 0; i < ticks; i++) sim.step()
  const seen = new Set<string>()
  const bodies: Cell[][] = []
  for (const c of sim.creatures) {
    const g = c.genome
    if (!g.some(source) || !g.some((x) => x.type === 'motor')) continue
    const id = g.map((x) => `${x.x},${x.y},${x.type}`).sort().join(';')
    if (seen.has(id)) continue
    seen.add(id)
    bodies.push(g.map(({ x, y, type }) => ({ x, y, type })))
  }
  return bodies
}

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length
function pearson(a: number[], b: number[]) {
  const ma = mean(a),
    mb = mean(b)
  let n = 0,
    da = 0,
    db = 0
  a.forEach((v, i) => {
    n += (v - ma) * (b[i] - mb)
    da += (v - ma) ** 2
    db += (b[i] - mb) ** 2
  })
  return n / Math.sqrt(da * db)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const random = rng(20261221)
  const bodies = [42, 7, 2026].flatMap((seed) => harvest(seed, 6000))
  const rows: Record<string, number>[] = []
  const pairs: { reach: number; eaten: number }[] = []
  for (const cells of bodies) {
    for (const demand of [1, 0.2]) {
      const original = deliver(cells, demand)
      const perms = Array.from({ length: 100 }, () => deliver(shuffle(cells, random), demand).eaten)
      const below = perms.filter((p) => p < original.eaten).length
      // Contatto più usato contro contatto a caso. Togliere un contatto può isolare una parte del corpo: vale come perdita.
      const edges = contacts(cells, K)
      const busiest = original.used.indexOf(Math.max(...original.used))
      const pick = Math.floor(random() * edges.length)
      const without = (i: number) =>
        deliver(cells, demand, contacts(cells, K, new Set([edgeName(edges[i].a, edges[i].b)]))).eaten
      rows.push({
        demand,
        size: cells.length,
        original: original.eaten,
        permuted: mean(perms),
        spread: Math.max(...perms) - Math.min(...perms),
        percentile: below,
        cutBusiest: original.eaten - without(busiest),
        cutRandom: original.eaten - without(pick),
        global: deliverGlobal(demand),
        balance: Math.abs(original.eaten + original.left - STEPS),
      })
      if (demand === 1) {
        pairs.push({ reach: reach(cells), eaten: original.eaten })
        const p = shuffle(cells, random)
        pairs.push({ reach: reach(p), eaten: deliver(p, demand).eaten })
      }
    }
  }
  const summary = [1, 0.2].map((demand) => {
    const r = rows.filter((x) => x.demand === demand)
    const f = (k: string) => Math.round(mean(r.map((x) => x[k])) * 100) / 100
    return {
      domanda: demand,
      corpi: r.length,
      consumoOriginale: f('original'),
      consumoPermutato: f('permuted'),
      scartoTraPermutazioni: f('spread'),
      percentileOriginale: f('percentile'),
      perditaContattoPiuUsato: f('cutBusiest'),
      perditaContattoCasuale: f('cutRandom'),
      consumoEnergiaGlobale: f('global'),
      erroreBilancioMax: Math.max(...r.map((x) => x.balance)),
    }
  })
  const correlation = pearson(
    pairs.map((p) => p.reach),
    pairs.map((p) => p.eaten),
  )
  console.log(JSON.stringify({ summary, correlazioneDistanzaConsumo: Math.round(correlation * 100) / 100 }, null, 2))
}
