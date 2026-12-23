import { test } from 'node:test'
import assert from 'node:assert/strict'
import { healthy } from '../src/engine/condition.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { fester, infect, match, recombine, susceptibility, type Strain } from '../src/engine/parasites.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const guard: Strain = [0.3, 0.6]

/** Una malattia dall'inizio alla fine in un corpo che non guarisce: quanta salute toglie e quanto dura. */
function course(energy: number, seconds = 1200) {
  const k = healthy()
  infect(k, guard)
  let lost = 0,
    lasted = 0
  for (; lasted < seconds && k.infection; lasted++) lost += fester(k, guard, energy, 1)
  return { k, lost, lasted }
}

test('un ceppo attacca chi gli somiglia; le difese stanno su un cerchio', () => {
  assert.equal(match(guard, guard), 1)
  assert.ok(match(guard, [0.8, 0.1]) < 0.01)
  assert.ok(Math.abs(match([0.98, 0.5], [0.02, 0.5]) - match([0.5, 0.5], [0.54, 0.5])) < 1e-9)
})

test('chi mangia guarisce e ricorda; chi ha fame si ammala di più e più a lungo', () => {
  const fed = course(100),
    hungry = course(8)
  assert.ok(!fed.k.infection && fed.lasted < 400, String(fed.lasted))
  // La salute persa da sola non uccide un corpo integro e nutrito.
  assert.ok(fed.lost > 10 && fed.lost < 80, String(fed.lost))
  assert.ok(hungry.lost > 1.5 * fed.lost && hungry.lasted > fed.lasted)
  assert.ok(susceptibility(fed.k, guard, guard) < 0.01)
  // Un ceppo cambiato abbastanza torna a passare.
  assert.ok(susceptibility(fed.k, [0.5, 0.6], [0.5, 0.6]) > 0.5)
})

test('chi ha due genitori mescola le loro difese, un clone le copia', () => {
  assert.deepEqual(recombine(guard, undefined, false), guard)
  assert.deepEqual(recombine(guard, [0.9, 0.1], true), [0.9, 0.6])
  assert.deepEqual(recombine(guard, [0.9, 0.1], false), [0.3, 0.1])
})

type Inner = { condition: ReturnType<typeof healthy> }
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

test('nella folla il contagio passa, e molto meno se le difese sono varie', () => {
  const caught = (varied: boolean) => {
    const sim = new Simulation(map, 'primordial')
    const crowd = sim.creatures
    // Tutte a contatto in catena, ferme: conta solo il contagio.
    crowd.forEach((c, i) => {
      Object.assign(c, { x: 1000 + 3 * (i % 5), y: 1000 + 3 * Math.floor(i / 5), energy: 90, health: 100 })
      c.guard = varied ? [(i * 0.618) % 1, (i * 0.755) % 1] : guard
    })
    const twin = Simulation.restore(map, sim.exportState())
    const world = twin as unknown as { plague(): void }
    infect(inner(twin.creatures[0]).condition, twin.creatures[0].guard!)
    const ill = new Set<number>()
    for (let t = 0; t < 120; t++) {
      world.plague()
      for (const c of twin.creatures) if (inner(c).condition.infection) ill.add(c.id)
    }
    return ill.size / twin.creatures.length
  }
  const alike = caught(false),
    mixed = caught(true)
  assert.ok(alike > 0.8, `uguali ${alike}`)
  assert.ok(mixed < 0.6 * alike, `varie ${mixed}, uguali ${alike}`)
})

test('un escremento infetto contagia chi ci sta sopra', () => {
  const sim = new Simulation(map, 'primordial')
  const c = sim.creatures[0]
  sim.droppings.push({ id: 1e6, x: c.x, y: c.y, energy: 5, initial: 5, born: 0, plant: 1, seeds: 0, strain: c.guard })
  const world = sim as unknown as { plague(): void }
  for (let t = 0; t < 200 && !inner(c).condition.infection; t++) world.plague()
  assert.ok(inner(c).condition.infection)
})

test('leggi 11: un mondo con malate riprende identico; nelle leggi 10 niente difese né parassiti', () => {
  const sim = new Simulation(map, 'primordial')
  for (const c of sim.creatures.slice(0, 5)) infect(inner(c).condition, c.guard!)
  for (let i = 0; i < 30 * HZ; i++) sim.step()
  assert.ok(sim.creatures.some((c) => c.illness))
  const twin = Simulation.restore(map, structuredClone(sim.exportState()))
  for (let i = 0; i < 10 * HZ; i++) {
    sim.step()
    twin.step()
  }
  assert.deepEqual(twin.creatures, sim.creatures)
  const old = new Simulation(map, 'primordial', 10)
  for (let i = 0; i < 5 * HZ; i++) old.step()
  assert.ok(old.creatures.every((c) => !c.guard && !c.illness && !inner(c).condition.infection))
  assert.ok(E.parasite.wild < 0.001)
})
