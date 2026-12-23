import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Experience } from '../src/engine/experience.ts'
import { customary, habits, inheritNature, type Nature } from '../src/engine/nature.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { rng, Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const calm = { boldness: 0.5, sociability: 0.5, curiosity: 0.5, aggression: 0.5 }
type Inner = {
  sleeping: boolean
  escaping: boolean
  habits?: object
  experience: Experience
  matureAt: number
  brain: { learned: number }
}
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

/** Una creatura sola in un mondo vuoto, con l'indole data. */
function alone(nature: Partial<Nature>, laws = 14) {
  const data = new Simulation(map, 'primordial', laws).exportState()
  data.creatures = [data.creatures[0]]
  data.animalOrder = [data.creatures[0].animal.id]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  const c = sim.creatures[0]
  if (laws >= 14) {
    c.nature = { ...c.nature!, ...nature }
    inner(c).habits = undefined
  }
  Object.assign(c, { energy: 90, hydration: 100 })
  return { sim, c }
}

test('metà del carattere viene dai genitori, il resto è individuale', () => {
  const bold = { ...calm, boldness: 1 },
    shy = { ...calm, boldness: 0 }
  for (let seed = 1; seed < 20; seed++) {
    const free = new Experience(seed).personality.boldness
    const a = new Experience(seed, bold).personality.boldness,
      b = new Experience(seed, shy).personality.boldness
    assert.ok(Math.abs(a - b - E.nature.shared) < 1e-9)
    assert.ok(b <= free && free <= a && a <= 1 && b >= 0)
  }
})

test('ogni tratto viene da un genitore, varia poco e resta fra 0 e 1', () => {
  const low = customary({ boldness: 0, sociability: 0, curiosity: 0, aggression: 0 }),
    high = customary({ boldness: 1, sociability: 1, curiosity: 1, aggression: 1 })
  const random = rng(3)
  const same = inheritNature(low, undefined, random, () => 0)
  assert.deepEqual(same, low)
  let fromFather = 0
  for (let i = 0; i < 400; i++) {
    const child = inheritNature(low, high, random, () => 0)
    assert.ok(child.boldness === 0 || child.boldness === 1)
    fromFather += child.boldness
  }
  assert.ok(fromFather > 150 && fromFather < 250)
  assert.ok(Object.values(inheritNature(high, undefined, random, () => 9)).every((v) => v <= 1))
})

test('i fondatori partono quasi dalle vecchie soglie', () => {
  const h = habits(customary(calm))
  assert.ok(Math.abs(h.drinkBelow - E.drinkBelow) < 1)
  assert.ok(Math.abs(h.sleepAt - E.sleepAt) < 1)
  assert.equal(h.fearSeconds, E.fearSeconds)
  assert.ok(Math.abs(h.mateReserve - E.mateReserve) < 1)
})

test('leggi 14: quando dormire lo decide il gene; nelle leggi 13 la soglia è una', () => {
  const asleep = (nature: Partial<Nature>, laws = 14) => {
    const { sim, c } = alone(nature, laws)
    c.fatigue = 70
    sim.step()
    return inner(c).sleeping
  }
  assert.equal(asleep({ wake: 0 }), true)
  assert.equal(asleep({ wake: 1 }), false)
  assert.equal(asleep({}, 13), false)
})

test('leggi 14: chi vede un pericolo non si addormenta, finché non è sfinito', () => {
  for (const [fatigue, expected] of [
    [97, false],
    [100, true],
  ] as const) {
    const { sim, c } = alone({ wake: 0.5 })
    c.fatigue = fatigue
    inner(c).escaping = true
    ;(sim as unknown as { think(): void }).think = () => {}
    sim.step()
    assert.equal(inner(c).sleeping, expected)
  }
})

test('leggi 14: si impara dalla salute persa anche senza morsi, una volta sola', () => {
  const { sim, c } = alone({})
  for (let i = 0; i < E.thinkEvery; i++) sim.step()
  const before = inner(c).brain.learned
  c.health -= 5
  for (let i = 0; i < E.thinkEvery; i++) sim.step()
  assert.equal(inner(c).brain.learned, before + 1)
})

test('leggi 14: un figlio somiglia alla madre e il salvataggio conserva l’indole', () => {
  const sim = new Simulation(map, 'primordial')
  const known = new Map(sim.creatures.map((c) => [c.id, c.nature!]))
  assert.ok([...known.values()].every(Boolean))
  const saved = Simulation.restore(map, structuredClone(sim.exportState()))
  assert.deepEqual(saved.creatures.map((c) => c.nature), sim.creatures.map((c) => c.nature))
  let births = 0
  for (let i = 0; i < 120 * HZ && births < 5; i++) {
    sim.step()
    for (const c of sim.creatures) {
      if (known.has(c.id)) continue
      known.set(c.id, c.nature!)
      const mother = known.get(c.parent)
      if (!mother || c.father) continue
      births++
      assert.ok(Math.abs(c.nature!.boldness - mother.boldness) < 6 * E.nature.sigma)
    }
  }
  assert.ok(births > 0)
  assert.ok(new Simulation(map, 'primordial', 13).creatures.every((c) => !c.nature))
})
