import test from 'node:test'
import assert from 'node:assert/strict'
import { HZ } from '../src/engine/config.ts'
import { Nutrients, NUTRIENT, NUTRIENT_COLS } from '../src/engine/nutrients.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { delta, H, Terrain, W } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type Inner = { smell(c: Creature, input: Float32Array): void }

// Un punto con acqua tutto intorno, lontano dalle rive.
function open(radius: number) {
  for (let y = 300; y < H - 300; y += 20)
    for (let x = 300; x < W - 300; x += 20) {
      let water = true
      for (let a = 0; a < 16 && water; a++)
        for (const r of [radius / 2, radius])
          water &&= map.at(x + r * Math.cos((a * Math.PI) / 8), y + r * Math.sin((a * Math.PI) / 8)) <= 1
      if (water && map.at(x, y) <= 1) return { x, y }
    }
  throw new Error('nessuna acqua aperta')
}
/** Acqua sempre più ricca verso x crescenti attorno a `p`. */
function slope(n: Nutrients, p: { x: number }) {
  for (let i = 0; i < n.amount.length; i++) {
    const x = ((i % NUTRIENT_COLS) + 0.5) * NUTRIENT
    if (n.wet[i]) n.amount[i] = Math.max(0.2, 2 + delta(x - p.x, W) / 150)
  }
}

test('la concentrazione si legge senza salti fra le caselle, solo dove c’è acqua', () => {
  const n = new Nutrients(map)
  const p = open(200)
  slope(n, p)
  for (let d = -80; d < 80; d++) {
    const a = n.sample(p.x + d, p.y)!,
      b = n.sample(p.x + d + 1, p.y)!
    assert.ok(b >= a && b - a < 0.02, `${a} ${b}`)
  }
  const dry = new Nutrients(map)
  dry.wet.fill(0)
  assert.equal(dry.sample(p.x, p.y), undefined)
})

test('leggi 9: il fianco verso l’acqua più ricca sente di più; prima nessuno sentiva niente', () => {
  const sim = new Simulation(map, 'primordial')
  const c = sim.creatures[0]
  Object.assign(c, open(200))
  slope(sim.nutrients, c)
  const smell = (angle: number) => {
    c.angle = angle
    const input = new Float32Array(44)
    ;(sim as unknown as Inner).smell(c, input)
    return [input[42], input[43]]
  }
  const [left, right] = smell(-Math.PI / 2)
  assert.ok(left > right * 1.2, `${left} ${right}`)
  const [other, rich] = smell(Math.PI / 2)
  assert.ok(rich > other * 1.2)
  const [a, b] = smell(0)
  assert.ok(Math.abs(a - b) < 1e-3 && a > 0)
  const before = new Simulation(map, 'primordial', 8)
  for (let i = 0; i < HZ; i++) before.step()
  for (const animal of before.creatures)
    assert.deepEqual([...before.activity(animal.id)!.senses.slice(42, 44)], [0, 0])
})

test('leggi 9: i fondatori risalgono verso l’acqua più ricca più di quelli delle leggi 8', () => {
  const p = open(400)
  const drift = (laws: number) => {
    const sim = new Simulation(map, 'primordial', laws)
    const crowd = [...sim.creatures]
    crowd.forEach((c, i) => {
      c.angle = (i * 2 * Math.PI) / crowd.length
    })
    // Una alla volta nello stesso punto, senza urti: si misura solo dove la porta il cervello.
    let sum = 0
    for (const c of crowd) {
      Object.assign(c, p)
      const w = sim as unknown as { advance(c: Creature): boolean }
      for (let t = 0; t < 12 * HZ; t++) {
        slope(sim.nutrients, p)
        c.energy = 90
        sim.tick++
        w.advance(c)
      }
      sum += delta(c.x - p.x, W)
    }
    return sum / crowd.length
  }
  const smelling = drift(9),
    blind = drift(8)
  assert.ok(smelling > blind + 20, `${smelling} contro ${blind}`)
})
