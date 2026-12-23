import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '../src/engine/config.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

test('chi appartiene a una varietà in attesa, preso e liberato, torna nella sua varietà', () => {
  const sim = new Simulation(new Terrain(42), 'primordial')
  const lineage = (id: number) =>
    sim.exportState().creatures.find((s) => s.animal.id === id)!.internal.lineage
  const waiting = () => sim.creatures.find((c) => lineage(c.id).pending)
  for (let i = 0; i < 10 * 60 && !waiting(); i++) for (let t = 0; t < HZ; t++) sim.step()
  const c = waiting()!
  const own = lineage(c.id)
  assert.ok(sim.release(sim.capture(c.id)!, c.x, c.y))
  assert.equal(lineage(c.id), own)
  assert.ok(own.pending)
})
