import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anatomy, limbsOf, type Cell } from '../src/engine/body.ts'
import { look } from '../src/engine/brain.ts'
import { Grid } from '../src/engine/grid.ts'
import { Terrain } from '../src/engine/terrain.ts'

const core: Cell = { type: 'core', x: 0, y: 0 }

test('Una spinta sul baricentro non fa ruotare, una spinta di lato sì', () => {
  const balanced: Cell[] = [core, { type: 'motor', x: -1, y: 0 }, { type: 'eye', x: 1, y: 0 }]
  assert.equal(anatomy(balanced).spin, 0)
  // Motore in basso a sinistra (v < 0): spinge in avanti sotto il baricentro e fa girare verso +v.
  const left: Cell[] = [core, { type: 'motor', x: 0, y: -1 }, { type: 'gut', x: 1, y: 0 }]
  const right: Cell[] = left.map((c) => ({ ...c, y: -c.y, x: c.x + c.y }))
  assert.ok(anatomy(left).spin > 0)
  assert.ok(Math.abs(anatomy(left).spin + anatomy(right).spin) < 1e-9)
  // Due motori simmetrici si annullano.
  const pair: Cell[] = [core, { type: 'motor', x: 0, y: -1 }, { type: 'motor', x: -1, y: 1 }]
  assert.ok(Math.abs(anatomy(pair).spin) < 1e-9)
})

test('Un corpo più grande ruota meno a parità di sbilanciamento', () => {
  const small: Cell[] = [core, { type: 'motor', x: 0, y: -1 }, { type: 'gut', x: 1, y: 0 }]
  const big: Cell[] = [
    ...small,
    { type: 'armor', x: -1, y: 0 },
    { type: 'armor', x: 2, y: 0 },
    { type: 'armor', x: -2, y: 0 },
  ]
  assert.ok(Math.abs(anatomy(big).spin) < Math.abs(anatomy(small).spin))
})

test('Ogni occhio guarda dalla sua parte del corpo', () => {
  const map = new Terrain(1)
  const others = new Grid<{ x: number; y: number; id?: number; species?: string }>()
  const me = { x: 400, y: 300, id: 1, species: 'a' }
  const food = new Grid<{ x: number; y: number }>()
  food.add({ x: 400 - 40, y: 300 }) // dietro
  food.add({ x: 400, y: 300 + 40 }) // di lato, verso +y
  const input = new Float32Array(40)
  const front = anatomy([core, { type: 'eye', x: 1, y: 0 }]).eyes
  look(me, 0, 100, map, food, others, input, undefined, undefined, front)
  assert.ok(input[4] > 0, 'il lato a +90° rientra nel campo dell’occhio frontale')
  assert.equal(input[0] + input[1] + input[2] + input[3], 0, 'ciò che sta dietro non si vede')
  const back = anatomy([core, { type: 'eye', x: -1, y: 0 }]).eyes
  input.fill(0)
  look(me, 0, 100, map, food, others, input, undefined, undefined, back)
  assert.ok(input[4] > 0, 'l’occhio posteriore vede dietro e di lato, nel settore esterno')
  // Un solo occhio di lato verso -y (a -60°): non vede il lato opposto, vede il suo.
  const side = anatomy([core, { type: 'eye', x: 1, y: -1 }]).eyes
  input.fill(0)
  look(me, 0, 100, map, food, others, input, undefined, undefined, side)
  assert.equal(
    input.slice(0, 5).reduce((a, b) => a + b, 0),
    0,
  )
  food.add({ x: 400, y: 300 - 40 })
  look(me, 0, 100, map, food, others, input, undefined, undefined, side)
  assert.ok(input[0] > 0, 'il lato a -90° cade nel settore esterno sinistro')
})

test('Pinne e zampe dipendono dal corpo e dal gene, non dal terreno', () => {
  const body = [core, { type: 'motor', x: -1, y: 0 }, { type: 'motor', x: 1, y: 0 }]
  assert.deepEqual(limbsOf(body, 0.9), [undefined, 'fin', 'fin'])
  assert.deepEqual(limbsOf(body, 0.1), [undefined, 'legs', 'legs'])
  // Anfibia: la pinna va sulla cellula motoria più arretrata.
  assert.deepEqual(limbsOf(body, 0.5), [undefined, 'fin', 'legs'])
  assert.deepEqual(limbsOf(body, 0.5), limbsOf(body, 0.5))
})
