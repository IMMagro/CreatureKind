import { adjacent, cartesian, type Cell } from '../engine/body.ts'

export const tissue = {
  gut: 0x85e34e,
  meat: 0xff625a,
  brain: 0xbb78f2,
  signal: 0x50e3ff,
  motor: 0xffcf46,
} as const

// Usiamo solo il corpo espresso. Nessun flusso o organo ipotetico nello snapshot.
// Il centro del maggiore arco libero è continuo anche quando il corpo curva.
export function outward(cells: readonly Cell[], index: number) {
  const origin = cells[index]
  const angles: number[] = []
  for (let j = 0; j < cells.length; j++) {
    if (index === j) continue
    const a = Math.max(index, j),
      b = Math.min(index, j)
    if (!bonded(cells[a], cells[b], b)) continue
    angles.push(Math.atan2(cells[j].y - origin.y, cells[j].x - origin.x))
  }
  if (!angles.length) return 0
  angles.sort((a, b) => a - b)
  let gap = 0,
    axis = 0
  for (let i = 0; i < angles.length; i++) {
    const width = (angles[i + 1] ?? angles[0] + 2 * Math.PI) - angles[i]
    if (width > gap) {
      gap = width
      axis = angles[i] + width / 2
    }
  }
  return gap < 1.17 ? null : axis % (2 * Math.PI)
}
function bonded(a: Cell, b: Cell, index: number) {
  return a.bonds === undefined ? adjacent(a, b) : !!(a.bonds & (1 << index))
}
export function anatomyView(input: readonly Cell[]) {
  const cells = cartesian(input)
  const contacts: [number, number][] = []
  const links: { a: number; b: number; color: number }[] = []
  const mouths = new Map<number, number | null>()
  for (let a = 0; a < cells.length; a++) {
    const cell = cells[a]
    if (cell.type === 'mouth') mouths.set(a, outward(cells, a))
    for (let b = 0; b < a; b++) {
      const other = cells[b]
      if (!bonded(cell, other, b)) continue
      contacts.push([a, b])
      if (cell.type === other.type && cell.type in tissue) {
        links.push({ a, b, color: tissue[cell.type as keyof typeof tissue] })
      } else if (cell.type === 'mouth' || other.type === 'mouth') {
        const target = cell.type === 'mouth' ? other : cell
        if (target.type === 'gut' || target.type === 'meat') links.push({ a, b, color: 0xff9871 })
      }
    }
  }
  return { contacts, links, mouths }
}
