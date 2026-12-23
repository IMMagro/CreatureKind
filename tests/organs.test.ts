import test from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()

type Internal = (typeof mature)['creatures'][number]['internal']
/** Energia bruciata in un passo da una creatura sola e addormentata (non si muove e non decide nulla). */
function burned(laws: number, internal: Partial<Internal> = {}, share: number = E.restingShare) {
  const one = structuredClone(mature.creatures.find((c) => c.internal.counts.gut && c.internal.counts.motor)!)
  Object.assign(one.animal, { x: 500, y: 500, energy: 80, hydration: 100, health: 100, fatigue: 50, age: 1 })
  Object.assign(one.internal, { sleeping: true, matureAt: 1e9, digestUntil: 0, ...internal })
  const data = structuredClone({ ...mature, creatures: [], animalOrder: [], food: [], foodOrder: [] })
  const sim = Simulation.restore(map, {
    ...data,
    creatures: [one],
    animalOrder: [one.animal.id],
    primordial: laws >= 2,
    laws,
  })
  const tuned = E as { restingShare: number }
  const before = tuned.restingShare,
    spent = sim.ledger.metabolized
  tuned.restingShare = share
  sim.step()
  tuned.restingShare = before
  return { energy: sim.ledger.metabolized - spent, counts: one.internal.counts }
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-7, `${a} invece di ${b}`)

test('un organo a riposo consuma solo la quota di mantenimento', () => {
  const { energy, counts } = burned(3)
  const idle = ['gut', 'meat', 'eye', 'brain', 'motor', 'mouth', 'signal', 'repro'] as const
  const full = idle.reduce((s, k) => s + (counts[k] ?? 0) * E.cellCost[k], 0)
  assert.ok(full > 0)
  near(burned(3, {}, 1).energy - energy, ((1 - E.restingShare) * full) / HZ)
})

test('chi digerisce paga per intero stomaco e carne, e nient’altro', () => {
  const { energy, counts } = burned(3)
  const digesting = burned(3, { digestUntil: 1e9 }).energy
  const tissue = (counts.gut ?? 0) * E.cellCost.gut + (counts.meat ?? 0) * E.cellCost.meat
  near(digesting - energy, ((1 - E.restingShare) * tissue) / HZ)
})

test('nei mondi nati prima delle leggi 3 il consumo resta quello di allora', () => {
  for (const laws of [1, 2]) assert.equal(burned(laws).energy, burned(laws, {}, 1).energy)
})
