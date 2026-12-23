import test from 'node:test'
import assert from 'node:assert/strict'
import { berries, growPlant, plantHeight, plantWidth, type Flora } from '../src/view/flora.ts'

const plain: Flora = {
  id: 6,
  color: 0x4fa84a,
  aquatic: 0,
  size: 0.6,
  thorns: 0,
  toxin: 0,
  fruit: 0,
  spread: { water: 0, wind: 0, animal: 1 },
}
const solid = (p: Uint32Array) => p.reduce((n, c) => n + +((c & 255) === 255), 0)
const count = (p: Uint32Array, color: number) => p.reduce((n, c) => n + +(c >>> 8 === color), 0)

test('Il disegno di una stirpe è stabile e cambia con i tratti', () => {
  assert.deepEqual(growPlant(plain, 2, 0), growPlant(plain, 2, 0))
  assert.notDeepEqual(growPlant(plain, 2, 0), growPlant(plain, 2, 1))
  const thorny = growPlant({ ...plain, thorns: 0.9 }, 2, 0)
  assert.equal(count(growPlant(plain, 2, 0), 0xfff1d6), 0)
  assert.ok(count(thorny, 0xfff1d6) > 4)
  const fruit = growPlant({ ...plain, fruit: 0.7 }, 2, 0)
  assert.ok(berries.some((color) => count(fruit, color) > 4))
})

test('Crescere aggiunge pixel, essere brucata li toglie', () => {
  const whole = solid(growPlant(plain, 2, 0))
  assert.ok(solid(growPlant(plain, 1, 0)) < whole)
  const bitten = solid(growPlant(plain, 2, 0, 1))
  assert.ok(bitten < whole)
  assert.ok(solid(growPlant(plain, 2, 0, 2)) < bitten)
})

test('Il plancton galleggia senza ombra e, brucato, si dirada senza sparire', () => {
  const plankton = { ...plain, aquatic: 0.95, size: 0.06, spread: { water: 0.85, wind: 0.1, animal: 0.05 } }
  const sizes = [0, 1, 2].map((bite) => {
    const pixels = growPlant(plankton, 2, 0, bite)
    assert.ok(pixels.every((c) => (c & 255) === 0 || (c & 255) === 255))
    return solid(pixels)
  })
  assert.ok(sizes[0] > sizes[1] && sizes[1] > sizes[2] && sizes[2] > 0)
})

test('Qualunque combinazione estrema resta visibile e dentro il riquadro', () => {
  for (let n = 0; n < 128; n++) {
    const bit = (k: number) => +!!(n & (1 << k))
    const spread = { water: bit(5), wind: 1 - bit(5), animal: 0 }
    const extreme = {
      ...plain,
      id: n,
      aquatic: bit(0),
      size: bit(1),
      thorns: bit(2),
      toxin: bit(3),
      fruit: bit(4),
      spread,
    }
    for (const stage of [1, 2] as const) {
      const pixels = growPlant(extreme, stage, bit(6))
      assert.equal(pixels.length, plantWidth * plantHeight)
      assert.ok(solid(pixels) >= 6, `quasi vuota: ${n} ${stage}`)
    }
  }
})
