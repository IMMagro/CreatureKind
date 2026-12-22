import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { hull, terminal } from '../src/engine/locomotion.ts'
import { type Cell } from '../src/engine/body.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { captive } from '../src/player.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()

// Velocità di regime sul prato di un corpo salvato, per scegliere una preda capace di fuggire.
const top = (c: { animal: { cells: Cell[] } }) => terminal(hull(c.animal.cells, 0.12), 3)

// Un cacciatore accanto a una preda, da soli nel mondo.
function encounter(spines: boolean, armor = 0) {
  const data = structuredClone(mature)
  const hunter = data.creatures.find(
    (c) => c.internal.counts.meat && c.internal.counts.mouth && c.internal.counts.eye,
  )!
  const target = data.creatures.find(
    (c) =>
      c.internal.counts.gut &&
      !c.internal.counts.meat &&
      !c.internal.counts.mouth &&
      c.internal.counts.eye &&
      top(c) >= top(hunter) * 0.8,
  )!
  const common = { y: 500, hydration: 100, aquatic: 0.12 }
  Object.assign(hunter.animal, common, { id: 3, x: 540, energy: 50, angle: Math.PI })
  Object.assign(target.animal, common, { id: 4, x: 500, energy: 70, angle: 0 })
  if (spines) target.animal.spines = true
  hunter.internal.counts.armor = armor
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  for (let i = 0; i < 20 && !sim.bites; i++) sim.step()
  assert.equal(sim.bites, 1)
  return { sim, hunter: sim.creatures.find((c) => c.id === 3)!, prey: sim.creatures.find((c) => c.id === 4)! }
}

test('chi morde una preda spinosa si ferisce e le fa meno male', () => {
  const plain = encounter(false),
    spiny = encounter(true),
    armored = encounter(true, 1)
  assert.equal(plain.sim.pricks, 0)
  assert.equal(plain.hunter.health, 100)
  assert.equal(spiny.sim.pricks, 1)
  assert.ok(Math.abs(100 - spiny.hunter.health - E.spineWound) < 1, String(spiny.hunter.health))
  assert.ok(spiny.hunter.pain > 0)
  assert.ok(spiny.prey.health > plain.prey.health)
  // La corazza protegge anche dalle punture.
  assert.ok(armored.hunter.health > spiny.hunter.health)
})

test('le spine nascono per mutazione e passano ai figli, solo nei mondi primordiali', () => {
  // Leggi 2: con i soli nutrienti disciolti (leggi 3) il costo delle spine pesa tanto che in 12 minuti la
  // selezione le elimina, e la prova misurerebbe la selezione invece dell'eredità.
  const young = new Simulation(map, 'primordial', 2),
    old = new Simulation(map)
  assert.ok(young.creatures.every((c) => !c.spines))
  const first = new Set(young.creatures.map((c) => c.id))
  for (const c of young.creatures) c.spines = true
  for (let i = 0; i < 12 * 60 * HZ; i++) {
    young.step()
    if (i < 60 * HZ) old.step()
  }
  const born = () => young.creatures.filter((c) => !first.has(c.id))
  const share = () => born().filter((c) => c.spines).length / born().length
  // La perdita delle spine è rara (spineLoss): con un centinaio di nati può non essercene ancora nessuna, e si
  // aspetta fino a 12 minuti in più invece di dipendere dalla storia di un seme.
  for (let i = 0; i < 12 * 60 * HZ && share() === 1; i++) young.step()
  assert.ok(born().length > 50 && share() > 0.7 && share() < 1, `${share()} su ${born().length}`)
  assert.ok(old.creatures.every((c) => !c.spines))
})

test('le spine restano nel salvataggio, nel terrario e dopo il rilascio', () => {
  const sim = new Simulation(map, 'primordial')
  const c = sim.creatures[0]
  c.spines = true
  const again = Simulation.restore(map, structuredClone(sim.exportState()))
  assert.equal(again.creatures[0].spines, true)
  const seen = { ...again.creatures[0] }
  const guest = captive('creature', seen, again.capture(c.id)!, again.tick)
  assert.equal(guest.spines, true)
  again.food.length = 0
  assert.ok(again.release(guest.source as never, seen.x, seen.y))
  assert.equal(again.creatures.at(-1)!.spines, true)
})
