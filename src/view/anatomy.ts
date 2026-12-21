import type { Cell } from '../engine/body.ts'

const faces = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
]
export const tissue = {
  gut: 0x85e34e,
  meat: 0xff625a,
  brain: 0xbb78f2,
  signal: 0x50e3ff,
  motor: 0xffcf46,
} as const

// Usiamo solo il corpo espresso. Nessun flusso o organo ipotetico nello snapshot.
export function anatomyView(cells: readonly Cell[]) {
  const contacts: [number, number][] = []
  const links: { a: number; b: number; color: number }[] = []
  const mouths = new Map<number, number | null>()
  for (let a = 0; a < cells.length; a++) {
    const cell = cells[a]
    if (cell.type === 'mouth') {
      // Scegli una faccia libera rivolta lontano dalle altre cellule.
      // Se sono tutte occupate, la mandibola rimane interna.
      let best = -Infinity,
        direction: number | null = null
      for (let i = 0; i < faces.length; i++) {
        const [u, v] = faces[i]
        let score = 0
        for (const other of cells) {
          const x = other.x - cell.x - u,
            y = other.y - cell.y - v
          if (!x && !y) {
            score = -Infinity
            break
          }
          score -= 1 / (x * x + x * y + y * y)
        }
        if (score > best) {
          best = score
          direction = (i * Math.PI) / 3
        }
      }
      mouths.set(a, direction)
    }
    for (let b = 0; b < a; b++) {
      const other = cells[b]
      const x = other.x - cell.x,
        y = other.y - cell.y
      if (x * x + x * y + y * y !== 1) continue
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
