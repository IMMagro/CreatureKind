import test from 'node:test'
import assert from 'node:assert/strict'
import { ailments, cuts, discolor, limits, Signs, tremble, type Sufferer } from '../src/view/condition.ts'
import { raster } from '../src/view/gel.ts'
import type { Cell } from '../src/engine/body.ts'

const cells: Cell[] = [
  { x: 0, y: 0, type: 'core' },
  { x: -1, y: 0, type: 'motor' },
  { x: 1, y: 0, type: 'eye' },
]
const sound = { id: 1, cells, energy: 90, hydration: 90, health: 100, fitness: 1 }
const kinds = (s: Signs, c: Sufferer, t: number, id = 1) => s.read({ ...sound, ...c, id }, t).map((v) => v.kind)

test('Chi è sano, o non ha stati come una specie nel codice, non cambia aspetto', () => {
  for (const c of [{}, sound]) {
    const a = ailments(c)
    assert.equal(a.key, '')
    assert.equal(a.tint, 0xffffff)
    assert.equal(a.rate, 1)
    assert.equal(a.heavy, false)
    assert.equal(a.choking, 0)
  }
  const { pixels, w } = raster(cells, 0x55ccac, false, 0)
  assert.deepEqual(discolor(pixels.slice(), w, ailments(sound)), pixels)
})

test('Ogni stato peggiora a gradini, senza tornare indietro e con pochi aspetti diversi', () => {
  const keys = new Set<string>()
  let last = 0
  for (let t = 0; t <= 2; t += 0.05) {
    const a = ailments({ toxicity: t })
    assert.ok(a.poison >= last)
    last = a.poison
    keys.add(a.key)
  }
  assert.equal(last, 3)
  assert.equal(keys.size, 4)
  assert.deepEqual([24, 9].map((energy) => ailments({ energy }).hunger), [1, 2])
  assert.deepEqual([29, 11].map((hydration) => ailments({ hydration }).thirst), [1, 2])
  assert.deepEqual([69, 39].map((health) => ailments({ health }).pallor), [1, 2])
  assert.deepEqual([0.1, 0.2, 0.6].map((choking) => ailments({ choking }).choking), [0, 1, 2])
})

test('Fame e sete ritirano la membrana, e la cera non tocca forma e contorno', () => {
  const area = (p: Uint8ClampedArray) => p.reduce((n, v, i) => n + Number(i % 4 === 3 && v > 0), 0)
  const well = raster(cells, 0x55ccac, false, 0)
  const thin = raster(cells, 0x55ccac, false, 0, 1)
  const gaunt = raster(cells, 0x55ccac, false, 0, 2)
  const dry = raster(cells, 0x55ccac, false, 0, 0, 2)
  assert.ok(area(gaunt.pixels) < area(thin.pixels) && area(thin.pixels) < area(well.pixels))
  assert.ok(area(dry.pixels) < area(well.pixels))
  assert.deepEqual([gaunt.w, gaunt.h, gaunt.cx], [well.w, well.h, well.cx])
  const ill = discolor(well.pixels.slice(), well.w, ailments({ toxicity: 1 }))
  assert.equal(area(ill), area(well.pixels))
  assert.notDeepEqual(ill, well.pixels)
})

test('Il tremito viene a raffiche, solo a chi è avvelenato, e si ferma per chi chiede meno movimento', () => {
  const moving = (c: Sufferer, still = false) => {
    let n = 0
    for (let t = 0; t < 12; t += 1 / 30) n += Number(tremble(c, t, still).x !== 0)
    return n / 360
  }
  assert.equal(moving(sound), 0)
  assert.equal(moving({ toxicity: 1 }, true), 0)
  assert.ok(moving({ toxicity: 0.2 }) > 0 && moving({ toxicity: 0.2 }) < 0.3)
  assert.ok(moving({ toxicity: 1 }) > moving({ toxicity: 0.2 }))
})

test('Le ferite seguono grandezza e coagulo, e ignorano cellule che il corpo non ha', () => {
  const wounds = [
    { cell: 1, size: 24, open: 1 },
    { cell: 2, size: 10, open: 0.4 },
    { cell: 0, size: 3, open: 0 },
    { cell: 9, size: 24, open: 1 },
  ]
  assert.deepEqual(cuts({ cells, wounds }), [
    { cell: 1, size: 2, stage: 0 },
    { cell: 2, size: 1, stage: 1 },
    { cell: 0, size: 0, stage: 2 },
  ])
})

test('La scheda nomina solo gli stati presenti, col grado giusto', () => {
  const s = new Signs()
  assert.deepEqual(kinds(s, {}, 0), [])
  assert.deepEqual(kinds(s, { toxicity: 0.2, wounds: [{ cell: 1, size: 20, open: 0.6 }] }, 1), [
    'poison1',
    'bleeding',
    'lame',
  ])
  assert.deepEqual(kinds(s, { toxicity: 0.7, wounds: [{ cell: 2, size: 9, open: 0 }] }, 2), ['poison2', 'healing'])
  assert.deepEqual(kinds(s, { energy: 5, hydration: 20 }, 3), ['hunger2', 'thirst1'])
  for (const sign of s.read({ ...sound, energy: 5, choking: 1 }, 4)) assert.ok(sign.title.length > 20)
})

test('Le etichette non lampeggiano attorno alle soglie né passando da una creatura all’altra', () => {
  const s = new Signs()
  const line = limits.hunger[0]
  kinds(s, { energy: line - 0.1 }, 0)
  for (let i = 0; i < 20; i++) assert.deepEqual(kinds(s, { energy: line + (i % 2 ? 1 : -1) }, i), ['hunger1'])
  assert.deepEqual(kinds(s, { energy: line + 1 }, 20, 2), [])
  // Sul bordo dell'acqua profonda il respiro manca a tratti.
  assert.deepEqual(kinds(s, { choking: 1 }, 30, 2), ['choking'])
  assert.deepEqual(kinds(s, {}, 31, 2), ['choking'])
  assert.deepEqual(kinds(s, {}, 32.5, 2), [])
})
