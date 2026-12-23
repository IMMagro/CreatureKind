import test from 'node:test'
import assert from 'node:assert/strict'

// I disegni si dipingono al caricamento: basta una tela finta.
const ctx = new Proxy({}, { get: () => () => ({ data: new Uint8ClampedArray(1e5) }), set: () => true })
Object.assign(globalThis, {
  document: { createElement: () => ({ width: 0, height: 0, getContext: () => ctx, toDataURL: () => '' }) },
})
const { drawEgg, drawTorn, eggPixels, eggStage, eggWidth, tears, tornPixels } =
  await import('../src/view/eggs.ts')
const { art } = await import('../src/view/cells.ts')
const { Shelf } = await import('../src/view/traces-art.ts')

const color = 0xff72ab
const egg = { id: 7, color }
const alpha = (r: { pixels: Uint8ClampedArray; w: number }, x: number, y: number) =>
  r.pixels[4 * (x + y * r.w) + 3]

test('Lo sviluppo segue la schiusa vera e ogni stadio ha un disegno proprio', () => {
  const seen = Array.from({ length: 101 }, (_, i) => eggStage(i / 100))
  assert.deepEqual([...new Set(seen)], [0, 1, 2, 3, 4, 5, 6, 7])
  assert.ok(seen.every((s, i) => !i || s >= seen[i - 1]))
  const looks = new Set(seen.map((s) => eggPixels(color, s, 0, false, 1).pixels.join()))
  assert.equal(looks.size, 8)
})
test('Il guscio misura fra 0,5 e 0,6 mm, traslucido e dentro la tela', () => {
  for (let variant = 0; variant < 3; variant++) {
    const r = eggPixels(color, 1, variant, false, 1)
    // L'orlo è quasi pieno; velo e ombra sono molto più leggeri.
    const row = Array.from({ length: r.w }, (_, x) => x).filter((x) => alpha(r, x, 36) > 180)
    const wide = row.at(-1)! - row[0] + 1
    assert.ok(wide >= 50 && wide <= 60, String(wide))
    // Fra guscio ed embrione si vede il fondo.
    assert.ok(alpha(r, eggWidth / 2, 50) < 180)
    for (let x = 0; x < r.w; x++) assert.equal(alpha(r, x, 0) + alpha(r, x, r.h - 1), 0)
  }
})
test('Il guscio strappato si affloscia e perde materia', () => {
  const mass = Array.from({ length: tears }, (_, f) => {
    const { pixels } = tornPixels(f, false)
    return pixels.filter((v, i) => i % 4 === 3 && v).length
  })
  assert.ok(
    mass.every((m, i) => !i || m < mass[i - 1]),
    mass.join(),
  )
})
test('Da lontano restano pochi sprite, tutti esistenti; le tele cotte hanno un tetto', () => {
  const keys: string[] = []
  for (const z of [0.5, 1, 3])
    for (const wet of [false, true])
      for (const u of [0, 0.5, 0.97]) {
        drawEgg((key) => keys.push(key), egg, u, 100, 100, z, 1, 0xffffff, wet)
        drawTorn((key) => keys.push(key), color, 100, 100, z, u, 1, true, 0xffffff, wet)
      }
  for (const key of keys) assert.ok(key === 'pixel' || key === 'gel' || art[key], key)
  let far = 0
  drawEgg(() => far++, egg, 0.4, 100, 100, 0.5, 1)
  assert.equal(far, 2)
  const shelf = new Shelf(3)
  for (let i = 0; i < 9; i++) shelf.get('k' + i, () => ({ pixels: new Uint8ClampedArray(4), w: 1, h: 1 }))
  assert.deepEqual([...shelf.kept.keys()], ['k6', 'k7', 'k8'])
})
