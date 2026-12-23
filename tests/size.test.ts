import test from 'node:test'
import assert from 'node:assert/strict'
import { bulk, exposure, mouthsOn, type Cell } from '../src/engine/body.ts'
import { biteReflex, ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { growBody } from '../src/engine/soft.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()
const cell = (type: Cell['type'], x: number, y = 0): Cell => ({ type, x, y, radius: 0.5 })
const row = (types: Cell['type'][], way: number) => types.map((type, i) => cell(type, way * i))
const grow = (genome: Cell[]) => {
  const cells: Cell[] = []
  return { genome, cells, motion: growBody(cells, genome, genome.length, 0) }
}
type Inner = { life: number; adult: number; bulk: number; matureAt: number }
const inner = (c: object) =>
  (c as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

/** Un cacciatore e una preda, con i corpi dati e i nuclei a distanza `gap`, in un mondo con le leggi date. */
function duel(
  hunterBody: Cell[],
  preyBody: Cell[],
  gap: number,
  laws = 5,
  spines = false,
  y = 500,
  x = 1000,
) {
  const data = structuredClone(mature)
  data.laws = laws
  const hunter = data.creatures.find(
    (c) => c.internal.counts.meat && c.internal.counts.mouth && c.internal.counts.eye,
  )!
  const target = data.creatures.find(
    (c) => c.internal.counts.gut && !c.internal.counts.meat && !c.internal.counts.mouth,
  )!
  const bodies = [grow(hunterBody), grow(preyBody)]
  ;[hunter, target].forEach((c, i) => {
    const { motion, genome, cells } = bodies[i]
    const counts: Partial<Record<Cell['type'], number>> = {}
    for (const { type } of cells) counts[type] = (counts[type] ?? 0) + 1
    Object.assign(c.animal, { y, angle: 0, hydration: 100, aquatic: 0.12, growth: 1, health: 100 })
    Object.assign(c.animal, { genome, cells, spines: false })
    Object.assign(c.internal, { motion, counts, hull: undefined, bulk: bulk(genome), adult: bulk(genome) })
  })
  Object.assign(hunter.animal, { id: 3, x, energy: 40, power: 5 })
  Object.assign(target.animal, { id: 4, x: x + gap, energy: 60, power: 1, spines })
  const brain = hunter.internal.brain
  brain.genome[3 * (brain.genome.length / brain.memory.length) + 28] = biteReflex.drive + 4
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  const [h, p] = sim.creatures
  for (let i = 0; i < 4 && !sim.bites; i++) sim.step()
  return { sim, hunter: h, prey: p }
}
const jaws = (n: number): Cell[] => [
  cell('core', 0),
  cell('meat', -1),
  cell('eye', 0, 1),
  ...[-0.5, 0.5].slice(0, n).map((y) => cell('mouth', 0.9, y)),
]
const prey = (n: number) => row(['core', 'gut', ...Array<Cell['type']>(n - 2).fill('reserve')], 1)

test('il corpo di sei cellule medie è il riferimento: massa 1, tutto resta come nelle leggi 4', () => {
  const six = row(['core', 'gut', 'eye', 'motor', 'motor', 'brain'], 1)
  assert.equal(bulk(six), 1)
  assert.equal(bulk([...six, ...six]), 2)
  const thin = exposure(prey(3)) / bulk(prey(3)),
    // Un corpo compatto da 7 cellule: una al centro e sei intorno.
    disc = [
      cell('core', 0),
      ...[0, 1, 2, 3, 4, 5].map((i) => cell('gut', Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3))),
    ]
  assert.ok(thin > 1.2 * (exposure(disc) / bulk(disc)))
})

test('morso: conta la massa di chi lo subisce e quante bocche arrivano', () => {
  const small = 100 - duel(jaws(1), prey(4), 45).prey.health,
    large = 100 - duel(jaws(1), prey(8), 45).prey.health,
    double = 100 - duel(jaws(2), prey(8), 45).prey.health
  assert.ok(small > 0 && Math.abs(small / large - 2) < 0.1, `${small} ${large}`)
  assert.ok(Math.abs(double / large - 2) < 0.1, `${double} ${large}`)
  // Prima delle leggi 5 taglia e bocche non cambiano il danno.
  const before = [duel(jaws(1), prey(4), 45, 4), duel(jaws(2), prey(8), 45, 4)].map(
    (d) => 100 - d.prey.health,
  )
  assert.ok(before[0] > 0 && Math.abs(before[0] - before[1]) < 0.5, String(before))
})

test('morso: decide la bocca e non il nucleo; nessuna preda è vietata', () => {
  // Una bocca dietro al corpo non addenta chi sta davanti, anche se i nuclei sono vicini.
  const behind = [cell('core', 0), cell('eye', 0, 1), cell('meat', -1), cell('mouth', -2)]
  assert.equal(duel(behind, prey(4), 60).sim.bites, 0)
  assert.equal(duel(behind, prey(4), 60, 4).sim.bites, 1)
  assert.equal(
    mouthsOn(
      { cells: jaws(2), angle: 0, growth: 1 },
      { cells: prey(4), angle: 0, growth: 1 },
      45,
      0,
      E.size.lunge,
    ),
    2,
  )
  assert.equal(
    mouthsOn(
      { cells: jaws(2), angle: Math.PI, growth: 1 },
      { cells: prey(4), angle: 0, growth: 1 },
      60,
      0,
      E.size.lunge,
    ),
    0,
  )
  // Una preda più forte si può mordere: il limite è il danno, non un divieto.
  const armored = [
    cell('core', 0),
    ...row(Array<Cell['type']>(9).fill('armor'), 1).map((c) => ({ ...c, x: c.x + 1 })),
  ]
  assert.equal(duel(jaws(1), armored, 45).sim.bites, 1)
})

test('morso e pasto arrivano fino in punta ai corpi lunghi, anche oltre i settori adiacenti', () => {
  // A x = 1115 il cacciatore è sul bordo del suo settore (1120): la preda, a 170 unità, è due settori più in là.
  const long = row(['core', 'gut', ...Array<Cell['type']>(8).fill('reserve')], -1)
  for (const x of [1000, 1115])
    assert.equal(duel(jaws(1), long, 170, 5, false, 500, x).sim.bites, 1, String(x))
  // Una carcassa vicino alla cellula della carne in punta a una catena.
  const chain = row(['core', ...Array<Cell['type']>(9).fill('reserve'), 'meat'], 1)
  for (const x of [1000, 1115]) {
    const { sim, hunter } = duel(chain, prey(4), 1500, 5, false, 500, x)
    const inside = sim as unknown as {
      scavenge(c: object, hunt: boolean): void
      remainsGrid: { add(r: object): void }
    }
    const carcass = {
      x: hunter.x + 165 * Math.cos(hunter.angle),
      y: hunter.y + 165 * Math.sin(hunter.angle),
      energy: 20,
      initial: 20,
      born: 0,
    }
    inside.remainsGrid.add(carcass)
    inside.scavenge(hunter, false)
    assert.equal(carcass.energy, 0, String(x))
  }
})

test('le punture feriscono meno un corpo grande', () => {
  const big = [
    ...jaws(1),
    ...row(Array<Cell['type']>(6).fill('reserve'), -1).map((c) => ({ ...c, x: c.x - 2 })),
  ]
  const small = duel(jaws(1), prey(4), 45, 5, true),
    large = duel(big, prey(4), 45, 5, true)
  assert.equal(small.sim.pricks, 1)
  assert.equal(large.sim.pricks, 1)
  const ratio = (100 - small.hunter.health) / (100 - large.hunter.health)
  assert.ok(Math.abs(ratio - bulk(big) / bulk(jaws(1))) < 0.2, String(ratio))
})

test('vita attesa: cresce con la radice quarta della massa adulta, solo dalle leggi 5', () => {
  // La durata varia del 10% fra un individuo e l'altro: la media si fa su più mondi.
  const maps = Array.from({ length: 12 }, (_, i) => new Terrain(i + 1))
  const mean = (laws: number, large: boolean) => {
    const grown = maps
      .flatMap((m) => new Simulation(m, 'primordial', laws).creatures)
      .filter((c) => c.genome.length === (large ? 4 : 3))
    return (
      grown.reduce(
        (s, c) => s + inner(c).life / c.longevity / (laws < 5 ? 1 : inner(c).adult ** E.size.tempo),
        0,
      ) / grown.length
    )
  }
  for (const laws of [4, 5])
    for (const large of [false, true])
      assert.ok(Math.abs(mean(laws, large) / E.lifespan - 1) < 0.03, `${laws} ${large} ${mean(laws, large)}`)
})

test('sete: fuori dall’acqua un corpo sottile secca prima di uno compatto', () => {
  const dry = (genome: Cell[], laws: number) => {
    const { sim, prey: c } = duel(jaws(1), genome, 1500, laws)
    // Prato, lontano dall'acqua e senza caldo: conta solo la pelle.
    const spot = { x: 0, y: 0 }
    search: for (spot.y = 20; spot.y < 3600; spot.y += 40)
      for (spot.x = 20; spot.x < 6400; spot.x += 40) if (map.at(spot.x, spot.y) === 3) break search
    Object.assign(c, spot, { hydration: 100 })
    for (let i = 0; i < 2 * HZ; i++) sim.step()
    return 100 - c.hydration
  }
  const thin = row(['core', 'gut', 'eye'], 1),
    round = [
      cell('core', 0),
      ...[0, 1, 2, 3, 4, 5].map((i) => cell('gut', Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3))),
    ]
  assert.ok(dry(thin, 5) > 1.2 * dry(round, 5))
  assert.ok(Math.abs(dry(thin, 4) / dry(round, 4) - 1) < 0.02)
})

test('salvataggio: un mondo delle leggi 5 riprende identico; uno più vecchio calcola la massa mancante', () => {
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 60 * HZ; i++) sim.step()
  const twin = Simulation.restore(map, structuredClone(sim.exportState()))
  for (let i = 0; i < 20 * HZ; i++) {
    sim.step()
    twin.step()
  }
  assert.deepEqual(twin.creatures, sim.creatures)
  const old = structuredClone(new Simulation(map, 'primordial', 4).exportState())
  for (const c of old.creatures) {
    delete (c.internal as Partial<Inner>).bulk
    delete (c.internal as Partial<Inner>).adult
  }
  const back = Simulation.restore(map, old)
  assert.equal(back.laws, 4)
  assert.ok(back.creatures.every((c) => Math.abs(inner(c).adult - bulk(c.genome)) < 1e-12))
})
