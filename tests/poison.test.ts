import test from 'node:test'
import assert from 'node:assert/strict'
import { Experience } from '../src/engine/experience.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { HZ } from '../src/engine/config.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()

// Un cacciatore e una preda vicini, da soli in un mondo con le regole primordiali.
function encounter(toxin: number, brains = 1, tastes?: Experience['tastes']) {
  const data = structuredClone(mature)
  data.primordial = true
  data.laws = 2
  const hunter = data.creatures.find(
    (c) => c.internal.counts.meat && c.internal.counts.mouth && c.internal.counts.eye,
  )!
  // Senza corazza: il morso, e quindi la dose di veleno, resta intero.
  const target = data.creatures.find(
    ({ internal: { counts } }) => counts.gut && !counts.meat && !counts.mouth && !counts.armor,
  )!
  const common = { y: 500, hydration: 100, aquatic: 0.12 }
  Object.assign(hunter.animal, common, { id: 3, x: 540, energy: 60, angle: Math.PI })
  Object.assign(target.animal, common, { id: 4, x: 500, energy: 70, angle: 0 })
  if (toxin) Object.assign(target.animal, { toxin, venom: true })
  hunter.internal.counts.brain = brains
  if (tastes) hunter.internal.experience.tastes = tastes
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  return { sim, hunter: sim.creatures[0], prey: sim.creatures[1] }
}
const run = (sim: Simulation, ticks: number) => {
  for (let i = 0; i < ticks; i++) sim.step()
}

test('la carne velenosa fa ammalare a poco a poco chi la mangia', () => {
  const safe = encounter(0),
    toxic = encounter(0.8)
  for (const { sim } of [safe, toxic]) run(sim, 20)
  assert.equal(safe.sim.bites, 1)
  assert.equal(toxic.sim.bites, 1)
  assert.equal(safe.hunter.health, 100)
  const early = toxic.hunter.toxicity!
  assert.ok(early > 0)
  // Appena mangiata è quasi innocua: il veleno è ancora nell'intestino.
  run(toxic.sim, 2 * HZ)
  assert.ok(toxic.hunter.health > 98)
  // Poi passa nel sangue: il danno e la debolezza arrivano dopo.
  for (const { sim } of [safe, toxic]) run(sim, 20 * HZ)
  assert.ok(toxic.hunter.toxicity! > early)
  assert.ok(toxic.hunter.health < 90)
  assert.ok(toxic.hunter.fitness < 0.8)
  assert.equal(safe.hunter.health, 100)
  assert.equal(safe.hunter.toxicity, undefined)
})

test('chi si è avvelenato impara a evitare quella preda, se ha un cervello', () => {
  const learned = (brains: number) => {
    const { sim, prey } = encounter(0.8, brains)
    run(sim, 20)
    return sim.activity(3)!.tastes.find((t) => t.color === prey.color)?.aversion ?? 0
  }
  assert.ok(learned(1) > 0.8)
  assert.equal(learned(0), 0)
  // Con il disgusto già imparato non morde; una preda di altro colore sì.
  const { prey } = encounter(0.8)
  const wary = encounter(0.8, 1, [{ color: prey.color, aversion: 0.9 }])
  run(wary.sim, 20)
  assert.equal(wary.sim.bites, 0)
  assert.ok(wary.sim.refusals > 0)
  const other = encounter(0.8, 1, [{ color: prey.color ^ 0xff, aversion: 0.9 }])
  run(other.sim, 20)
  assert.equal(other.sim.bites, 1)
})

test('la fame vince sul disgusto', () => {
  const { prey } = encounter(0.8)
  const hungry = encounter(0.8, 1, [{ color: prey.color, aversion: 0.9 }])
  hungry.hunter.energy = 8
  run(hungry.sim, 20)
  assert.equal(hungry.sim.bites, 1)
})

test('il gusto ha posto per tante prede quante cellule cerebrali, e si attenua', () => {
  const mind = new Experience(1)
  mind.taste(1, 3, 1)
  mind.taste(2, 6, 1)
  assert.equal(mind.aversion(1), 0)
  // Un'esperienza più lieve non scaccia quella più forte.
  mind.taste(3, 3, 1)
  assert.equal(mind.aversion(3), 0)
  assert.equal(mind.aversion(2), 0.5)
  mind.taste(2, 0, 1)
  assert.ok(mind.aversion(2) < 0.5)
  for (let i = 0; i < 30; i++) mind.sleep()
  mind.taste(2, 0, 1)
  assert.equal(mind.aversion(2), 0)
})

test('il veleno compare da zero, per mutazione', () => {
  const sim = new Simulation(map, 'primordial')
  assert.ok(sim.creatures.every((c) => !c.toxin))
  let found = false
  // Compare in un figlio su 25: il minuto dipende dalla storia del mondo.
  for (let i = 0; i < 25 * 60 * HZ && !found; i++) {
    sim.step()
    if (i % HZ === 0) found = sim.creatures.some((c) => (c.toxin ?? 0) > 0)
  }
  assert.ok(found)
})

test('anche una carcassa velenosa fa male, e la si riconosce', () => {
  const { sim, hunter, prey } = encounter(0.8)
  prey.health = 0
  hunter.energy = 50
  run(sim, 30)
  assert.equal(sim.bites, 0)
  assert.ok(sim.poisonings > 0)
  assert.ok(sim.activity(3)!.tastes.some((t) => t.color === prey.color))
})

test('il veleno passa ai figli con piccole variazioni', () => {
  const sim = new Simulation(map, 'primordial')
  const first = new Set(sim.creatures.map((c) => c.id))
  for (const c of sim.creatures) {
    assert.equal(c.toxin, undefined)
    c.toxin = 0.5
  }
  // Quattordici minuti: da quando girare costa energia i fondatori si dividono più tardi.
  run(sim, 14 * 60 * HZ)
  const born = sim.creatures.filter((c) => !first.has(c.id))
  assert.ok(born.length > 20)
  assert.ok(born.filter((c) => (c.toxin ?? 0) > 0).length > born.length * 0.7)
  assert.ok(new Set(born.map((c) => c.toxin)).size > 1)
})
