import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Experience } from '../src/engine/experience.ts'
import { W, H } from '../src/engine/terrain.ts'
import { cognition as C } from '../src/engine/config.ts'

test('Personalità riproducibile, memoria privata e riconoscimento per identità', () => {
  const a = new Experience(7),
    b = new Experience(7)
  assert.deepEqual(a.personality, b.personality)
  assert.notDeepEqual(a.personality, new Experience(8).personality)
  assert.ok(Object.values(a.personality).every((x) => x >= 0 && x <= 1))
  const p = { x: 4, y: 1 }
  a.remember('attacker', p, 99)
  p.x = 700
  assert.equal(a.memories[0].x, 4)
  a.remember('attacker', p, 99)
  assert.equal(a.memories.length, 1)
  assert.equal(a.memories[0].x, 700)
  assert.ok(a.recognizes(99) > C.initial.attacker)
  assert.equal(a.recognizes(0), 0)
  assert.equal(b.recognizes(99), 0)
  for (let id = 1; id < 30; id++) a.remember('attacker', p, id)
  assert.equal(a.memories.length, C.capacity)
  assert.ok(a.recognizes(99) > 0)
  assert.equal(a.recognizes(1), 0)
})

test('Il sonno consolida solo ricordi confermati, anche dopo ripristino', () => {
  const a = new Experience(15)
  a.remember('food', { x: W - 3, y: H - 4 })
  a.remember('food', { x: 2, y: 3 })
  a.remember('water', { x: 2, y: 3 })
  assert.equal(a.memories.length, 2)
  const before = a.memories[0].strength
  const clone: Experience = Object.setPrototypeOf(structuredClone(a), Experience.prototype)
  a.sleep()
  clone.sleep()
  assert.deepEqual(clone, a)
  assert.ok(a.memories[0].strength > before && a.memories[0].strength <= 1)
  assert.ok(a.memories[1].strength < C.initial.water)
  for (let i = 0; i < 20; i++) a.sleep()
  assert.equal(a.memories.length, 0)
})

test('Richiamo toroidale su sei ingressi, lateralità coerente con i raggi', () => {
  const a = new Experience(2),
    input = new Float32Array(40).fill(1)
  a.remember('food', { x: 0, y: H - 10 })
  a.remember('water', { x: 0, y: 20 })
  a.remember('danger', { x: 0, y: 0 })
  const p = { x: 0, y: 0 }
  a.recall(p, 0, input)
  assert.ok(input[33] < 0 && input[34] > 0 && input[35] > 0 && input[36] > 0)
  assert.ok(input[37] === 0 && input[38] > 0)
  a.recall(p, Math.PI, input)
  assert.ok(input[33] > 0 && input[35] < 0)
  a.recall({ x: W / 2, y: 0 }, 0, input)
  assert.deepEqual([...input.slice(33, 39)], [0, 0, 0, 0, 0, 0])
  assert.equal(input[32], 1)
  assert.equal(input[39], 1)
})
