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

/** Una delle prime forme di vita: nucleo, motore e stomaco, al massimo con una quarta cellula.
 * Con `osmotroph` (leggi 3) non c'è ancora lo stomaco: al suo posto un vacuolo di riserva. Queste
 * creature vivono solo di ciò che assorbono dall'acqua; inglobare particelle (stomaco), mangiare
 * carne e mordere (bocca) arrivano solo per mutazione. */
export function primordial(index: number, flip: number, osmotroph = false) {
  const belly = osmotroph ? 'reserve' : 'gut'
  const cells: Cell[] = [
    { type: 'core', x: 0, y: 0 },
    { type: 'motor', x: -1, y: 0 },
    { type: belly, x: 0, y: flip },
  ]
  const fourth = (['eye', undefined, belly, 'eye', undefined, 'motor'] as const)[index % 6]
  if (fourth === 'eye') cells.push({ type: 'eye', x: 1, y: 0 })
  else if (fourth) cells.push({ type: fourth, x: 0, y: -flip })
  return cartesian(cells).map((c) => ({ ...c }))
}

// Una visita per adiacenza consente di esprimere qualunque prefisso
// del genoma senza lasciare cellule isolate durante la crescita.
export function growthOrder(body: Cell[]) {
  const reached = new Set([body[0]])
  for (const c of reached) for (const d of body) if (!reached.has(d) && adjacent(c, d)) reached.add(d)
  if (reached.size !== body.length) throw Error('Genoma disconnesso')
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
  const fits = (p: Cell, skip = -1) =>
    cells.every((other, i) => i === skip || sq(other, p) >= ((radius(other) + radius(p)) * 0.89) ** 2)
  if (cells.length === 1 || (kind < addUntil && cells.length < E.maxCells)) {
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
  if (kind < removeUntil) {
    cells.splice(i, 1)
    if (!connected(cells)) cells.splice(i, 0, c)
  } else if (kind < E.changeUntil) {
    // Lo stomaco può specializzarsi nella carne: è la via più breve verso spazzini e predatori.
    const diet = dietShift && c.type === 'gut' && random() < dietShift
    cells[i] = { ...c, type: diet ? 'meat' : pick(organs.filter((t) => t !== c.type)) }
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
/**
 * Superficie esposta all'acqua: somma degli archi liberi del bordo di ogni cellula (dischi di raggio
 * `radius`, in unità del corpo). Un punto del bordo è coperto se cade dentro una cellula vicina, allargata
 * del margine di contatto di `adjacent`: lo spazio fra due cellule legate non è acqua libera. La corazza
 * non assorbe, quindi i suoi archi non contano. Si calcola alla crescita, non a ogni passo.
 */
export function exposure(body: readonly Cell[], samples = 48) {
  const cells = cartesian(body)
  let surface = 0
  cells.forEach((c, i) => {
    if (c.type === 'armor') return
    const r = radius(c)
    let free = 0
    for (let k = 0; k < samples; k++) {
      const a = (2 * Math.PI * (k + 0.5)) / samples
      const p = { x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }
      if (!cells.some((d, j) => j !== i && sq(p, d) < (radius(d) * 1.28) ** 2)) free++
    }
    surface += (2 * Math.PI * r * free) / samples
  })
  return surface
}

/** Massa di un corpo (area delle cellule), dove 1 è un corpo di E.size.reference cellule di raggio medio (0,5). */
export function bulk(cells: readonly Cell[]) {
  return cells.reduce((m, c) => m + (2 * radius(c)) ** 2, 0) / E.size.reference
}

// Posizione di una cellula nel piano del corpo: u in avanti (il muso punta verso +x), v di lato.
// Accetta anche i vecchi genomi esagonali, convertiti con la stessa proiezione di `cartesian`.
export function place(c: Point) {
  return { u: c.x, v: c.y }
}

/** Unità del mondo per unità del corpo: una cellula di raggio 0,5 è larga 15 unità del mondo. */
export const BODY_SCALE = 15
type Pose = { cells: readonly Cell[]; angle: number; growth: number }
/** Vero se le membrane di due corpi si toccano, con la stessa geometria di contactImpulse (soft.ts) ma senza
 * effetti. (dx, dy) va dal nucleo di `b` a quello di `a`, in unità del mondo. */
export function touching(a: Pose, b: Pose, dx: number, dy: number) {
  const ca = Math.cos(a.angle) * a.growth,
    sa = Math.sin(a.angle) * a.growth,
    cb = Math.cos(b.angle) * b.growth,
    sb = Math.sin(b.angle) * b.growth
  for (const p of a.cells) {
    const x = ca * p.x - sa * p.y + dx / BODY_SCALE,
      y = sa * p.x + ca * p.y + dy / BODY_SCALE
    for (const q of b.cells) {
      const reach = (radius(p) * a.growth + radius(q) * b.growth) * 1.45
      if ((x - cb * q.x + sb * q.y) ** 2 + (y - sb * q.x - cb * q.y) ** 2 < reach * reach) return true
    }
  }
  return false
}
/** Quante bocche di `a` arrivano a `lunge` unità del mondo dalla membrana di `b`. (dx, dy) va dal nucleo di `a` a
 * quello di `b`, in unità del mondo. Con `flow` (transport.ts) ogni bocca conta per quanto è nutrita. */
export function mouthsOn(a: Pose, b: Pose, dx: number, dy: number, lunge: number, flow?: readonly number[]) {
  const ca = Math.cos(a.angle) * a.growth,
    sa = Math.sin(a.angle) * a.growth,
    cb = Math.cos(b.angle) * b.growth,
    sb = Math.sin(b.angle) * b.growth
  let mouths = 0
  for (let i = 0; i < a.cells.length; i++) {
    const p = a.cells[i]
    if (p.type !== 'mouth') continue
    const x = ca * p.x - sa * p.y - dx / BODY_SCALE,
      y = sa * p.x + ca * p.y - dy / BODY_SCALE
    for (const q of b.cells) {
      const reach = (radius(p) * a.growth + radius(q) * b.growth) * 1.45 + lunge / BODY_SCALE
      if ((x - cb * q.x + sb * q.y) ** 2 + (y - sb * q.x - cb * q.y) ** 2 <= reach * reach) {
        mouths += flow?.[i] ?? 1
        break
      }
    }
  }
  return mouths
}
/** Massa di una cellula: proporzionale all'area del disco, la corazza è `armorDensity` volte più densa. */
export const cellMass = (c: Cell) => (2 * radius(c)) ** 2 * (c.type === 'armor' ? E.armorDensity : 1)
/**
 * Meccanica del corpo a riposo, unica fonte per anatomy, locomotion.ts (hull) e soft.ts: massa totale,
 * baricentro pesato per massa (cu, cv) e momento d'inerzia attorno al baricentro, in unità del corpo.
 * Ogni cellula è un disco: oltre alla distanza dal baricentro conta il suo stesso raggio (m·r²/2).
 */
export function mechanics(body: readonly Cell[]) {
  const cells = cartesian(body)
  let mass = 0,
    cu = 0,
    cv = 0
  for (const c of cells) {
    const m = cellMass(c)
    mass += m
    cu += m * c.x
    cv += m * c.y
  }
  if (mass > 0) {
    cu /= mass
    cv /= mass
  }
  let inertia = 0
  for (const c of cells) inertia += cellMass(c) * ((c.x - cu) ** 2 + (c.y - cv) ** 2 + radius(c) ** 2 / 2)
  return { cells, mass, cu, cv, inertia }
}

/**
 * Fisica del corpo. Ogni cellula motoria spinge lungo l'asse del corpo: libera dietro, frenata dal proprio
 * corpo davanti (`offAxis`). La spinta agisce nel punto in cui sta la cellula, quindi una spinta lontana dal
 * baricentro (pesato per massa, come in `mechanics`) fa ruotare il corpo. `spin` è il momento di queste
 * spinte ideali diviso per l'inerzia (positivo = verso +v): misura lo sbilanciamento della forma, mentre la
 * rotazione vera, che dipende da mezzo, arti e reclutamento, si integra in locomotion.ts.
 * Ogni occhio guarda nella direzione in cui sta rispetto al nucleo. Con `flow` (transport.ts) motori e occhi rendono
 * per quanto sono nutriti.
 */
export function anatomy(body: readonly Cell[], flow?: readonly number[]) {
  const { cells, cv, inertia } = mechanics(body)
  let thrust = 0,
    torque = 0
  const eyes: number[] = []
  // L'occhio nutrito meglio dà la portata di base, gli altri la allungano.
  let best = 0,
    sum = 0
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i],
      fed = flow?.[i] ?? 1
    const { u, v } = place(c)
    if (c.type === 'eye') {
      eyes.push(Math.atan2(v, u))
      best = Math.max(best, fed)
      sum += fed
    }
    if (c.type === 'motor') {
      const force = (u < 0 ? 1 : E.offAxis) * fed
      thrust += force
      // Spinta lungo +u applicata a distanza (v - cv) dal baricentro: momento -(v - cv)·F.
      torque -= (v - cv) * force
    }
  }
  const range = eyes.length ? Math.min(E.maxVision, E.vision * best + E.visionBonus * (sum - best)) : 0
  return { range, thrust, eyes, spin: thrust && inertia ? torque / inertia : 0 }
}

/**
 * Quanto ogni cellula motoria è pinna, da 0 (zampa) a 1: dipende solo dal corpo e dal gene
 * `aquatic`, mai dal terreno sotto la creatura. Nelle anfibie diventano pinne prima le cellule
 * motorie più arretrate, una dopo l'altra e senza salti al variare del gene.
 */
export function finsOf(body: readonly { type: string; x: number; y: number }[], aquatic?: number) {
  const cells = cartesian(body as readonly Cell[])
  const motors = cells
    .map((c, i) => ({ i, u: c.x, motor: c.type === 'motor' }))
    .filter((m) => m.motor)
    .sort((a, b) => a.u - b.u || a.i - b.i)
  const share = aquatic === undefined ? 0 : Math.min(1, Math.max(0, (aquatic - 0.4) / 0.2))
  const fins: (number | undefined)[] = cells.map(() => undefined)
  motors.forEach((m, k) => (fins[m.i] = Math.min(1, Math.max(0, share * motors.length - k))))
  return fins
}

/** Arto da disegnare su ogni cellula motoria: quello che prevale. */
export function limbsOf(body: readonly { type: string; x: number; y: number }[], aquatic?: number) {
  return finsOf(body, aquatic).map((fin) => (fin === undefined ? undefined : fin >= 0.5 ? 'fin' : 'legs'))
}

/**
 * Omologia fra due corpi a cellule libere: ogni cellula di `a` si abbina al più a una
 * cellula di `b`, la più vicina entro mezzo diametro. Le piccole derive di posizione
 * dovute alle mutazioni non spezzano l'abbinamento, che resta uno a uno.
 */
export function homologous(a: readonly Cell[], b: readonly Cell[], sameType = false) {
  const pairs: [number, number, number][] = []
  for (let i = 0; i < a.length; i++)
    for (let j = 0; j < b.length; j++) {
      if (sameType && a[i].type !== b[j].type) continue
      const d = sq(a[i], b[j]),
        reach = (radius(a[i]) + radius(b[j])) / 2
      if (d < reach * reach) pairs.push([d, i, j])
    }
  pairs.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2])
  const match: (number | undefined)[] = a.map(() => undefined)
  const used = new Set<number>()
  for (const [, i, j] of pairs) {
    if (match[i] !== undefined || used.has(j)) continue
    match[i] = j
    used.add(j)
  }
  return match
}
