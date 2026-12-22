import test from 'node:test'
import assert from 'node:assert/strict'
import { type Kind } from '../src/engine/body.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()

// Quanto sente davanti a sé, sola con una carcassa o un'alga, una creatura con questi organi al posto dello stomaco.
function smell(diet: Kind[], food: 'carcass' | 'alga') {
  const data = structuredClone(mature)
  const c = data.creatures.find(
    ({ internal: { counts } }) => counts.eye && counts.gut && !counts.meat && !counts.mouth,
  )!
  Object.assign(c.animal, { id: 4, x: 500, y: 500, angle: 0, hydration: 100, energy: 70 })
  c.internal.eyes = [0]
  delete c.internal.counts.gut
  for (const kind of diet) c.internal.counts[kind] = 1
  c.internal.guts = diet.includes('gut') ? 1 : 0
  data.creatures = [c]
  data.animalOrder = [4]
  data.food = data.foodOrder = []
  const point = { x: 560, y: 500 }
  if (food === 'alga') data.food = data.foodOrder = [{ ...point, index: 0, born: 0 }]
  else data.remains = data.remainsOrder = [{ ...point, energy: 20, initial: 20, born: 0 }]
  const sim = Simulation.restore(map, data)
  for (let i = 0; i < 4; i++) sim.step()
  return Math.max(...sim.activity(4)!.senses.slice(0, 5))
}

test('ognuno sente il cibo che sa digerire, gli onnivori sia le alghe sia le carcasse', () => {
  assert.ok(smell(['gut', 'meat'], 'carcass') > 0)
  assert.ok(smell(['gut', 'meat'], 'alga') > 0)
  assert.ok(smell(['meat'], 'carcass') > 0)
  assert.equal(smell(['meat'], 'alga'), 0)
  assert.ok(smell(['gut'], 'alga') > 0)
  assert.equal(smell(['gut'], 'carcass'), 0)
})
