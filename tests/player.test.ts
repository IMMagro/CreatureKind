import test from 'node:test'
import assert from 'node:assert/strict'
import { createPlayer, keep, left, price, refusal, rules, wait, type Captive } from '../src/player.ts'
import { family, prune, record, type Lineage } from '../src/lineage.ts'

const captive = (id: number): Captive => ({
  kind: 'creature',
  id,
  species: 'Velox viridis',
  color: 0xffffff,
  genome: [],
  cells: [],
  growth: 1,
  age: 10,
  maxAge: 100,
  longevity: 1,
  generation: 1,
  parent: 0,
  father: 0,
  stage: 'Adulta',
  vigor: 1,
  caught: 0,
  x: 0,
  y: 0,
})

test('il retino rispetta costo, ricarica, limite giornaliero e capienza', () => {
  const p = createPlayer()
  const noon = new Date(2026, 11, 20, 12).getTime()
  assert.equal(price('creature', 40), rules.creature)
  assert.equal(price('egg', 40), rules.egg)
  assert.equal(price('creature', rules.endangered), 0)
  assert.equal(refusal(p, 'creature', 40, noon), '')
  keep(p, captive(1), 40, noon)
  assert.equal(p.credits, rules.start - rules.creature)
  assert.equal(left(p, noon), rules.daily - 1)
  assert.equal(refusal(p, 'creature', 40, noon), 'full')
  p.terrarium.length = 0
  assert.equal(refusal(p, 'creature', 40, noon + 1000), 'cooldown')
  assert.ok(wait(p, noon + 1000) > 0)
  const later = noon + rules.cooldown * 1000
  assert.equal(refusal(p, 'creature', 40, later), '')
  p.used = rules.daily
  assert.equal(refusal(p, 'creature', 40, later), 'limit')
  assert.equal(left(p, noon + 24 * 3600 * 1000), rules.daily)
  // Una specie in pericolo si salva gratis anche a limite esaurito, e non lo consuma.
  assert.equal(refusal(p, 'creature', rules.endangered, later), '')
  p.used = 0
  keep(p, captive(2), rules.endangered, later)
  assert.equal(p.used, 0)
  assert.equal(p.credits, rules.start - rules.creature)
  p.terrarium.length = 0
  p.last = 0
  p.credits = 3
  assert.equal(refusal(p, 'creature', 40, later), 'credits')
  assert.equal(refusal(p, 'creature', 2, later), '')
})

test('il registro degli antenati segue nascite e morti e si pota', () => {
  const lineage: Lineage = new Map()
  const c = (id: number, parent = 0, father = 0, age = 0) => ({
    id,
    parent,
    father,
    species: 'A',
    color: 1,
    generation: 1,
    genome: [],
    age,
  })
  record(lineage, [c(1), c(2), c(9)], 20)
  record(lineage, [c(1), c(2), c(3, 1, 2)], 40)
  assert.equal(lineage.get(9)!.died, 40)
  record(lineage, [c(3, 1, 2), c(4, 3)], 60)
  assert.equal(lineage.get(1)!.died, 60)
  assert.deepEqual(
    family(lineage, 4).map((a) => a.id),
    [4, 3, 1, 2],
  )
  assert.deepEqual(
    family(lineage, 4, 1).map((a) => a.id),
    [4, 3],
  )
  prune(lineage, [])
  assert.ok(!lineage.has(9))
  assert.ok(lineage.has(1) && lineage.has(2))
  prune(lineage, [], 0)
  assert.ok(!lineage.has(1) && lineage.has(3))
  // Nel terrario non è morta; liberata, torna viva e resta tra gli antenati.
  lineage.get(3)!.caught = true
  record(lineage, [c(4, 3)], 80)
  assert.equal(lineage.get(3)!.died, undefined)
  prune(lineage, [], 0)
  assert.ok(lineage.has(3))
  record(lineage, [c(3, 1, 2), c(4, 3)], 100)
  assert.equal(lineage.get(3)!.caught, undefined)
  assert.equal(lineage.get(3)!.died, undefined)
})
