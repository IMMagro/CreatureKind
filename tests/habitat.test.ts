import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { captive, createPlayer, keep, rules, wait, type Captive } from '../src/player.ts'
import { forecast, freed, hours, live, refill, visit } from '../src/habitat.ts'
import { Players } from '../server/players.ts'

const HOUR = 3_600_000
const NOON = new Date(2026, 11, 20, 12).getTime()
const sim = new Simulation(new Terrain(42))

function guest() {
  const seen = sim.creatures[0]
  return structuredClone(captive('creature', structuredClone(seen), sim.capture(seen.id)!, sim.tick))
}
function owner() {
  const p = createPlayer()
  const c = guest()
  const creature = (c.source as any).creature
  creature.hydration = creature.energy = creature.health = 100
  creature.age = 0
  creature.maxAge = 690
  keep(p, c, false, NOON)
  return { p, c, creature }
}

test('una ciotola dura tre giorni e senza acqua l’ospite muore dopo altri tre', () => {
  const { p, creature } = owner()
  assert.equal(live(p, NOON + (hours.bowl / 2) * HOUR), undefined)
  assert.ok(Math.abs(p.habitat!.water - 0.5) < 0.01)
  assert.equal(creature.health, 100)
  refill(p, 'food')
  live(p, NOON + 73 * HOUR)
  assert.equal(p.habitat!.water, 0)
  assert.ok(p.habitat!.food > 0)
  assert.ok(creature.hydration < 100 && creature.energy === 100)
  const end = forecast(p)!
  assert.equal(end.cause, 'sete')
  assert.ok(Math.abs(end.ms - 71 * HOUR) < 0.1 * HOUR, String(end.ms / HOUR))
  // La previsione non cambia lo stato e coincide con ciò che succede davvero.
  assert.equal(p.terrarium.length, 1)
  assert.equal(live(p, NOON + 73 * HOUR + end.ms - 60_000), undefined)
  assert.equal(live(p, NOON + 73 * HOUR + end.ms + 60_000)?.cause, 'sete')
  assert.equal(p.terrarium.length, 0)
  assert.equal(p.habitat!.lost?.cause, 'sete')
})

test('il risultato non dipende da quante volte si guarda la serra', () => {
  const once = owner(),
    often = owner()
  often.creature.maxAge = once.creature.maxAge
  live(once.p, NOON + 80 * HOUR)
  for (let t = 0; t <= 80 * HOUR; t += 7 * 60_000 + 1234) live(often.p, NOON + t)
  live(often.p, NOON + 80 * HOUR)
  assert.ok(Math.abs(once.creature.hydration - often.creature.hydration) < 1e-6)
  assert.ok(Math.abs(once.creature.age - often.creature.age) < 1e-6)
  assert.equal(once.p.habitat!.updated, often.p.habitat!.updated)
})

test('curata bene vive da una a due settimane reali e poi muore di vecchiaia', () => {
  const { p, c, creature } = owner()
  creature.maxAge = 690
  let dead: ReturnType<typeof live>,
    t = 0
  while (!dead && t < 40 * 24 * HOUR) {
    p.habitat!.water = p.habitat!.food = 1
    dead = live(p, NOON + (t += 24 * HOUR))
  }
  assert.equal(dead?.cause, 'vecchiaia')
  assert.ok(t >= 7 * 24 * HOUR && t <= 14 * 24 * HOUR, String(t / HOUR / 24))
  assert.equal(c.stage, 'Anziana')
})

test('riempire costa solo il cibo e si recupera; ciotola piena o crediti mancanti si rifiutano', () => {
  const { p, creature } = owner()
  live(p, NOON + 90 * HOUR)
  const before = p.credits
  assert.equal(refill(p, 'water'), '')
  assert.equal(p.credits, before)
  assert.equal(p.habitat!.dry.water, undefined)
  p.credits = 1
  assert.equal(refill(p, 'food'), 'credits')
  p.credits = 5
  assert.equal(refill(p, 'food'), '')
  assert.equal(p.credits, 5 - rules.food)
  assert.equal(refill(p, 'food'), 'full')
  const thirsty = creature.hydration
  live(p, NOON + 100 * HOUR)
  assert.ok(creature.hydration > thirsty && creature.hydration === 100)
})

test('premio di visita una volta al giorno, non al primo ingresso', () => {
  const p = createPlayer()
  assert.equal(visit(p, NOON), false)
  assert.equal(visit(p, NOON + HOUR), false)
  assert.equal(visit(p, NOON + 24 * HOUR), true)
  assert.equal(visit(p, NOON + 25 * HOUR), false)
  assert.equal(p.credits, rules.start + rules.visit)
})

test('un orologio che torna indietro e poi si corregge non fa passare giorni in serra', () => {
  const { p, creature } = owner()
  live(p, NOON + HOUR)
  assert.equal(live(p, NOON - 3650 * 24 * HOUR), undefined)
  // Un’ora vissuta con la data sbagliata conta, il salto di dieci anni no.
  live(p, NOON - 3650 * 24 * HOUR + HOUR)
  assert.equal(live(p, NOON + 3 * HOUR), undefined)
  assert.ok(Math.abs(p.habitat!.water - (1 - 3 / hours.bowl)) < 1e-3, String(p.habitat!.water))
  // Le assenze vere, dopo, contano per intero.
  assert.equal(live(p, NOON + 80 * HOUR), undefined)
  assert.equal(p.habitat!.water, 0)
  assert.ok(creature.hydration < 100)
  // Se era avanti e viene corretto, la serra continua a vivere e non resta ferma.
  const ahead = owner()
  live(ahead.p, NOON + 48 * HOUR)
  live(ahead.p, NOON)
  live(ahead.p, NOON + 24 * HOUR)
  assert.equal(ahead.p.habitat!.water, 0)
})

test('una cattura con l’orologio avanti non blocca il retino quando si corregge', () => {
  const { p } = owner()
  assert.ok(wait(p, NOON + 1000) > 0)
  p.last = NOON + 365 * 24 * HOUR
  assert.equal(wait(p, NOON), 0)
})

test('un uovo resta sospeso, un vecchio salvataggio riparte con le ciotole piene', () => {
  const { p, c } = owner()
  c.kind = 'egg'
  assert.equal(live(p, NOON + 900 * HOUR), undefined)
  assert.equal(p.habitat!.water, 1)
  c.kind = 'creature'
  delete p.habitat
  assert.equal(live(p, NOON + 1000 * HOUR), undefined)
  assert.equal(p.habitat!.water, 1)
})

test('liberata dopo giorni di serra torna viva nel mondo con la sua età', () => {
  const { p, creature } = owner()
  live(p, NOON + 95 * HOUR)
  const c = p.terrarium[0] as Captive
  assert.ok(sim.release(freed(c) as any, c.x, c.y))
  const back = sim.creatures.find((x) => x.id === c.id)!
  assert.equal(back.age, creature.age)
  for (let i = 0; i < 40; i++) sim.step()
  assert.ok(sim.creatures.some((x) => x.id === c.id))
})

test('il database conserva la serra, fa morire l’ospite una volta sola e registra la mossa', () => {
  const players = new Players(':memory:')
  const { id } = players.login('Anna') as { id: number }
  const c = guest()
  ;(c.source as any).creature.maxAge = 690
  players.keep(id, c, false, 1, { take: c.id, kind: 'creature', text: '' }, NOON)
  players.tend(id, 1, 5, NOON + HOUR)
  const { habitat, terrarium } = players.state(id)
  assert.ok(habitat!.water < 1 && habitat!.water > 0.9)
  assert.equal(terrarium.length, 1)
  assert.deepEqual(players.keepers(), [id])
  const credits = players.state(id).credits
  const done = players.tend(id, 1, 9, NOON + 200 * HOUR, { supply: 'food' })
  assert.equal(done.buried?.move && 'bury' in done.buried.move && done.buried.move.bury, c.id)
  assert.equal(players.state(id).terrarium.length, 0)
  assert.equal(players.state(id).credits, credits)
  assert.equal(players.tend(id, 1, 10, NOON + 201 * HOUR).buried, undefined)
  assert.equal(players.moves(1, 1).length, 1)
  players.db.close()
})
