import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decline, hazard, remaining, upkept, wornBy } from '../src/engine/ageing.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation, type Captured, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Inner = { life: number; wear?: number; matureAt: number }
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]
/** Un mondo con una sola creatura e senza cibo. */
function alone(laws = 16) {
  const data = new Simulation(map, 'primordial', laws).exportState()
  data.creatures = [data.creatures[0]]
  data.animalOrder = [data.creatures[0].animal.id]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  inner(sim.creatures[0]).matureAt = Infinity
  return sim
}

test('la morte di vecchiaia non ha una data: metà muore prima della vita attesa, metà dopo', () => {
  const steps = 1000
  const alive = (until: number) => {
    let left = 1
    for (let i = 0; i < until * steps; i++) left *= 1 - hazard(i / steps, 1 / steps)
    return left
  }
  assert.ok(Math.abs(alive(1) - 0.5) < 0.01)
  assert.ok(alive(0.5) > 0.97)
  assert.ok(alive(1.2) > 0.01 && alive(1.2) < 0.1)
})

test('la forza cala poco alla volta', () => {
  assert.ok(decline(0.5) > 0.95 && decline(0.8) < 0.9)
  assert.equal(decline(1), E.elderVigor)
  assert.equal(decline(1.4), E.elderVigor)
})

test('usura e vita che resta si ricavano una dall’altra', () => {
  for (const wear of [0.1, 0.5, 1, 1.2]) assert.ok(Math.abs(wornBy(remaining(wear)) - wear) < 1e-6)
  assert.ok(remaining(1.3) > 0)
})

test('chi ha fame non si ripara: invecchia prima', () => {
  assert.equal(upkept(1.6, 1), 1.6)
  assert.equal(upkept(1.6, 0), E.longevityMin)
  const after = (energy: number) => {
    const sim = alone(),
      c = sim.creatures[0]
    for (let i = 0; i < 10 * HZ; i++) {
      Object.assign(c, { energy, hydration: 90, health: 100 })
      sim.step()
    }
    return inner(c).wear!
  }
  assert.ok(after(8) > after(80) * 1.2)
})

test('guarire lascia un po’ di usura', () => {
  const after = (health: number) => {
    const sim = alone(),
      c = sim.creatures[0]
    c.health = health
    for (let i = 0; i < 5 * HZ; i++) {
      Object.assign(c, { energy: 80, hydration: 90 })
      sim.step()
    }
    return inner(c).wear!
  }
  assert.ok(after(50) > after(100))
})

test('oltre la vecchia data si può ancora vivere, e nei mondi più vecchi no', () => {
  const survives = (laws: number) => {
    const sim = alone(laws),
      c = sim.creatures[0]
    c.age = inner(c).life + 1
    if (laws >= 16) inner(c).wear = 0.6
    Object.assign(c, { energy: 80, hydration: 90, health: 100 })
    sim.step()
    return sim.creatures.length === 1
  }
  assert.equal(survives(16), true)
  assert.equal(survives(15), false)
})

test('un ospite del terrario torna con la vita che gli resta, in un mondo nuovo e in uno vecchio', () => {
  for (const laws of [16, 15]) {
    const from = alone(),
      c = from.creatures[0]
    c.age = 100
    inner(c).wear = 0.9
    for (let i = 0; i < HZ; i++) {
      Object.assign(c, { energy: 80, hydration: 90, health: 100 })
      from.step()
    }
    const left = c.maxAge - c.age
    const guest = from.capture(c.id) as Captured
    const to = new Simulation(map, 'primordial', laws)
    assert.ok(to.release(guest, c.x, c.y))
    const back = to.creatures.at(-1)!
    if (laws >= 16) {
      to.step()
      assert.ok(Math.abs(inner(back).wear! - 0.9) < 0.02)
    } else assert.ok(Math.abs(inner(back).life - back.age - left) < 1)
  }
})
