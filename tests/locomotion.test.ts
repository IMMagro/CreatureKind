import { test } from 'node:test'
import assert from 'node:assert/strict'
import { type Cell } from '../src/engine/body.ts'
import { hull, locomote, terminal, type Hull } from '../src/engine/locomotion.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'

const core: Cell = { type: 'core', x: 0, y: 0 }
const motor = (x: number, y: number): Cell => ({ type: 'motor', x, y })
// Stessi tre motori, tutti dietro: in fila (una coda) o di traverso.
const narrow = [core, motor(-1, 0), motor(-2, 0), motor(-3, 0)]
const wide = [core, motor(-1, -1), motor(-1, 0), motor(-1, 1)]
const DEEP = 0,
  GRASS = 3

// Fa avanzare un corpo con il comando dato per `seconds` secondi; restituisce distanza, lavoro e velocità.
function drive(h: Hull, biome: number, command: number, seconds: number, v = { vx: 0, vy: 0 }) {
  let distance = 0,
    work = 0
  for (let t = 0; t < seconds * HZ; t++) {
    const r = locomote(h, v, 0, command, biome, (2 * Math.PI * E.gaitHz * t) / HZ, 1 / HZ)
    distance += r.forward
    work += r.work
  }
  return { distance, work, v }
}

test('in acqua un corpo largo va più piano di uno stretto con gli stessi motori', () => {
  const a = hull(narrow, 0.8),
    b = hull(wide, 0.8)
  assert.equal(a.swim, b.swim)
  assert.ok(a.width < b.width)
  const fast = drive(a, DEEP, 1, 6).v.vx,
    slow = drive(b, DEEP, 1, 6).v.vx
  assert.ok(Math.abs(fast - terminal(a, DEEP)) < 0.5, `${fast} ≠ ${terminal(a, DEEP)}`)
  assert.ok(slow < 0.9 * fast, `larga ${slow}, stretta ${fast}`)
  // Alla stessa velocità la coda spende meno: meno acqua da spostare.
  const cruise = Math.min(fast, slow) * 0.8
  const cost = (h: Hull) => {
    const r = drive(h, DEEP, cruise / terminal(h, DEEP), 8)
    return r.work / r.distance
  }
  assert.ok(cost(a) < cost(b))
})

test('a terra le zampe spingono, pinne e strisciare molto meno', () => {
  const body = [core, motor(-1, 0), { type: 'gut', x: 0, y: 1 } as Cell]
  const legs = hull(body, 0.1),
    fins = hull(body, 0.9)
  const walker = drive(legs, GRASS, 1, 5).distance,
    crawler = drive(fins, GRASS, 1, 5).distance
  assert.ok(walker > 60, String(walker))
  assert.ok(crawler < walker / 2.5, `pinne ${crawler}, zampe ${walker}`)
  // Il peso conta: lo stesso motore con un corpo corazzato più pesante va più piano.
  const heavy = hull([...body, { type: 'armor', x: 1, y: 0 }, { type: 'armor', x: 1, y: 1 }], 0.1)
  assert.ok(heavy.mass > legs.mass)
  assert.ok(drive(heavy, GRASS, 1, 5).distance < walker)
  // Senza cellule motorie non si muove nessuno.
  assert.equal(drive(hull([core, { type: 'gut', x: 1, y: 0 }], 0.1), GRASS, 1, 2).distance, 0)
})

test('in acqua il corpo prosegue per inerzia, a terra si ferma subito', () => {
  const body = [core, motor(-1, 0), { type: 'eye', x: 1, y: 0 } as Cell]
  const coast = (aquatic: number, biome: number) => {
    const h = hull(body, aquatic)
    const v = drive(h, biome, 1, 5).v
    const start = v.vx
    const after = drive(h, biome, 0, 5, v)
    // Distanza percorsa senza spinta, in secondi di andatura di regime.
    return {
      glide: after.distance / start,
      still: drive(h, biome, 0, 0.5, { vx: start, vy: 0 }).v.vx / start,
    }
  }
  const water = coast(0.8, DEEP),
    land = coast(0.1, GRASS)
  assert.ok(water.glide > 0.8, `in acqua scivola ${water.glide} s`)
  assert.ok(land.glide < 0.25, `a terra scivola ${land.glide} s`)
  assert.ok(water.still > 0.4, 'dopo mezzo secondo in acqua conserva buona parte della velocità')
  assert.equal(land.still, 0, 'a terra dopo mezzo secondo è ferma')
  // Di lato: a terra la velocità di traverso sparisce in pochi passi (niente scivolate); in acqua si
  // riallinea al muso (effetto chiglia) e il corpo continua ad andare.
  const sideways = (aquatic: number, biome: number) => {
    const v = { vx: 0, vy: 20 }
    for (let t = 0; t < 4; t++) locomote(hull(body, aquatic), v, 0, 0, biome, 0, 1 / HZ)
    return v
  }
  const ground = sideways(0.1, GRASS),
    sea = sideways(0.8, DEEP)
  assert.ok(Math.hypot(ground.vx, ground.vy) < 2, JSON.stringify(ground))
  assert.ok(Math.hypot(sea.vx, sea.vy) > 10 && sea.vx > Math.abs(sea.vy), JSON.stringify(sea))
})

test('camminare costa più energia per unità di strada che nuotare', () => {
  const body = [core, motor(-1, 0), { type: 'gut', x: 0, y: 1 } as Cell]
  const swimmer = hull(body, 0.8),
    walker = hull(body, 0.1)
  const perDistance = (h: Hull, biome: number) => {
    const r = drive(h, biome, 1, 8)
    return r.work / r.distance
  }
  const water = perDistance(swimmer, DEEP),
    land = perDistance(walker, GRASS)
  assert.ok(land > 1.5 * water, `terra ${land}, acqua ${water}`)
  // Il fondatore acquatico a piena andatura nel largo va come prima della fisica (circa 23 unità/s).
  const founder = hull([core, motor(-1, 0), { type: 'gut', x: 0.5, y: Math.sqrt(3) / 2 }], 0.65)
  assert.ok(Math.abs(terminal(founder, DEEP) - 23) < 2, String(terminal(founder, DEEP)))
})

test('la velocità si salva con la creatura; i salvataggi senza velocità ripartono da fermi', async () => {
  const { Simulation } = await import('../src/engine/simulation.ts')
  const { Terrain } = await import('../src/engine/terrain.ts')
  const map = new Terrain(9)
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 3 * HZ; i++) sim.step()
  const data = structuredClone(sim.exportState())
  const speeds = data.creatures.map((c) => [(c.internal as any).vx, (c.internal as any).vy])
  assert.ok(
    speeds.some(([x, y]) => Math.hypot(x, y) > 1),
    'qualcuno si muove',
  )
  const copy = Simulation.restore(map, structuredClone(data))
  assert.deepEqual(
    structuredClone(copy.exportState()).creatures.map((c) => [
      (c.internal as any).vx,
      (c.internal as any).vy,
    ]),
    speeds,
  )
  for (const c of data.creatures) {
    delete (c.internal as any).vx
    delete (c.internal as any).vy
    delete (c.internal as any).hull
  }
  const old = Simulation.restore(map, data)
  const again = structuredClone(old.exportState()).creatures
  assert.ok(again.every((c) => (c.internal as any).vx === 0 && (c.internal as any).vy === 0))
  old.step()
})
