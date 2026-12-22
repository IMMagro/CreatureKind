import test from 'node:test'
import assert from 'node:assert/strict'
import { season, seasonName } from '../src/engine/climate.ts'
import { DAY, ecology as E, HZ } from '../src/engine/config.ts'

test('l’estate è la stagione più calda e l’inverno la più fredda', () => {
  const year = HZ * DAY * E.seasonDays * 4
  const values: Record<string, number[]> = {}
  for (let i = 0; i < 400; i++) {
    const tick = (year * (i + 0.5)) / 400
    ;(values[seasonName(tick)] ??= []).push(season(tick))
  }
  const mean = (name: string) => values[name].reduce((a, b) => a + b, 0) / values[name].length
  for (const other of ['Primavera', 'Autunno', 'Inverno']) assert.ok(mean('Estate') > mean(other) + 0.5, other)
  for (const other of ['Primavera', 'Autunno', 'Estate']) assert.ok(mean('Inverno') < mean(other) - 0.5, other)
  assert.ok(Object.values(values).every((v) => v.length === 100))
  assert.equal(seasonName(0), 'Primavera')
})
