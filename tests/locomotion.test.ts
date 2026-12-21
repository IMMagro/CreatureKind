import { test } from 'node:test'
import assert from 'node:assert/strict'
import { type Cell } from '../src/engine/body.ts'
import { collide, effort, hull, locomote, terminal, type Hull } from '../src/engine/locomotion.ts'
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

// Energia spesa per unità di strada e al secondo a regime (gli ultimi 10 dei 20 secondi di marcia).
function economy(h: Hull, biome: number, command: number) {
  const v = { vx: 0, vy: 0 }
  let distance = 0,
    work = 0
  for (let t = 0; t < 20 * HZ; t++) {
    const r = locomote(h, v, 0, command, biome, (2 * Math.PI * E.gaitHz * t) / HZ, 1 / HZ)
    if (t < 10 * HZ) continue
    distance += r.forward
    work += r.work
  }
  const energy = (E.movementCost * work) / E.workUnit
  return { perDistance: energy / distance, perSecond: energy / 10, speed: distance / 10 }
}

test('a passo di crociera tanti motori spendono poco; la velocità massima resta cara', () => {
  const gut: Cell = { type: 'gut', x: 0.5, y: Math.sqrt(3) / 2 }
  const one = hull([core, motor(-1, 0), gut], 0.65),
    tail = hull([...narrow, gut], 0.65)
  // Alla stessa velocità (15 unità/s, due terzi della massima del corpo con un motore solo) la coda a tre
  // motori, più grande e più pesante, spende per unità di strada non più del corpo con un motore.
  const cruise = 15
  const a = economy(one, DEEP, cruise / terminal(one, DEEP)),
    b = economy(tail, DEEP, cruise / terminal(tail, DEEP))
  assert.ok(Math.abs(a.speed - cruise) < 0.5 && Math.abs(b.speed - cruise) < 0.5, `${a.speed} ${b.speed}`)
  assert.ok(b.perDistance <= a.perDistance, `tre motori ${b.perDistance}, uno ${a.perDistance}`)
  // Ogni corpo spende per unità di strada molto di più a tutta velocità che in crociera.
  for (const h of [one, tail]) {
    const slow = economy(h, DEEP, cruise / terminal(h, DEEP)),
      fast = economy(h, DEEP, 1)
    assert.ok(fast.perDistance > 3 * slow.perDistance, `${fast.perDistance} contro ${slow.perDistance}`)
  }
  // E a tutta velocità la coda, che va molto più forte, spende più del corpo con un motore.
  assert.ok(economy(tail, DEEP, 1).perSecond > 3 * economy(one, DEEP, 1).perSecond)
})

test('spingere senza avanzare costa; reclutare poche fibre costa meno per unità di lavoro', () => {
  // Spinta contro un ostacolo: niente lavoro meccanico, ma i muscoli spendono.
  assert.ok(effort(100, 0, 0.5) > 0)
  assert.equal(effort(0, 10, 0), 0)
  // Stesso lavoro, reclutamento diverso.
  assert.ok(effort(100, 10, 0.3) < effort(100, 10, 1))
  // A terra, frenare puntando gli arti costa anche se la spinta è all'indietro.
  const legs = hull([core, motor(-1, 0), { type: 'gut', x: 0, y: 1 } as Cell], 0.1)
  const v = { vx: 30, vy: 0 }
  const brake = locomote(legs, v, 0, 0, GRASS, 0, 1 / HZ)
  assert.ok(v.vx < 30 && brake.work > 0, JSON.stringify({ v, brake }))
  // Un corpo tenuto fermo (contro una parete) che spinge al massimo spende comunque.
  let held = 0
  for (let t = 0; t < HZ; t++) held += locomote(legs, { vx: 0, vy: 0 }, 0, 1, GRASS, 0, 1 / HZ).work
  assert.ok(held > 0)
})

// Due creature salvate, rimesse in un mondo vuoto con il corpo, il bioma e la velocità scelti.
async function pair(setup: (a: any, b: any) => void) {
  const { Simulation } = await import('../src/engine/simulation.ts')
  const { Terrain } = await import('../src/engine/terrain.ts')
  const map = new Terrain(42)
  const data = structuredClone(new Simulation(map, 'primordial').exportState())
  const [a, b] = data.creatures
  const common = { y: 500, hydration: 100, energy: 80, health: 100, vigor: 1, angle: 0 }
  Object.assign(a.animal, common, { id: 3, x: 500 })
  Object.assign(b.animal, common, { id: 4, x: 500 })
  setup(a, b)
  data.creatures = [a, b]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  const find = (id: number) => sim.creatures.find((c) => c.id === id)!
  return {
    sim,
    a: find(3),
    b: find(4),
    internal: (c: object) => (c as any)[Object.getOwnPropertySymbols(c)[0]],
  }
}

test('chi fugge stima la velocità vera nel mezzo in cui si trova', async () => {
  const gut: Cell = { type: 'gut', x: 0, y: 1 }
  const swimmer = [core, motor(-1, 0), gut],
    walker = [core, motor(-1, 0), gut]
  const escapes = async (biome: number) => {
    const { sim, a, b } = await pair((prey, hunter) => {
      Object.assign(prey.animal, { aquatic: 0.9 })
      Object.assign(hunter.animal, { aquatic: 0.1, x: 560 })
      prey.internal.hull = hull(swimmer, 0.9)
      hunter.internal.hull = hull(walker, 0.1)
      prey.internal.biome = hunter.internal.biome = biome
    })
    return (sim as any).canEscape(a, b) as boolean
  }
  // Lo stesso nuotatore contro lo stesso camminatore: al largo scappa, sul prato no.
  assert.equal(await escapes(DEEP), true)
  assert.equal(await escapes(GRASS), false)
})

test('negli urti si conserva la quantità di moto e il corpo pesante spinge quello leggero', async () => {
  // Urto frontale: quantità di moto conservata, velocità relativa ridotta alla restituzione.
  const a = { vx: 30, vy: 4 },
    b = { vx: -5, vy: 0 }
  const ma = 12,
    mb = 3
  const before = [ma * a.vx + mb * b.vx, ma * a.vy + mb * b.vy]
  assert.ok(collide(a, ma, b, mb, -1, 0) > 0)
  assert.ok(Math.abs(ma * a.vx + mb * b.vx - before[0]) < 1e-9)
  assert.ok(Math.abs(ma * a.vy + mb * b.vy - before[1]) < 1e-9)
  assert.ok(Math.abs(b.vx - a.vx - E.restitution * 35) < 1e-9)
  assert.equal(a.vy, 4, 'la componente tangenziale non cambia')
  assert.ok(b.vx > a.vx && b.vx > 25 && a.vx > 20, JSON.stringify({ a, b }))
  // Corpi che già si allontanano non si scambiano niente.
  assert.equal(collide({ vx: -1, vy: 0 }, 1, { vx: 1, vy: 0 }, 1, -1, 0), 0)

  // Nel mondo: un corpo corazzato pesante lanciato contro uno leggero fermo, membrane a contatto.
  const heavy = [core, motor(-1, 0), ...[1, 2, 3].map((x) => ({ type: 'armor', x, y: 0 }) as Cell)]
  const {
    sim,
    a: big,
    b: small,
    internal,
  } = await pair((p, q) => {
    p.internal.hull = hull(heavy, 0.5)
    q.internal.hull = hull([core], 0.5)
    Object.assign(q.animal, { x: 509 })
    Object.assign(p.internal, { vx: 25, vy: 0 })
    Object.assign(q.internal, { vx: 0, vy: 0 })
  })
  const P = internal(big),
    Q = internal(small)
  assert.ok(P.hull.mass > 3 * Q.hull.mass)
  const momentum = () => [P.hull.mass * P.vx + Q.hull.mass * Q.vx, P.hull.mass * P.vy + Q.hull.mass * Q.vy]
  const start = momentum()
  ;(sim as any).contacts()
  const end = momentum()
  assert.ok(Math.hypot(end[0] - start[0], end[1] - start[1]) < 1e-6 * Math.hypot(...start))
  assert.ok(Q.vx > 20, `il leggero parte a ${Q.vx}`)
  assert.ok(P.vx > 15, `il pesante prosegue a ${P.vx}`)
  // Un secondo controllo, con i corpi che già si allontanano, non scambia di nuovo la quantità di moto.
  ;(sim as any).contacts()
  assert.ok(Math.abs(momentum()[0] - start[0]) < 1e-6 * start[0])
  assert.ok(Q.vx > 20)
})

// Compenetrazione massima fra le membrane di due creature (unità del mondo), vista dalla prima.
async function overlap(a: any, b: any) {
  const { contactImpulse } = await import('../src/engine/soft.ts')
  const { delta, W, H } = await import('../src/engine/terrain.ts')
  const s = (c: object) => (c as any)[Object.getOwnPropertySymbols(c)[0]]
  const x = delta(a.x - b.x, W),
    y = delta(a.y - b.y, H)
  // Copia del moto interno: misurare non deve deformare i corpi.
  return 15 * contactImpulse(a.cells, structuredClone(s(a).motion), a.angle, a.growth, b, x, y).depth
}

test('senza contatto fra le membrane due creature vicine non si spingono', async () => {
  // A 40 unità l'una dall'altra, fianco a fianco: la vecchia repulsione agiva fino a 53 unità anche senza
  // contatto.
  const { sim, a, b, internal } = await pair((p, q) => {
    Object.assign(p.animal, { angle: Math.PI / 2 })
    Object.assign(q.animal, { x: 540, angle: Math.PI / 2 })
    Object.assign(p.internal, { vx: 0, vy: 0 })
    Object.assign(q.internal, { vx: 0, vy: 0 })
  })
  assert.equal(await overlap(a, b), 0, 'le membrane non devono toccarsi')
  const before = [a.x, a.y, b.x, b.y]
  for (let t = 0; t < HZ; t++) (sim as any).contacts()
  assert.deepEqual([a.x, a.y, b.x, b.y], before)
  assert.deepEqual([internal(a).vx, internal(a).vy, internal(b).vx, internal(b).vy], [0, 0, 0, 0])
})

test('membrane compenetrate si separano per quantità di moto, senza schizzare via', async () => {
  const { sim, a, b, internal } = await pair((p, q) => {
    Object.assign(q.animal, { x: 504 })
    Object.assign(p.internal, { vx: 0, vy: 0 })
    Object.assign(q.internal, { vx: 0, vy: 0 })
  })
  const P = internal(a),
    Q = internal(b)
  const start = await overlap(a, b)
  assert.ok(start > E.contactDeep, `compenetrazione iniziale ${start}`)
  // Solo i contatti e l'inerzia, senza muscoli né attrito: il caso peggiore per la velocità di separazione.
  let fastest = 0
  for (let t = 0; t < 10 * HZ; t++) {
    const x0 = [a.x, a.y, b.x, b.y]
    ;(sim as any).contacts()
    for (const [c, s] of [
      [a, P],
      [b, Q],
    ] as const) {
      c.x += s.vx / HZ
      c.y += s.vy / HZ
    }
    const step = Math.max(Math.hypot(a.x - x0[0], a.y - x0[1]), Math.hypot(b.x - x0[2], b.y - x0[3])) * HZ
    fastest = Math.max(fastest, step)
  }
  assert.ok((await overlap(a, b)) <= E.contactSlop, `compenetrazione finale ${await overlap(a, b)}`)
  // Velocità di separazione della membrana più la correzione di posizione, mai di più.
  const cap = E.contactMaxSpeed + E.contactMaxCorrection * HZ
  assert.ok(fastest <= cap + 1e-9, `${fastest} > ${cap}`)
  // La quantità di moto totale resta nulla: si allontanano in versi opposti.
  const px = P.hull.mass * P.vx + Q.hull.mass * Q.vx,
    py = P.hull.mass * P.vy + Q.hull.mass * Q.vy
  assert.ok(Math.hypot(px, py) < 1e-9, `${px}, ${py}`)
})

test('nella folla i contatti non spostano le creature più della loro stessa velocità', async () => {
  const { Simulation } = await import('../src/engine/simulation.ts')
  const { Terrain } = await import('../src/engine/terrain.ts')
  const { delta, W, H } = await import('../src/engine/terrain.ts')
  // Mondo maturo con 500 fondatori: con la vecchia repulsione a distanza (53 unità) lo spostamento non dovuto
  // alla propria velocità superava la velocità stessa nel 16-19% dei passi, con picchi di 75-106 unità/s.
  const sim = new Simulation(new Terrain(42)) as any
  const s = (c: object) => (c as any)[Object.getOwnPropertySymbols(c)[0]]
  const contacts = sim.contacts.bind(sim)
  let steps = 0,
    over = 0,
    peak = 0
  sim.contacts = () => {
    const before = sim.creatures.map((c: any) => [c, c.x, c.y, Math.hypot(s(c).vx, s(c).vy)])
    contacts()
    for (const [c, x, y, own] of before) {
      const pushed = Math.hypot(delta(c.x - x, W), delta(c.y - y, H)) * HZ
      steps++
      if (pushed > own && pushed > 1e-9) over++
      peak = Math.max(peak, pushed)
    }
  }
  for (let t = 0; t < 20 * HZ; t++) sim.step()
  assert.ok(over / steps < 0.03, `${((100 * over) / steps).toFixed(2)}% dei passi`)
  assert.ok(peak <= 2 * E.contactMaxCorrection * HZ * 4, `picco ${peak} unità/s`)
})
