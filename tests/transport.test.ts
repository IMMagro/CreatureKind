import { test } from 'node:test'
import assert from 'node:assert/strict'
import { anatomy, bulk, mouthsOn, primordial, type Cell, type Kind } from '../src/engine/body.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { hull } from '../src/engine/locomotion.ts'
import { Simulation, type Captured, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { transport } from '../src/engine/transport.ts'

const map = new Terrain(42)
/** Un corpo in fila: la prima cellula è il nucleo, le altre lo seguono verso dietro. */
const row = (...types: Kind[]): Cell[] => types.map((type, i) => ({ type, x: -i, y: 0, radius: 0.5 }))
type Inner = { flow?: number[]; sight: number; hull: { swim: number } }
const inner = (c: Creature) =>
  (c as unknown as Record<symbol, Inner>)[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!]

test('un corpo piccolo è nutrito tutto', () => {
  for (let i = 0; i < 6; i++) for (const f of transport(primordial(i, 1, true))) assert.equal(f, 1)
})

test('lontano dagli stomaci arriva meno cibo, e uno stomaco vicino lo riporta', () => {
  const flow = transport(row('core', 'armor', 'armor', 'armor', 'motor'))
  assert.equal(flow[1], 1)
  for (let i = 2; i < 5; i++) assert.ok(flow[i] < flow[i - 1])
  assert.ok(flow[4] > E.transport.least && flow[4] < 0.5)
  assert.equal(transport(row('core', 'armor', 'armor', 'gut', 'motor'))[4], 1)
  assert.equal(transport(row('core', 'armor', 'armor', 'meat', 'motor'))[4], 1)
})

test('motori, occhi e bocche mal nutriti rendono meno', () => {
  const far = row('core', 'armor', 'armor', 'armor', 'motor'),
    near = row('core', 'armor', 'armor', 'gut', 'motor')
  assert.ok(hull(far, 1, transport(far)).swim < hull(near, 1, transport(near)).swim * 0.6)
  assert.equal(hull(near, 1, transport(near)).swim, hull(near, 1).swim)
  const eye = row('core', 'armor', 'armor', 'armor', 'eye')
  assert.ok(anatomy(eye, transport(eye)).range < anatomy(eye).range * 0.6)
  const mouth = row('core', 'armor', 'armor', 'armor', 'mouth')
  const pose = { cells: mouth, angle: 0, growth: 1 }
  const bite = (flow?: number[]) => mouthsOn(pose, pose, -4 * 15, 0, 5, flow)
  assert.equal(bite(), 1)
  assert.ok(bite(transport(mouth)) < 0.6)
})

test('un occhio in più, anche mal nutrito, non accorcia mai la vista', () => {
  const one = [...row('core', 'eye')],
    two = [...row('core', 'eye', 'armor', 'armor', 'eye')]
  assert.ok(anatomy(two, transport(two)).range > anatomy(one, transport(one)).range)
})

test('leggi 17: la regola vale solo nei mondi nuovi e segue chi passa da uno all’altro', () => {
  const plan = row('core', 'gut', 'armor', 'armor', 'armor', 'motor')
  const from = new Simulation(map, 'primordial', 16)
  assert.ok(from.creatures.every((c) => inner(c).flow === undefined))
  const guest = from.capture(from.creatures[0].id) as Captured
  Object.assign(guest.creature, { genome: plan, growth: 1, energy: 50, hydration: 90 })
  const cells = guest.creature.cells
  guest.creature.cells = plan.map((c) => ({ ...cells[0], ...c }))
  delete (guest.internal as { motion?: unknown }).motion
  const to = new Simulation(map, 'primordial', 17)
  assert.ok(to.release(structuredClone(guest), 500, 500))
  const back = to.creatures.at(-1)!
  assert.ok(inner(back).flow!.at(-1)! < 1)
  const strong = hull(plan, back.aquatic).swim
  assert.ok(inner(back).hull.swim < strong)
  for (let i = 0; i < HZ; i++) to.step()
  const again = to.capture(back.id) as Captured
  const old = new Simulation(map, 'primordial', 16)
  assert.ok(old.release(again, 500, 500))
  const home = old.creatures.at(-1)!
  assert.equal(inner(home).flow, undefined)
  assert.ok(Math.abs(inner(home).hull.swim - strong) < 1e-6 * strong)
  assert.ok(bulk(plan) > 0)
})
