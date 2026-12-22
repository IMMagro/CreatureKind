import test from 'node:test'
import assert from 'node:assert/strict'
import { fate } from '../src/engine/simulation.ts'
import { ecology as E } from '../src/engine/config.ts'

test('l’incrocio fra specie è deciso una volta per coppia, non a ogni pensiero', () => {
  let crosses = 0,
    fertile = 0
  const n = 20000
  for (let i = 1; i <= n; i++) {
    const other = i + 1 + (i % 37)
    assert.equal(fate(i, other), fate(other, i))
    if (fate(i, other) < E.hybridChance) crosses++
    if (fate(i, 0) < E.hybridFertility) fertile++
  }
  assert.ok(Math.abs(crosses / n - E.hybridChance) < 0.01, String(crosses / n))
  assert.ok(Math.abs(fertile / n - E.hybridFertility) < 0.02, String(fertile / n))
})
