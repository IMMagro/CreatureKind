import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain, W, delta } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { connected } from '../src/engine/body.ts'
import { applyPace } from '../src/engine/config.ts'

// Le prove dei meccanismi girano al ritmo della Fase 2 per restare brevi.
applyPace(1)

const terrain = new Terrain(42)

test('La zona fertile attraversa la cucitura del mondo per la via più breve', () => {
  const sim = new Simulation(terrain)
  sim.climateAt(W - 10, 500)
  sim.climateAt(20, 500)
  sim.step()
  assert.equal(delta(sim.climate!.x - (W - 10), W), E.climateSpeed / HZ)
  for (let i = 0; i < HZ; i++) sim.step()
  assert.deepEqual(sim.climate, { x: 20, y: 500 })
})

test('I fondatori usano organi, segnali, riserve e ciclo di sonno', () => {
  const sim = new Simulation(terrain)
  assert.deepEqual(
    new Set(sim.creatures.flatMap((c) => c.cells.map((v) => v.type))),
    new Set(Object.keys(E.cellCost)),
  )
  let heard = false,
    asleep = false,
    hurt = false,
    charged = false
  for (let i = 0; i < 100 * HZ; i++) {
    sim.step()
    if (i % HZ) continue
    for (const c of sim.creatures) {
      if (!heard && c.cells.some((v) => v.type === 'signal')) heard = !!sim.activity(c.id)?.senses[21]
      if (c.mood === 'Dorme') asleep = true
      if (c.pain > 0 && c.health < 100 && c.fear > 0) hurt = true
      if (c.reserve > 0) {
        charged = true
        assert.ok(c.reserve <= E.reserveCapacity * c.cells.filter((v) => v.type === 'reserve').length)
      }
    }
  }
  assert.ok(sim.bites > 0 && hurt)
  assert.ok(heard)
  assert.ok(asleep)
  assert.ok(charged)
})

test('Il ripristino durante la cova preserva embrioni, crescita, griglie, cervelli e generatore', () => {
  const sim = new Simulation(terrain)
  while (sim.eggs.length === 0 && sim.tick < HZ * 180) sim.step()
  assert.ok(sim.eggs.length >= 2)
  const egg = sim.eggs[0]
  assert.notEqual(egg.parent, egg.father)
  const share = (egg.hatch - egg.born) / HZ / (E.lifespan * E.longevityMax * (1 + E.lifespanVariation))
  assert.ok(share > 0 && share <= E.incubationShare + 0.01)
  assert.ok(sim.eggs.every((e, i) => i === 0 || sim.eggs[i - 1].hatch <= e.hatch))
  assert.ok(!sim.creatures.some((c) => c.id === egg.id))
  sim.climateAt(0, 0)
  sim.climateAt(W / 2, 200)
  const restored = Simulation.restore(terrain, structuredClone(sim.exportState()))
  for (const world of [sim, restored]) {
    while (world.tick < egg.hatch) world.step()
    const child = world.creatures.find((c) => c.id === egg.id)
    assert.ok(child)
    assert.equal(child.parent, egg.parent)
    assert.equal(child.father, egg.father)
    assert.ok(child.growth >= 0.5 && child.growth < 1)
    assert.ok(connected(child.cells))
    const initial = child.growth
    for (let i = 0; i < HZ; i++) world.step()
    assert.ok(child.growth > initial)
    assert.ok(connected(child.cells))
    assert.ok(world.storedEnergy() + world.food.length * E.algaeEnergy <= E.energyBudget)
  }
  assert.deepEqual(structuredClone(sim.exportState()), structuredClone(restored.exportState()))
})

test('Giovani e anziani hanno meno forza degli adulti', async () => {
  const { vigor } = await import('../src/engine/simulation.ts')
  const { ecology: E } = await import('../src/engine/config.ts')
  assert.equal(vigor(0), E.youthVigor)
  assert.equal(vigor(0.4), 1)
  assert.ok(vigor(0.05) > E.youthVigor && vigor(0.05) < 1)
  assert.ok(vigor(0.85) < 1 && vigor(0.85) > vigor(1))
  assert.ok(Math.abs(vigor(1) - E.elderVigor) < 1e-9)
})

test('Un carnivoro di un’altra specie mangia un uovo e ne libera l’energia', () => {
  const sim = new Simulation(terrain)
  while (sim.eggs.length === 0 && sim.tick < HZ * 180) sim.step()
  const egg = sim.eggs[0]
  const hunter = sim.creatures.find((c) => c.species !== egg.species && c.cells.some((x) => x.type === 'meat'))!
  assert.ok(hunter)
  const before = sim.storedEnergy() + sim.food.length * E.algaeEnergy
  Object.assign(hunter, { x: egg.x, y: egg.y, energy: 20 })
  ;(sim as unknown as { scavenge(c: unknown): void }).scavenge(hunter)
  assert.equal(sim.eggsEaten, 1)
  assert.ok(!sim.eggs.includes(egg))
  assert.ok(hunter.energy > 20)
  assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= before + 1e-6)
})

test('Il ritmo rallenta la biologia ma non il movimento', async () => {
  const config = await import('../src/engine/config.ts')
  const { ecology: E2, applyPace: set } = config
  const life = E2.lifespan,
    cost = E2.basalCost,
    speed = E2.speed
  set(config.TERRARIUM_PACE)
  assert.equal(E2.lifespan, life * config.TERRARIUM_PACE)
  assert.ok(Math.abs(E2.basalCost - cost / config.TERRARIUM_PACE) < 1e-12)
  assert.equal(E2.speed, speed)
  set(1)
  assert.equal(E2.lifespan, life)
})
