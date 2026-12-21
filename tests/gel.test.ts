import test from 'node:test'
import assert from 'node:assert/strict'
import { raster } from '../src/view/gel.ts'
import type { Cell } from '../src/engine/body.ts'

const ring: Cell[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
].map(([x, y]) => ({ x, y, type: 'gut' }))
test('La superficie avvolge tutto il corpo senza tagliare il profilo', () => {
  for (const cells of [ring, Array.from({ length: 16 }, (_, i): Cell => ({ x: -i, y: i, type: 'motor' }))]) {
    const { w, h, pixels } = raster(cells, 0x55ccac, false, 0)
    for (let i = 0; i < w * h; i++) {
      if (i < w || i >= w * (h - 1) || i % w === 0 || i % w === w - 1) assert.equal(pixels[i * 4 + 3], 0)
    }
    assert.ok(pixels.some((v) => v === 255))
  }
})
test('Il contatto unisce il tessuto digestivo e lascia distinti i tessuti diversi', () => {
  const cell: Cell = { x: 0, y: 0, type: 'gut' }
  for (const type of ['gut', 'brain'] as const) {
    const { w, h, pixels, cx, cy } = raster([cell, { x: 1, y: 0, type }], 0xff8945, false, 0)
    const i = 4 * (Math.round(w / 2 - 0.5 - cx + 7.5) + Math.round(h / 2 - 0.5 - cy) * w)
    assert.equal(pixels[i + 3], 255)
    assert.equal(pixels[i + 1] > pixels[i], type === 'gut')
  }
})
test('La superficie dipende dal corpo espresso e dalla specie, senza mutazioni', () => {
  const cells = structuredClone(ring)
  const a = raster(cells, 0x58ddac, false, 0)
  assert.deepEqual(cells, ring)
  assert.deepEqual(a.pixels, raster(ring, 0x58ddac, false, 0).pixels)
  assert.notDeepEqual(a.pixels, raster(ring, 0xbb73fb, false, 0).pixels)
})
