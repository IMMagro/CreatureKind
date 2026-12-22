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
  // Tre uova: con la locomozione per forze capita che le prime due vengano mangiate entrambe.
  while (sim.eggs.length < 3 && sim.tick < HZ * 600) sim.step()
  assert.ok(sim.eggs.length >= 3)
  const egg = sim.eggs[0]
  assert.notEqual(egg.parent, egg.father)
  const share = (egg.hatch - egg.born) / HZ / (E.lifespan * E.longevityMax * (1 + E.lifespanVariation))
  assert.ok(share > 0 && share <= E.incubationShare + 0.01)
  assert.ok(sim.eggs.every((e, i) => i === 0 || sim.eggs[i - 1].hatch <= e.hatch))
  assert.ok(!sim.creatures.some((c) => c.id === egg.id))
  sim.climateAt(0, 0)
  sim.climateAt(W / 2, 200)
  const restored = Simulation.restore(terrain, structuredClone(sim.exportState()))
  // Le uova si possono mangiare: si controlla la prima che si schiude, e che
  // nei due mondi (originale e ripristinato) succeda esattamente la stessa cosa.
  const laid = [...sim.eggs]
  const hatched: number[][] = []
  for (const world of [sim, restored]) {
    while (world.tick < laid.at(-1)!.hatch) world.step()
    const born = laid.filter((e) => world.creatures.some((c) => c.id === e.id))
    hatched.push(born.map((e) => e.id))
    // Cresce solo chi ha energia oltre growthReserve: si guarda il primo nato che ne ha, se c'è.
    const fed = (e: (typeof born)[number]) =>
      world.creatures.find((c) => c.id === e.id)!.energy > E.growthReserve
    const egg = born.find(fed) ?? born[0]
    assert.ok(egg)
    const child = world.creatures.find((c) => c.id === egg.id)!
    assert.equal(child.parent, egg.parent)
    assert.equal(child.father, egg.father)
    assert.ok(child.growth >= 0.5 && child.growth <= 1)
    assert.ok(connected(child.cells))
    const initial = child.growth
    for (let i = 0; i < HZ; i++) world.step()
    assert.ok(child.growth > initial || initial === 1 || child.energy <= E.growthReserve)
    assert.ok(connected(child.cells))
    assert.ok(world.storedEnergy() + world.food.length * E.algaeEnergy <= E.energyBudget)
  }
  assert.deepEqual(hatched[0], hatched[1])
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
  const hunter = sim.creatures.find(
    (c) => c.species !== egg.species && c.cells.some((x) => x.type === 'meat'),
  )!
  assert.ok(hunter)
  const before = sim.storedEnergy() + sim.food.length * E.algaeEnergy
  Object.assign(hunter, { x: egg.x, y: egg.y, energy: 20 })
  const scavenge = (hunt: boolean) =>
    (sim as unknown as { scavenge(c: unknown, hunt: boolean): void }).scavenge(hunter, hunt)
  // Senza l'impulso ad attaccare, deciso dal cervello, l'uovo resta dov'è; con l'impulso lo mangia.
  scavenge(false)
  assert.equal(sim.eggsEaten, 0)
  scavenge(true)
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
    force = E2.swimForce
  set(config.TERRARIUM_PACE)
  assert.equal(E2.lifespan, life * config.TERRARIUM_PACE)
  assert.ok(Math.abs(E2.basalCost - cost / config.TERRARIUM_PACE) < 1e-12)
  assert.equal(E2.swimForce, force)
  set(1)
  assert.equal(E2.lifespan, life)
})

test('Il retino toglie una creatura o un uovo senza carcassa e senza contarli come morti', () => {
  const sim = new Simulation(terrain)
  while (sim.eggs.length < 2 && sim.tick < HZ * 600) sim.step()
  const target = sim.creatures[0]
  const deaths = sim.deaths,
    remains = sim.remains.length
  const caught = sim.capture(target.id)!
  assert.equal(caught.creature.id, target.id)
  assert.ok(caught.creature.genome.length > 0 && caught.internal)
  assert.ok(!sim.creatures.includes(target))
  assert.equal(sim.deaths, deaths)
  assert.equal(sim.remains.length, remains)
  assert.equal(sim.capture(target.id), undefined)
  const egg = sim.eggs[0]
  const nest = sim.captureEgg(egg.id)!
  assert.equal(nest.egg.id, egg.id)
  assert.equal(nest.creature.id, egg.id)
  assert.ok(!sim.eggs.some((e) => e.id === egg.id))
  assert.equal(sim.captures, 2)
  for (let i = 0; i < HZ; i++) sim.step()
  assert.ok(!sim.creatures.some((c) => c.id === egg.id))
})

test('Una creatura catturata si può rilasciare nel mondo, anche come uovo', () => {
  const sim = new Simulation(terrain)
  while (sim.eggs.length < 2 && sim.tick < HZ * 600) sim.step()
  const target = sim.creatures[0]
  const caught = sim.capture(target.id)!
  const n = sim.creatures.length
  assert.ok(sim.release(caught, 300, 400))
  assert.equal(sim.creatures.length, n + 1)
  const back = sim.creatures.find((c) => c.id === target.id)!
  assert.equal(back.x, 300)
  assert.deepEqual(back.genome, target.genome)
  for (let i = 0; i < HZ; i++) sim.step()
  const egg = sim.eggs[0]
  while (sim.tick - egg.born < 3) sim.step()
  const remaining = egg.hatch - sim.tick,
    total = egg.hatch - egg.born
  const nest = sim.captureEgg(egg.id)!
  assert.ok(sim.release({ ...nest, kind: 'egg' }, 500, 500))
  // L'incubazione riprende da dove era: stessa attesa rimasta, stessa durata totale.
  const laid = sim.eggs.find((e) => e.id === egg.id)!
  assert.equal(laid.hatch - sim.tick, remaining)
  assert.equal(laid.hatch - laid.born, total)
  assert.equal(sim.releases, 2)
  const restored = Simulation.restore(terrain, structuredClone(sim.exportState()))
  for (let i = 0; i < HZ * 5; i++) {
    sim.step()
    restored.step()
  }
  assert.deepEqual(structuredClone(sim.exportState()), structuredClone(restored.exportState()))
})
