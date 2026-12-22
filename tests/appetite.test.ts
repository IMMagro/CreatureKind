import test from 'node:test'
import assert from 'node:assert/strict'
import { Brain } from '../src/engine/brain.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { cognition as C, ecology as E } from '../src/engine/config.ts'
import { rng } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()
const stride = (b: Brain) => b.genome.length / b.memory.length
// Uscita «morso» di un cervello a una data energia (0–1), a parità del resto.
function drive(brain: Brain, energy: number) {
  brain.senses[15] = energy
  brain.memory.fill(0)
  brain.decide()
  return brain.outputs[4]
}

test("alla nascita l'istinto del morso segue la fame, senza soglia scritta", () => {
  for (const cells of [0, 2, 5]) {
    const brain = new Brain(cells, rng(cells + 1), undefined, undefined, true)
    // A stomaco vuoto tutti mordono, anche i meno aggressivi; sazi nessuno, anche i più aggressivi.
    assert.ok(drive(brain, 0.3) > C.aggressionThreshold)
    assert.ok(drive(brain, 0.5) > C.aggressionThreshold)
    assert.ok(drive(brain, 0.9) < 0)
    // In mezzo la voglia cala con continuità: l'aggressività personale sposta il punto di passaggio.
    assert.ok(drive(brain, 0.6) > drive(brain, 0.7) && drive(brain, 0.7) > drive(brain, 0.8))
  }
})

test("l'istinto del morso si eredita e muta come gli altri pesi", () => {
  const random = rng(7)
  let brain = new Brain(1, random, undefined, undefined, true)
  const start = brain.genome[3 * stride(brain) + 28]
  for (let i = 0; i < 200; i++) brain = new Brain(1, random, brain, undefined, true, 0.5)
  assert.notEqual(brain.genome[3 * stride(brain) + 28], start)
})

// Un cacciatore vicino a una preda più debole, da soli.
function encounter(energy: number, drive?: number) {
  const data = structuredClone(mature)
  const hunter = data.creatures.find(
    (c) => c.internal.counts.meat && c.internal.counts.mouth && c.internal.counts.eye,
  )!
  const target = data.creatures.find(
    (c) => c.internal.counts.gut && !c.internal.counts.meat && !c.internal.counts.mouth,
  )!
  const common = { y: 500, hydration: 100, aquatic: 0.12 }
  // Riserve piene: chi è sazio non ha dove mettere altro cibo.
  const reserve = (hunter.internal.counts.reserve ?? 0) * E.reserveCapacity
  Object.assign(hunter.animal, common, { id: 3, x: 540, energy, reserve, angle: Math.PI })
  Object.assign(target.animal, common, { id: 4, x: 500, energy: 70, angle: 0 })
  const brain = hunter.internal.brain
  if (drive !== undefined) brain.genome[3 * stride(brain) + 28] = drive
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  return Simulation.restore(map, data)
}
const run = (sim: Simulation, ticks: number) => {
  for (let i = 0; i < ticks; i++) sim.step()
}

test('chi ha fame morde, chi è sazio con il solo istinto no', () => {
  const hungry = encounter(50)
  run(hungry, 20)
  assert.equal(hungry.bites, 1)
  const sated = encounter(97)
  run(sated, 20)
  assert.equal(sated.bites, 0)
})

test('un cervello che vuole mordere morde anche sazio: il boccone in più va perso', () => {
  const sim = encounter(97, 3)
  const overflow = sim.ledger.wasted.overflow
  run(sim, 20)
  assert.equal(sim.bites, 1)
  assert.ok(sim.ledger.wasted.overflow > overflow)
  assert.ok(sim.creatures[0].energy <= 100)
})

test('i cervelli salvati con la soglia fissa ricevono il nuovo istinto, con le differenze evolute', () => {
  const brain = new Brain(1, rng(3), undefined, undefined, true)
  const s = stride(brain)
  const old = structuredClone(brain)
  old.genome[2 * s + 28] = 0.1
  old.genome[3 * s + 28] = 0.67
  delete (old as { appetite?: boolean }).appetite
  Brain.restore(old)
  assert.ok(Math.abs(old.genome[2 * s + 28] - (0.1 - 1)) < 1e-6)
  assert.ok(Math.abs(old.genome[3 * s + 28] - (0.67 - 1.15)) < 1e-6)
  assert.equal(old.appetite, true)
  // Un cervello già nuovo non cambia.
  const copy = structuredClone(brain)
  Brain.restore(copy)
  assert.deepEqual(copy.genome, brain.genome)
})
