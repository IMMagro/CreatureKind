import test from 'node:test'
import assert from 'node:assert/strict'
import { exposure, type Cell } from '../src/engine/body.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation, type Captured } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const disc = (x: number, y: number, type: Cell['type'] = 'reserve'): Cell => ({ type, x, y, radius: 0.5 })

test('la superficie esposta è l’arco libero delle cellule: i vicini la coprono, la corazza non assorbe', () => {
  const one = exposure([disc(0, 0, 'core')])
  assert.ok(Math.abs(one - Math.PI) < 1e-9, String(one))
  const pair = exposure([disc(0, 0, 'core'), disc(1, 0)])
  assert.ok(pair < 2 * Math.PI && pair > 1.3 * Math.PI, String(pair))
  // A parità di cellule una fila espone più di un grumo: conviene a chi vive di ciò che assorbe.
  const row = exposure([disc(0, 0, 'core'), disc(1, 0), disc(2, 0), disc(3, 0)])
  const lump = exposure([disc(0, 0, 'core'), disc(1, 0), disc(0.5, 0.87), disc(1.5, 0.87)])
  assert.ok(row > lump, `${row} ${lump}`)
  const armored = exposure([disc(0, 0, 'core'), disc(1, 0, 'armor')])
  assert.ok(Math.abs(armored - pair / 2) < 1e-9)
})

// Un mondo vuoto con le leggi 3 in cui liberare a mano poche creature: nessuna alga, nessun predatore.
function box() {
  const sim = new Simulation(map, 'empty')
  sim.laws = 3
  sim.primordial = true
  return sim
}
function founders() {
  const source = new Simulation(map, 'primordial')
  // Una creatura per stirpe: corpi diversi, quindi superfici diverse.
  const seen = new Set<string>()
  return source.creatures
    .filter((c) => !seen.has(c.species) && seen.add(c.species))
    .map((c) => source.capture(c.id)!)
}
const internal = (c: Captured) => c.internal as { matureAt: number }

test('i fondatori del mondo primordiale non hanno stomaco, carne né bocca', () => {
  const sim = new Simulation(map, 'primordial')
  assert.equal(sim.laws, 3)
  for (const c of sim.creatures)
    for (const cell of c.genome) assert.ok(!['gut', 'meat', 'mouth'].includes(cell.type), cell.type)
  assert.ok(sim.nutrients.total() > 0)
})

test('l’assorbimento è proporzionale alla superficie esposta e alla quantità disciolta', () => {
  const ratios: number[] = []
  const surfaces = new Set<number>()
  for (const captive of founders())
    for (const amount of [0.5, 2, 6]) {
      const sim = box()
      sim.nutrients.fill(amount)
      const c = captive.creature
      assert.ok(sim.release(captive, c.x, c.y))
      const animal = sim.creatures[0]
      animal.energy = 40
      const surface = exposure(animal.genome.slice(0, animal.cells.length))
      surfaces.add(+surface.toFixed(6))
      const before = sim.nutrients.flows.absorbed
      sim.step()
      const taken = sim.nutrients.flows.absorbed - before
      assert.ok(taken > 0)
      ratios.push(taken / (surface * animal.growth * amount))
    }
  assert.ok(surfaces.size >= 3, 'servono corpi con superfici diverse')
  for (const r of ratios) assert.ok(Math.abs(r - E.nutrientUptake / HZ) < 1e-9 * r, String(r))
})

test('in un mondo chiuso il bilancio dell’energia si chiude con le sole fonti e perdite dichiarate', () => {
  const sim = box()
  sim.nutrients.fill(2)
  for (const captive of founders()) {
    internal(captive).matureAt = 1e9
    captive.creature.energy = 50
    assert.ok(sim.release(captive, captive.creature.x, captive.creature.y))
  }
  // Una carcassa in acqua accanto alla prima creatura: decomponendosi concima l'acqua.
  const at = sim.creatures[0]
  const r = { x: at.x, y: at.y, energy: 60, initial: 60, born: sim.tick }
  sim.remains.push(r)
  sim.remainsGrid.add(r)
  const total = () => sim.storedEnergy() + sim.food.length * E.algaeEnergy
  // Il registro del mondo (sources/sinks) conta anche i nutrienti versati a mano (`dissolve`).
  const balance = () => total() - sim.sources() + sim.sinks()
  const start = balance()
  for (let t = 0; t < 120 * HZ; t++) {
    sim.step()
    // L'acqua non è energia: tenerle idratate evita che chi si arena muoia di sete e aggiunga una carcassa
    // al conto del disciolto, qualunque strada prenda.
    for (const c of sim.creatures) c.hydration = 100
    if (t === 20 * HZ) assert.equal(sim.dissolve(r.x, r.y, 5), 5)
  }
  assert.equal(sim.deaths, 0)
  const f = sim.nutrients.flows
  assert.ok(f.absorbed > 0 && f.dissolved > 0 && f.exuded > 0 && f.leached > 0 && sim.ledger.grown > 0)
  const error = balance() - start
  assert.ok(Math.abs(error) < 1e-6 * total(), `scarto ${error}`)
  // La decomposizione non crea energia: nell'acqua finisce solo una parte di ciò che la carcassa perde.
  assert.ok(Math.abs(f.dissolved - 60 * E.decayDissolve) < 1e-6)
  assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= E.energyBudget)
})

test('il campo disciolto si salva con il mondo; i salvataggi che non l’hanno ripartono dal campo iniziale', () => {
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 30 * HZ; i++) sim.step()
  const saved = structuredClone(sim.exportState())
  const back = Simulation.restore(map, structuredClone(saved))
  assert.deepEqual([...back.nutrients.amount], [...sim.nutrients.amount])
  assert.deepEqual(back.nutrients.flows, sim.nutrients.flows)
  for (let i = 0; i < 5 * HZ; i++) {
    sim.step()
    back.step()
  }
  assert.deepEqual(structuredClone(back.creatures), structuredClone(sim.creatures))
  const old: Partial<typeof saved> = structuredClone(saved)
  delete old.nutrients
  const fresh = Simulation.restore(map, old as typeof saved)
  const wet = fresh.nutrients.wet.reduce((s, w) => s + w, 0)
  assert.ok(Math.abs(fresh.nutrients.total() - wet * E.nutrientInitial) < 1e-6)
  // I mondi già evoluti non hanno nutrienti e non li salvano.
  const mature = new Simulation(map)
  assert.equal(mature.nutrients.total(), 0)
  assert.equal(mature.exportState().nutrients, undefined)
  assert.equal(mature.dissolve(0, 0, 10), 0)
})
