import { ecology as E } from './config.ts'
import type { Point } from './terrain.ts'
export type Kind = keyof typeof E.cellCost
// Il genoma conserva il corpo a riposo in coordinate cartesiane locali.
// bonds è la maschera dei legami verso gli indici precedenti nel corpo espresso.
export type Cell = Point & {
  type: Kind
  radius?: number
  elasticity?: number
  adhesion?: number
  bonds?: number
}
export const radius = (c: Cell) => c.radius ?? 0.5
export const sq = (p: Point, q: Point) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2
export const adjacent = (p: Cell, q: Cell) => sq(p, q) <= ((radius(p) + radius(q)) * 1.28) ** 2

// Unica conversione per i vecchi salvataggi e i campioni storici.
export function cartesian(cells: readonly Cell[]): readonly Cell[] {
  if (
    cells.some(
      (c) =>
        c.radius !== undefined || c.bonds !== undefined || !Number.isInteger(c.x) || !Number.isInteger(c.y),
    )
  )
    return cells
  return cells.map((c) =>
    c.radius !== undefined || c.type === 'core'
      ? c
      : { ...c, x: c.x + c.y / 2, y: (c.y * Math.sqrt(3)) / 2, radius: 0.5, elasticity: 0.5, adhesion: 0.5 },
  )
}
function material(random: () => number) {
  return {
    radius: 0.43 + 0.12 * random(),
    elasticity: 0.28 + 0.44 * random(),
    adhesion: 0.4 + 0.5 * random(),
  }
}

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
export function connected(body: Cell[]) {
  if (!body.length) return false
  const cells = cartesian(body)
  const reached = new Set([0])
  for (const i of reached)
    for (let j = 0; j < cells.length; j++) {
      if (reached.has(j)) continue
      const a = Math.max(i, j),
        b = Math.min(i, j)
      const mask = cells[a].bonds
      if (mask === undefined ? adjacent(cells[a], cells[b]) : mask & (1 << b)) reached.add(j)
    }
  return reached.size === cells.length
}
export function founder(random: () => number, predator?: boolean, reproductive?: boolean) {
  const flip = random() < 0.5 ? 1 : -1
  const cells: Cell[] = [{ type: 'core', x: 0, y: 0 }]
  // Polarità iniziale delle funzioni, con direzione e distanza continue.
  for (const [type, axis] of [
    ['eye', 0],
    ['motor', Math.PI],
    ['gut', (flip * Math.PI) / 2],
    ['brain', (-flip * Math.PI) / 2],
  ] as const) {
    const a = axis + (random() - 0.5) * 0.57,
      gene = material(random)
    const length = (0.5 + gene.radius) * (0.99 + 0.12 * random())
    cells.push({ type, x: length * Math.cos(a), y: length * Math.sin(a), ...gene })
  }
  const extras = Math.floor(random() * (E.maxExtras + 1))
  for (let i = 0; i < extras; i++) mutate(cells, random, 0)
  const add = (type: Kind) => {
    const n = cells.length
    if (n < E.maxCells) mutate(cells, random, 0)
    if (cells.length > n) cells[n].type = type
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

// Una visita per adiacenza consente di esprimere qualunque prefisso
// del genoma senza lasciare cellule isolate durante la crescita.
export function growthOrder(body: Cell[]) {
  const reached = new Set([body[0]])
  for (const c of reached) for (const d of body) if (!reached.has(d) && adjacent(c, d)) reached.add(d)
  if (reached.size !== body.length) throw Error('Genoma disconnesso')
  return [...reached]
}
export function mutate(cells: Cell[], random: () => number, kind = random()) {
  const pick = <T>(a: T[]) => a[Math.floor(random() * a.length)]
  const fits = (p: Cell, skip = -1) =>
    cells.every((other, i) => i === skip || sq(other, p) >= ((radius(other) + radius(p)) * 0.89) ** 2)
  if (cells.length === 1 || (kind < E.addUntil && cells.length < E.maxCells)) {
    const gene = material(random),
      type = pick(organs)
    // La divisione esplora direzioni continue anche con un generatore costante.
    const start = random() * 2 * Math.PI,
      first = Math.floor(random() * cells.length)
    for (let i = 0; i < cells.length * 16; i++) {
      const origin = cells[(first + (i % cells.length)) % cells.length]
      const a = start + Math.floor(i / cells.length) * 2.39996323
      const d = (radius(origin) + gene.radius) * 1.03
      const candidate = { ...gene, type, x: origin.x + d * Math.cos(a), y: origin.y + d * Math.sin(a) }
      if (fits(candidate)) {
        cells.push(candidate)
        return
      }
    }
    return
  }
  const i = 1 + Math.floor(random() * (cells.length - 1))
  const c = cells[i]
  if (kind < E.removeUntil) {
    cells.splice(i, 1)
    if (!connected(cells)) cells.splice(i, 0, c)
  } else if (kind < E.changeUntil) {
    cells[i] = { ...c, type: pick(organs.filter((t) => t !== c.type)) }
  } else {
    const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
    for (let attempt = 0; attempt < 8; attempt++) {
      const a = random() * Math.PI * 2,
        d = 0.08 + 0.46 * random()
      const v = {
        ...c,
        x: c.x + Math.cos(a) * d,
        y: c.y + Math.sin(a) * d,
        radius: clamp(radius(c) + 0.12 * (random() - 0.5), 0.38, 0.63),
        elasticity: clamp((c.elasticity ?? 0.5) + 0.28 * (random() - 0.5), 0.1, 0.9),
        adhesion: clamp((c.adhesion ?? 0.5) + 0.28 * (random() - 0.5), 0.15, 1),
      }
      if (!fits(v, i)) continue
      cells[i] = v
      if (connected(cells)) return
      cells[i] = c
    }
  }
}
export function anatomy(cells: Cell[]) {
  let eyes = 0,
    front = 0,
    thrust = 0
  for (const c of cells) {
    const axis = c.x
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
