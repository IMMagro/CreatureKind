import assert from 'node:assert/strict'
import test from 'node:test'
import { COLS, ROWS, Terrain, rng } from '../src/engine/terrain.ts'
import { contours, depth, moisture, noise } from '../src/view/terrain-fields.ts'
import { cookTerrain, halve } from '../src/view/terrain.ts'

const map = new Terrain(42)

test('Il disegno del terreno è opaco e dipende solo dal seed', () => {
  const tiles = map.tiles.slice()
  const pixels = cookTerrain(map)
  assert.deepEqual(map.tiles, tiles)
  assert.ok(pixels.every((c) => c >>> 24 === 255))
  assert.ok(Buffer.from(pixels.buffer).equals(Buffer.from(cookTerrain(new Terrain(42)).buffer)))
})

test('I campi del terreno si richiudono sui bordi senza cuciture', () => {
  for (const field of [noise(rng(1), 128, 96), noise(rng(2), 20, 4), moisture(map), depth(map)]) {
    const rows = [0, 1, ROWS - 1].map((y) => {
      const out = new Float32Array(COLS)
      field(y, out)
      return out
    })
    let inside = 0,
      seam = 0
    for (let x = 0; x < COLS; x++) {
      inside = Math.max(
        inside,
        Math.abs(rows[1][x] - rows[0][x]),
        Math.abs(rows[0][x] - rows[0][(x || 1) - 1]),
      )
      seam = Math.max(seam, Math.abs(rows[2][x] - rows[0][x]))
    }
    seam = Math.max(seam, Math.abs(rows[0][0] - rows[0][COLS - 1]))
    assert.ok(seam <= 1.5 * inside + 1e-6, `salto ${seam} contro ${inside}`)
  }
  assert.throws(() => noise(rng(1), 100, 96), /periodico/)
})

test('La vista lontana sceglie il colore prevalente, altrimenti la media', () => {
  const [a, b, c, d] = [0xff000010, 0xff000020, 0xff000030, 0xff000040]
  const out = halve(Uint32Array.from([a, b, a, b, c, b, c, d]), 4, new Uint32Array(2))
  assert.deepEqual([...out], [b, 0xff000028])
})

test('Muschio, sabbia e acqua restano tre tinte distinte anche in media', () => {
  const pixels = cookTerrain(map)
  const mean = (tile: number) => {
    const sum = [0, 0, 0]
    let count = 0
    for (let i = 0; i < pixels.length; i += 7)
      if (map.tiles[i] === tile) {
        count++
        for (let c = 0; c < 3; c++) sum[c] += (pixels[i] >>> (8 * c)) & 255
      }
    return sum.map((v) => v / count)
  }
  const [deep, shallow, sand, moss] = [0, 1, 2, 3].map(mean)
  assert.ok(moss[1] > moss[0] + 25 && moss[1] > moss[2] + 25, `muschio ${moss}`)
  assert.ok(sand[0] > sand[1] + 15 && sand[1] > sand[2] + 25, `sabbia ${sand}`)
  assert.ok(deep[2] > deep[1] + 20 && shallow[1] > deep[1] + 40, `acqua ${deep} ${shallow}`)
})

test('La distanza dal confine cresce di un passo alla volta, anche oltre il bordo del mondo', () => {
  const reach = 8
  const { distance, other } = contours(map.tiles, reach)
  const cap = (i: number) => Math.min(distance[i], reach + 1)
  for (let y = 0; y < ROWS; y += 5)
    for (const x of [0, 700, COLS - 1]) {
      const i = y * COLS + x,
        right = y * COLS + ((x + 1) % COLS),
        below = ((y + 1) % ROWS) * COLS + x
      assert.ok(Math.abs(cap(i) - cap(right)) <= 1 && Math.abs(cap(i) - cap(below)) <= 1)
      if (distance[i] === 0) assert.notEqual(other[i], map.tiles[i])
    }
})
