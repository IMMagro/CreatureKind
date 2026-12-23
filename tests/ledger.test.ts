import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { HZ } from '../src/engine/config.ts'

// Bilancio chiuso: in un mondo vero, con nascite, morti, predazione, uova e gesti del giocatore, l'energia del
// mondo cambia esattamente di entrate − uscite del registro. Ogni secondo lo scarto accumulato dall'inizio
// resta entro 1e-6 dell'energia totale (solo errori di arrotondamento).
function closes(sim: Simulation, minutes: number, gestures: (sim: Simulation, second: number) => void) {
  const balance = () => sim.totalEnergy() - sim.sources() + sim.sinks()
  const start = balance()
  let worst = 0
  for (let second = 1; second <= minutes * 60; second++) {
    gestures(sim, second)
    for (let i = 0; i < HZ; i++) sim.step()
    const residual = Math.abs(balance() - start) / sim.totalEnergy()
    worst = Math.max(worst, residual)
    assert.ok(residual < 1e-6, `secondo ${second}: scarto relativo ${residual}`)
  }
  return worst
}

// Retino, rilascio, semina, alghe e nutrienti aggiunti a mano: anche i gesti passano dal registro.
function gestures(sim: Simulation, second: number) {
  const c = sim.creatures[second % sim.creatures.length]
  if (second % 20 === 5 && c) {
    const captive = sim.capture(c.id)
    if (captive && second % 40 === 5) sim.release(captive, c.x, c.y)
  }
  if (second % 30 === 10 && sim.eggs.length) {
    const egg = sim.captureEgg(sim.eggs[0].id)
    if (egg) sim.release({ ...egg, kind: 'egg' }, egg.egg.x, egg.egg.y)
  }
  if (second % 45 === 15 && c) sim.seedAt(c.x + 40, c.y)
  if (second % 25 === 20 && c) sim.feed(c.x, c.y)
  if (second % 35 === 25 && c) sim.dissolve(c.x, c.y, 30)
}

test('mondo maturo (leggi 1): ogni secondo l’energia cambia di entrate − uscite', () => {
  const sim = new Simulation(new Terrain(42))
  closes(sim, 4, gestures)
  assert.equal(sim.laws, 1)
  assert.ok(
    sim.births > 20 && sim.hatches > 0 && sim.bites > 20 && sim.deaths > 10,
    JSON.stringify(sim.ledger),
  )
  const w = sim.ledger.wasted
  assert.ok(w.birth > 0 && w.mating > 0 && w.bite > 0 && w.digestion > 0 && w.overflow > 0)
  assert.ok(sim.ledger.added > 0 && sim.ledger.removed > 0)
})

test('mondo primordiale (leggi 3): il bilancio chiude anche col disciolto e gli escrementi', () => {
  const sim = new Simulation(new Terrain(42), 'primordial', 3)
  const f = sim.nutrients.flows
  // Il disciolto dalle carcasse arriva con la prima morte in acqua: si aspetta l'evento, non un minuto fisso.
  closes(sim, 4, gestures)
  for (let minute = 4; minute < 15 && !(f.dissolved > 0 && sim.deaths > 0); minute++) closes(sim, 1, gestures)
  assert.equal(sim.laws, 3)
  assert.ok(sim.births > 0 && sim.deaths > 0)
  assert.ok(f.exuded > 0 && f.absorbed > 0 && f.leached > 0 && f.dissolved > 0, JSON.stringify(f))
})

test('mondo primordiale (leggi 9): il bilancio chiude con tutte le forme di piante, brucate, morte e ricresciute', (t) => {
  // A ogni passo il bilancio della luce stimato dal registro si confronta col conto esatto (stepRoom), anche coi gesti.
  Simulation.checkRoom = true
  t.after(() => (Simulation.checkRoom = false))
  const sim = new Simulation(new Terrain(42), 'primordial')
  assert.equal(sim.laws, 11)
  assert.ok(
    Object.values(sim.floraForms()).every((n) => n > 50),
    JSON.stringify(sim.floraForms()),
  )
  // I fondatori non hanno stomaco: a metà di loro se ne dà uno, così si brucano spine, veleno e frutti.
  const key = Object.getOwnPropertySymbols(sim.creatures[0])[0]
  const herbivores = (second: number) => {
    if (second % 10) return
    sim.creatures.forEach((c, i) => {
      const s = (c as unknown as Record<symbol, { guts: number; counts: Record<string, number> }>)[key]
      if (i % 2) return
      s.guts = s.counts.gut = 1
      c.cells[1] = { ...c.cells[1], type: 'gut' }
    })
  }
  closes(sim, 4, (s, second) => {
    herbivores(second)
    gestures(s, second)
  })
  const f = sim.nutrients.flows
  assert.ok(f.uptake > 0 && f.exuded > 0 && f.dissolved > 0, JSON.stringify(f))
  assert.ok(sim.food.some((p) => p.grazed) || sim.droppings.some((d) => d.plant > 0))
})
