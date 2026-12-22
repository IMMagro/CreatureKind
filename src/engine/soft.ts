import { adjacent, BODY_SCALE, cellMass, radius, sq, type Cell } from './body.ts'

// Coordinate locali nel sistema del nucleo. Il passo è quello fisso del mondo.
// Le velocità e i legami rimangono nello stato privato, anche nel terrario.
export type Motion = {
  nodes: { vx: number; vy: number; inverseMass: number; spring: number }[]
  bonds: { a: number; b: number; length: number; gain: number }[]
  angle: number
  speed: number
  drag: number
  reach: number
}
export function growBody(
  cells: Cell[],
  genome: readonly Cell[],
  size: number,
  angle: number,
  previous?: Motion,
) {
  const m: Motion = previous ?? { nodes: [], bonds: [], angle, speed: 0, drag: 1, reach: 0 }
  while (cells.length < size) {
    const i = cells.length,
      g = genome[i]
    const cell = { ...g, bonds: 0 }
    m.reach = Math.max(m.reach, Math.hypot(g.x, g.y) + 0.8 + 1.45 * radius(g))
    // Stessa massa della cellula usata da hull e anatomy (body.ts cellMass).
    const mass = cellMass(g)
    m.nodes.push({
      vx: 0,
      vy: 0,
      inverseMass: i ? 1 / mass : 0,
      spring: g.type === 'armor' ? 0.42 : 0.06 + 0.21 * (1 - (g.elasticity ?? 0.5)),
    })
    let dx = 0,
      dy = 0,
      n = 0
    for (let j = 0; j < i; j++) {
      const other = genome[j]
      if (!adjacent(g, other)) continue
      cell.bonds |= 1 << j
      dx += cells[j].x - other.x
      dy += cells[j].y - other.y
      n++
      const adhesion = ((g.adhesion ?? 0.5) + (other.adhesion ?? 0.5)) / 2
      m.bonds.push({ a: j, b: i, length: Math.sqrt(sq(g, other)), gain: 0.28 + 0.56 * adhesion })
    }
    if (n) {
      cell.x += dx / n
      cell.y += dy / n
    }
    cells.push(cell)
  }
  return m
}

const limit = (v: number, n: number) => Math.max(-n, Math.min(v, n))
export function deform(
  cells: Cell[],
  genome: readonly Cell[],
  m: Motion,
  angle: number,
  step: number,
  tick: number,
  impactX: number,
  impactY: number,
) {
  const turn = limit(Math.sin(angle - m.angle), 0.32)
  const accel = limit(step - m.speed, 0.9)
  m.angle = angle
  m.speed = step
  const co = Math.cos(angle),
    si = Math.sin(angle)
  const ix = limit(impactX * co + impactY * si, 1),
    iy = limit(impactY * co - impactX * si, 1)
  let strain = 0
  for (let i = 1; i < cells.length; i++) {
    const c = cells[i],
      g = genome[i],
      v = m.nodes[i]
    const flex = 1 - v.spring
    const rear = g.x < 0 ? 1 : 0.42
    const strike = Math.max(0, limit(-(ix * g.x + iy * g.y), 0.8))
    const contraction = c.type === 'motor' ? Math.sin(tick * 0.53 + i) * step * 0.032 : 0
    const ax =
      (g.x - c.x) * v.spring + flex * (turn * c.y * 0.42 - accel * 0.12 + ix * strike * 0.1 + contraction)
    const ay = (g.y - c.y) * v.spring + flex * (-turn * c.x * rear * 0.54 + iy * strike * 0.1)
    v.vx = limit(v.vx * 0.65 + ax * v.inverseMass, 0.24)
    v.vy = limit(v.vy * 0.65 + ay * v.inverseMass, 0.24)
    c.x += v.vx
    c.y += v.vy
  }
  // Proiezione dei vincoli pesata per massa. Il nucleo è il riferimento.
  function project(i: number, j: number, d: number, stiffness: number, onlyPush: boolean) {
    const a = cells[i],
      b = cells[j],
      x = b.x - a.x,
      y = b.y - a.y
    const r2 = x * x + y * y
    if (onlyPush && r2 >= d * d) return
    const r = Math.sqrt(r2) || 1e-8
    const u = m.nodes[i].inverseMass,
      v = m.nodes[j].inverseMass
    const correction = ((r - d) * stiffness) / (r * (u + v))
    a.x += x * correction * u
    a.y += y * correction * u
    b.x -= x * correction * v
    b.y -= y * correction * v
  }
  for (let iter = 0; iter < 2; iter++) {
    for (const bond of m.bonds) project(bond.a, bond.b, bond.length, bond.gain, false)
    for (let i = 1; i < cells.length; i++)
      for (let j = 0; j < i; j++) project(j, i, 0.85 * (radius(cells[i]) + radius(cells[j])), 1, true)
  }
  for (let i = 1; i < cells.length; i++) {
    const a = cells[i],
      b = genome[i]
    const d2 = sq(a, b)
    if (d2 > 0.64) {
      const k = 0.8 / Math.sqrt(d2)
      a.x = b.x + (a.x - b.x) * k
      a.y = b.y + (a.y - b.y) * k
    }
    strain += Math.min(0.64, d2)
  }
  // Perdita di propulsione limitata dalla deformazione rispetto alla posa di riposo.
  m.drag = 1 / (1 + (0.38 * strain) / cells.length)
}

let scratch = new Float64Array(96)

// Il contatto tra due membrane deforma le particelle interessate. Restituisce la direzione media del
// contatto (x, y, dall'altro corpo verso questo, limitata) e la compenetrazione massima `depth` fra due
// membrane, in unità del corpo (1 = BODY_SCALE unità del mondo): zero se le membrane non si toccano.
export function contactImpulse(
  cells: Cell[],
  motion: Motion,
  angle: number,
  growth: number,
  other: { cells: Cell[]; angle: number; growth: number },
  dx: number,
  dy: number,
) {
  const co = Math.cos(angle),
    si = Math.sin(angle)
  const u = (dx * co + dy * si) / BODY_SCALE,
    v = (dy * co - dx * si) / BODY_SCALE
  const c = Math.cos(other.angle - angle) * other.growth,
    s = Math.sin(other.angle - angle) * other.growth
  // Le cellule dell'altro, portate una volta sola nel riferimento di questo corpo.
  const m = other.cells.length
  if (scratch.length < 3 * m) scratch = new Float64Array(6 * m)
  for (let j = 0; j < m; j++) {
    const b = other.cells[j]
    scratch[3 * j] = c * b.x - s * b.y - u
    scratch[3 * j + 1] = s * b.x + c * b.y - v
    scratch[3 * j + 2] = radius(b) * other.growth
  }
  let px = 0,
    py = 0,
    depth = 0
  for (let i = 0; i < cells.length; i++) {
    const a = cells[i],
      node = motion.nodes[i]
    const ax = growth * a.x,
      ay = growth * a.y,
      ra = radius(a) * growth
    for (let j = 0; j < m; j++) {
      const x = ax - scratch[3 * j],
        y = ay - scratch[3 * j + 1]
      const reach = (ra + scratch[3 * j + 2]) * 1.45
      const d2 = x * x + y * y
      if (d2 >= reach * reach || !d2) continue
      const d = Math.sqrt(d2)
      depth = Math.max(depth, reach - d)
      const f = reach / d - 1
      node.vx += x * f * 0.12 * node.inverseMass
      node.vy += y * f * 0.12 * node.inverseMass
      px += x * f
      py += y * f
    }
  }
  return { x: limit(px * co - py * si, 2), y: limit(px * si + py * co, 2), depth }
}
