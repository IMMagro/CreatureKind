import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { fiber, forms, matureSeconds, plantEnergy, type Gene } from '../src/engine/flora.ts'
import { Simulation, type Creature, type Plant } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { plant as view } from '../src/wire.ts'

const map = new Terrain(42)
const bush: Gene = { ...forms.find((f) => f.name === 'radicata')!.gene, size: 0.8, thorns: 0, toxin: 0, fruit: 0 }
type Inner = {
  guts: number
  counts: Record<string, number>
  waste?: { energy: number; plant: number }
}
type World = {
  graze(c: Creature): void
  floraSecond(): void
  growth: number
  addPlant(p: { x: number; y: number }, seed: { gene: Gene; lineage: number }, given?: boolean): Plant
  removePlant(f: Plant): void
  floraLineages: { id: number }[]
}
const open = (sim: Simulation) => sim as unknown as World
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

/** Un erbivoro sopra una sola pianta: appena nata o adulta. */
function table(young: boolean, laws = 12, guts = 1, energy = 30) {
  const sim = new Simulation(map, 'primordial', laws)
  const c = sim.creatures[0],
    w = open(sim)
  while (sim.food.length) w.removePlant(sim.food[0])
  const s = inner(c)
  s.guts = s.counts.gut = guts
  s.counts.reserve = 0
  c.cells[1] = { ...c.cells[1], type: 'gut' }
  c.energy = energy
  const f = w.addPlant({ x: c.x, y: c.y }, { gene: bush, lineage: w.floraLineages[0].id }, !young)
  if (!young) f.born = -Math.ceil(matureSeconds(bush) * HZ) - 1
  return { sim, w, c, s, f }
}

test('leggi 12: un germoglio nasce piccolo, cresce con la luce e non sembra brucato', () => {
  const { sim, w, f } = table(true)
  const whole = plantEnergy(bush)
  const mass = () => whole * (1 - (f.grazed ?? 0))
  assert.ok(Math.abs(mass() - E.flora.seedling * whole) < 1e-9 && f.growing)
  assert.equal(view(f).grazed, undefined)
  for (const z of sim.weather.zones) Object.assign(z, { temperature: 20, moisture: 1 })
  const before = sim.totalEnergy(),
    start = mass(),
    grown = sim.ledger.grown
  for (let i = 0; i < 20; i++) w.floraSecond()
  assert.ok(mass() > start, `${start} ${mass()}`)
  // Ciò che cresce viene dalla luce ed è nel registro.
  assert.ok(Math.abs(sim.totalEnergy() - before - (sim.ledger.grown - grown)) < 1e-6)
  assert.equal(table(true, 11).f.grazed, undefined)
})

test('leggi 12: il germoglio nutre poco e muore, il cespuglio nutre di più ed è fibroso', () => {
  const meal = (young: boolean, laws = 12, guts = 1) => {
    const t = table(young, laws, guts)
    const before = t.sim.totalEnergy()
    t.w.graze(t.c)
    assert.ok(Math.abs(t.sim.totalEnergy() - before) < 1e-9)
    return { gained: t.c.energy - 30, left: t.sim.food.length, dung: t.s.waste!.energy }
  }
  const sprout = meal(true),
    adult = meal(false)
  assert.ok(sprout.gained > 0 && sprout.gained < adult.gained, `${sprout.gained} ${adult.gained}`)
  assert.equal(sprout.left, 0)
  assert.equal(adult.left, 1)
  // A parità di boccone la pianta matura rende meno di prima, e la differenza va negli escrementi.
  const old = meal(false, 11)
  assert.ok(adult.gained < 0.8 * old.gained && adult.dung > old.dung)
  assert.ok(Math.abs(adult.gained + adult.dung - old.gained - old.dung) < 1e-9)
  // Un intestino più lungo recupera parte della fibra.
  assert.ok(meal(false, 12, 3).gained > adult.gained)
  assert.equal(fiber(bush, 0), 0)
})

test('leggi 12: il cibo oltre il bisogno finisce negli escrementi', () => {
  const eat = (laws: number) => {
    const t = table(false, laws, 1, 99)
    t.w.graze(t.c)
    return { dung: t.s.waste!.energy, lost: t.sim.ledger.wasted.overflow }
  }
  assert.equal(eat(12).lost, 0)
  assert.ok(eat(11).lost > 0 && eat(12).dung > eat(11).dung, JSON.stringify([eat(11), eat(12)]))
})
