// Laboratorio anatomia, passo 3: la selezione favorisce una disposizione che porta energia ai motori?
// Mondo minimo senza spazio né grafica. Usa gli operatori di mutazione del gioco (src/engine/body.ts)
// senza modificarli. Nessun premio per forma, simmetria o numero di organi: contano solo
// l'energia che entra, quella che si spende e chi riesce a dividersi.
// Uso: node --experimental-strip-types lab/evolve.ts [semi] [tick]
import { mutate, type Cell } from '../src/engine/body.ts'
import { rng } from '../src/engine/terrain.ts'
import { contacts, exposure, flow, type Edge } from './transport.ts'
import { reach, shuffle, deliver } from './permute.ts'

export const P = {
  k: 0.05, // conduttanza dei contatti: abbastanza bassa da rendere il trasporto un limite
  food: 6, // energia offerta a tutta la popolazione per tick
  intakePerFace: 0.02, // massimo assorbito per faccia esterna di cellula digestiva
  upkeep: 0.004, // costo per cellula per tick
  rest: 0.002, // consumo di un motore a riposo
  sprint: 0.15, // domanda di un motore durante lo scatto
  sprintLength: 6,
  build: 0.3, // energia spesa per costruire una cellula del figlio
  divideAt: 1, // riserve minime oltre al costo delle cellule
  life: 900,
  maxPopulation: 300,
  founders: 120,
  start: 3, // energia di ogni fondatore
  mutation: 0.5,
  capacity: 1.5, // scorta massima di una cellula (in linea globale: per cellula × cellule)
}
export type Habitat = 'mosso' | 'calmo'
export type Line = 'locale' | 'globale'
const period = { mosso: 20, calmo: 200 }

type Organism = {
  cells: Cell[]
  edges: Edge[]
  stores: Float64Array
  guts: number[]
  motors: number[]
  faces: number[]
  age: number
  // Media mobile di quanto dello scatto richiesto è stato davvero servito (0-1).
  catch: number
}
const isGut = (c: Cell) => c.type === 'gut' || c.type === 'meat'

function organism(cells: Cell[], energy: number): Organism {
  const faces = exposure(cells)
  const stores = new Float64Array(cells.length).fill(energy / cells.length)
  return {
    cells,
    edges: contacts(cells, P.k),
    stores,
    guts: cells.flatMap((c, i) => (isGut(c) ? [i] : [])),
    motors: cells.flatMap((c, i) => (c.type === 'motor' ? [i] : [])),
    faces,
    age: 0,
    catch: 0.5,
  }
}
const total = (o: Organism) => o.stores.reduce((a, b) => a + b, 0)
// Toglie `amount` da tutto il corpo in proporzione alle scorte; restituisce quanto ha tolto davvero.
function drawGlobal(o: Organism, amount: number) {
  const t = total(o)
  const f = t > 0 ? Math.min(1, amount / t) : 0
  for (let i = 0; i < o.stores.length; i++) o.stores[i] -= o.stores[i] * f
  return t * f
}

/** Corpo fondatore: cinque cellule connesse, forma e tipi a caso, nessun percorso privilegiato. */
function founder(random: () => number): Cell[] {
  const cells: Cell[] = [{ type: 'core', x: 0, y: 0 }]
  while (cells.length < 5) mutate(cells, random, 0)
  return cells
}

/** Indice di vicinanza: quanto i motori sono più vicini agli stomaci rispetto agli stessi tipi rimescolati. */
export function closeness(cells: Cell[], random: () => number, samples = 12) {
  let base = 0
  for (let i = 0; i < samples; i++) base += reach(shuffle(cells, random))
  return base / samples - reach(cells)
}
const viable = (c: Cell[]) => c.some(isGut) && c.some((x) => x.type === 'motor')

export type Census = { tick: number; population: number; size: number; motors: number; closeness: number; births: number }

export function run(seed: number, habitat: Habitat, line: Line, ticks: number) {
  const random = rng(seed)
  // Le misure usano un generatore a parte: osservare non cambia la storia del mondo.
  const observer = rng(seed ^ 0x5eed)
  let population = Array.from({ length: P.founders }, () => organism(founder(random), P.start))
  const ledger = { start: population.reduce((s, o) => s + total(o), 0), food: 0, upkeep: 0, motors: 0, build: 0, dead: 0 }
  const census: Census[] = []
  let births = 0
  const sample = (tick: number) => {
    const v = population.filter((o) => viable(o.cells))
    const m = (f: (o: Organism) => number, list = population) => list.reduce((s, o) => s + f(o), 0) / Math.max(1, list.length)
    census.push({
      tick,
      population: population.length,
      size: m((o) => o.cells.length),
      motors: m((o) => o.motors.length),
      closeness: v.length ? m((o) => closeness(o.cells, observer), v) : NaN,
      births,
    })
  }
  for (let tick = 0; tick < ticks; tick++) {
    if (tick % 1000 === 0) sample(tick)
    const sprinting = tick % period[habitat] < P.sprintLength
    // Cibo: in acqua mossa lo prende chi ha appena saputo scattare, in acqua calma basta assorbirlo.
    const weight = population.map((o) => o.guts.reduce((s, i) => s + o.faces[i], 0) * (habitat === 'mosso' ? o.catch : 1))
    const sum = weight.reduce((a, b) => a + b, 0)
    population.forEach((o, n) => {
      const faces = o.guts.reduce((s, i) => s + o.faces[i], 0)
      if (!faces || !sum) return
      const intake = Math.min(faces * P.intakePerFace, (P.food * weight[n]) / sum)
      // Il cibo che non trova spazio non entra: niente energia creata, niente persa nel bilancio.
      const room = line === 'globale' ? Math.max(0, P.capacity * o.cells.length - total(o)) : Infinity
      const scale = Math.min(1, room / intake)
      for (const i of o.guts) {
        let e = (intake * scale * o.faces[i]) / faces
        if (line === 'locale') e = Math.max(0, Math.min(e, P.capacity - o.stores[i]))
        o.stores[i] += e
        ledger.food += e
      }
    })
    const next: Organism[] = []
    for (const o of population) {
      o.age++
      if (line === 'locale') flow(o.stores, o.edges, P.capacity)
      // Motori: in linea locale pescano solo dalla propria cellula, in linea globale da tutto il corpo.
      const want = sprinting ? P.sprint : P.rest
      let served = 0
      for (const i of o.motors) {
        if (line === 'locale') {
          const e = Math.min(want, o.stores[i])
          o.stores[i] -= e
          served += e
        } else served += drawGlobal(o, want)
      }
      ledger.motors += served
      if (sprinting && o.motors.length) {
        const share = served / (want * o.motors.length)
        o.catch += (share - o.catch) * 0.3
      } else if (sprinting) o.catch *= 0.7
      const cost = P.upkeep * o.cells.length
      const paid = drawGlobal(o, cost)
      ledger.upkeep += paid
      if (paid < cost - 1e-12 || o.age >= P.life) {
        ledger.dead += total(o)
        continue
      }
      next.push(o)
      const energy = total(o)
      if (energy >= P.divideAt + P.build * o.cells.length * 2 && population.length + next.length < P.maxPopulation * 2) {
        const cells = o.cells.map((c) => ({ ...c }))
        if (random() < P.mutation) mutate(cells, random)
        const spent = P.build * cells.length
        drawGlobal(o, spent)
        ledger.build += spent
        const half = drawGlobal(o, total(o) / 2)
        next.push(organism(cells, half))
        births++
      }
    }
    // Tetto di calcolo: se si supera, muore chi ha meno riserve (selezione dal mondo, non dalla forma).
    if (next.length > P.maxPopulation) {
      next.sort((a, b) => total(b) - total(a))
      for (const o of next.splice(P.maxPopulation)) ledger.dead += total(o)
    }
    population = next
    if (!population.length) break
  }
  sample(ticks)
  const stock = population.reduce((s, o) => s + total(o), 0)
  const balance = ledger.start + ledger.food - (ledger.upkeep + ledger.motors + ledger.build + ledger.dead + stock)
  return { census, balance, births, bodies: population.map((o) => o.cells) }
}

/**
 * Controllo senza selezione: stessa mutazione, stesso numero di nascite e popolazione media
 * della linea selettiva, ma chi si divide e chi muore viene estratto a caso.
 */
export function neutral(seed: number, births: number, size: number, checkpoints: number[]) {
  const random = rng(seed)
  const observer = rng(seed ^ 0x5eed)
  const n = Math.max(1, Math.round(size))
  const population = Array.from({ length: n }, () => founder(random))
  const out: { births: number; closeness: number; size: number; motors: number }[] = []
  const bodies = population
  let b = 0
  for (const checkpoint of [...checkpoints, births]) {
    for (; b < checkpoint; b++) {
      const child = population[Math.floor(random() * n)].map((c) => ({ ...c }))
      if (random() < P.mutation) mutate(child, random)
      population[Math.floor(random() * n)] = child
    }
    const v = population.filter(viable)
    out.push({
      births: b,
      closeness: v.length ? v.reduce((s, c) => s + closeness(c, observer), 0) / v.length : NaN,
      size: population.reduce((s, c) => s + c.length, 0) / n,
      motors: population.reduce((s, c) => s + c.filter((x) => x.type === 'motor').length, 0) / n,
    })
  }
  return { checkpoints: out, bodies }
}

/** Banco del passo 2 sui sopravvissuti: percentile della consegna rispetto agli stessi tipi rimescolati. */
export function bench(bodies: Cell[][], seed: number) {
  const random = rng(seed ^ 0xbe7c)
  const v = bodies.filter(viable)
  if (!v.length) return NaN
  let sum = 0
  for (const cells of v.slice(0, 60)) {
    const d = deliver(cells, 1).eaten
    let below = 0
    for (let i = 0; i < 40; i++) if (deliver(shuffle(cells, random), 1).eaten < d) below++
    sum += (below / 40) * 100
  }
  return sum / Math.min(v.length, 60)
}
