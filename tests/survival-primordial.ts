import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'

// Mondi nati da creature di 3 o 4 cellule: non si estinguono, acquistano organi e trovano da soli i predatori.
// Uso: npm run survival:primordial [-- minuti [seme...]] (predefinito 180 minuti e tre semi).
const [minutes = 180, ...chosen] = process.argv.slice(2).map(Number)
const seeds = chosen.length ? chosen : [42, 20261220, 817]
const minute = HZ * 60
const failures: string[] = []

for (const seed of seeds) {
  const sim = new Simulation(new Terrain(seed), 'primordial')
  const share = (kind: string) =>
    Math.round((100 * sim.creatures.filter((c) => c.genome.some((x) => x.type === kind)).length) / sim.creatures.length)
  const row = () => ({
    minuti: sim.tick / minute,
    creature: sim.creatures.length,
    cellule: +(sim.creatures.reduce((s, c) => s + c.genome.length, 0) / sim.creatures.length).toFixed(2),
    generazione: sim.peakGeneration,
    specie: new Set(sim.creatures.map((c) => c.species)).size,
    'occhi %': share('eye'),
    'cervello %': share('brain'),
    'carne %': share('meat'),
    'bocca %': share('mouth'),
    'riproduttive %': share('repro'),
    'corazza %': share('armor'),
    'spine %': Math.round((100 * sim.creatures.filter((c) => c.spines).length) / sim.creatures.length),
    'mutazione': +(sim.creatures.reduce((s, c) => s + (c.mutability ?? 0), 0) / sim.creatures.length).toFixed(3),
    schiuse: sim.hatches,
    nascite: sim.births,
    morsi: sim.bites,
    punture: sim.pricks,
    'veleno %': Math.round((100 * sim.creatures.filter((c) => c.venom).length) / sim.creatures.length),
    avvelenamenti: sim.poisonings,
    rifiuti: sim.refusals,
    escrementi: sim.droppings.length,
    'semi caduti': sim.shed,
    'semi germogliati': sim.sprouted,
  })
  const rows = [row()]
  let min = sim.creatures.length
  for (let t = 1; t <= minutes * minute; t++) {
    sim.step()
    min = Math.min(min, sim.creatures.length)
    assert.ok(sim.creatures.length > 0, `Seme ${seed}: estinzione al minuto ${t / minute}`)
    if (t % HZ === 0) assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= E.energyBudget)
    if (t % (15 * minute) === 0) rows.push(row())
  }
  console.log(`Seme ${seed}, popolazione minima ${min}, massima ${sim.peakPopulation}`)
  console.table(rows)
  const [first, last] = [rows[0], rows.at(-1)!]
  const check = (ok: boolean, text: string) => ok || failures.push(`Seme ${seed}: ${text}`)
  check(min >= E.primordialFounders / 2, 'popolazione troppo bassa')
  check(sim.peakPopulation < E.safetyLimit, 'raggiunta la soglia tecnica')
  check(last.cellule > first.cellule + 1.5, 'i corpi non crescono')
  check(last['occhi %'] > 80, 'la vista non si diffonde')
  check(last.specie > first.specie, 'non nascono specie')
  check(sim.bites > 500, 'nessuna predazione stabile')
  check(sim.hatches > 0, 'nessuna schiusa')
}
assert.equal(failures.length, 0, failures.join('\n'))
console.log('Prova primordiale superata.')
