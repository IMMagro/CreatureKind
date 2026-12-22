import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '../src/engine/config.ts'
import { Simulation, type Captured } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Old = { creature: Record<string, unknown>; internal: Record<string, unknown> }

// I campi che mancano a chi è entrato in serra con una versione precedente del gioco.
const versions: Record<string, (guest: Old) => void> = {
  'prima degli urti': ({ internal }) => {
    delete internal.impactX
    delete internal.impactY
  },
  'prima della rotazione per momenti': ({ internal }) => {
    delete internal.omega
    const { mass, area } = internal.hull as Record<string, unknown>
    internal.hull = { mass, area }
    internal.spin = 0.1
  },
  'prima della locomozione per forze': ({ internal }) => {
    for (const k of ['impactX', 'impactY', 'vx', 'vy', 'omega', 'hull', 'surface', 'eyes']) delete internal[k]
    Object.assign(internal, { pushX: 1, pushY: 1 })
  },
  'prima della longevità e dell’esperienza': ({ creature, internal }) => {
    for (const k of ['longevity', 'aquatic', 'vigor', 'stage', 'maxAge', 'hybrid']) delete creature[k]
    for (const k of ['upkeep', 'experience']) delete internal[k]
  },
}
for (const [name, age] of Object.entries(versions))
  test(`un ospite catturato ${name} torna nel mondo e ci vive`, () => {
    const sim = new Simulation(map)
    const c = sim.creatures[0]
    const guest = sim.capture(c.id)! as unknown as Old
    age(guest)
    assert.ok(sim.release(guest as unknown as Captured, c.x, c.y))
    const back = sim.creatures.at(-1)!
    for (let i = 0; i < 5 * HZ; i++) sim.step()
    for (const k of ['x', 'y', 'angle', 'energy', 'health', 'vigor', 'maxAge', 'longevity'] as const)
      assert.ok(Number.isFinite(back[k]), k)
    assert.ok(back.cells.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)))
    assert.ok(Number.isFinite(sim.totalEnergy()))
    const { internal } = sim.exportState().creatures.find((s) => s.animal === back)!
    for (const k of ['pushX', 'pushY', 'spin']) assert.ok(!(k in internal), k)
  })
