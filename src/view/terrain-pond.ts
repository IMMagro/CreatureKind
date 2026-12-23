import { shape, type Shape } from './terrain-flora.ts'

const pack = (c: number) => ((255 << 24) | ((c & 255) << 16) | (c & 0xff00) | (c >> 16)) >>> 0
const packed = (list: number[]) => Uint32Array.from(list, pack)
// Lo shader dell'acqua riconosce queste piante dal colore: il blu resta sotto 0x78 e sotto il verde.
const rushes = packed([0x24564b, 0x2f6b4a, 0x4b8650, 0x7ba359, 0x7d4c38])
const pads = packed([0x1e6a62, 0x27775c, 0x388a5b, 0x55a064, 0x7db56f])

// La tinta 4 è la spiga bruna, non una luce.
export const reeds = [
  [
    '      4',
    '   4  4',
    '   4  4  4',
    '   1  1  4',
    ' 3 1 31  1 3',
    '  321 23 23',
    '3 221322322 3',
    ' 32212232123',
    '  112112112',
    '  ...1.11...',
  ],
  ['  4', '  4  4', '  1  4', ' 31 31 3', '3 2123 2', ' 2212212', '  11211', '  .....'],
  ['   3', ' 3 2  3', ' 2 23 2', '  212 2', ' 121211', '  ....'],
].map(shape)

export const lilies = [
  ['   2333', ' 233 3332', ' 2333 2221', ' 22333221', '  122211.', '    ....'],
  ['  333', ' 33322', ' 2 221', '  111.', '   ..'],
  [' 33', '3222', ' 11.'],
].map(shape)
export const lotus = shape(['  4 4', ' 43434', '  434', '   4'])

/** Ciò che serve per piantare: gli stessi attrezzi di `plant` in terrain.ts. */
export type Garden = {
  spots: (every: number, tile: number, use: (x: number, y: number, i: number) => void) => void
  around: (x: number, y: number, r: number) => readonly [number, number]
  put: (x: number, y: number, shape: Shape, colors: Uint32Array) => void
  int: (n: number) => number
  pick: <T>(list: readonly T[]) => T
  index: (x: number, y: number) => number
  tiles: Uint8Array
  distance: ArrayLike<number>
  other: ArrayLike<number>
}

/** Piante d'acqua decorative, cotte nel terreno. */
export function plantPond({ spots, around, put, int, pick, index, tiles, distance, other }: Garden) {
  // Canneti lungo tratti di riva, ninfee poco più al largo.
  spots(1300, 1, (x, y, home) => {
    if (other[home] < 2 || distance[home] > 8) return
    for (let n = 6 + int(14); n > 0; n--) {
      const [px, py] = around(x, y, 24)
      const i = index(px, py)
      if (tiles[i] !== 1 || (distance[i] < 9 && other[i] < 2)) continue
      if (distance[i] > 1 && distance[i] < 6) put(px, py, pick(reeds), rushes)
      else if (distance[i] > 6 && int(3)) {
        put(px, py, pick(lilies), pads)
        if (int(6) === 0) put(px, py - 2, lotus, packed([0, 0, 0, 0xf2c9cf, 0xf4ece4]))
      }
    }
  })
}
