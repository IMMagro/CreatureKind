import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { type Cell } from '../src/engine/body.ts'

test('due specie non hanno mai lo stesso nome, anche quando le varietà estinte escono dall’elenco', () => {
  const sim = new Simulation(new Terrain(42))
  // Lo stesso nome estratto ogni volta, come può capitare in un mondo lungo.
  const inner = sim as unknown as {
    pick: <T>(items: T[]) => T
    family: (cells: Cell[]) => { species: string }
    variety: (cells: Cell[], from: object) => object
    families: { species: string; pending?: boolean }[]
  }
  inner.pick = (items) => items[0]
  const cells = sim.creatures[0].genome
  inner.family(cells)
  const extinct = inner.variety(cells, inner.families[0])
  inner.family(cells)
  inner.families = inner.families.filter((f) => f !== extinct)
  inner.family(cells)
  const names = inner.families.filter((f) => !f.pending).map((f) => f.species)
  assert.equal(new Set(names).size, names.length, names.join(', '))
})
