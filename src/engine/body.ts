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
export function anatomy(cells: Cell[]) {
  let eyes = 0,
    front = 0,
    thrust = 0
  for (const c of cells) {
    const axis = c.x + c.y / 2
    if (c.type === 'eye') {
      eyes++
      if (axis > 0) front++
    }
    if (c.type === 'motor') thrust += axis < 0 ? 1 : E.offAxis
  }
  const range = eyes
    ? Math.min(E.maxVision, (E.vision + E.visionBonus * (eyes - 1)) * (front ? 1 : E.offAxis))
    : 0
  return { range, thrust }
}
