import test from 'node:test'
import assert from 'node:assert/strict'
import { EMERGED, SHADE, SUNKEN, pondColors, pondOf } from '../src/view/terrain-pond.ts'
import {
  PATTERN,
  WaterClock,
  waterLevel,
  waterMask,
  waterPattern,
  waterRamp,
} from '../src/view/water-field.ts'
import { Terrain, rng } from '../src/engine/terrain.ts'

test('maschera: bioma, distanza dalla riva e dal fondale, senza cucitura', () => {
  const w = 40,
    h = 20
  // Fasce verticali: acqua alta 0–9, bassa 10–19, sabbia 20–39. La sabbia tocca l'acqua alta oltre il bordo.
  const tiles = Uint8Array.from({ length: w * h }, (_, i) => (i % w < 10 ? 0 : i % w < 20 ? 1 : 2))
  const mask = waterMask(tiles, w, h)
  const at = (x: number, y = 5) => {
    const k = 2 * (y * w + x)
    return { biome: mask[k] >> 6, depth: mask[k] & 63, shore: mask[k + 1] / 4 }
  }
  assert.deepEqual(at(0), { biome: 0, depth: 9, shore: 0.5 })
  assert.deepEqual(at(39), { biome: 2, depth: 0, shore: 0.5 })
  assert.deepEqual(at(19), { biome: 1, depth: 9, shore: 0.5 })
  assert.equal(at(10).depth, 0)
  assert.equal(at(3).shore, 3.5)
  for (let x = 0; x < w; x++) assert.deepEqual(at(x, 0), at(x, h - 1))

  // Spostare il mondo sposta la maschera e nient'altro: il toro non ha un bordo privilegiato.
  const random = rng(7)
  const spots = Array.from({ length: 6 }, () => [random() * w, random() * h])
  const biome = (x: number, y: number) =>
    Math.min(
      3,
      Math.floor(
        Math.min(
          ...spots.map(([a, b]) => {
            const dx = Math.abs(x - a),
              dy = Math.abs(y - b)
            return Math.hypot(Math.min(dx, w - dx), Math.min(dy, h - dy))
          }),
        ) / 2.5,
      ),
    )
  const make = (sx: number, sy: number) =>
    waterMask(
      Uint8Array.from({ length: w * h }, (_, i) => biome(((i % w) + sx) % w, (Math.floor(i / w) + sy) % h)),
      w,
      h,
    )
  const a = make(0, 0),
    b = make(23, 11)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (const k of [0, 1])
        assert.equal(b[2 * (y * w + x) + k], a[2 * (((y + 11) % h) * w + ((x + 23) % w)) + k])
})

test('trame: tessere da 160 che dividono il mondo e si ripetono senza stacchi', () => {
  const { size, cols } = PATTERN
  assert.equal((2560 % size) + (1440 % size), 0)
  const data = waterPattern(rng(1))
  const at = (x: number, y: number) => data[2 * (y * size * cols + x)]
  // Il salto fra ultimo e primo pixel non supera quello massimo fra vicini interni.
  let inside = 0,
    border = 0
  for (let y = 0; y < size; y++) {
    for (let x = 1; x < size; x++) inside = Math.max(inside, Math.abs(at(x, y) - at(x - 1, y)))
    border = Math.max(border, Math.abs(at(0, y) - at(size - 1, y)))
  }
  assert.ok(border <= inside)
})

test("il tempo dell'acqua segue il mondo, si ferma in pausa e non impazzisce a 10x", () => {
  const run = (speed: number, seconds: number) => {
    const clock = new WaterClock()
    for (let ms = 0; ms <= seconds * 1000; ms += 16)
      clock.advance((Math.floor(ms / 50) * 50 * speed) / 1000, ms)
    return clock.time
  }
  assert.ok(Math.abs(run(1, 10) - 10) < 0.3)
  assert.ok(run(10, 10) < 16)
  assert.equal(run(0, 10), 0)
  // Nemmeno dopo un salto di ore o un ritorno indietro (nuovo mondo).
  const clock = new WaterClock()
  clock.advance(5, 0)
  clock.advance(9000, 100000)
  assert.ok(clock.time <= 0.5)
  const before = clock.time
  assert.equal(clock.advance(0, 100100), before)
})

test("piante d'acqua: dipendono dal seed, stanno a galla e lasciano libera quasi tutta l'acqua", () => {
  const { tiles } = new Terrain(42)
  const { plants } = pondOf(tiles)
  assert.equal(pondOf(tiles).plants, plants)
  assert.ok(Buffer.from(plants).equals(Buffer.from(pondOf(tiles.slice()).plants)))
  let water = 0,
    free = 0
  plants.forEach((code, i) => {
    if (code >= EMERGED) assert.ok(code - EMERGED < pondColors.length)
    if (tiles[i] < 2) {
      water++
      if (code < SUNKEN) free++
    } else {
      // A terra solo fusti caduti (dalla nona tinta in poi) e la loro ombra: niente fronde, niente sommerse.
      assert.ok(code <= SHADE || code >= EMERGED + 8, `codice ${code} a terra`)
    }
  })
  assert.ok(free / water > 0.85 && free / water < 0.98, `acqua libera ${free / water}`)
})

test("livelli dell'acqua ferma: chiara a riva, più scura al largo, sempre dentro la scala", () => {
  assert.equal(waterLevel(64 + 20, 2), 1)
  assert.equal(waterLevel(64, 255), 4)
  assert.equal(waterLevel(0, 0), 6)
  assert.equal(waterLevel(63, 0), 9)
  assert.equal(waterRamp.length, 11)
})
