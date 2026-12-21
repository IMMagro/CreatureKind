import { cartesian, type Cell } from '../engine/body.ts'

// Scarto massimo, in unità cellulari, fra la posa cotta nella membrana e quella
// del corpo: 0.1 vale un texel e mezzo della texture.
export const drift = 0.1
// Nuove cotture concesse al secondo a ogni creatura deformata.
export const rate = 4

type Pose = readonly { x: number; y: number }[]
type Slot<B> = { key: string; pose: Pose; body: B; at: number }

// Posa a riposo del corpo espresso: posizioni del genoma, legami delle cellule.
// Senza genoma (ritratti di specie, albero) la posa a riposo è il corpo stesso.
export function restPose(cells: readonly Cell[], genome?: readonly Cell[]): readonly Cell[] {
  const now = cartesian(cells)
  if (!genome || genome.length < cells.length) return now
  return cartesian(genome.slice(0, cells.length)).map((g, i) => ({ ...g, bonds: now[i].bonds }))
}
export function shift(a: Pose, b: Pose) {
  let d = 0
  for (let i = 0; i < a.length; i++) d = Math.max(d, Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y))
  return d
}
const keyOf = (cells: readonly Cell[]) =>
  cells.map((c) => c.type + c.x + ',' + c.y + ',' + c.radius + ',' + c.bonds).join('|')

// La membrana si cuoce una volta per posa a riposo e resta condivisa dalla specie.
// Un corpo molto deformato riceve una cottura propria, rinnovata solo quando la
// deformazione si allontana oltre `drift` e al massimo `rate` volte al secondo.
export class Membranes<B> {
  shared = new Map<string, B>()
  slots = new Map<string, Slot<B>>()
  bakes = 0
  size: number
  constructor(size = 1024) {
    this.size = size
  }
  private remember<V>(map: Map<string, V>, key: string, value: V) {
    map.delete(key)
    map.set(key, value)
    if (map.size > this.size) map.delete(map.keys().next().value!)
  }
  get(
    id: string | undefined,
    cells: readonly Cell[],
    genome: readonly Cell[] | undefined,
    style: string,
    seconds: number,
    bake: (pose: readonly Cell[]) => B,
  ): B {
    const rest = restPose(cells, genome),
      pose = cartesian(cells)
    const key = style + '|' + keyOf(rest)
    const resting = () => {
      let body = this.shared.get(key)
      if (body === undefined) {
        body = bake(rest)
        this.bakes++
      }
      this.remember(this.shared, key, body)
      return body
    }
    const toRest = shift(pose, rest)
    if (id === undefined || toRest <= drift) return resting()
    // La cottura propria resta in memoria anche quando il corpo torna a riposo,
    // così un corpo che oscilla attorno alla soglia non sfugge al limite di frequenza.
    const slot = this.slots.get(id)
    if (slot && slot.key === key) {
      const toSlot = shift(pose, slot.pose)
      if (toSlot <= drift) {
        this.remember(this.slots, id, slot)
        return slot.body
      }
      // Entro il limite si mostra la cottura più vicina fra la propria e quella a riposo.
      if (seconds >= slot.at && seconds - slot.at < 1 / rate) {
        this.remember(this.slots, id, slot)
        return toSlot < toRest ? slot.body : resting()
      }
    }
    // Le cellule vive cambiano sul posto: la posa cotta va copiata.
    const body = bake(pose.map((c) => ({ ...c })))
    this.bakes++
    this.remember(this.slots, id, { key, pose: pose.map(({ x, y }) => ({ x, y })), body, at: seconds })
    return body
  }
}
