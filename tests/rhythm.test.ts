import test from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Inner = {
  weather: { zones: { temperature: number }[] }
  rhythm(p: { x: number; y: number }): number
  reach(c: Creature, command: number): number
  advance(c: Creature): boolean
  defecate(c: Creature): void
  osmosis(c: Creature): void
  ledger: { metabolized: number }
}
const world = (temperature: number, laws = 8) => {
  const sim = new Simulation(map, 'primordial', laws)
  const w = sim as unknown as Inner
  for (const z of w.weather.zones) z.temperature = temperature
  return { sim, w, c: sim.creatures[0] }
}

test('leggi 8: il ritmo raddoppia ogni dieci gradi, entro i limiti', () => {
  const at = (t: number, laws?: number) => {
    const { w, c } = world(t, laws)
    return w.rhythm(c)
  }
  const { reference, range } = E.rhythm
  assert.equal(at(reference), 1)
  assert.ok(Math.abs(at(reference - 10) - 0.5) < 1e-9)
  assert.equal(at(-30), range[0])
  assert.equal(at(60), range[1])
  assert.equal(at(-30, 7), 1)
})

test('leggi 8: al freddo si consuma meno e ci si muove più piano, ma si invecchia uguale', () => {
  const second = (temperature: number, laws?: number) => {
    const { w, c } = world(temperature, laws)
    const speed = w.reach(c, 1)
    const age = c.age,
      before = w.ledger.metabolized
    w.advance(c)
    return { speed, aged: c.age - age, burned: w.ledger.metabolized - before }
  }
  const cold = second(4),
    mild = second(16)
  assert.ok(cold.burned < mild.burned * 0.7, `${cold.burned} ${mild.burned}`)
  assert.ok(cold.speed < mild.speed * 0.9)
  assert.equal(cold.aged, mild.aged)
  // Prima il freddo faceva solo spendere di più.
  assert.ok(second(-5, 7).burned > second(16, 7).burned)
  assert.equal(second(-5, 7).speed, second(16, 7).speed)
})

test('leggi 8: una carcassa al freddo dura di più e non perde energia nel conto', () => {
  const rot = (temperature: number) => {
    const { sim, w, c } = world(temperature)
    c.health = 0
    sim.step()
    const r = sim.remains[0]
    // Il clima cambia dopo: il ritmo resta quello di quando è caduta.
    for (let i = 0; i < 20 * HZ && r.energy > 0; i++) {
      for (const z of w.weather.zones) z.temperature = temperature
      sim.step()
    }
    return { rot: r.rot!, left: r.energy / r.initial }
  }
  const cold = rot(2),
    warm = rot(24)
  assert.ok(cold.rot < 0.5 && warm.rot > 1.5)
  assert.ok(cold.left > warm.left)
})
