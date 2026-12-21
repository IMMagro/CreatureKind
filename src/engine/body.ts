import { ecology as E } from './config.ts'
import type { Point } from './terrain.ts'
export type Kind = keyof typeof E.cellCost
export type Cell = Point & { type: Kind }
const organs: Kind[] = [
  'eye',
  'gut',
  'brain',
  'motor',
  'mouth',
  'meat',
  'repro',
  'armor',
  'signal',
  'reserve',
]
const directions = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
]
function neighbors(p: Point) {
  return directions.map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy }))
}
function same(p: Point, q: Point) {
  return p.x === q.x && p.y === q.y
}
export function connected(body: Cell[]) {
  const reached = new Set([body[0]])
  for (const c of reached)
    for (const p of neighbors(c)) {
      const next = body.find((q) => same(p, q))
      if (next) reached.add(next)
    }
  return reached.size === body.length
}
export function founder(random: () => number, predator?: boolean, reproductive?: boolean) {
  const flip = random() < 0.5 ? 1 : -1
  const cells: Cell[] = [
    { type: 'core', x: 0, y: 0 },
    { type: 'eye', x: 1, y: 0 },
    { type: 'motor', x: -1, y: 0 },
    { type: 'gut', x: 0, y: flip },
    { type: 'brain', x: 0, y: -flip },
  ]
  const extras = Math.floor(random() * (E.maxExtras + 1))
  for (let i = 0; i < extras; i++) mutate(cells, random, 0)
  const add = (type: Kind) => {
    mutate(cells, random, 0)
    cells[cells.length - 1].type = type
  }
  if (predator ?? random() < E.predatorChance) {
    for (const c of cells) if (c.type === 'gut') c.type = 'meat'
    cells[3].type = 'meat'
    add('mouth')
  }
  if (reproductive ?? random() < E.eggChance) add('repro')
  for (const organ of ['armor', 'reserve', 'signal'] as const) if (random() < E.organChance) add(organ)
  return cells
}

/** Una delle prime forme di vita: nucleo, motore e stomaco, al massimo con una quarta cellula. */
export function primordial(index: number, flip: number) {
  const cells: Cell[] = [
    { type: 'core', x: 0, y: 0 },
    { type: 'motor', x: -1, y: 0 },
    { type: 'gut', x: 0, y: flip },
  ]
  const fourth = (['eye', undefined, 'gut', 'eye', undefined, 'motor'] as const)[index % 6]
  if (fourth === 'eye') cells.push({ type: 'eye', x: 1, y: 0 })
  else if (fourth) cells.push({ type: fourth, x: 0, y: -flip })
  return cells
}

// Una visita per adiacenza consente di esprimere qualunque prefisso
// del genoma senza lasciare cellule isolate durante la crescita.
export function growthOrder(body: Cell[]) {
  const reached = new Set([body[0]])
  for (const c of reached)
    for (const d of body) {
      if (!reached.has(d) && directions.some(([x, y]) => d.x === c.x + x && d.y === c.y + y)) reached.add(d)
    }
  return [...reached]
}
export function mutate(
  cells: Cell[],
  random: () => number,
  kind = random(),
  addUntil: number = E.addUntil,
  removeUntil: number = E.removeUntil,
  dietShift = 0,
) {
  const pick = <T>(a: T[]) => a[Math.floor(random() * a.length)]
  const free = (p: Point) => !cells.some((q) => same(p, q))
  if (cells.length === 1 || (kind < addUntil && cells.length < E.maxCells)) {
    const spots = cells.flatMap(neighbors).filter(free)
    cells.push({ ...pick(spots), type: pick(organs) })
    return
  }
  const i = 1 + Math.floor(random() * (cells.length - 1))
  const c = cells[i]
  if (kind < removeUntil) {
    cells.splice(i, 1)
    if (!connected(cells)) cells.splice(i, 0, c)
  } else if (kind < E.changeUntil) {
    // Lo stomaco può specializzarsi nella carne: è la via più breve verso spazzini e predatori.
    const diet = dietShift && c.type === 'gut' && random() < dietShift
    cells[i] = { ...c, type: diet ? 'meat' : pick(organs.filter((t) => t !== c.type)) }
  } else {
    const valid = neighbors(c)
      .filter(free)
      .filter((p) => {
        const copy = cells.slice()
        copy[i] = { ...p, type: c.type }
        return connected(copy)
      })
    if (valid.length) cells[i] = { ...pick(valid), type: c.type }
  }
}
// Coordinate assiali esagonali. Il muso punta verso +X nella proiezione.
// Posizione di una cellula nel piano del corpo: u in avanti, v di lato.
export function place(c: Point) {
  return { u: c.x + c.y / 2, v: (c.y * Math.sqrt(3)) / 2 }
}
/**
 * Fisica del corpo. Ogni cellula motoria spinge lungo l'asse del corpo: libera
 * dietro, frenata dal proprio corpo davanti. La spinta agisce nel punto in cui
 * sta la cellula, quindi una spinta lontana dal baricentro fa ruotare il corpo.
 * `spin` è il momento delle spinte diviso per l'inerzia di rotazione del corpo
 * (positivo = verso +v): a piena andatura il corpo gira di `torqueTurn · spin` rad/s.
 * Ogni occhio guarda nella direzione in cui sta rispetto al nucleo.
 */
export function anatomy(cells: Cell[]) {
  let thrust = 0,
    cu = 0,
    cv = 0
  const eyes: number[] = []
  const at = cells.map(place)
  for (const p of at) {
    cu += p.u / cells.length
    cv += p.v / cells.length
  }
  let torque = 0,
    inertia = 0
  cells.forEach((c, i) => {
    const { u, v } = at[i]
    // Ogni cellula è un disco: anche quella sul baricentro oppone resistenza alla rotazione.
    inertia += (u - cu) ** 2 + (v - cv) ** 2 + E.cellInertia
    if (c.type === 'eye') eyes.push(Math.atan2(v, u))
    if (c.type === 'motor') {
      const force = u < 0 ? 1 : E.offAxis
      thrust += force
      // Spinta lungo +u applicata a distanza (v - cv) dal baricentro: momento -(v - cv)·F.
      torque -= (v - cv) * force
    }
  })
  const range = eyes.length ? Math.min(E.maxVision, E.vision + E.visionBonus * (eyes.length - 1)) : 0
  return { range, thrust, eyes, spin: thrust ? torque / inertia : 0 }
}

/**
 * Arto di ogni cellula motoria: dipende solo dal corpo e dal gene `aquatic`, mai dal
 * terreno sotto la creatura. Acquatiche tutte pinne, terrestri tutte zampe; le anfibie
 * hanno pinne sulle cellule motorie più arretrate (in proporzione al gene) e zampe sulle altre.
 */
export function limbsOf(cells: readonly { type: string; x: number; y: number }[], aquatic?: number) {
  const motors = cells
    .map((c, i) => ({ i, u: c.x + c.y / 2, motor: c.type === 'motor' }))
    .filter((m) => m.motor)
    .sort((a, b) => a.u - b.u || a.i - b.i)
  const share = aquatic === undefined ? 0 : Math.min(1, Math.max(0, (aquatic - 0.4) / 0.2))
  // Con un solo motore un'anfibia ha la pinna da metà intervallo in su.
  const fins = Math.round(share * motors.length)
  const limbs: ('fin' | 'legs' | undefined)[] = cells.map(() => undefined)
  motors.forEach((m, k) => (limbs[m.i] = k < fins ? 'fin' : 'legs'))
  return limbs
}
