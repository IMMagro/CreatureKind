import test from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain, W, H } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const world = new Simulation(map, 'primordial').exportState()
const spot = (biome: number) => {
  for (let y = 5; y < H; y += 40)
    for (let x = 5; x < W; x += 40)
      if ([0, 60, -60].every((dx) => [0, 60, -60].every((dy) => map.at(x + dx, y + dy) === biome))) return { x, y }
  throw new Error('Nessun punto adatto')
}

// Una creatura sola, ferma nello stesso punto per `seconds` secondi.
function live(biome: number, aquatic: number, seconds: number, hydration = 60) {
  const data = structuredClone(world)
  const one = data.creatures[0]
  const place = spot(biome)
  Object.assign(one.animal, place, { aquatic, hydration, energy: 90, health: 100 })
  data.creatures = [one]
  data.animalOrder = [one.animal.id]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  const c = sim.creatures[0]
  for (let i = 0; i < seconds * HZ && sim.creatures.length; i++) {
    sim.step()
    Object.assign(c, place)
  }
  return c
}

test('più branchie, meno danno in acqua profonda e più sete a terra, senza salti', () => {
  const genes = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1]
  const health = genes.map((g) => live(0, g, 5).health),
    water = genes.map((g) => live(3, g, 5).hydration)
  for (let i = 1; i < genes.length; i++) {
    assert.ok(health[i] >= health[i - 1], health.join())
    assert.ok(water[i] <= water[i - 1], water.join())
    // Nessun gradino: fra due valori vicini del gene la differenza resta una piccola parte del totale.
    assert.ok(health[i] - health[i - 1] < 0.5 * (health[10] - health[0]))
    assert.ok(water[i - 1] - water[i] < 0.5 * (water[0] - water[10]))
  }
  assert.ok(health[0] < 75 && health[10] === 100)
})

test('chi nuota resta sotto il ghiaccio, chi arriva da terra ci cammina sopra', () => {
  const data = structuredClone(world)
  const place = spot(1)
  const [a, b] = data.creatures
  Object.assign(a.animal, place, { hydration: 50, aquatic: 0.5 })
  Object.assign(b.animal, place, { hydration: 50, aquatic: 0.5 })
  a.internal.under = true
  b.internal.under = false
  data.creatures = [a, b]
  data.animalOrder = [a.animal.id, b.animal.id]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  for (const z of sim.weather.zones) Object.assign(z, { temperature: -5, ice: true })
  for (let i = 0; i < 10; i++) sim.step()
  const [under, above] = [a, b].map((x) => sim.creatures.find((c) => c.id === x.animal.id)!)
  assert.ok(under.hydration > 50)
  assert.ok(above.hydration < 50)
  assert.ok(E.freezeAt > -5)
})
