import test from 'node:test'
import assert from 'node:assert/strict'
import { UNITS_PER_MM } from '../src/engine/config.ts'
import { H, W } from '../src/engine/terrain.ts'
import { bodyLength, millimetres, ruler } from '../src/view/ruler.ts'

test('il righello sceglie una misura tonda che entra nello spazio, a ogni zoom', () => {
  assert.deepEqual([W / UNITS_PER_MM, H / UNITS_PER_MM], [64, 36])
  for (let scale = 0.02; scale < 4; scale *= 1.3) {
    const { mm, width } = ruler(scale, 110)
    assert.ok(width <= 110 && width > 40, `${scale} ${mm} ${width}`)
    assert.ok(Math.abs(width - mm * UNITS_PER_MM * scale) < 1e-9)
  }
  assert.equal(millimetres(0.5), '0,5 mm')
  assert.equal(millimetres(10), '10 mm')
})

test('la misura di un corpo va da una punta della membrana all’altra e cresce con lui', () => {
  const cells = [0, 1, 2].map((x) => ({ type: 'core' as const, x, y: 0, radius: 0.5 }))
  // Due passi da 15 unità più due semimembrane da 10,875.
  assert.ok(Math.abs(bodyLength(cells) - 0.5175) < 1e-9)
  assert.ok(Math.abs(bodyLength(cells, 0.5) - 0.5175 / 2) < 1e-9)
})
