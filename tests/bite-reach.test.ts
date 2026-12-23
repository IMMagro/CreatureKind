import test from 'node:test'
import assert from 'node:assert/strict'
import { BODY_SCALE, touching, type Cell } from '../src/engine/body.ts'
import { biteReflex, ecology as E } from '../src/engine/config.ts'
import { Simulation } from '../src/engine/simulation.ts'
import { contactImpulse, growBody } from '../src/engine/soft.ts'
import { rng, Terrain, W } from '../src/engine/terrain.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()
const row = (types: Cell['type'][], way: number): Cell[] =>
  types.map((type, i) => ({ type, x: way * i, y: 0, radius: 0.5 }))
const grow = (genome: Cell[]) => {
  const cells: Cell[] = []
  return { genome, cells, motion: growBody(cells, genome, genome.length, 0) }
}

// Un cacciatore affamato e una preda più debole, distesi l'uno verso l'altra con i nuclei a distanza `gap`.
function lunge(gap: number, hunterLength: number, preyLength: number, x = 1000) {
  const data = structuredClone(mature)
  const hunter = data.creatures.find(
    (c) => c.internal.counts.meat && c.internal.counts.mouth && c.internal.counts.eye,
  )!
  const target = data.creatures.find(
    (c) => c.internal.counts.gut && !c.internal.counts.meat && !c.internal.counts.mouth,
  )!
  const bodies = [
    row(['core', 'meat', 'mouth', 'eye', ...Array(hunterLength - 4).fill('armor')], 1),
    row(['core', 'gut', ...Array(preyLength - 2).fill('reserve')], -1),
  ].map(grow)
  const common = { y: 500, angle: 0, hydration: 100, aquatic: 0.12, growth: 1 }
  ;[hunter, target].forEach((c, i) => {
    const { motion, genome, cells } = bodies[i]
    Object.assign(c.animal, common, { genome, cells })
    Object.assign(c.internal, { motion, hull: undefined })
  })
  Object.assign(hunter.animal, { id: 3, x, energy: 40 })
  Object.assign(target.animal, { id: 4, x: (x + gap) % W, energy: 30 })
  // Un istinto forte: qui conta solo se arriva a mordere.
  const brain = hunter.internal.brain
  brain.genome[3 * (brain.genome.length / brain.memory.length) + 28] = biteReflex.drive + 4
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  data.food = data.foodOrder = []
  const sim = Simulation.restore(map, data)
  for (let i = 0; i < 4 && !sim.bites; i++) sim.step()
  return sim.bites
}

test('si morde ciò che si tocca, anche quando i nuclei sono lontani', () => {
  // Punte a contatto: 5 + 3 cellule fra i due nuclei, 105 unità.
  assert.ok(105 > E.biteReach)
  assert.equal(lunge(105, 5, 4), 1)
  assert.equal(lunge(150, 5, 4), 0)
})
test('il contatto si trova anche oltre i settori adiacenti e oltre il bordo del mondo', () => {
  // Il cacciatore è sul bordo del suo settore: la preda, a 170 unità, è due settori più in là.
  assert.equal(lunge(170, 7, 6, 1119), 1)
  assert.equal(lunge(170, 7, 6, W - 1), 1)
})

test('la prova di contatto coincide con quella delle membrane e non muove niente', () => {
  const random = rng(3)
  const bodies = mature.creatures.slice(0, 40).map(({ animal, internal }) => ({ ...animal, internal }))
  let yes = 0
  for (let i = 0; i < 3000; i++) {
    const [a, b] = [0, 1].map(() => bodies[Math.floor(random() * bodies.length)])
    const [x, y] = [0, 1].map(() => (random() - 0.5) * 12 * BODY_SCALE)
    const before = JSON.stringify(a.internal.motion)
    const got = touching(a, b, x, y)
    assert.equal(JSON.stringify(a.internal.motion), before)
    const hit = contactImpulse(a.cells, structuredClone(a.internal.motion), a.angle, a.growth, b, x, y)
    assert.equal(got, hit.depth > 0)
    yes += +got
  }
  assert.ok(yes > 300 && yes < 2700, String(yes))
})
