import test from 'node:test'
import assert from 'node:assert/strict'
import { Routine, type Mind, type Scene } from '../src/view/guest.ts'

const land: Scene = { from: 60, to: 262, water: 105, food: 205 }
const pond: Scene = { from: 82, to: 186, water: 128, food: 214, pool: { from: 82, to: 174 } }
const mind = (more: Partial<Mind> = {}): Mind => ({
  water: 1, food: 1, hydration: 100, energy: 100, health: 100, night: false, reach: 14, ...more,
})
function dice(seed = 7) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
function watch(scene: Scene, m: Mind, seconds = 600) {
  const r = new Routine(scene, dice())
  const time: Record<string, number> = {}
  for (let i = 0; i < seconds * 12; i++) {
    r.step(1 / 12, m)
    assert.ok(r.x >= scene.from && r.x <= scene.to, 'fuori dalla serra: ' + r.x)
    if (r.act === 'rest' && i > 12 * 5 && scene === land)
      for (const bowl of [land.water, land.food]) assert.ok(Math.abs(r.x - bowl) > 20, 'copre la ciotola')
    time[r.act] = (time[r.act] ?? 0) + 1 / 12
  }
  return time
}

test('di giorno beve, mangia, passeggia e riposa, senza uscire dalla serra', () => {
  for (const scene of [land, pond]) {
    const time = watch(scene, mind({ hydration: 80, energy: 80 }))
    for (const act of ['drink', 'eat', 'walk', 'rest']) assert.ok(time[act] > 5, act)
    assert.equal(time.sleep, undefined)
    assert.equal(time.wait, undefined)
  }
})
test('di notte dorme quasi sempre', () => {
  assert.ok(watch(land, mind({ night: true })).sleep > 400)
})
test('a ciotola vuota aspetta lì davanti e non finge di bere', () => {
  const time = watch(land, mind({ water: 0, hydration: 10 }))
  assert.equal(time.drink, undefined)
  assert.ok(time.wait > 100)
})
test('nella vasca quasi vuota beve dove c’è ancora acqua', () => {
  const r = new Routine(pond, dice())
  const low = mind({ water: 0.1, shore: 25 })
  r.x = pond.to
  r.call('water', low)
  for (let i = 0; i < 12 * 15 && r.act !== 'drink'; i++) r.step(1 / 12, low)
  assert.equal(r.act, 'drink')
  assert.ok(Math.abs(r.x - pond.water) <= 19)
})
test('quando la ciotola si riempie ci va, le si mette accanto e la guarda', () => {
  const r = new Routine(land, dice())
  r.call('water', mind())
  for (let i = 0; i < 12 * 15 && r.act !== 'drink'; i++) r.step(1 / 12, mind())
  assert.equal(r.act, 'drink')
  assert.equal(Math.abs(r.x - land.water), 29)
  assert.equal(r.way, Math.sign(land.water - r.x))
})
