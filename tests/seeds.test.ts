import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Decoder, Encoder } from '../src/delta.ts'

test('chi mangia una pianta può portarne il seme e lasciarlo dove arriva', () => {
  const map = new Terrain(42)
  // Leggi 2: i fondatori mangiano alghe fin dall'inizio (con le leggi 3 lo stomaco arriva solo per mutazione).
  let sim = new Simulation(map, 'primordial', 2)
  const since = new Map<number, { tick: number; x: number; y: number }>()
  const durations: number[] = []
  let far = 0,
    peak = 0
  const step = () => {
    sim.step()
    const alive = new Set(sim.creatures.map((c) => c.id))
    for (const c of sim.creatures) {
      const from = since.get(c.id)
      if (c.carryingSeed && !from) since.set(c.id, { tick: sim.tick, x: c.x, y: c.y })
      if (!c.carryingSeed && from) {
        durations.push(sim.tick - from.tick)
        if (Math.hypot(c.x - from.x, c.y - from.y) > 40) far++
        since.delete(c.id)
      }
    }
    for (const id of since.keys()) if (!alive.has(id)) since.delete(id)
    peak = Math.max(peak, since.size)
  }
  for (let i = 0; i < 60 * HZ; i++) step()
  // Il segno resta anche dopo un salvataggio, e sparisce quando il seme cade.
  const carrying = sim.creatures.filter((c) => c.carryingSeed).map((c) => c.id)
  assert.ok(carrying.length > 0)
  const saved = structuredClone(sim.exportState())
  for (const { animal } of saved.creatures) delete animal.carryingSeed
  sim = Simulation.restore(map, saved)
  assert.deepEqual(
    sim.creatures.filter((c) => c.carryingSeed).map((c) => c.id),
    carrying,
  )
  // Con pochi fondatori servono alcuni minuti per vedere abbastanza semi.
  for (let i = 0; i < 600 * HZ && durations.length <= 20; i++) step()
  assert.ok(durations.length > 20)
  // Un secondo pasto può rinnovare l'attesa, mai accorciarla.
  assert.ok(Math.min(...durations) >= E.seedDelay * HZ - 1, String(Math.min(...durations)))
  assert.ok(far > durations.length / 4, `${far} su ${durations.length}`)
  console.log(
    `portatrici insieme: al massimo ${peak} su ${sim.creatures.length}; semi lasciati ${durations.length}, lontano ${far}`,
  )
})

test('il seme compare e sparisce anche per chi guarda dal server', () => {
  const encoder = new Encoder(),
    decoder = new Decoder()
  const show = (c: object) => decoder.apply(JSON.parse(JSON.stringify(encoder.encode({ creatures: [c] }))))
  show({ id: 1, x: 5, carryingSeed: true })
  assert.equal(decoder.list<{ carryingSeed?: boolean }>('creatures')[0].carryingSeed, true)
  show({ id: 1, x: 5 })
  assert.equal(decoder.list<{ carryingSeed?: boolean }>('creatures')[0].carryingSeed, undefined)
})
