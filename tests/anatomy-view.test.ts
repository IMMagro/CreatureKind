import test from 'node:test'
import assert from 'node:assert/strict'
import { anatomyView } from '../src/view/anatomy.ts'
import type { Cell } from '../src/engine/body.ts'

const ring: Cell[] = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]
  .map(([x, y]) => ({ x, y, type: 'gut' }))

test('Anatomia visiva: conserva tutti i contatti del tessuto attorno al motore', () => {
  const cells: Cell[] = [{ type: 'motor', x: 0, y: 0 }, ...ring]
  const before = structuredClone(cells)
  const { links, mouths } = anatomyView(cells)
  assert.equal(links.length, 6)
  assert.ok(links.every((link) => link.a && link.b))
  assert.equal(mouths.size, 0)
  assert.deepEqual(cells, before)
})

test('Due bocche opposte senza occhi si orientano verso le facce esterne', () => {
  const { links, mouths } = anatomyView([
    { type: 'mouth', x: -1, y: 0 },
    { type: 'gut', x: 0, y: 0 },
    { type: 'mouth', x: 1, y: 0 },
  ])
  assert.equal(mouths.get(0), Math.PI)
  assert.equal(mouths.get(2), 0)
  assert.equal(links.length, 2)
})

test('Un occhio fra bocca e stomaco non crea un contatto digestivo', () => {
  const { links } = anatomyView([
    { type: 'mouth', x: 0, y: 0 },
    { type: 'eye', x: 1, y: 0 },
    { type: 'meat', x: 2, y: 0 },
  ])
  assert.equal(links.length, 0)
})

test('Una bocca circondata non attraversa la membrana', () => {
  const { mouths } = anatomyView([{ type: 'mouth', x: 0, y: 0 }, ...ring])
  assert.equal(mouths.get(0), null)
})
