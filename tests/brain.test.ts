import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Brain } from '../src/engine/brain.ts'
import { rng } from '../src/engine/terrain.ts'
test('La rete cresce e si riduce conservando le connessioni comuni', () => {
  const a = new Brain(1, rng(77))
  const b = new Brain(2, () => 0.5, a, undefined, false, 0)
  assert.deepEqual(b.genome.slice(0, a.genome.length), a.genome)
  assert.ok(b.genome.slice(a.genome.length).every((x) => Math.abs(x) < 0.05))
  assert.deepEqual(new Brain(1, () => 0.5, b, undefined, false, 0).genome, a.genome)
  assert.notDeepEqual(new Brain(1, rng(1), a).genome, a.genome)
  assert.equal(new Brain(10, rng(2)).memory.length, 24)
  a.senses[0] = 1
  a.decide()
  assert.ok(a.turn < 0)
  a.genome.fill(0)
  a.decide()
  assert.deepEqual([...a.outputs], [0, 0, 0, 0, 0, 0])
})
