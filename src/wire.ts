import type { Cell } from './engine/body.ts'
import type { Creature } from './engine/simulation.ts'

// Forma di una creatura in viaggio dal server al browser.
//
// Il corpo deformato cambia a ogni tick: ritrasmettere ogni cellula con tutti i decimali costava
// circa 1,3 KB per creatura a ogni fotogramma. Il corpo a riposo (`genome`: tipo, posizione e
// raggio di ogni cellula) non cambia mai durante la vita, quindi viaggia una volta sola; a ogni
// fotogramma arrivano solo gli scostamenti di ogni cellula dalla sua posizione a riposo, in
// 1/QUANT di unità del corpo, come interi piccoli in un elenco piatto [dx0, dy0, dx1, dy1, …].
// Elasticità e adesione servono solo alla fisica, che resta sul server: il browser non le riceve.

/** Passi per unità del corpo negli scostamenti: errore massimo 1/(2·QUANT) per coordinata. */
export const QUANT = 64

export type Packed = Omit<Creature, 'cells' | 'genome'> & {
  genome: readonly Cell[]
  pose: number[]
  // Legami di ogni cellula cresciuta con le precedenti (bit per indice), -1 se assenti.
  links: number[]
}

const round = (v: number) => Math.round(v * 1000) / 1000
// Una forma a riposo per genoma: lo stesso oggetto congelato a ogni fotogramma, così le differenze
// lo riconoscono senza confrontarlo campo per campo.
const bodies = new WeakMap<readonly Cell[], readonly Cell[]>()
export function rest(genome: readonly Cell[]) {
  let body = bodies.get(genome)
  if (!body) {
    body = Object.freeze(
      genome.map(({ type, x, y, radius }) =>
        Object.freeze({
          type,
          x: round(x),
          y: round(y),
          ...(radius !== undefined && { radius: round(radius) }),
        }),
      ),
    )
    bodies.set(genome, body)
  }
  return body
}

/** Sul server: la creatura da trasmettere. */
export function pack(c: Creature): Packed {
  const { cells, genome, ...rest_ } = c
  const body = rest(genome)
  const pose = new Array<number>(cells.length * 2)
  const links = new Array<number>(cells.length)
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i],
      at = body[i] ?? { x: 0, y: 0 }
    pose[2 * i] = Math.round((cell.x - at.x) * QUANT)
    pose[2 * i + 1] = Math.round((cell.y - at.y) * QUANT)
    links[i] = cell.bonds ?? -1
  }
  return { ...rest_, genome: body, pose, links }
}

/** Nel browser: il corpo deformato ricostruito dalla forma a riposo e dagli scostamenti. */
export function unpack(p: Packed): Creature {
  const { pose, links, genome, ...rest_ } = p
  const n = Math.min(genome.length, pose.length >> 1)
  const cells: Cell[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const g = genome[i]
    const cell: Cell = { ...g, x: g.x + pose[2 * i] / QUANT, y: g.y + pose[2 * i + 1] / QUANT }
    if (links[i] >= 0) cell.bonds = links[i]
    cells[i] = cell
  }
  return { ...rest_, genome: genome as Cell[], cells } as Creature
}
