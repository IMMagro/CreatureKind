import test from 'node:test'
import assert from 'node:assert/strict'
import { Diary } from '../src/journal.ts'
import type { Entry } from '../src/protocol.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { Simulation } from '../src/engine/simulation.ts'

test('Il diario annota ibridi, specie confermate e uova mangiate una sola volta, anche dopo il ripristino', () => {
  const events: Entry[] = []
  const world = {
    tick: 0,
    births: 0,
    bites: 0,
    hatches: 0,
    eggsEaten: 0,
    hybrids: 0,
    speciations: 0,
    creatures: [],
    eggs: [{}],
  }
  const diary = new Diary(world, events)
  Object.assign(world, { tick: 7, hybrids: 2, eggsEaten: 1, speciations: 1 })
  diary.step(world)
  const messages = events.filter((entry) => entry.tick === 7).map((entry) => entry.text)
  assert.equal(messages.length, 3)
  for (const phrase of ['ibrido', 'specie confermata', 'uovo mangiato'])
    assert.ok(messages.some((text) => text.includes(phrase)))
  const restored = new Diary(world, events)
  Object.assign(world, { tick: 8, hybrids: 4, eggsEaten: 2, speciations: 2 })
  restored.step(world)
  assert.equal(events.length, 4)
})

test('Un ibrido salvato prima della nuova scheda resta riconoscibile nello snapshot', () => {
  const map = new Terrain(42)
  const saved = structuredClone(new Simulation(map).exportState())
  const first = saved.creatures[0]
  first.internal.hybrid = true
  Reflect.deleteProperty(first.animal, 'hybrid')
  const animals = structuredClone(Simulation.restore(map, saved).creatures)
  assert.equal(animals[0].hybrid, true)
  assert.equal(animals[1].hybrid, false)
})
