import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ, targets } from '../src/engine/config.ts'

const seeds = [42, 20261220, 817]
const minute = HZ * 60
const failures: string[] = []

// Il conteggio è per individuo, sulle cellule espresse. La quota di
// consumatori di carne include anche gli onnivori.
function sample(seed: number, sim: Simulation) {
  const population = sim.creatures.length
  const species = new Set(sim.creatures.map((c) => c.species)).size
  let gut = 0,
    herbivores = 0,
    omnivores = 0,
    meat = 0,
    repro = 0
  for (const c of sim.creatures) {
    const m = c.cells.some((cell) => cell.type === 'meat')
    const g = c.cells.some((cell) => cell.type === 'gut')
    if (m) meat++
    if (g) gut++
    if (g && !m) herbivores++
    if (g && m) omnivores++
    if (c.cells.some((cell) => cell.type === 'repro')) repro++
  }
  return {
    seed,
    minutes: sim.tick / minute,
    population,
    species,
    perSpecies: species ? population / species : 0,
    meat,
    gut,
    herbivores,
    omnivores,
    eggs: sim.eggs.length,
    meatShare: population ? meat / population : 0,
    repro,
    reproShare: population ? repro / population : 0,
    generation: sim.peakGeneration,
    bites: sim.bites,
    hatches: sim.hatches,
    births: sim.births,
    deaths: sim.deaths,
  }
}

function run(seed: number) {
  const sim = new Simulation(new Terrain(seed))
  const rows = [sample(seed, sim)]
  let min = sim.creatures.length
  // Bilancio chiuso: l'energia del mondo cambia esattamente di entrate − uscite del registro.
  const balance = () => sim.totalEnergy() - sim.sources() + sim.sinks()
  const start = balance()
  // Conserviamo la prima anomalia di ciascun tipo, senza interrompere i semi successivi.
  const issues = new Map<string, number>()
  function check(ok: boolean, message: string) {
    if (!ok && !issues.has(message)) issues.set(message, sim.tick)
  }

  for (let t = 0; t < 30 * minute; t++) {
    sim.step()
    const n = sim.creatures.length
    min = Math.min(min, n)
    check(sim.peakPopulation < E.safetyLimit, 'Raggiunta la soglia tecnica')
    check(n > 0, 'Estinzione globale')
    check(n === E.founders + sim.births - sim.deaths, 'Conteggio degli individui incoerente')
    if (sim.tick % HZ === 0) {
      const energy = sim.storedEnergy() + sim.food.length * E.algaeEnergy
      check(energy <= E.energyBudget, 'Bilancio energetico superato')
      check(Math.abs(balance() - start) < 1e-6 * energy, 'Bilancio energetico non chiuso')
      check(sim.food.length <= E.maxAlgae, 'Limite di alghe superato')
    }
    if (sim.tick % (5 * minute) === 0) rows.push(sample(seed, sim))
  }

  // Solo la visualizzazione è arrotondata. I confronti usano i rapporti esatti.
  console.table(
    rows.map(({ meatShare, reproShare, perSpecies, ...row }) => ({
      ...row,
      'carne %': (100 * meatShare).toFixed(2),
      'riproduttive %': (100 * reproShare).toFixed(2),
      'individui/specie': perSpecies.toFixed(2),
    })),
  )
  const final = rows.at(-1)!
  check(final.generation > 1, 'Nessuna nuova generazione')
  check(final.bites > 0, 'Nessuna predazione osservata')
  check(final.hatches > 0, 'Nessuna schiusa osservata')
  check(
    sim.creatures.every((c) => c.parent > 0),
    'Fondatori ancora in vita',
  )
  check(
    final.meatShare >= targets.minMeat && final.meatShare <= targets.maxMeat,
    'Quota carne fuori intervallo',
  )
  check(final.herbivores > 0, 'Erbivori puri estinti')
  check(final.reproShare >= targets.minRepro, 'Quota riproduttiva insufficiente')
  // Nei primi 30 minuti le varietà non sono ancora diventate specie: qui si
  // controlla solo che non ci sia un'esplosione di specie. L'intervallo
  // completo è verificato nel tempo da tests/survival-long.ts.
  check(final.perSpecies >= targets.minPerSpecies, 'Troppe specie rispetto agli individui')
  for (const [message, tick] of issues) failures.push(`Seme ${seed}, tick ${tick} — ${message}`)
  return {
    seed,
    min,
    max: sim.peakPopulation,
    final: final.population,
    generation: final.generation,
    species: final.species,
    hatches: final.hatches,
  }
}

const results = seeds.map(run)
console.table(results)
const hatches = results.map((r) => r.hatches)
const least = Math.min(...hatches)
const hatchRatio = least ? Math.max(...hatches) / least : Infinity
console.log('Rapporto tra massimo e minimo delle schiuse', hatchRatio.toFixed(2))
if (hatchRatio > targets.maxHatchRatio) failures.push('Rapporto tra schiuse superiore alla soglia')
assert.equal(failures.length, 0, failures.join('\n'))
