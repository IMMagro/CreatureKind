import assert from 'node:assert/strict'
import test from 'node:test'
import { Packer, Unpacker } from '../src/bodies.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import type { Snapshot } from '../src/protocol.ts'

const map = new Terrain(42)
const plain = (value: unknown) => JSON.parse(JSON.stringify(value))

test('le creature passano dal worker alla pagina senza perdere niente', () => {
  const sim = new Simulation(map)
  const packer = new Packer(),
    unpacker = new Unpacker()
  let births = 0
  for (let i = 0; i < 40; i++) {
    // Più tick fra un fotogramma e l'altro: nel mezzo si nasce, si cresce e si muore.
    for (let k = 0; k < 20; k++) sim.step()
    // Una creatura tolta e rimessa deve riavere il suo genoma.
    const creatures = i % 10 === 5 ? sim.creatures.slice(50) : sim.creatures
    const parcel = structuredClone(packer.pack({ tick: sim.tick, creatures } as unknown as Snapshot))
    if (i) births += parcel.creatures.filter((c) => c.genome).length
    assert.deepEqual(plain(unpacker.unpack(parcel).creatures), plain(creatures))
  }
  assert.ok(births > 0)
})

test('il genoma viaggia una volta sola e resta lo stesso oggetto', () => {
  const sim = new Simulation(map)
  const packer = new Packer(),
    unpacker = new Unpacker()
  const pass = () => {
    const parcel = structuredClone(packer.pack({ creatures: sim.creatures } as unknown as Snapshot))
    return { parcel, creatures: unpacker.unpack(parcel).creatures }
  }
  const first = pass(),
    second = pass()
  assert.ok(first.parcel.creatures.every((c) => c.genome))
  assert.ok(second.parcel.creatures.every((c) => !c.genome))
  second.creatures.forEach((c, i) => assert.equal(c.genome, first.creatures[i].genome))
})
