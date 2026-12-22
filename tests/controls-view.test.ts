import { test } from 'node:test'
import assert from 'node:assert/strict'
import { wheel } from '../src/view/controls.ts'

/** Manda una serie di eventi uguali e somma i livelli di zoom ottenuti. */
function roll(deltaY: number, times: number, { every = 16, deltaMode = 0, ctrlKey = false } = {}) {
  const level = wheel()
  let sum = 0
  for (let i = 0; i < times; i++) sum += level({ deltaY, deltaMode, ctrlKey, timeStamp: i * every })
  return sum
}

test('Rotella: ogni tacca del mouse vale un livello, in pixel o in righe', () => {
  assert.equal(roll(100, 1), -1)
  assert.equal(roll(-120, 1), 1)
  assert.equal(roll(100, 5, { every: 40 }), -5)
  assert.equal(roll(3, 4, { deltaMode: 1, every: 40 }), -4)
  // Con lo schermo ingrandito al 150% una tacca arriva come 67 pixel.
  assert.equal(roll(66.7, 3, { every: 400 }), -3)
})
test('Trackpad: i piccoli passi si sommano, circa un livello ogni 80 pixel', () => {
  assert.equal(roll(4, 8), 0)
  assert.equal(roll(4, 100), -5)
  assert.equal(roll(-30, 9), 3)
  assert.equal(roll(0, 10), 0)
  // Il pizzico ha passi minori: pochi pixel bastano.
  assert.equal(roll(-3, 9, { ctrlKey: true }), 1)
})
test('Trackpad: cambiando verso o dopo una pausa si riparte da zero', () => {
  const level = wheel()
  const at = (deltaY: number, timeStamp: number) => level({ deltaY, deltaMode: 0, ctrlKey: false, timeStamp })
  assert.equal(at(40, 0) + at(35, 16), 0)
  assert.equal(at(-30, 32) + at(-30, 48), 0)
  assert.equal(at(-30, 64), 1)
  assert.equal(at(40, 80) + at(40, 1000), 0)
})
