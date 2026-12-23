import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Motion = { nodes: unknown[]; bonds: { a: number; b: number }[] }
type Inner = { motion: Motion; matureAt: number; brain: { divide: boolean }; counts: Record<string, number> }
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

/** Una creatura sola, senza niente da mangiare né da assorbire. */
function alone(energy: number, laws = 13) {
  const sim = new Simulation(map, 'primordial', laws)
  sim.creatures.sort((a, b) => b.genome.length - a.genome.length)
  const data = sim.exportState()
  data.creatures = [data.creatures[0]]
  data.animalOrder = [data.creatures[0].animal.id]
  data.food = data.foodOrder = []
  const one = Simulation.restore(map, data)
  one.nutrients.fill(0)
  const c = one.creatures[0]
  Object.assign(c, { energy, reserve: 0, hydration: 100 })
  return { sim: one, c }
}
/** Il conto dell'energia: ciò che c'è è cambiato solo di quanto dice il registro. */
function balance(sim: Simulation) {
  return sim.totalEnergy() - (sim.sources() - sim.sinks())
}

test('leggi 13: nella fame il corpo consuma le ultime cellule, poi ricresce pagandole', () => {
  const { sim, c } = alone(E.body.starving - 1)
  const whole = c.cells.length,
    start = balance(sim)
  assert.equal(whole, c.genome.length)
  for (let i = 0; i < 2 * HZ && c.cells.length === whole; i++) sim.step()
  const thin = c.cells.length
  assert.ok(thin === whole - 1 && thin >= Math.ceil(whole * E.body.core))
  const { motion } = inner(c)
  assert.equal(motion.nodes.length, thin)
  assert.ok(motion.bonds.every((b) => b.a < thin && b.b < thin))
  assert.ok(Math.abs(balance(sim) - start) < 1e-6)
  // Torna il cibo: ricresce, e la cellula si paga.
  c.energy += 80
  sim.ledger.added += 80
  for (let i = 0; i < 60 * HZ && c.cells.length < whole; i++) sim.step()
  assert.equal(c.cells.length, whole)
  assert.ok(Math.abs(balance(sim) - start) < 1e-6)
})

test('leggi 13: chi consuma il proprio corpo resiste di più al digiuno; nelle leggi 12 il corpo resta intero', () => {
  const fast = (laws: number) => {
    const { sim, c } = alone(5, laws)
    let seconds = 0,
      least = c.cells.length
    for (; sim.creatures.length && seconds < 300; seconds++) {
      for (let i = 0; i < HZ; i++) sim.step()
      least = Math.min(least, c.cells.length)
    }
    return { seconds, least, whole: c.genome.length }
  }
  const now = fast(13),
    before = fast(12)
  assert.ok(now.seconds > before.seconds, `${before.seconds} ${now.seconds}`)
  assert.ok(now.least < now.whole && before.least === before.whole)
})

test('leggi 13: il figlio nasce a metà e solo quella metà è già pagata; il bilancio chiude', () => {
  const { sim, c } = alone(90)
  inner(c).matureAt = 0
  const start = balance(sim)
  for (let i = 0; i < 90 * HZ && sim.creatures.length < 2; i++) {
    c.energy = Math.max(c.energy, 60)
    const before = balance(sim)
    sim.step()
    assert.ok(Math.abs(balance(sim) - before) < 1e-6)
  }
  const child = sim.creatures.find((x) => x !== c)
  assert.ok(child && Number.isFinite(start))
  assert.ok(child.cells.length < child.genome.length && child.energy > 0)
})
