import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ, DAY, light } from '../src/engine/config.ts'
import { look, type Visible } from '../src/engine/brain.ts'
import { Grid } from '../src/engine/grid.ts'
import { inheritNature, type Nature } from '../src/engine/nature.ts'
import { clarity, drowsiness, sharpness } from '../src/engine/sight.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Inner = { sleeping: boolean }
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

test('di notte si vede meno, e nessun occhio è il migliore sia di giorno sia di notte', () => {
  for (const night of [0, 0.25, 0.5]) assert.ok(clarity(0, night, false) < clarity(1, night, false))
  assert.ok(clarity(1, 0, false) > clarity(1, 1, false))
  assert.ok(clarity(0, 1, false) > clarity(0, 0, false))
  assert.ok(clarity(1, 0, true) < clarity(1, 0, false))
  for (const sky of [0, 0.5, 1])
    for (const night of [0, 0.5, 1]) assert.ok(clarity(sky, night, true) > 0 && clarity(sky, night, false) <= 1)
})

test('con un occhio solo il cibo si vede più lontano di un animale', () => {
  assert.ok(sharpness(1) < sharpness(2) && sharpness(2) < sharpness(3))
  assert.equal(sharpness(5), 1)
  const range = 100
  const seen = (distance: number, sharp: number) => {
    const me: Visible = { x: 500, y: 500, species: 'a' },
      food = new Grid<Visible>(),
      others = new Grid<Visible>(),
      input = new Float32Array(44)
    food.add({ x: 500 + distance, y: 500 })
    others.add({ x: 500 + distance, y: 500, species: 'b', armed: true })
    look(me, 0, range, map, food, others, input, undefined, [0], undefined, true, () => 1, sharp)
    return { food: input[2] > 0, animal: input[25] > 0, threat: input[30] > 0 }
  }
  assert.deepEqual(seen(80, sharpness(1)), { food: true, animal: false, threat: false })
  assert.deepEqual(seen(80, 1), { food: true, animal: true, threat: true })
  assert.deepEqual(seen(40, sharpness(1)), { food: true, animal: true, threat: true })
})

test('leggi 15: ognuno si addormenta prima nelle ore sbagliate per i suoi occhi', () => {
  assert.ok(drowsiness(0, 0) > drowsiness(1, 0) && drowsiness(1, 1) > drowsiness(0, 1))
  const midnight = Array.from({ length: DAY * HZ }, (_, t) => t).find((t) => light(t) === 0 && light(t + 5) === 0)!
  const noon = Array.from({ length: DAY * HZ }, (_, t) => t).find((t) => light(t) === 1 && light(t + 5) === 1)!
  const asleep = (tick: number, night: number, laws = 15) => {
    const data = new Simulation(map, 'primordial', laws).exportState()
    data.creatures = [data.creatures[0]]
    data.animalOrder = [data.creatures[0].animal.id]
    data.food = data.foodOrder = []
    const sim = Simulation.restore(map, data)
    sim.tick = tick
    const c = sim.creatures[0]
    if (c.nature) c.nature = { ...c.nature, wake: 0.9, night }
    Object.assign(c, { energy: 90, hydration: 100, fatigue: 80 })
    ;(inner(c) as { habits?: object }).habits = undefined
    sim.step()
    return inner(c).sleeping
  }
  assert.equal(asleep(midnight, 0), true)
  assert.equal(asleep(noon, 0), false)
  assert.equal(asleep(midnight, 1), false)
  assert.equal(asleep(noon, 1), true)
  assert.equal(asleep(midnight, 0, 14), false)
})

test('chi viene dalle leggi 14 riceve il tratto nuovo dei fondatori', () => {
  const old = { boldness: 0.5, sociability: 0.5, curiosity: 0.5, aggression: 0.5, thirst: 0.9, wake: 0.9, fright: 0.5, patience: 0.4 }
  assert.equal(inheritNature(old as Nature, undefined, () => 0.5, () => 0).night, E.nature.founder.night)
})
