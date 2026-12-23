import test from 'node:test'
import assert from 'node:assert/strict'
import { primordial, connected } from '../src/engine/body.ts'
import { ecology as E } from '../src/engine/config.ts'
import { distance, Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const minute = 1200

test('le prime forme di vita hanno 3 o 4 cellule, tutte diverse e senza organi avanzati', () => {
  const bodies = Array.from({ length: E.primordialLineages }, (_, i) => primordial(i, i < 3 ? 1 : -1))
  for (const body of bodies) {
    assert.ok(body.length === 3 || body.length === 4)
    assert.ok(connected(body))
    for (const c of body) assert.ok(['core', 'motor', 'gut', 'eye'].includes(c.type), c.type)
  }
  bodies.forEach((a, i) => bodies.slice(0, i).forEach((b) => assert.ok(distance(a, b) > 0)))
})

test('un mondo primordiale nasce semplice, in acqua e identico a parità di seme', () => {
  const a = new Simulation(new Terrain(42), 'primordial'),
    b = new Simulation(new Terrain(42), 'primordial')
  assert.equal(a.creatures.length, E.primordialFounders)
  assert.ok(E.primordialFounders >= 10 && E.primordialFounders <= 20)
  const map = new Terrain(42)
  for (const c of a.creatures) assert.ok(map.at(c.x, c.y) <= 1)
  assert.equal(new Set(a.creatures.map((c) => c.species)).size, E.primordialLineages)
  for (const c of a.creatures) assert.ok(c.genome.length <= 4)
  const aquatic = a.creatures.reduce((s, c) => s + c.aquatic, 0) / a.creatures.length
  assert.ok(aquatic > 0.5, String(aquatic))
  assert.deepEqual(structuredClone(a.creatures), structuredClone(b.creatures))
})

test('la vita semplice sopravvive di ciò che assorbe e acquista cellule e vista', () => {
  // Quanto crescono corpi e vista in un solo mondo in 14 minuti è un caso (su 16 semi le cellule aggiunte vanno
  // da 0 a 1,2, in media 0,44; gli occhi da 0,06 a 0,53): si guarda la media di quattro mondi.
  const seeds = [777, 1, 2, 3]
  let cells = 0,
    eyes = 0
  for (const seed of seeds) {
    const sim = new Simulation(new Terrain(seed), 'primordial')
    const size = () => sim.creatures.reduce((s, c) => s + c.genome.length, 0) / sim.creatures.length
    const sight = () =>
      sim.creatures.filter((c) => c.genome.some((x) => x.type === 'eye')).length / sim.creatures.length
    const before = { size: size(), sight: sight() }
    for (let i = 0; i < 14 * minute; i++) sim.step()
    // Senza stomaco la crescita è limitata da ciò che l'acqua porta: meno rapida che con le alghe. Da quando
    // girare costa energia chi nuota dritto può arenarsi: in ogni mondo si controlla che sopravviva e cresca.
    assert.ok(sim.creatures.length > E.primordialFounders, String(sim.creatures.length))
    assert.ok(sim.nutrients.flows.absorbed > 50 * sim.creatures.length)
    cells += (size() - before.size) / seeds.length
    eyes += (sight() - before.sight) / seeds.length
  }
  assert.ok(cells > 0.15, String(cells))
  // Dalle leggi 4 i fondatori si moltiplicano più in fretta (il disciolto delle piante d'acqua): in 14 minuti la vista
  // si diluisce fra più nati e cresce meno; che diventi di tutti lo controlla la prova primordiale di due ore.
  assert.ok(eyes > 0.05, String(eyes))
})

test('il salvataggio ricorda l’origine; i mondi precedenti tengono le loro regole', () => {
  const map = new Terrain(5)
  const world = structuredClone(new Simulation(map, 'primordial').exportState())
  assert.equal(Simulation.restore(map, world).primordial, true)
  assert.equal(Simulation.restore(map, structuredClone(world)).laws, 13)
  for (const laws of [3, 4])
    assert.equal(
      Simulation.restore(map, structuredClone(new Simulation(map, 'primordial', laws).exportState())).laws,
      laws,
    )
  // Un mondo primordiale salvato prima delle leggi 2 non sviluppa veleno, zone o tassi ereditabili.
  // Allora i fondatori avevano lo stomaco: il mondo di partenza è quello delle leggi 2.
  const early: Partial<typeof world> = structuredClone(new Simulation(map, 'primordial', 2).exportState())
  delete early.laws
  const sim = Simulation.restore(map, early as typeof world)
  for (let i = 0; i < 6 * minute; i++) sim.step()
  assert.equal(sim.laws, 1)
  assert.equal(sim.exportState().vacancy.length, 0)
  assert.ok(
    sim.births > 0 &&
      sim.creatures.every((c) => c.generation === 1 || (!c.toxin && c.mutability === undefined)),
  )
  const old: Partial<typeof world> = structuredClone(new Simulation(map).exportState())
  delete old.primordial
  delete old.laws
  assert.equal(Simulation.restore(map, old as typeof world).primordial, false)
})
