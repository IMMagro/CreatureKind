import { test } from 'node:test'
import assert from 'node:assert/strict'
import { drawViewport } from '../src/view/viewport.ts'

function segments(x: number, y: number, width: number, height: number) {
  const lines: number[][] = []
  drawViewport(
    {
      beginPath() {},
      moveTo(a, b) {
        lines.push([a, b])
      },
      lineTo(a, b) {
        lines.at(-1)!.push(a, b)
      },
      stroke() {},
    },
    x,
    y,
    width,
    height,
    100,
    60,
  )
  return lines
}

test('Minimappa: quattro lati al centro, sei tratti su un bordo e otto in un angolo', () => {
  assert.equal(segments(40, 30, 20, 10).length, 4)
  assert.equal(segments(99, 30, 20, 10).length, 6)
  const corners = segments(2, 58, 20, 10)
  assert.equal(corners.length, 8)
  let length = 0
  for (const [a, b, c, d] of corners) {
    assert.ok(a >= 0 && a <= c && c <= 100 && b >= 0 && b <= d && d <= 60)
    assert.ok((a === c && [92, 12].includes(a)) || (b === d && [53, 3].includes(b)))
    length += c - a + d - b
  }
  assert.equal(length, 60)
})

test('Minimappa: nessun bordo fittizio quando si vede un intero asse del mondo', () => {
  assert.deepEqual(segments(31, 25, 100, 10), [
    [0, 20, 100, 20],
    [0, 30, 100, 30],
  ])
  assert.deepEqual(segments(12, 12, 20, 60), [
    [2, 0, 2, 60],
    [22, 0, 22, 60],
  ])
  assert.deepEqual(segments(6, 20, 100 - 1e-12, 60), [])
})
