import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain, W, H, wrap, delta } from '../src/engine/terrain.ts'
import { DAY, ecology as E, HZ, light } from '../src/engine/config.ts'
import { Grid } from '../src/engine/grid.ts'
import { look } from '../src/engine/brain.ts'
import { applyPace } from '../src/engine/config.ts'

// Le prove dei meccanismi girano al ritmo della Fase 2 per restare brevi.
applyPace(1)

const map = new Terrain(85)

test('Il terreno e il vicinato si ricongiungono oltre gli angoli', () => {
  assert.equal(wrap(-2, W), W - 2)
  assert.equal(delta(2 - W, W), 2)
  assert.equal(map.at(-1, H + 100), map.at(W - 1, 100))
  const sim = new Simulation(map)
  assert.ok(sim.seedAt(W - 4, H - 4))
  const child = sim.creatures.at(-1)!
  assert.ok(sim.touch(1, 1))
  assert.equal(child.mood, 'Spaventata')
  // Il tocco non gira il corpo di colpo: dà la direzione di fuga, verso cui la creatura sterza coi motori.
  const flee = (child as unknown as Record<symbol, { flee: number }>)[Object.getOwnPropertySymbols(child)[0]]
    .flee
  assert.ok(Math.cos(flee) < 0 && Math.sin(flee) < 0)
})

test('I cinque raggi distinguono cibo, creature e bassi fondali anche al bordo', () => {
  const terrain = new Terrain(10)
  terrain.tiles.fill(1)
  const food = new Grid(),
    others = new Grid()
  const input = new Float32Array(22)
  const origin = { x: W - 5, y: 120 }
  for (let j = -2; j <= 2; j++) {
    const theta = (j * Math.PI) / 5
    food.add({ x: wrap(origin.x + Math.cos(theta) * 50, W), y: origin.y + Math.sin(theta) * 50 })
  }
  others.add({ x: 15, y: 120 })
  look(origin, 0, 100, terrain, food, others, input)
  assert.deepEqual([...input.slice(0, 5)], [0.5, 0.5, 0.5, 0.5, 0.5])
  assert.deepEqual([...input.slice(5, 10)], [0, 0, Math.fround(0.8), 0, 0])
  assert.deepEqual([...input.slice(10, 15)], [1, 1, 1, 1, 1])
})

test('La sete diminuisce soltanto in acqua bassa, la disidratazione uccide', () => {
  const terrain = new Terrain(2)
  const sim = new Simulation(terrain)
  const c = sim.creatures[0]
  c.hydration = 50
  c.aquatic = 0.1
  for (const biome of [0, 1, 2, 3]) {
    terrain.tiles.fill(biome)
    const before = c.hydration
    sim.step()
    assert.equal(c.hydration > before, biome === 1)
    if (biome === 1) assert.equal(c.mood, 'Beve')
  }
  c.hydration = 0
  sim.step()
  assert.ok(!sim.creatures.includes(c))
  assert.equal(sim.deaths, 1)
})

test('Le acquatiche si idratano nuotando e si seccano sulla terra; le terrestri annegano al largo', () => {
  const terrain = new Terrain(2)
  const sim = new Simulation(terrain)
  const [fish, walker] = sim.creatures
  fish.aquatic = 0.95
  walker.aquatic = 0.05
  for (const c of [fish, walker]) c.hydration = 50
  terrain.tiles.fill(0)
  const health = walker.health
  sim.step()
  assert.ok(fish.hydration > 50 && fish.mood !== 'Beve')
  assert.ok(walker.health < health && walker.hydration < 50)
  terrain.tiles.fill(3)
  const before = fish.hydration,
    dry = walker.hydration
  sim.step()
  assert.ok(before - fish.hydration > 5 * (dry - walker.hydration))
})

test('Un erbivoro assorbe energia dalle alghe e muore quando la esaurisce', () => {
  // Un solo individuo e un’alga: nessun vicino può sottrarre il pasto
  // o mordere l'erbivoro fra il primo tick e il suo turno di pensiero.
  const snapshot = structuredClone(new Simulation(map).exportState())
  const subject = snapshot.creatures.find(
    ({ animal: c }) => c.cells.some((x) => x.type === 'gut') && !c.cells.some((x) => x.type === 'meat'),
  )!
  snapshot.creatures = [subject]
  snapshot.animalOrder = [subject.animal.id]
  const food = { x: subject.animal.x, y: subject.animal.y, index: 0 }
  snapshot.food = [food]
  snapshot.foodOrder = [food]
  const sim = Simulation.restore(map, snapshot)
  const herbivore = sim.creatures[0]
  herbivore.energy = 20
  for (let t = 0; t < E.thinkEvery; t++) sim.step()
  assert.ok(herbivore.energy > 20)
  assert.ok(sim.activity(herbivore.id)?.memories.some((m) => m.kind === 'food'))
  herbivore.energy = 0
  sim.step()
  assert.ok(!sim.creatures.includes(herbivore))
})

test('Un seme riproduce le stesse nascite e mutazioni con gli stessi interventi', () => {
  const a = new Simulation(map),
    b = new Simulation(new Terrain(map.seed))
  for (const sim of [a, b]) {
    assert.equal(sim.food.length, E.maxAlgae)
    assert.equal(sim.creatures.length, E.founders)
    assert.ok(sim.feed(0, 0))
    for (let i = 0; i < HZ * 40; i++) sim.step()
  }
  assert.deepEqual(structuredClone(a.creatures), structuredClone(b.creatures))
  assert.deepEqual(a.food, b.food)
  assert.ok(a.births > 0)
  const mutants = a.creatures.filter((child) => {
    const parent = a.creatures.find((x) => x.id === child.parent)
    return parent && JSON.stringify(parent.cells) !== JSON.stringify(child.cells)
  })
  assert.ok(mutants.length > 0)
  for (const c of a.creatures) {
    assert.equal(c.cells.filter((x) => x.type === 'core').length, 1)
    assert.ok(c.cells.length <= E.maxCells)
    // Una preda morsa fino a 0 resta in vita fino al passo successivo, quando muore di fame.
    assert.ok(c.energy >= 0 && c.energy <= 100 && c.hydration > 0 && c.hydration <= 100)
  }
  assert.equal(light((HZ * DAY) / 4), 1)
  assert.equal(light(HZ * DAY * 0.75), 0)
})

test('Il terreno si impoverisce col pascolo, si riprende piano e le carcasse lo concimano', async () => {
  const { Soil } = await import('../src/engine/soil.ts')
  const soil = new Soil(new Terrain(42))
  const i = soil.fertility.findIndex((v) => v > 0.4)
  const x = (i % (W / 40)) * 40 + 20,
    y = Math.floor(i / (W / 40)) * 40 + 20
  const natural = soil.at(x, y)
  soil.change(x, y, -0.3)
  assert.ok(Math.abs(soil.at(x, y) - (natural - 0.3)) < 1e-6)
  soil.recover(0.1)
  assert.ok(soil.at(x, y) > natural - 0.3 && soil.at(x, y) < natural)
  soil.change(x, y, 2)
  assert.equal(soil.at(x, y), 1)
})

test('Le alghe nascono soprattutto da cespugli adulti e il mondo resta nel bilancio', () => {
  const sim = new Simulation(new Terrain(42))
  const before = sim.food.length
  assert.ok(sim.food.every((f) => (f.born ?? 0) < 0))
  for (let i = 0; i < HZ * 60; i++) sim.step()
  assert.ok(sim.food.some((f) => (f.born ?? 0) > 0))
  assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= E.energyBudget)
  assert.ok(before > 0)
})

test('Il clima cambia con le stagioni, il gelo ferma le piante e ghiaccia l’acqua bassa', async () => {
  const { Climate, season } = await import('../src/engine/climate.ts')
  const map = new Terrain(42)
  const climate = new Climate(map)
  const random = () => 0.99
  const summer = (HZ * DAY * E.seasonDays * 4) / 4
  climate.update(summer, random, () => 0.5)
  const warm = climate.zones.reduce((a, z) => a + z.temperature, 0)
  climate.update(3 * summer, random, () => 0.5)
  const cold = climate.zones.reduce((a, z) => a + z.temperature, 0)
  assert.ok(season(summer) > 0.99 && season(3 * summer) < -0.99)
  assert.ok(warm > cold)
  const frozen = climate.zones.find((z) => z.temperature < 0)!
  assert.ok(frozen.ice && climate.growth(frozen) === 0)
  assert.ok(climate.growth({ ...frozen, temperature: 20, humidity: 1 }) === 1)
})

test('Una terrestre cammina sull’acqua bassa ghiacciata e non può bere', () => {
  const terrain = new Terrain(2)
  const sim = new Simulation(terrain)
  const c = sim.creatures[0]
  c.aquatic = 0.1
  c.hydration = 50
  terrain.tiles.fill(1)
  for (const z of sim.weather.zones) Object.assign(z, { temperature: -5, ice: true })
  // L'aggiornamento del clima avviene al secondo: qui si controlla un solo passo.
  sim.step()
  assert.ok(c.hydration < 50)
  assert.notEqual(c.mood, 'Beve')
})
