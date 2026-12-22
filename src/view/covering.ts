/** Righe di ogni fascia: più sottili seguono meglio la sagoma, ma sono più sprite. */
const ROWS = 12

/** Rettangoli che coprono tutti i pixel visibili di un'immagine, uno per fascia orizzontale. */
export function covering(
  alpha: (x: number, y: number) => boolean,
  width: number,
  height: number,
  rows = ROWS,
) {
  const found: { x: number; y: number; w: number; h: number }[] = []
  for (let from = 0; from < height; from += rows) {
    let left = width,
      right = -1,
      top = height,
      bottom = -1
    for (let y = from; y < Math.min(height, from + rows); y++)
      for (let x = 0; x < width; x++) {
        if (!alpha(x, y)) continue
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = y
      }
    if (right >= 0) found.push({ x: left, y: top, w: right - left + 1, h: bottom - top + 1 })
  }
  return found
}
