import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createCatalog,
  updateCatalog,
  discover,
  housed,
  rescue,
  standing,
  merge,
  News,
  type Catalog,
  type Entry,
} from '../src/catalog.ts'
import { Decoder, Encoder } from '../src/delta.ts'
import { HZ } from '../src/engine/config.ts'

const mother = {
  species: 'Tilia alba',
  origin: '',
  genome: [{ type: 'core' as const, x: 0, y: 0 }],
  color: 0xffff00,
}
const child = { ...mother, species: 'Tilia nova', origin: mother.species, color: 0xff66aa }

test('Catalogo clonabile con genealogia, scopritore unico e specie estinte', () => {
  const c = createCatalog()
  updateCatalog(c, [mother, mother], 0)
  assert.ok(discover(c, mother.species, 0, 'Ada'))
  updateCatalog(c, [child], HZ)
  const saved = structuredClone(c)
  assert.deepEqual(saved, c)
  assert.equal(saved.species.get(child.species)?.origin, mother.species)
  const entry = saved.species.get(mother.species)!
  assert.equal(entry.extinct, HZ)
  assert.deepEqual(entry.history, [
    [0, 2],
    [HZ, 0],
  ])
  updateCatalog(saved, [mother], 3 * HZ)
  assert.equal(entry.extinct, undefined)
  assert.equal(entry.peak, 2)
  assert.equal(discover(saved, mother.species, 3 * HZ), false)
  assert.equal(entry.discoverer, 'Ada')
  assert.equal(c.species.get(mother.species)?.population, 0)
})

test('Registrazioni ravvicinate e lunghe conservano il primo campione e il picco', () => {
  const c = createCatalog()
  for (let n = 0; n < 2000; n++) updateCatalog(c, n === 5 ? [mother, mother] : [mother], HZ * n)
  updateCatalog(c, [], 1999 * HZ)
  updateCatalog(c, [], 1999 * HZ)
  const e = c.species.get(mother.species)!
  assert.ok(e.history.length <= 128)
  assert.deepEqual(e.history[0], [0, 1])
  assert.deepEqual(e.history.at(-1), [1999 * HZ, 0])
  assert.equal(e.peak, 2)
})

test('Mandando solo le specie cambiate il catalogo ricevuto resta uguale a quello intero', () => {
  const c = createCatalog(),
    toPage = new News(),
    toPlayer = new News()
  const encoder = new Encoder(),
    decoder = new Decoder()
  let page: Catalog | undefined
  const names = Array.from({ length: 12 }, (_, i) => ({ ...mother, species: 'Specie ' + i }))
  let sent = 0,
    whole = 0
  for (let n = 0; n < 400; n++) {
    // Specie che compaiono, spariscono e ricompaiono, anche fra un invio e l'altro.
    const alive = names.filter((_, i) => n >= i * 9 && (n * 7 + i * 13) % 41 < (i % 3 ? 4 : 30))
    updateCatalog(c, alive, HZ * n)
    if (n % 50 === 20 && alive.length) discover(c, alive[0].species, HZ * n, 'Ada')
    if (n % 3) continue
    const species = toPage.pick(c)
    sent += species.length
    whole += c.species.size
    page = merge(page, structuredClone({ species, tick: c.tick }))
    assert.deepEqual([...page.species], [...c.species])
    assert.equal(page.tick, c.tick)
    const news = encoder.encode({ species: toPlayer.pick(c) }, true)
    decoder.apply(JSON.parse(JSON.stringify(news)))
    assert.deepEqual(decoder.list<Entry>('species'), JSON.parse(JSON.stringify([...c.species.values()])))
  }
  assert.ok(sent < whole * 0.8, `${sent} specie mandate su ${whole}`)
})

test('Una specie appena nata non è in pericolo, una che crolla sì', () => {
  const of = (population: number, peak: number, more = {}) => ({ population, peak, ...more })
  assert.equal(standing(of(4, 10)), 'emergente')
  assert.equal(standing(of(30, 100)), 'stabile')
  assert.equal(standing(of(24, 100)), 'in declino')
  assert.equal(standing(of(5, 11)), 'critica')
  assert.equal(standing(of(0, 40, { eggs: 1, captive: 1 })), 'solo uova')
  assert.equal(standing(of(0, 40, { captive: 1 })), 'estinta in natura')
  assert.equal(standing(of(0, 40)), 'estinta')
  assert.deepEqual([of(4, 10), of(24, 100), of(5, 11), undefined].map(rescue), [false, false, true, false])
})

test('Uova e ospiti: la specie si estingue in natura solo dopo l’ultimo uovo, e i terrari si vedono', () => {
  const c = createCatalog(),
    news = new News()
  updateCatalog(c, [mother, mother], 0)
  updateCatalog(c, [], HZ, [mother])
  const e = c.species.get(mother.species)!
  assert.equal(e.extinct, undefined)
  assert.equal(standing(e), 'solo uova')
  // Mentre restano solo uova la storia non si riempie di zeri.
  for (let n = 2; n < 50; n++) updateCatalog(c, [], n * HZ, [mother])
  assert.deepEqual(e.history, [
    [0, 2],
    [HZ, 0],
  ])
  updateCatalog(c, [], 50 * HZ)
  assert.equal(e.extinct, 50 * HZ)
  assert.equal(standing(e), 'estinta')
  assert.equal(news.pick(c).length, 1)
  assert.equal(news.pick(c).length, 0)
  // Un ospite salvato prima cambia lo stato anche a specie già scomparsa, e la notizia riparte.
  housed(c, new Map([[mother.species, 1]]))
  assert.equal(standing(e), 'estinta in natura')
  assert.equal(news.pick(c).length, 1)
  housed(c, new Map())
  assert.equal(standing(e), 'estinta')
  assert.equal(news.pick(c).length, 1)
})
