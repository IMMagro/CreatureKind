import { W, H } from './terrain.ts'

export type Point = { x: number; y: number }

/** I lati di un settore coprono il raggio visivo massimo (149 unità).
 * La lista dei 9 settori adiacenti include quelli oltre il bordo toroidale. */
const nx = 40,
  ny = 24
export function sector(p: Point) {
  return Math.floor(p.y / (H / ny)) * nx + Math.floor(p.x / (W / nx))
}

export class Grid<T extends Point> {
  private buckets = Array.from({ length: nx * ny }, (): T[] => [])
  nearby = this.buckets.map((_, i) => {
    const adjacent: T[][] = []
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = ((i % nx) + dx + nx) % nx
        const y = (Math.floor(i / nx) + dy + ny) % ny
        adjacent.push(this.buckets[y * nx + x])
      }
    }
    return adjacent
  })

  /** I 16 settori attorno ai 9 adiacenti: con quelli si vede ogni punto entro 300 unità. */
  beyond(p: Point) {
    const i = sector(p),
      far: T[][] = []
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) continue
        const x = ((i % nx) + dx + nx) % nx
        const y = (Math.floor(i / nx) + dy + ny) % ny
        far.push(this.buckets[y * nx + x])
      }
    return far
  }

  // L'ordine interno decide quale preda vicina viene incontrata per prima.
  ordered() {
    return this.buckets.flat()
  }
  add(p: T) {
    this.buckets[sector(p)].push(p)
  }

  remove(p: T, previous = sector(p)) {
    const bucket = this.buckets[previous]
    const index = bucket.indexOf(p)
    if (index >= 0) {
      bucket[index] = bucket[bucket.length - 1]
      bucket.pop()
    }
  }
}
