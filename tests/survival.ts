import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'

// Nessun orologio reale o intervento esterno: gli stessi passi del worker.
for (const seed of [42, 20261220, 817]) {
  const sim = new Simulation(new Terrain(seed))
  let min = sim.creatures.length,
    max = min
  for (let t = 0; t < 30 * 60 * HZ; t++) {
    sim.step()
    const n = sim.creatures.length
    min = Math.min(min, n)
    max = Math.max(max, n)
    assert.ok(n > 0, 'Estinzione al tick ' + sim.tick + ', seme ' + seed)
    assert.equal(n, E.founders + sim.births - sim.deaths)
    if (t % HZ === 0) {
      const energy = sim.creatures.reduce((total, c) => total + c.energy, sim.food.length * E.algaeEnergy)
      assert.ok(energy <= E.energyBudget)
      assert.ok(sim.food.length <= E.maxAlgae)
    }
  }
  const generation = Math.max(...sim.creatures.map((c) => c.generation))
  assert.ok(generation > 1)
  assert.ok(sim.creatures.every((c) => c.parent > 0))
  console.log({
    seed,
    minutes: sim.tick / HZ / 60,
    min,
    max,
    final: sim.creatures.length,
    generation,
    births: sim.births,
    deaths: sim.deaths,
  })
}
