import test from 'node:test'
import assert from 'node:assert/strict'
import { cartesian, connected, founder, growthOrder, mutate, type Cell } from '../src/engine/body.ts'
import { contactImpulse, deform, growBody } from '../src/engine/soft.ts'
import { rng } from '../src/engine/terrain.ts'

test('Crescita continua: ogni prefisso mantiene i legami senza imporre direzioni fisse', () => {
  const random = rng(141),
    genes = founder(random)
  assert.ok(genes.some((p) => !Number.isInteger(p.x) && !Number.isInteger(p.y)))
  for (let n = 0; n < 200; n++) {
    mutate(genes, random)
    const sorted = growthOrder(genes)
    for (let i = 1; i <= sorted.length; i++) assert.ok(connected(sorted.slice(0, i)))
  }
})

test('Un urto e una curva deformano le cellule, non il DNA. A riposo il corpo recupera', () => {
  const genes = growthOrder(founder(rng(42)))
  const original = structuredClone(genes)
  const cells: Cell[] = []
  const m = growBody(cells, genes, genes.length, 0)
  const impact = contactImpulse(cells, m, 0, 1, { cells, angle: 0, growth: 1 }, 8, 0)
  assert.ok(impact.x !== 0 || impact.y !== 0)
  assert.ok(m.nodes.some((v) => v.vx || v.vy))
  for (let t = 0; t < 45; t++) deform(cells, genes, m, t * 0.13, 1, t, 0, 0)
  const strain = () => cells.reduce((s, p, i) => s + Math.hypot(p.x - genes[i].x, p.y - genes[i].y), 0)
  const bent = strain()
  assert.ok(bent > 0.1 && m.drag < 1)
  for (let t = 0; t < 120; t++) deform(cells, genes, m, m.angle, 0, t, 0, 0)
  assert.ok(strain() < bent * 0.05)
  assert.deepEqual(genes, original)
  assert.ok(connected(cells))
})
test('Il vecchio piano assiale viene convertito una sola volta', () => {
  const old: Cell[] = [
    { type: 'core', x: 0, y: 0 },
    { type: 'eye', x: 0, y: 1 },
  ]
  const now = cartesian(old)
  assert.equal(now[1].x, 0.5)
  assert.equal(now[1].y, Math.sqrt(3) / 2)
  assert.equal(cartesian(now), now)
  assert.equal(old[1].x, 0)
})
