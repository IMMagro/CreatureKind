import { test } from 'node:test'
import assert from 'node:assert/strict'
import { founder, mutate, connected } from '../src/engine/body.ts'
import { rng } from '../src/engine/terrain.ts'
test('Mutazioni ripetute mantengono nucleo, celle distinte e corpo connesso', () => {
  const r = rng(5),
    body = founder(r)
  for (let i = 0; i < 5000; i++) {
    mutate(body, r)
    assert.deepEqual(
      body.filter((c) => c.type === 'core'),
      [{ type: 'core', x: 0, y: 0 }],
    )
    assert.equal(new Set(body.map((c) => [c.x, c.y].join())).size, body.length)
    assert.ok(connected(body))
  }
})

import { distance, Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { anatomy } from '../src/engine/body.ts'
test('La distanza ignora l’ordine e la direzione cambia vista e propulsione', () => {
  const body = founder(() => 0.1)
  const reversed = body.map((c) => ({ ...c, x: -c.x, y: -c.y }))
  assert.equal(distance(body, [...body].reverse()), 0)
  assert.ok(distance(body, reversed) > 0)
  assert.ok(anatomy(body).thrust > anatomy(reversed).thrust)
  // Girato al contrario l'occhio guarda indietro: stessa portata, direzione opposta.
  assert.equal(anatomy(body).range, anatomy(reversed).range)
  const turn = anatomy(reversed).eyes[0] - anatomy(body).eyes[0]
  assert.ok(Math.abs(Math.cos(turn) + 1) < 1e-9)
})
test('Il colore identifica la specie anche dopo le divisioni', () => {
  const sim = new Simulation(new Terrain(42))
  const colors = new Map<string, number>()
  for (let t = 0; t < 1500; t++) {
    sim.step()
    if (t % 20 === 0)
      for (const c of sim.creatures) {
        if (colors.has(c.species)) assert.equal(colors.get(c.species), c.color)
        colors.set(c.species, c.color)
      }
  }
  assert.equal(new Set(colors.values()).size, colors.size)
})
