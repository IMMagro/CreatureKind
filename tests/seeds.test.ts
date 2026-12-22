import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'

type Carried = { seeds?: number[]; seedAt?: number }
const carried = (sim: Simulation) =>
  new Map(
    sim
      .exportState()
      .creatures.map(({ animal, internal }) => [animal.id, { animal, internal: internal as Carried }]),
  )

test('i semi attaccati al corpo viaggiano, cadono dopo un po’ e non si vedono sul corpo', () => {
  const map = new Terrain(42)
  let sim = new Simulation(map, 'primordial')
  // Per ogni seme in viaggio: dove era la creatura quando lo ha preso e quando deve cadere.
  const since = new Map<string, { tick: number; x: number; y: number; fall: number }>()
  const waits: number[] = []
  let far = 0
  const observe = () => {
    const now = carried(sim)
    for (const [id, { animal, internal }] of now) {
      assert.ok(!('carryingSeed' in animal), 'nessun segno visibile')
      assert.ok((internal.seeds?.length ?? 0) <= E.maxCarried)
      for (const fall of internal.seeds ?? []) {
        assert.ok(fall >= sim.tick - HZ, 'un seme maturo è già caduto')
        const key = `${id}:${fall}`
        if (!since.has(key)) since.set(key, { tick: sim.tick, x: animal.x, y: animal.y, fall })
      }
    }
    for (const [key, from] of since) {
      if (from.fall > sim.tick) continue
      const c = now.get(Number(key.split(':')[0]))?.animal
      since.delete(key)
      if (!c) continue
      waits.push(from.fall - from.tick)
      if (Math.hypot(c.x - from.x, c.y - from.y) > 40) far++
    }
  }
  const run = (seconds: number, enough = Infinity) => {
    for (let i = 0; i < seconds && waits.length < enough; i++) {
      for (let j = 0; j < HZ; j++) sim.step()
      observe()
    }
  }
  // Con le leggi 3 i semi inghiottiti escono con gli escrementi (tests/dung.test.ts): qui restano quelli attaccati.
  run(240)
  for (let i = 0; i < 300 && ![...carried(sim).values()].some((c) => c.internal.seeds); i++) run(1)
  // Un mondo salvato riprende con gli stessi semi in viaggio.
  const before = [...carried(sim)].map(([id, { internal }]) => [id, internal.seeds])
  assert.ok(before.some(([, seeds]) => seeds))
  sim = Simulation.restore(map, structuredClone(sim.exportState()))
  assert.deepEqual(
    [...carried(sim)].map(([id, { internal }]) => [id, internal.seeds]),
    before,
  )
  run(1200, 20)
  assert.ok(waits.length >= 20, `solo ${waits.length} semi seguiti`)
  assert.ok(Math.min(...waits) >= 0.5 * E.seedClingTime * HZ - HZ, String(Math.min(...waits)))
  assert.ok(new Set(waits).size > 10, 'il tempo di viaggio varia')
  assert.ok(far > waits.length / 4, `${far} su ${waits.length}`)
  // Un seme caduto germoglia solo quando c'è posto per una nuova alga: si aspetta il primo, entro 10 minuti.
  // Il posto lo fa chi bruca, e quanto si bruca dipende dalla storia del mondo: se dopo 5 minuti nessun seme
  // è ancora germogliato, si toglie a mano un quinto delle alghe, come un pascolo.
  for (let i = 0; i < 300 && !sim.sprouted; i++) run(1)
  if (!sim.sprouted) {
    const grid = (sim as unknown as { foodGrid: { remove(f: object): void } }).foodGrid
    for (const f of sim.food.splice(0, Math.floor(sim.food.length / 5))) grid.remove(f)
    sim.food.forEach((f, i) => (f.index = i))
  }
  for (let i = 0; i < 300 && !sim.sprouted; i++) run(1)
  assert.ok(sim.shed > 0 && sim.sprouted > 0 && sim.sprouted <= sim.shed)
  console.log(
    `semi seguiti ${waits.length}, caduti lontano ${far}; caduti ${sim.shed}, germogliati ${sim.sprouted}`,
  )
})

/** Un mondo in cui l'unica fonte di piante sono i semi caduti in `place`. */
function sown(fertility: number, warmth: number) {
  const sim = new Simulation(new Terrain(42), 'primordial')
  const world = sim as unknown as {
    grow(): void
    seed(): undefined
    vacancy: number[]
    climate?: object
    weather: { growth(): number }
    soil: { fertility: Float32Array }
  }
  world.seed = () => undefined
  world.climate = undefined
  world.vacancy = [1e6, 1e6, 1e6, 1e6]
  world.weather.growth = () => warmth
  world.soil.fertility.fill(fertility)
  // Lontano dalle altre piante, così l'affollamento non conta.
  while (sim.food.length) {
    const f = sim.food.pop()!
    ;(sim as unknown as { foodGrid: { remove(f: object): void } }).foodGrid.remove(f)
  }
  ;(world as unknown as { addAlga(p: object): void }).addAlga({ x: 10, y: 10 })
  sim.dropped = Array.from({ length: 200 }, (_, i) => ({
    x: 100 + (i % 20) * 300,
    y: 100 + Math.floor(i / 20) * 300,
  }))
  for (let i = 0; i < 1500; i++) world.grow()
  return sim
}

test('un seme caduto germoglia secondo il terreno e aspetta la fine del gelo', () => {
  const good = sown(1, 1),
    poor = sown(0.2, 1),
    barren = sown(0, 1),
    frozen = sown(1, 0)
  assert.equal(
    good.dropped.length + poor.dropped.length + barren.dropped.length,
    0,
    'ogni seme ha una sola occasione',
  )
  assert.ok(good.sprouted > 150, String(good.sprouted))
  assert.ok(poor.sprouted > 15 && poor.sprouted < 80, String(poor.sprouted))
  assert.equal(barren.sprouted, 0)
  assert.equal(frozen.sprouted, 0)
  assert.equal(frozen.dropped.length, 200)
})

test('i salvataggi con il vecchio seme visibile si aprono senza perderlo', () => {
  const map = new Terrain(42)
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 5 * HZ; i++) sim.step()
  const saved = structuredClone(sim.exportState())
  saved.laws = 2
  const { animal, internal } = saved.creatures[0]
  Object.assign(animal, { carryingSeed: true })
  delete (internal as Carried).seeds
  ;(internal as Carried).seedAt = sim.tick + 5
  const again = Simulation.restore(map, saved)
  const first = carried(again).get(animal.id)!
  assert.ok(!('carryingSeed' in first.animal))
  assert.equal(first.internal.seedAt, undefined)
  assert.deepEqual(first.internal.seeds, [sim.tick + 5])
  const shed = again.shed
  for (let i = 0; i < 6; i++) again.step()
  assert.ok(again.shed > shed)
})
