import test from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { distance, Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)

// Quota di figli con il corpo diverso dalla madre, in un mondo dove tutti partono con lo stesso tasso.
function changed(rate: number) {
  const sim = new Simulation(map, 'primordial')
  const bodies = new Map(sim.creatures.map((c) => [c.id, c.genome]))
  for (const c of sim.creatures) c.mutability = rate
  let births = 0,
    different = 0
  // Dodici minuti: da quando girare costa energia i fondatori si dividono più tardi.
  for (let i = 0; i < 12 * 60 * HZ; i++) {
    sim.step()
    if (i % HZ) continue
    for (const c of sim.creatures) {
      if (bodies.has(c.id)) continue
      const mother = bodies.get(c.parent)
      bodies.set(c.id, c.genome)
      if (!mother || c.father) continue
      births++
      different += Number(distance(mother, c.genome) > 0)
    }
  }
  // Senza stomaco (leggi 3) i fondatori si dividono un po' più tardi: bastano 30 nascite.
  assert.ok(births > 30, String(births))
  return different / births
}

test('si parte da una mutazione ogni 2-3 figli e il tasso si eredita', () => {
  const start = new Simulation(map, 'primordial')
  assert.ok(start.creatures.every((c) => c.mutability === E.founderMutability))
  assert.ok(1 / E.founderMutability >= 2 && 1 / E.founderMutability <= 3)
  const low = changed(0.05),
    normal = changed(E.founderMutability),
    high = changed(0.95)
  assert.ok(low < 0.2, String(low))
  assert.ok(normal > 0.2 && normal < 0.55, String(normal))
  assert.ok(high > 0.6, String(high))
})

test('il tasso di mutazione muta anch’esso, solo nei mondi primordiali', () => {
  const young = new Simulation(map, 'primordial'),
    old = new Simulation(map)
  for (let i = 0; i < 8 * 60 * HZ; i++) {
    young.step()
    if (i < 60 * HZ) old.step()
  }
  const rates = young.creatures.map((c) => c.mutability!)
  assert.ok(new Set(rates).size > 5)
  assert.ok(rates.every((r) => r >= E.mutabilityMin && r <= E.mutabilityMax))
  assert.ok(old.creatures.every((c) => c.mutability === undefined))
})

test('all’inizio ci si riproduce solo per divisione: il sesso richiede una cellula nata per mutazione', () => {
  const sim = new Simulation(map, 'primordial')
  assert.ok(sim.creatures.every((c) => c.genome.every((x) => x.type !== 'repro')))
  let first = 0
  for (let i = 0; i < 8 * 60 * HZ; i++) {
    sim.step()
    if (!first && sim.creatures.some((c) => c.genome.some((x) => x.type === 'repro'))) first = sim.tick
    if (!first) assert.equal(sim.eggs.length + sim.hatches, 0)
  }
  assert.ok(sim.births > 20)
})
