import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { NUTRIENT, NUTRIENT_COLS } from '../src/engine/nutrients.ts'
import { saturation } from '../src/engine/oxygen.ts'
import { Simulation, type Creature } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'

const map = new Terrain(42)
type World = {
  breathless(c: Creature, biome: number, p: { x: number; y: number }): number
  breath(aquatic: number, parent?: Creature, mate?: Creature): { gills?: number; lungs?: number }
  breathe(): void
}
const open = (sim: Simulation) => sim as unknown as World

/** Un punto del bioma dato, al centro di una casella, con la temperatura e l'ossigeno voluti. */
function place(sim: Simulation, biome: number, temperature: number, level = 1) {
  for (let i = 0; i < sim.oxygen.level.length; i++) {
    const p = { x: ((i % NUTRIENT_COLS) + 0.5) * NUTRIENT, y: (Math.floor(i / NUTRIENT_COLS) + 0.5) * NUTRIENT }
    if (map.at(p.x, p.y) !== biome) continue
    Object.assign(sim.weather.at(p.x, p.y), { temperature, ice: false })
    sim.oxygen.level[i] = level
    return { ...p, i }
  }
  throw new Error('bioma assente')
}

test('leggi 10: branchie sott’acqua, polmoni all’aria, tutti e due in acqua bassa', () => {
  const sim = new Simulation(map, 'primordial')
  const c = sim.creatures[0]
  const lack = (gills: number, lungs: number, biome: number, temperature: number = E.rhythm.reference, level = 1) => {
    Object.assign(c, { gills, lungs })
    return open(sim).breathless(c, biome, place(sim, biome, temperature, level))
  }
  assert.ok(lack(0.9, 0, 0) < 0.01 && lack(0, 0.9, 0) === 1)
  assert.ok(lack(0, 0.9, 2) < 0.01 && lack(0.9, 0, 2) === 1)
  assert.ok(lack(0.9, 0, 1) < 0.01 && lack(0, 0.9, 1) < 0.01)
  // Lo stesso pesce soffre nell'acqua povera, di più se è calda; con branchie più piccole ancora di più.
  const poor = lack(0.8, 0, 0, 16, 0.25)
  assert.ok(poor > 0.05, String(poor))
  assert.ok(lack(0.8, 0, 0, 26, 0.25) > poor && lack(0.5, 0, 0, 16, 0.25) > poor)
  // Sotto il ghiaccio l'aria non è a portata: i polmoni non aiutano più.
  Object.assign(c, { gills: 0, lungs: 0.9 })
  const p = place(sim, 1, 16)
  sim.weather.at(p.x, p.y).ice = true
  assert.equal(open(sim).breathless(c, 1, p), 1)
})

test('leggi 10: l’acqua ricca di resti perde ossigeno, quella fredda ne tiene di più', () => {
  assert.ok(Math.abs(saturation(16) - 1) < 1e-9 && saturation(5) > 1.2 && saturation(28) < 0.82)
  const settle = (dissolved: number) => {
    const sim = new Simulation(map, 'primordial')
    sim.creatures.length = sim.food.length = 0
    sim.nutrients.fill(dissolved)
    const { i } = place(sim, 0, 16)
    for (let t = 0; t < 600; t++) open(sim).breathe()
    return sim.oxygen.level[i]
  }
  const clean = settle(0),
    rich = settle(10)
  assert.ok(clean > 0.7, String(clean))
  assert.ok(rich > 0 && rich < 0.6 * clean, `${rich} ${clean}`)
})

test('leggi 10: branchie e polmoni si ereditano separati e costano; i mondi delle leggi 9 non li hanno', () => {
  const sim = new Simulation(map, 'primordial')
  const c = sim.creatures[0]
  // Chi arriva da un mondo più vecchio li ricava dal gene acqua/terra.
  Object.assign(c, { gills: undefined, lungs: undefined, aquatic: 0.8 })
  const old = Array.from({ length: 400 }, () => open(sim).breath(0.3, c))
  const mean = (k: 'gills' | 'lungs') => old.reduce((s, b) => s + b[k]!, 0) / old.length
  assert.ok(Math.abs(mean('gills') - 0.8) < 0.02 && Math.abs(mean('lungs') - 0.2) < 0.02)
  // Variano per conto loro: la somma non resta fissa.
  assert.ok(old.some((b) => Math.abs(b.gills! + b.lungs! - 1) > 0.05))
  assert.ok(E.breathCost > 0)
  const before = new Simulation(map, 'primordial', 9)
  assert.ok(before.creatures.every((x) => x.gills === undefined && x.lungs === undefined))
  assert.equal((before.exportState() as { oxygen?: unknown }).oxygen, undefined)
})

test('leggi 10: un mondo salvato riprende identico, ossigeno compreso', () => {
  const sim = new Simulation(map, 'primordial')
  for (let i = 0; i < 30 * HZ; i++) sim.step()
  const twin = Simulation.restore(map, structuredClone(sim.exportState()))
  for (let i = 0; i < 10 * HZ; i++) {
    sim.step()
    twin.step()
  }
  assert.deepEqual(twin.oxygen.level, sim.oxygen.level)
  assert.deepEqual(twin.creatures, sim.creatures)
})
