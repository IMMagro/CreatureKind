import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { H, Terrain, W } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Inner = {
  climb?: number
  brain: { climb: number; speed: number; genome: Float32Array; senses: Float32Array }
  counts: Record<string, number>
  sleeping: boolean
}
type Guts = {
  think(c: Creature): void
  steer(c: Creature, bed: number): void
  touches(a: Creature, b: Creature): boolean
  breathless(c: Creature, biome: number, p: { x: number; y: number }): number
  rise(c: Creature, p: object): number
}
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]
const guts = (sim: Simulation) => sim as unknown as Guts
/** Il punto più profondo della mappa. */
const abyss = (() => {
  let best = { x: 0, y: 0 }
  for (let y = 0; y < H; y += 20)
    for (let x = 0; x < W; x += 20) if (map.height(x, y) < map.height(best.x, best.y)) best = { x, y }
  return best
})()

/** Le prime `n` creature di un mondo nuovo, nell'acqua profonda. */
function pool(n: number, laws = 16) {
  const data = new Simulation(map, 'primordial', laws).exportState()
  data.creatures = data.creatures.slice(0, n)
  data.animalOrder = data.creatures.map((c) => c.animal.id)
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  for (const c of sim.creatures) Object.assign(c, abyss, { energy: 90, hydration: 100, z: -60 })
  return sim
}

test('il rilievo segue i biomi: sott’acqua dove c’è acqua, sopra dove c’è terra', () => {
  let wrong = 0,
    seen = 0
  for (let y = 6; y < H; y += 50)
    for (let x = 6; x < W; x += 50) {
      const h = map.height(x, y)
      if (Math.abs(h) < 4) continue
      seen++
      if (h < 0 !== map.at(x, y) <= 1) wrong++
    }
  assert.ok(wrong < seen * 0.01, `${wrong} su ${seen}`)
  assert.ok(map.height(abyss.x, abyss.y) < -100)
})

test('leggi 16: chi vuole salire sale, chi vuole scendere scende, fra fondo e superficie; e costa', () => {
  const run = (climb: number) => {
    const sim = pool(1)
    const c = sim.creatures[0]
    guts(sim).think = () => {}
    inner(c).climb = climb
    inner(c).brain.speed = 0.8
    inner(c).counts = { ...inner(c).counts, reserve: 0 }
    for (let i = 0; i < 40 * HZ; i++) {
      Object.assign(c, abyss, { hydration: 100, health: 100, age: 1, fatigue: 0 })
      const spent = c.energy
      sim.step()
      const bed = map.height(c.x, c.y)
      assert.ok(c.z! <= 0 && c.z! >= bed, `${c.z} fuori da ${bed}`)
      if (i === 0) c.energy = spent
    }
    return c
  }
  const up = run(1),
    down = run(-1),
    still = run(0)
  assert.ok(up.z! > -10)
  assert.ok(down.z! < -100)
  assert.ok(still.z! < up.z! && still.z! > down.z!)
  assert.ok(up.energy < still.energy)
})

test('leggi 16: a quote diverse due corpi non si toccano', () => {
  const sim = pool(2)
  const [a, b] = sim.creatures
  a.z = b.z = -60
  assert.equal(guts(sim).touches(a, b), true)
  b.z = -100
  assert.equal(guts(sim).touches(a, b), false)
  const flat = pool(2, 15)
  assert.equal(guts(flat).touches(flat.creatures[0], flat.creatures[1]), true)
})

test('leggi 16: i polmoni servono solo vicino al pelo dell’acqua', () => {
  const sim = pool(1)
  const c = sim.creatures[0]
  Object.assign(c, { gills: 0, lungs: 1, z: -8 })
  assert.ok(guts(sim).breathless(c, 0, c) < 0.1)
  c.z = -90
  assert.ok(guts(sim).breathless(c, 0, c) > 0.9)
})

test('leggi 16: l’istinto porta verso il cibo sopra o sotto, e verso l’aria chi soffoca', () => {
  const sim = pool(1)
  const c = sim.creatures[0],
    s = inner(c)
  s.brain.climb = 0
  c.nature = { ...c.nature!, depth: 0.5, lure: 0.6, dread: 0.5, gasp: 0.6 }
  const bed = map.height(abyss.x, abyss.y)
  c.z = bed / 2
  const climb = (senses: Record<number, number>, choking?: number) => {
    s.brain.senses.fill(0)
    for (const [i, v] of Object.entries(senses)) s.brain.senses[+i] = v
    c.choking = choking
    guts(sim).steer(c, bed)
    return s.climb!
  }
  assert.ok(Math.abs(climb({})) < 0.01)
  assert.ok(climb({ 45: 0.4 }) > 0.5)
  assert.ok(climb({ 45: -0.4 }) < -0.5)
  assert.ok(climb({ 46: 0.4, 30: 0.8 }) < -0.5)
  c.lungs = 1
  assert.ok(climb({}, 0.8) > 0.5)
  c.lungs = 0
  assert.ok(Math.abs(climb({}, 0.8)) < 0.01)
})

test('leggi 16: le piante minute galleggiano, le altre crescono dal fondo', () => {
  const sim = pool(1)
  const c = sim.creatures[0]
  const bed = map.height(abyss.x, abyss.y)
  const plant = (size: number) => ({ ...abyss, gene: { aquatic: 0.9, size } })
  c.z = -60
  assert.equal(guts(sim).rise(c, plant(0.06)), 60)
  c.z = bed + 10
  assert.equal(guts(sim).rise(c, plant(0.6)), 0)
  c.z = -5
  assert.ok(guts(sim).rise(c, plant(0.6)) < 0)
  assert.ok(E.depth.afloat > 0.06)
})

test('leggi 16: la quota resta nel salvataggio; nei mondi di prima non c’è', () => {
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 2 * HZ; i++) sim.step()
  assert.ok(sim.creatures.every((c) => Number.isFinite(c.z)))
  assert.ok(new Set(sim.creatures.map((c) => Math.round(c.z!))).size > 4)
  const twin = Simulation.restore(map, structuredClone(sim.exportState()))
  for (let i = 0; i < HZ; i++) {
    sim.step()
    twin.step()
  }
  assert.deepEqual(twin.creatures.map((c) => c.z), sim.creatures.map((c) => c.z))
  const old = new Simulation(map, 'primordial', 15)
  for (let i = 0; i < HZ; i++) old.step()
  assert.ok(old.creatures.every((c) => c.z === undefined))
})
