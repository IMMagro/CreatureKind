import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { sector } from '../src/engine/grid.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'

test('Le carcasse trattengono riserve e cellule, poi restituiscono energia ed escono dalla griglia', () => {
  const sim = new Simulation(new Terrain(42))
  const c = sim.creatures.at(-1)!
  const expected =
    c.energy +
    E.cellEnergy * c.cells.length -
    (E.basalCost * (1 + E.longevityCost * (c.longevity - 1)) +
      (c.cells.some((x) => x.type === 'meat') && !c.cells.some((x) => x.type === 'gut')
        ? E.huntMetabolism
        : 0) +
      c.cells.reduce((s, v) => s + E.cellCost[v.type], 0)) /
      HZ
  for (const a of sim.creatures) a.age = E.lifespan * E.longevityMax * 2
  sim.step()
  const r = sim.remains[0]
  const nearby = () => sim.remainsGrid.nearby[sector(r)].some((b) => b.includes(r))
  assert.ok(nearby())
  assert.ok(Math.abs(r.energy - expected) < 1e-6)
  const total = sim.storedEnergy()
  for (let i = 0; i < E.decaySeconds * HZ; i++) {
    sim.step()
    assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= E.energyBudget)
    if (i + 1 === (E.decaySeconds * HZ) / 2) assert.ok(Math.abs(sim.storedEnergy() - total / 2) < 1e-6)
  }
  assert.equal(sim.storedEnergy(), 0)
  assert.equal(nearby(), false)
  assert.equal(sim.remains.length, 0)
})
