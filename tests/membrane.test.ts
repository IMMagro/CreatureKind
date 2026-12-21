import test from 'node:test'
import assert from 'node:assert/strict'
import { founder, growthOrder, type Cell } from '../src/engine/body.ts'
import { deform, growBody } from '../src/engine/soft.ts'
import { rng } from '../src/engine/terrain.ts'
import { drift, Membranes, rate, shift } from '../src/view/membrane.ts'

function body() {
  const genome = growthOrder(founder(rng(42)))
  const cells: Cell[] = []
  const motion = growBody(cells, genome, genome.length, 0)
  return { genome, cells, motion }
}
const counter = () => {
  const poses: (readonly Cell[])[] = []
  return { poses, bake: (pose: readonly Cell[]) => (poses.push(pose), { n: poses.length }) }
}

test('Stesso genoma e pose deformate diverse riusano la membrana cotta a riposo', () => {
  const { genome, cells } = body()
  const m = new Membranes<{ n: number }>(),
    { poses, bake } = counter()
  const first = m.get('s1', cells, genome, 'a', 0, bake)
  // Piccole deformazioni diverse a ogni fotogramma, sotto la soglia.
  for (let f = 1; f <= 60; f++) {
    const bent = cells.map((c, i) => (i ? { ...c, x: c.x + drift * 0.9 * Math.sin(f + i) } : c))
    assert.equal(m.get('s1', bent, genome, 'a', f / 60, bake), first)
    // Un altro individuo della stessa specie condivide la stessa cottura.
    assert.equal(m.get('s2', bent, genome, 'a', f / 60, bake), first)
  }
  assert.equal(poses.length, 1)
  // La membrana condivisa è cotta sulla posa del genoma, non su quella deformata.
  assert.equal(shift(poses[0], genome), 0)
  // Ritratti senza genoma: la posa a riposo è il corpo stesso.
  const portrait = m.get(undefined, cells, undefined, 'a', 0, bake)
  assert.equal(portrait, first)
})

test('Una deformazione ampia ricuoce al massimo poche volte al secondo', () => {
  const { genome, cells, motion } = body()
  const m = new Membranes<{ n: number }>(),
    { poses, bake } = counter()
  let deformed = 0
  // Due secondi a 60 fotogrammi, con curve strette e un urto continuo.
  for (let f = 0; f < 120; f++) {
    deform(cells, genome, motion, f * 0.4, 1, f, 1, 1)
    if (shift(cells, genome) > drift) deformed++
    const shown = m.get('s1', cells, genome, 'a', f / 60, bake)
    assert.ok(shown.n <= poses.length)
  }
  assert.ok(deformed > 60, 'la prova deve davvero deformare il corpo')
  // Una cottura a riposo più al massimo `rate` al secondo, più la prima.
  assert.ok(poses.length <= 1 + 2 * rate + 1, `cotture: ${poses.length}`)
  assert.ok(poses.length > 1, 'un corpo molto deformato deve ricuocere')
})
