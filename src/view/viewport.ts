import { wrap } from '../engine/terrain.ts'

type Interval = [number, number]

function split(center: number, span: number, size: number): Interval[] {
  if (span >= size) return [[0, size]]
  const start = wrap(center - span / 2, size)
  const end = start + span
  return end <= size
    ? [[start, end]]
    : [
        [start, size],
        [0, end - size],
      ]
}

// Coordinate in pixel della minimappa. Si tagliano solo i lati originali:
// chiudere ogni frammento produrrebbe linee sulla cucitura del toro.
export function drawViewport(
  ctx: Pick<CanvasRenderingContext2D, 'beginPath' | 'moveTo' | 'lineTo' | 'stroke'>,
  x: number,
  y: number,
  width: number,
  height: number,
  w: number,
  h: number,
) {
  // Gli errori di arrotondamento dello zoom minimo possono essere subpixel.
  if (width > w - 1e-8) width = w
  if (height > h - 1e-8) height = h
  const xs = split(x, width, w)
  const ys = split(y, height, h)
  ctx.beginPath()
  for (const sign of [-1, 1]) {
    if (width < w) {
      const edge = sign < 0 ? xs[0][0] : xs.at(-1)![1]
      for (const [a, b] of ys) {
        ctx.moveTo(edge, a)
        ctx.lineTo(edge, b)
      }
    }
    if (height < h) {
      const edge = sign < 0 ? ys[0][0] : ys.at(-1)![1]
      for (const [a, b] of xs) {
        ctx.moveTo(a, edge)
        ctx.lineTo(b, edge)
      }
    }
  }
  ctx.stroke()
}
