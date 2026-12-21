import assert from 'node:assert/strict'
import { test } from 'node:test'
import { contacts, exposure, flow } from './transport.ts'
import { mutate, connected, type Cell } from '../src/engine/body.ts'
import { rng } from '../src/engine/terrain.ts'

// Microprova della proposta (sezione 4): cinque celle in fila, la prima riceve 1 per passo,
// l'ultima consuma fino alla domanda, 100 passi.
function chain(k: number, demand: number, cutThird = false) {
  const cells = [0, 1, 2, 3, 4].map((x) => ({ x, y: 0 }))
  const edges = contacts(cells, k, cutThird ? new Set(['2-3']) : undefined)
  const s = new Float64Array(5)
  let eaten = 0
  for (let t = 0; t < 100; t++) {
    s[0] += 1
    flow(s, edges)
    const e = Math.min(demand, s[4])
    s[4] -= e
    eaten += e
  }
  return { eaten, left: s.reduce((a, b) => a + b, 0) }
}

test('Catena di cinque celle: i numeri della proposta', () => {
  const cases: [number, number, boolean, number][] = [
    [0.1, 1, false, 31.21],
    [0.1, 0.2, false, 15.41],
    [0.35, 1, false, 72.81],
    [0.35, 0.2, false, 18.71],
    [0.35, 1, true, 0],
    [0.35, 0.2, true, 0],
  ]
  for (const [k, d, cut, expected] of cases) {
    const { eaten, left } = chain(k, d, cut)
    assert.equal(Math.round(eaten * 100) / 100, expected)
    assert.ok(Math.abs(eaten + left - 100) < 1e-9)
  }
})

test('Solo le facce a contatto scambiano', () => {
  assert.equal(contacts([{ x: 0, y: 0 }, { x: 2, y: 0 }], 0.3).length, 0)
  assert.equal(contacts([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], 0.3).length, 3)
  assert.deepEqual(exposure([{ x: 0, y: 0 }, { x: 1, y: 0 }]), [5, 5])
  const ring = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }, { x: 1, y: -1 }]
  assert.equal(exposure(ring)[0], 0)
})

test('Cellule libere: il legame dipende da distanza e raggi, la maschera bonds del motore ha la precedenza', () => {
  const a = { x: 0, y: 0, radius: 0.45 }
  assert.equal(contacts([a, { x: 1.1, y: 0, radius: 0.45 }], 0.3).length, 1)
  assert.equal(contacts([a, { x: 1.2, y: 0, radius: 0.45 }], 0.3).length, 0)
  // Corpo espresso deformato: conta la maschera, non la distanza del momento.
  assert.equal(contacts([a, { x: 3, y: 0, radius: 0.45, bonds: 1 }], 0.3).length, 1)
  assert.equal(contacts([a, { x: 0.9, y: 0, radius: 0.45, bonds: 0 }], 0.3).length, 0)
})

test('Corpi casuali di 16 cellule: niente scorte negative, niente energia creata, capienza rispettata', () => {
  const random = rng(7)
  for (let body = 0; body < 200; body++) {
    const cells: Cell[] = [{ type: 'core', x: 0, y: 0 }]
    while (cells.length < 16) mutate(cells, random, 0)
    assert.ok(connected(cells))
    // k alto apposta: senza il limite comune delle uscite un nodo centrale andrebbe sotto zero.
    const edges = contacts(cells, 0.45)
    const s = Float64Array.from(cells, () => random() * 3)
    const total = s.reduce((a, b) => a + b, 0)
    for (let t = 0; t < 50; t++) {
      flow(s, edges, 4)
      for (const v of s) assert.ok(v >= -1e-12 && v <= 4 + 1e-9)
    }
    assert.ok(Math.abs(s.reduce((a, b) => a + b, 0) - total) < 1e-9)
  }
})
