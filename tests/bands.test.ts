import assert from 'node:assert/strict'
import test from 'node:test'
import { covering } from '../src/view/covering.ts'

test('le fasce coprono ogni pixel visibile una volta sola e saltano quelli vuoti', () => {
  const w = 60,
    h = 41
  // Un'ellisse con un buco orizzontale: la fascia vuota non deve produrre rettangoli.
  const alpha = (x: number, y: number) =>
    ((x - 30) / 25) ** 2 + ((y - 20) / 18) ** 2 < 1 && !(y >= 12 && y < 24)
  const covered = new Uint8Array(w * h)
  const found = covering(alpha, w, h, 12)
  for (const r of found)
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) covered[y * w + x]++
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      assert.ok(covered[y * w + x] <= 1)
      if (alpha(x, y)) assert.equal(covered[y * w + x], 1)
    }
  assert.equal(found.length, 3)
  assert.ok(covered.reduce((s, n) => s + n, 0) < (w * h) / 2)
})
