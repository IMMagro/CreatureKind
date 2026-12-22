import test from 'node:test'
import assert from 'node:assert/strict'
import type { Creature } from '../src/engine/simulation.ts'
import { W, delta, wrap, type Terrain } from '../src/engine/terrain.ts'
import type { Snapshot } from '../src/protocol.ts'

// I disegni si dipingono al caricamento: basta una tela finta.
const ctx = new Proxy({}, { get: () => () => ({ data: [] }), set: () => true })
Object.assign(globalThis, {
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toDataURL: () => '' }) },
})
const { Traces, burst, cap, drawDroppings, drawRemains } = await import('../src/view/traces.ts')
const { carcassPixels, decay, motePixels, traceArt } = await import('../src/view/traces-art.ts')

const ground = (tile: number) => ({ at: () => tile }) as unknown as Terrain
const camera = (x: number, y: number, z = 4) => {
  const scale = z / 2.5
  return {
    z,
    scale,
    screen: (p: { x: number; y: number }) => ({
      x: 500 + delta(p.x - x, W) * scale,
      y: 400 + delta(p.y - y, 3600) * scale,
    }),
  }
}
const creature = (id: number, x: number, more: Partial<Creature> = {}) =>
  ({
    id,
    x: wrap(x, W),
    y: 1000,
    angle: 0,
    growth: 1,
    age: 30,
    parent: 1,
    father: 0,
    color: 0xff72ab,
    biting: false,
    cells: [
      { type: 'core', x: 0, y: 0 },
      { type: 'mouth', x: 1, y: 0 },
    ],
    ...more,
  }) as Creature
const frame = (tick: number, creatures: Creature[], remains: unknown[] = []) =>
  ({ tick, creatures, remains }) as unknown as Snapshot
const nothing = () => {}
const index = (list: Creature[]) => new Map(list.map((c) => [c.id, c]))

function run(tile: number, frames: number, ticks: number, speed: number, count = 1, start = 1000) {
  const traces = new Traces()
  let list = Array.from({ length: count }, (_, i) => creature(i + 1, start))
  traces.accept(frame(0, list), new Map(), ground(tile))
  traces.draw(nothing, camera(start, 1000), 0, 1000, 800)
  for (let f = 1; f <= frames; f++) {
    const next = list.map((c) => ({ ...c, x: wrap(c.x + (speed * ticks) / 20, W) }))
    traces.accept(frame(f * ticks, next), index(list), ground(tile))
    list = next
  }
  return traces
}
const kinds = (t: InstanceType<typeof Traces>) => new Set(t.marks.map((m) => m.kind))

test('Le tracce seguono il terreno e la distanza percorsa, anche oltre il bordo del mondo', () => {
  assert.deepEqual(kinds(run(3, 40, 1, 20)), new Set(['grass']))
  assert.deepEqual(kinds(run(2, 40, 1, 20)), new Set(['dust']))
  assert.ok(kinds(run(0, 40, 1, 20)).has('wake'))
  assert.equal(run(0, 40, 1, 0).marks.length, 0)
  const count = (t: InstanceType<typeof Traces>) => t.marks.filter((m) => m.kind === 'wake').length
  assert.ok(count(run(0, 40, 1, 20)) > count(run(0, 40, 1, 8)))
  const across = run(0, 40, 1, 20, 1, W - 10)
  assert.equal(count(across), count(run(0, 40, 1, 20)))
  assert.ok(across.marks.every((m) => m.x >= 0 && m.x < W))
})
test('A velocità alta e con molte creature il tetto resta fisso', () => {
  const one = run(0, 1, 10, 40)
  assert.ok(one.marks.length <= burst * 3)
  assert.equal(run(0, 60, 10, 25, 300).marks.length, cap)
})
test('Un salto non lascia scie, da lontano non si disegna né si emette nulla', () => {
  assert.equal(run(0, 5, 1, 9000).marks.length, 0)
  const traces = run(0, 40, 1, 20)
  let drawn = 0
  traces.draw(() => drawn++, camera(1000, 1000, 1), 40, 1000, 800)
  assert.equal(drawn + traces.marks.length, 0)
})
test('Morso, schiusa, divisione e morte sono eventi distinti; entrare in vista non lo è', () => {
  const traces = new Traces()
  const map = ground(3)
  const a = creature(1, 1000),
    b = creature(2, 1040)
  traces.accept(frame(0, [a, b]), new Map(), map)
  traces.draw(nothing, camera(1000, 1000), 0, 1000, 800)
  const seen = (tick: number, now: Creature[], old: Creature[], remains: unknown[] = []) => {
    traces.accept(frame(tick, now, remains), index(old), map)
    return new Set(traces.marks.filter((m) => m.born === tick).map((m) => m.kind))
  }
  const biter = { ...a, biting: true }
  assert.deepEqual(seen(1, [biter, b], [a, b]), new Set(['drop']))
  assert.deepEqual(seen(2, [biter, b], [biter, b]), new Set())
  const child = creature(3, 1010, { age: 0.05 })
  assert.deepEqual(seen(3, [a, b, child], [a, b]), new Set(['ring']))
  assert.deepEqual(seen(4, [a, b, { ...child, father: 2 }], [a, b]), new Set(['shell', 'spark']))
  assert.deepEqual(seen(5, [a, b, { ...child, age: 9 }], [a, b]), new Set())
  // Senza carcassa non è una morte: può averla presa il retino.
  assert.deepEqual(seen(6, [a], [a, b]), new Set())
  assert.deepEqual(seen(7, [a], [a, b], [{ x: b.x, y: b.y, born: 7 }]), new Set(['soul']))
})
test('Ogni disegno richiesto per escrementi e carcasse esiste', () => {
  const keys = new Set<string>()
  const draw = (key: string) => void keys.add(key)
  for (const initial of [3, 12, 30, 90])
    for (const left of [1, 0.6, 0.3, 0.01]) {
      const p = { x: 1000 + initial, y: 1000, initial, energy: initial * left, born: 0 }
      drawDroppings(
        draw,
        [0, 1].flatMap((plant) => [0, 1, 4].map((seeds) => ({ ...p, id: 1, plant, seeds }))),
        camera(1000, 1000),
        1000,
        800,
      )
      drawRemains(draw, [p, { ...p, color: 0x44aaff }], camera(1000, 1000), 1000, 800)
    }
  assert.ok(keys.size > 20)
  for (const key of keys) assert.ok(traceArt[key], key)
})
test('La sagoma lontana è piccola, ha un muso solo e cambia con la direzione', () => {
  for (let size = 0; size < 3; size++) {
    const ways = Array.from({ length: 8 }, (_, way) => motePixels(size, way).join('\n'))
    assert.equal(new Set(ways).size, 8)
    for (const rows of ways) {
      assert.equal(rows.split('x').length, 2)
      assert.equal(rows.length, 71)
    }
  }
})
test('Una carcassa perde materia a ogni stadio e non tocca il bordo della tela', () => {
  for (let size = 0; size < 3; size++)
    for (let variant = 0; variant < 2; variant++) {
      let before = Infinity
      for (let stage = 0; stage < decay; stage++) {
        const rows = carcassPixels(size, variant, stage)
        const mass = rows.join('').replaceAll(' ', '').length
        assert.ok(mass > 0 && mass < before)
        before = mass
        if (!stage) assert.ok(!(rows[0] + rows.at(-1)).trim())
      }
    }
})
