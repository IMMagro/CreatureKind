import { test } from 'node:test'
import assert from 'node:assert/strict'
import { animationTime, brokenEggs, lifeTint } from '../src/view/life-art.ts'
import { vigor } from '../src/engine/simulation.ts'
import { ecology } from '../src/engine/config.ts'

test('La tinta cambia con lo stadio e resta quella originale in età adulta', () => {
  const rgb = 0x4888ee
  assert.equal(lifeTint(rgb, 'Adulta'), rgb)
  assert.equal(lifeTint(rgb), rgb)
  const young = lifeTint(rgb, 'Giovane')
  const old = lifeTint(rgb, 'Anziana')
  for (const shift of [0, 8, 16]) assert.ok(((young >> shift) & 255) > ((rgb >> shift) & 255))
  assert.ok((old & 255) - (old >> 16) < (rgb & 255) - (rgb >> 16))
})

test('La frequenza delle pulsazioni segue il vigore anche vicino alla morte', () => {
  const clock = (age: number) =>
    animationTime(2000 + age, {
      stage: 'Anziana',
      age,
      maxAge: 100,
      vigor: vigor(age / 100),
    })
  const start = 100 * ecology.elderFrom
  assert.equal(clock(start), 2000 + start)
  for (let age = start + 1; age < 100; age++) {
    const speed = clock(age + 0.5) - clock(age - 0.5)
    assert.ok(Math.abs(speed - vigor(age / 100)) < 1e-8)
  }
})

test('I frammenti distinguono predazione, schiusa e uscita dalla visuale', () => {
  const egg = { x: 1, y: 1, id: 8, born: 0, hatch: 80, species: 'a', color: 0, parent: 1, father: 2 }
  const before = { tick: 70, eggs: [egg] }
  const gone = { tick: 71, eggs: [] }
  assert.deepEqual(brokenEggs(before, gone), [egg])
  assert.deepEqual(brokenEggs(before, { ...gone, tick: 80 }), [])
  assert.deepEqual(brokenEggs(before, { ...gone, eatenEggIds: [] }), [])
  assert.deepEqual(brokenEggs(before, { ...gone, eatenEggIds: [8] }), [egg])
  assert.deepEqual(brokenEggs(before, { ...before, tick: 71 }), [])
})
