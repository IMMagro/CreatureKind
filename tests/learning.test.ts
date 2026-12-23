import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Brain, causes, look, type Visible } from '../src/engine/brain.ts'
import { Grid } from '../src/engine/grid.ts'
import { Terrain, rng } from '../src/engine/terrain.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { hull, terminal } from '../src/engine/locomotion.ts'
import { type Cell } from '../src/engine/body.ts'

const map = new Terrain(42)
test('I cinque raggi distinguono simili, prede e pericoli, anche un aggressore già incontrato', () => {
  const me = { x: 200, y: 200, power: 10, species: 'A' }
  const others = new Grid<Visible>()
  others.add({ ...me, x: 240 })
  others.add({ ...me, x: 240, y: 160, power: 8, species: 'B' })
  others.add({ ...me, x: 240, y: 240, power: 12, species: 'C', armed: true, id: 31 })
  others.add({ ...me, x: 210, power: 20, species: 'D', armed: false })
  const senses = new Float32Array(40)
  const target = look(me, 0, 100, map, new Grid(), others, senses, (id) => (id === 31 ? 1 : 0))
  assert.equal(target?.id, 31)
  assert.ok(senses[7] > 0 && senses[24] > 0 && senses[31] > 0)
  assert.equal(senses[30], 0)
  assert.equal(senses[39], 1)
})
test('Il rinforzo modifica le sinapsi espresse senza alterare quelle ereditate', () => {
  const a = new Brain(1, rng(84))
  const genome = a.genome.slice()
  a.senses[1] = 0.9
  a.decide()
  const out = a.outputs.slice()
  const before = a.memory.slice()
  a.reward(1, causes.biting)
  assert.ok(a.plastic.some((x) => x !== 0))
  a.memory.set(before)
  const comparison = structuredClone(a)
  Brain.restore(comparison)
  comparison.plastic.fill(0)
  comparison.decide()
  a.decide()
  assert.notDeepEqual(a.outputs, comparison.outputs)
  assert.notDeepEqual(a.outputs, out)
  assert.deepEqual(a.genome, genome)
  const child = new Brain(1, () => 0.5, a, undefined, false, 0)
  assert.deepEqual(child.genome, genome)
  assert.ok(child.plastic.every((x) => x === 0))
  assert.equal(child.learned, 0)
})
test('Migrazione dei salvataggi con 23 ingressi e nessuna memoria', () => {
  const data = structuredClone(new Simulation(map).exportState())
  for (const { internal } of data.creatures) {
    const b = internal.brain
    b.senses = b.senses.slice(0, 23)
    b.genome = Float32Array.from(
      [...b.memory].flatMap((_, i) => Array.from(b.genome.slice(i * 55, i * 55 + 30))),
    )
    for (const k of ['plastic', 'learned']) Reflect.deleteProperty(b, k)
    Reflect.deleteProperty(internal, 'experience')
  }
  const old = data.creatures[0].internal.brain.genome.slice()
  const sim = Simulation.restore(map, data)
  const b = sim.exportState().creatures[0].internal.brain
  assert.equal(b.senses.length, 47)
  assert.deepEqual(b.genome.slice(55, 85), old.slice(30, 60))
  for (let i = 0; i < 100; i++) sim.step()
  assert.ok(sim.creatures.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y)))
})
test('Migrazione dei salvataggi con 40 ingressi, senza la pelle', () => {
  const data = structuredClone(new Simulation(map).exportState())
  for (const { internal } of data.creatures) {
    const b = internal.brain
    b.senses = b.senses.slice(0, 40)
    b.genome = Float32Array.from(
      [...b.memory].flatMap((_, i) => Array.from(b.genome.slice(i * 55, i * 55 + 47))),
    )
  }
  const old = data.creatures[0].internal.brain.genome.slice()
  const sim = Simulation.restore(map, data)
  const b = sim.exportState().creatures[0].internal.brain
  assert.equal(b.senses.length, 47)
  assert.deepEqual(b.genome.slice(55, 102), old.slice(47, 94))
  assert.deepEqual([...b.genome.slice(102, 106)], [0, 0, 0, 0])
  for (let i = 0; i < 100; i++) sim.step()
  assert.ok(sim.creatures.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y)))
})
test('Migrazione dei salvataggi con 42 ingressi, senza il fiuto', () => {
  const data = structuredClone(new Simulation(map).exportState())
  for (const { internal } of data.creatures) {
    const b = internal.brain
    b.senses = b.senses.slice(0, 42)
    b.genome = Float32Array.from(
      [...b.memory].flatMap((_, i) => Array.from(b.genome.slice(i * 55, i * 55 + 49))),
    )
  }
  const old = data.creatures[0].internal.brain.genome.slice()
  const sim = Simulation.restore(map, data)
  const b = sim.exportState().creatures[0].internal.brain
  assert.equal(b.senses.length, 47)
  assert.deepEqual(b.genome.slice(55, 104), old.slice(49, 98))
  assert.deepEqual([...b.genome.slice(104, 106)], [0, 0])
  for (let i = 0; i < 100; i++) sim.step()
  assert.ok(sim.creatures.every((c) => Number.isFinite(c.x) && Number.isFinite(c.y)))
})

// Velocità di regime sul prato di un corpo salvato, per scegliere una preda capace di fuggire.
const top = (c: { animal: { cells: Cell[] } }) => terminal(hull(c.animal.cells, 0.12), 3)

function encounter(energy: number, separation: number) {
  const data = structuredClone(new Simulation(map).exportState())
  const hunter = data.creatures.find(
    (c) => c.internal.counts.meat && c.internal.counts.mouth && c.internal.counts.eye,
  )!
  const target = data.creatures.find(
    (c) =>
      c.internal.counts.gut &&
      !c.internal.counts.meat &&
      c.internal.counts.eye &&
      !c.internal.counts.mouth &&
      top(c) >= top(hunter) * 0.8,
  )!
  Object.assign(hunter.animal, {
    id: 3,
    x: 500 + separation,
    y: 500,
    energy: 50,
    angle: Math.PI,
    hydration: 100,
    aquatic: 0.12,
  })
  Object.assign(target.animal, { id: 4, x: 500, y: 500, energy, angle: 0, hydration: 100, aquatic: 0.12 })
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  return Simulation.restore(map, data)
}
test('La fuga anticipa il primo morso e dipende dalle risorse disponibili', () => {
  const sim = encounter(70, 65)
  sim.step()
  assert.equal(sim.bites, 0)
  assert.equal(sim.creatures[1].mood, 'In fuga')
  const exhausted = encounter(6, 65)
  exhausted.step()
  assert.ok(
    exhausted
      .activity(4)!
      .senses.slice(28, 33)
      .some((value) => value > 0),
  )
  assert.notEqual(exhausted.creatures[1].mood, 'In fuga')
})
test('Il morso lascia un ricordo del luogo e dell’aggressore', () => {
  const sim = encounter(70, 40)
  for (let i = 0; i < 4; i++) sim.step()
  assert.equal(sim.bites, 1)
  const mind = sim.activity(4)!
  assert.ok(mind.memories.some((m) => m.kind === 'attacker' && m.id === 3))
  assert.ok(mind.memories.some((m) => m.kind === 'danger'))
  assert.ok(mind.learned > 0)
})

// Le sinapsi di quali uscite ha cambiato ciò che è appena successo alla creatura `id`.
function trained(sim: Simulation, id: number) {
  const { plastic } = sim.exportState().creatures.find((c) => c.animal.id === id)!.internal.brain
  const outputs = new Set<number>()
  plastic.forEach((x, i) => x && outputs.add(i % 6))
  return [...outputs].sort()
}
test('Ogni esperienza rinforza solo le azioni che possono averla causata', () => {
  const sim = encounter(70, 40)
  for (let i = 0; i < 4; i++) sim.step()
  assert.equal(sim.bites, 1)
  // Chi morde: sterzo, velocità, mangiare e morso. Chi è morsa: solo dove si trovava.
  assert.deepEqual(trained(sim, 3), [0, 1, 2, 4])
  assert.deepEqual(trained(sim, 4), [0, 1])
})
test('Mangiare piante non cambia mai la voglia di mordere o di dividersi', () => {
  const sim = new Simulation(map)
  for (let i = 0; i < 20 * 20; i++) sim.step()
  const eaters = sim
    .exportState()
    .creatures.filter(({ internal: s }) => s.brain.learned && !s.counts.meat && !s.counts.mouth)
  assert.ok(eaters.length > 20)
  for (const { animal } of eaters) for (const k of trained(sim, animal.id)) assert.ok(k < 3, String(k))
})

test('leggi 6: la taglia dice quanto un altro attira e quanto allarma, senza un confine scritto', () => {
  const see = (size: number, armed: boolean) => {
    const senses = new Float32Array(42)
    const others = new Grid<Visible>()
    const me = { x: 500, y: 500, id: 1, species: 'a' }
    others.add({ x: 550, y: 500, id: 2, species: 'b', armed })
    const mass = (a: Visible) => (a.id === 1 ? 1 : size)
    const threat = look(me, 0, 100, map, new Grid(), others, senses, undefined, [0], undefined, false, mass)
    return { prey: senses[25], danger: senses[30], threat: threat?.id }
  }
  const [small, equal, large] = [0.25, 1, 4].map((s) => see(s, true))
  assert.ok(small.danger < equal.danger && equal.danger <= large.danger)
  assert.ok(small.prey >= equal.prey && equal.prey > large.prey && large.prey > 0)
  assert.equal(large.threat, 2)
  // Senza bocca non fa paura, per quanto sia grande.
  assert.deepEqual([see(4, false).danger, see(4, false).threat], [0, undefined])
})
