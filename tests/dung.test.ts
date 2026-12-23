import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Decoder, Encoder } from '../src/delta.ts'
import { frame } from '../server/view.ts'

type Inner = { counts: Record<string, number>; waste?: { energy: number; plant: number; seeds: number } }
type World = {
  eat(c: Creature): void
  absorb(c: Creature, meal: number, efficiency: number, plant?: boolean): void
  defecate(c: Creature): void
  decompose(): void
}
const open = (sim: Simulation) => sim as unknown as World
const inner = (c: Creature) => {
  const key = Object.getOwnPropertySymbols(c)[0]
  return (c as unknown as Record<symbol, Inner>)[key]
}
const total = (sim: Simulation) => sim.totalEnergy()
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} e ${b}`)

// Con le leggi 3 ogni alga vale algaeEnergy e si mangia intera; il boccone delle leggi 4 è in tests/flora.test.ts.
test('un pasto si divide fra corpo e intestino senza creare né perdere energia', () => {
  const sim = new Simulation(new Terrain(42), 'primordial', 3)
  const c = sim.creatures[0]
  c.energy = 20
  sim.food[0].x = c.x
  sim.food[0].y = c.y
  const f = sim.food[0]
  const grid = (sim as unknown as { foodGrid: { remove(f: object): void; add(f: object): void } }).foodGrid
  grid.remove(f)
  grid.add(f)
  const before = total(sim),
    plants = sim.food.length
  open(sim).eat(c)
  assert.equal(sim.food.length, plants - 1)
  close(total(sim), before)
  close(c.energy, 20 + E.algaeEnergy * (1 - E.undigestedPlant))
  close(inner(c).waste!.energy, E.algaeEnergy * E.undigestedPlant)
  // La carne si digerisce meglio; un onnivoro scarta molto di più.
  open(sim).absorb(c, 10, 1)
  close(inner(c).waste!.energy, E.algaeEnergy * E.undigestedPlant + 10 * E.undigestedMeat)
  open(sim).defecate(c)
  const [d] = sim.droppings
  close(d.plant, (E.algaeEnergy * E.undigestedPlant) / d.initial)
  close(total(sim), before + 10)
})

test('l’escremento si decompone, concima il punto e libera i semi', () => {
  const sim = new Simulation(new Terrain(42), 'primordial')
  const c = sim.creatures[0]
  // Alla temperatura di riferimento la decomposizione dura dungSeconds (leggi 8).
  for (const z of sim.weather.zones) z.temperature = E.rhythm.reference
  sim.soil.change(c.x, c.y, -1)
  open(sim).absorb(c, 60, 0.1, true)
  inner(c).waste!.seeds = 2
  open(sim).defecate(c)
  assert.equal(inner(c).waste!.energy, 0)
  const [d] = sim.droppings
  assert.equal(d.plant, 1)
  const size = d.initial
  sim.dropped = []
  sim.tick += (E.dungSeconds * HZ) / 2
  open(sim).decompose()
  close(d.energy, size / 2)
  assert.ok(Math.abs(sim.soil.at(c.x, c.y) - (E.dungManure * size) / 2) < 1e-5)
  assert.equal(sim.dropped.length, 0)
  sim.tick += E.dungSeconds * HZ
  open(sim).decompose()
  assert.equal(sim.droppings.length, 0)
  assert.ok(Math.abs(sim.soil.at(c.x, c.y) - E.dungManure * size) < 1e-5)
  assert.deepEqual(sim.dropped, [
    { x: c.x, y: c.y },
    { x: c.x, y: c.y },
  ])
})

// Gli escrementi arrivano con il primo stomaco, e quando compare dipende dalla storia del mondo: si prova un
// mondo dopo l'altro finché uno ne produce abbastanza, invece di affidarsi alla storia di un solo seme.
function droppings(seed: number) {
  const map = new Terrain(seed)
  const sim = new Simulation(map, 'primordial')
  let seen = 0,
    withSeeds = 0
  const known = new Set<number>()
  // Il bilancio torna: l'energia del mondo cambia esattamente di entrate − uscite del registro.
  const balance = () => total(sim) - sim.sources() + sim.sinks()
  const start = balance()
  // Con le leggi 3 i fondatori assorbono dall'acqua e non hanno stomaco: gli escrementi arrivano con chi
  // mangia, quindi dopo le prime mutazioni dello stomaco.
  for (let i = 1; i <= 1500 * HZ && !(seen > 50 && withSeeds > 5); i++) {
    sim.step()
    if (i % HZ) continue
    assert.ok(total(sim) <= E.energyBudget)
    assert.ok(Math.abs(balance() - start) < 1e-6 * total(sim), `scarto ${balance() - start}`)
    for (const d of sim.droppings) {
      if (known.has(d.id)) continue
      known.add(d.id)
      seen++
      if (d.seeds) withSeeds++
      assert.ok(d.initial > 0 && d.plant >= 0 && d.plant <= 1 && d.energy <= d.initial)
    }
    // Un pasto fatto in questo tick può superare la soglia: l'escremento esce al tick dopo.
    for (const c of sim.creatures)
      assert.ok((inner(c).waste?.energy ?? 0) < E.dungPerCell * c.cells.length + E.meatMeal)
  }
  return { map, sim, seen, withSeeds }
}

test('nel mondo vero la dimensione segue la taglia, il bilancio torna e il salvataggio riprende identico', () => {
  let world = droppings(42)
  for (const seed of [817, 20261220, 5]) {
    if (world.seen > 50 && world.withSeeds > 5) break
    world = droppings(seed)
  }
  const { map, sim, seen, withSeeds } = world
  assert.ok(seen > 50 && withSeeds > 5, `${seen} escrementi, ${withSeeds} con semi`)
  const again = Simulation.restore(map, structuredClone(sim.exportState()))
  for (let i = 0; i < 30 * HZ; i++) {
    sim.step()
    again.step()
  }
  assert.deepEqual(again.exportState(), sim.exportState())
})

test('i mondi con le leggi precedenti non producono escrementi', () => {
  const map = new Terrain(42)
  const saved = structuredClone(new Simulation(map, 'primordial').exportState())
  saved.laws = 2
  const sim = Simulation.restore(map, saved)
  for (let i = 0; i < 120 * HZ; i++) sim.step()
  assert.equal(sim.droppings.length, 0)
  assert.ok(sim.creatures.every((c) => !inner(c).waste))
})

test('chi guarda dal server riceve gli escrementi che inquadra, e li vede sparire', () => {
  const sim = new Simulation(new Terrain(42), 'primordial')
  const c = sim.creatures[0]
  open(sim).absorb(c, 60, 0.1, true)
  open(sim).defecate(c)
  const encoder = new Encoder(),
    decoder = new Decoder()
  const look = () => {
    const { droppings } = frame(sim, { x: c.x - 50, y: c.y - 50, w: 100, h: 100 })
    decoder.apply(JSON.parse(JSON.stringify(encoder.encode({ droppings }))))
    return decoder.list<{ id: number; plant: number; initial: number }>('droppings')
  }
  const [d] = look()
  assert.equal(d.id, sim.droppings[0].id)
  assert.equal(d.plant, 1)
  sim.droppings = []
  assert.equal(look().length, 0)
})
