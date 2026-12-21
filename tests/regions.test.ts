import test from 'node:test'
import assert from 'node:assert/strict'
import { epoch } from '../src/engine/climate.ts'
import { DAY, ecology as E, HZ } from '../src/engine/config.ts'
import { region, Simulation } from '../src/engine/simulation.ts'
import { H, Terrain, W } from '../src/engine/terrain.ts'

const map = new Terrain(42)

test('i fondatori sono divisi fra tutte le zone', () => {
  const sim = new Simulation(map, 'primordial')
  const counts = new Array(E.regions ** 2).fill(0)
  for (const c of sim.creatures) counts[region(c)]++
  for (const n of counts) assert.ok(n >= 2, counts.join())
  assert.equal(region({ x: W - 1, y: H - 1 }), E.regions ** 2 - 1)
})

test('una zona senza posto non riceve piante nuove, le altre sì', () => {
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < HZ; i++) sim.step()
  // Una zona è piena di energia: una carcassa enorme vale più di tutta la sua parte.
  const full = 0
  // Le piante sono poche ovunque: il limite del mondo intero è lontano e a fermarle può essere solo la zona.
  const kept = sim.food.filter((_, i) => i % 6 === 0)
  for (const f of sim.food) sim['foodGrid'].remove(f)
  sim.food = kept
  kept.forEach((f, i) => {
    f.index = i
    sim['foodGrid'].add(f)
  })
  const energy = (1.4 * E.energyBudget) / E.regions ** 2
  const carcass = { x: 10, y: 10, energy, initial: energy, born: sim.tick }
  sim.remains.push(carcass)
  sim.remainsGrid.add(carcass)
  for (let i = 0; i < HZ; i++) sim.step()
  const plants = () => sim.food.filter((f) => region(f) === full).length
  const before = plants(),
    others = sim.food.length - before
  for (let i = 0; i < 20 * HZ; i++) sim.step()
  assert.ok(plants() <= before)
  assert.ok(sim.food.length - plants() > others + 100, `${others} → ${sim.food.length - plants()}`)
  assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= E.energyBudget)
})

test('i cicli lunghi dipendono solo da seme e tempo, partono piano e non si ripetono ogni anno', () => {
  const day = HZ * DAY,
    year = 4 * E.seasonDays * day
  assert.deepEqual(epoch(7, 5 * year), epoch(7, 5 * year))
  assert.notDeepEqual(epoch(7, 5 * year), epoch(8, 5 * year))
  assert.equal(Math.abs(epoch(7, 0).temperature), 0)
  const samples = Array.from({ length: 400 }, (_, i) => epoch(7, i * day))
  for (const e of samples) {
    assert.ok(Math.abs(e.temperature) <= E.epochTemperature)
    assert.ok(e.drought >= 0 && e.drought <= E.epochDrought)
  }
  const [first, second] = [3, 4].map((y) => samples.slice(y * 24, y * 24 + 24).map((e) => Math.round(e.temperature)))
  assert.notDeepEqual(first, second)
})

test('con zone e cicli un mondo salvato riprende identico', () => {
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 90 * HZ + 7; i++) sim.step()
  const again = Simulation.restore(map, structuredClone(sim.exportState()))
  for (let i = 0; i < 30 * HZ; i++) {
    sim.step()
    again.step()
  }
  assert.deepEqual(structuredClone(again.exportState()), structuredClone(sim.exportState()))
})
