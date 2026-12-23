import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E } from '../src/engine/config.ts'

// Un punto dove il fianco verso +v tocca il bioma `side` e quello opposto l'acqua bassa, col muso verso +x.
function edge(map: Terrain, here: (b: number) => boolean, side: (b: number) => boolean) {
  const r = E.skinReach,
    a = E.skinAngle
  for (let y = 100; y < 6000; y += 7)
    for (let x = 100; x < 6000; x += 7) {
      if (!here(map.at(x, y))) continue
      if (!side(map.at(x + r * Math.cos(a), y + r * Math.sin(a)))) continue
      if (map.at(x + r * Math.cos(a), y - r * Math.sin(a)) === 1) return { x, y }
    }
  throw new Error('nessuna riva adatta')
}

test('La pelle sente da che parte il mezzo nuoce, senza occhi e in proporzione al gene acqua/terra', () => {
  const map = new Terrain(42)
  // Fino alle leggi 9 tutto dipende dal gene acqua/terra; dalle 10 vedi oxygen.test.ts.
  const sim = new Simulation(map, 'primordial', 9)
  const c = sim.creatures[0]
  const feel = (aquatic: number) => {
    c.aquatic = aquatic
    c.angle = 0
    const input = new Float32Array(42)
    ;(sim as any).feel(c, input)
    return [input[40], input[41]]
  }
  // Acqua bassa con la sabbia sul fianco verso +v: le branchie la sentono, chi ha i polmoni quasi no.
  Object.assign(
    c,
    edge(
      map,
      (b) => b === 1,
      (b) => b >= 2,
    ),
  )
  const [fish, other] = feel(0.9)
  assert.ok(fish > 0.5 && other === 0, `${fish} ${other}`)
  assert.ok(feel(0.1)[0] < 0.01)
  // Acqua profonda sul fianco: la sente chi ha i polmoni.
  Object.assign(
    c,
    edge(
      map,
      (b) => b === 1,
      (b) => b === 0,
    ),
  )
  assert.ok(feel(0.1)[0] > 0.5 && feel(0.9)[0] < 0.01)
})
