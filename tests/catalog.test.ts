import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCatalog, updateCatalog, discover } from '../src/catalog.ts'
import { HZ } from '../src/engine/config.ts'

const mother = {
  species: 'Tilia alba',
  origin: '',
  genome: [{ type: 'core' as const, x: 0, y: 0 }],
  color: 0xffff00,
}
const child = { ...mother, species: 'Tilia nova', origin: mother.species, color: 0xff66aa }

test('Catalogo clonabile con genealogia, scopritore unico e specie estinte', () => {
  const c = createCatalog()
  updateCatalog(c, [mother, mother], 0)
  assert.ok(discover(c, mother.species, 0, 'Ada'))
  updateCatalog(c, [child], HZ)
  const saved = structuredClone(c)
  assert.deepEqual(saved, c)
  assert.equal(saved.species.get(child.species)?.origin, mother.species)
  const entry = saved.species.get(mother.species)!
  assert.equal(entry.extinct, HZ)
  assert.deepEqual(entry.history, [
    [0, 2],
    [HZ, 0],
  ])
  updateCatalog(saved, [mother], 3 * HZ)
  assert.equal(entry.extinct, undefined)
  assert.equal(entry.peak, 2)
  assert.equal(discover(saved, mother.species, 3 * HZ), false)
  assert.equal(entry.discoverer, 'Ada')
  assert.equal(c.species.get(mother.species)?.population, 0)
})

test('Registrazioni ravvicinate e lunghe conservano il primo campione e il picco', () => {
  const c = createCatalog()
  for (let n = 0; n < 2000; n++) updateCatalog(c, n === 5 ? [mother, mother] : [mother], HZ * n)
  updateCatalog(c, [], 1999 * HZ)
  updateCatalog(c, [], 1999 * HZ)
  const e = c.species.get(mother.species)!
  assert.ok(e.history.length <= 128)
  assert.deepEqual(e.history[0], [0, 1])
  assert.deepEqual(e.history.at(-1), [1999 * HZ, 0])
  assert.equal(e.peak, 2)
})
