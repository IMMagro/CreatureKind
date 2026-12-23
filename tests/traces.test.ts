import test from 'node:test'
import assert from 'node:assert/strict'
import { ecology } from '../src/engine/config.ts'
import type { Creature } from '../src/engine/simulation.ts'
import { W, delta, wrap, type Terrain } from '../src/engine/terrain.ts'
import type { Snapshot } from '../src/protocol.ts'

// I disegni si dipingono al caricamento: basta una tela finta.
const ctx = new Proxy({}, { get: () => () => ({ data: [] }), set: () => true })
Object.assign(globalThis, {
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toDataURL: () => '' }) },
})
const { Corpses, Traces, burst, cap, drawDroppings, drawRemains, guess } =
  await import('../src/view/traces.ts')
const { corpsePixels, decay, motePixels, traceArt } = await import('../src/view/traces-art.ts')
const { bodyLength } = await import('../src/view/ruler.ts')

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
  assert.deepEqual(seen(4, [a, b, { ...child, father: 2 }], [a, b]), new Set(['shell']))
  assert.deepEqual(seen(5, [a, b, { ...child, age: 9 }], [a, b]), new Set())
  // Senza carcassa non è una morte: può averla presa il retino.
  assert.deepEqual(seen(6, [a], [a, b]), new Set())
  assert.deepEqual(seen(7, [a], [a, b], [{ x: b.x, y: b.y, born: 7 }]), new Set(['soul']))
})
test('Ogni disegno richiesto per escrementi e resti lontani esiste', () => {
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
      drawRemains(draw, [p, { ...p, color: 0x44aaff }], camera(1000, 1000, 1), 1000, 800)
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
const long = Array.from({ length: 7 }, (_, x) => ({ type: 'core' as const, x: 0.95 * x, y: 0 }))
const solid = ({ pixels }: { pixels: Uint8ClampedArray }) =>
  pixels.filter((v, i) => i % 4 === 3 && v > 150).length
test('La carcassa ha la misura del corpo e ogni stadio perde materia, senza toccare il bordo della tela', () => {
  for (const angle of [0, Math.PI / 2]) {
    const body = { cells: long, growth: 1, angle, color: 0xff72ab, seed: 5 }
    let before = Infinity
    for (let stage = 0; stage < decay; stage++) {
      const art = corpsePixels(body, stage, false)
      const mass = solid(art)
      assert.ok(mass > 0 && mass < before)
      before = mass
      const alpha = (x: number, y: number) => art.pixels[4 * (x + y * art.w) + 3]
      for (let x = 0; x < art.w; x++) assert.equal(alpha(x, 0) + alpha(x, art.h - 1), 0)
      if (stage) continue
      // Un pixel è un'unità: 100 fanno un millimetro.
      const filled = Array.from({ length: angle ? art.h : art.w }, (_, i) => i).filter((i) =>
        Array.from({ length: angle ? art.w : art.h }, (_, j) => (angle ? alpha(j, i) : alpha(i, j))).some(
          (a) => a > 150,
        ),
      )
      const length = filled.at(-1)! - filled[0]
      const alive = 100 * bodyLength(long)
      assert.ok(length > 0.82 * alive && length < 1.25 * alive, `${length} contro ${alive}`)
    }
  }
})
test('La carcassa ricorda il corpo di chi è morto lì, finché dura, con un tetto', () => {
  const corpses = new Corpses()
  const a = creature(1, 1000, { cells: long, angle: 0.7, growth: 0.9 }),
    b = creature(2, 1030, { color: 0x44aaff })
  const r = { x: 1004, y: 1000, born: 3, initial: 40, energy: 40, color: a.color }
  corpses.accept(frame(1, [a, b]), new Map())
  // Il vicino con un altro colore, sparito nello stesso istante, non c'entra.
  const found = corpses.accept(frame(3, [], [r]), index([a, b]))
  assert.equal(found.length, 1)
  assert.deepEqual(corpses.of(r).cells, long)
  assert.equal(corpses.of(r).angle, 0.7)
  // I bocconi riducono `initial`, ma il corpo e la massa di partenza restano quelli.
  assert.equal(corpses.of({ ...r, initial: 10, energy: 10 }).whole, 40)
  corpses.accept(frame(4 + 20 * ecology.decaySeconds, []), new Map())
  assert.equal(corpses.known.size, 0)
  for (let i = 0; i < 2 * Corpses.cap; i++) corpses.of({ ...r, x: i })
  assert.equal(corpses.known.size, Corpses.cap)
})
test('Senza ricordo la taglia si stima dalla massa e resta entro i limiti di un corpo', () => {
  assert.equal(guess(1, 3).length, 1)
  assert.ok(guess(40, 3).length >= 3 && guess(160, 3).length > guess(40, 3).length)
  assert.equal(guess(5000, 3).length, 16)
  const mm = bodyLength(guess(40, 3))
  assert.ok(mm > 0.35 && mm < 0.8, String(mm))
})
