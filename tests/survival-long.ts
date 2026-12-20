import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { HZ, longTargets as T } from '../src/engine/config.ts'

// Prova lunga: tre ore simulate per seme, un campione ogni quindici minuti.
// Controlla che nicchie, riproduzione sessuata e specie restino stabili nel
// tempo e non solo nel punto in cui la prova breve misura.
// Uso: npm run survival:long [-- minuti] (predefinito 180).
const seeds = [42, 20261220, 817]
const minute = HZ * 60
const total = Number(process.argv[2] ?? 180)
const failures: string[] = []

for (const seed of seeds) {
  const sim = new Simulation(new Terrain(seed))
  const rows = []
  let deaths = 0,
    lifetimes = 0
  for (let t = 1; t <= total * minute; t++) {
    sim.step()
    assert.ok(sim.creatures.length > 0, `Seme ${seed}: estinzione al minuto ${t / minute}`)
    if (t % (15 * minute)) continue
    let herbivores = 0,
      carnivores = 0,
      repro = 0
    for (const c of sim.creatures) {
      const meat = c.cells.some((x) => x.type === 'meat')
      const gut = c.cells.some((x) => x.type === 'gut')
      if (gut && !meat) herbivores++
      if (meat) carnivores++
      if (c.cells.some((x) => x.type === 'repro')) repro++
    }
    const n = sim.creatures.length
    const species = new Set(sim.creatures.map((c) => c.species)).size
    rows.push({
      minuti: t / minute,
      creature: n,
      erbivori: herbivores,
      carnivori: carnivores,
      'riproduttive %': +((100 * repro) / n).toFixed(1),
      specie: species,
      'individui/specie': +(n / species).toFixed(1),
      'nuove specie': sim.speciations,
      ibridi: sim.hybrids,
      'vita media (min)': +((sim.lifetimes - lifetimes) / Math.max(1, sim.deaths - deaths) / 60).toFixed(1),
    })
    if (t === 30 * minute) {
      deaths = sim.deaths
      lifetimes = sim.lifetimes
    }
    const at = `Seme ${seed}, minuto ${t / minute}`
    if (!herbivores) failures.push(`${at}: erbivori puri estinti`)
    if (!carnivores) failures.push(`${at}: carnivori estinti`)
    if (repro / n < T.minRepro) failures.push(`${at}: riproduttive sotto il ${100 * T.minRepro}%`)
  }
  console.log(`Seme ${seed}`)
  console.table(rows)
  // Specie: media dopo il minuto 30, così un solo campione non decide l'esito.
  const later = rows.filter((r) => r.minuti > 30)
  const mean = later.reduce((s, r) => s + r['individui/specie'], 0) / later.length
  if (mean < T.minPerSpecies || mean > T.maxPerSpecies)
    failures.push(`Seme ${seed}: in media ${mean.toFixed(1)} individui per specie dopo il minuto 30`)
  const life = (sim.lifetimes - lifetimes) / Math.max(1, sim.deaths - deaths) / 60
  console.log(`Vita media dopo il minuto 30: ${life.toFixed(1)} minuti`)
  if (life < T.minLifeMinutes || life > T.maxLifeMinutes)
    failures.push(`Seme ${seed}: vita media ${life.toFixed(1)} minuti dopo il minuto 30`)
  const hybridShare = sim.hatches ? sim.hybrids / sim.hatches : 0
  if (hybridShare > T.maxHybridShare)
    failures.push(`Seme ${seed}: ibridi al ${(100 * hybridShare).toFixed(1)}% delle uova`)
  console.log(`Uova mangiate: ${sim.eggsEaten} su ${sim.eggsEaten + sim.hatches + sim.eggs.length} deposte`)
  console.log(`Ibridi: ${sim.hybrids} su ${sim.hatches} schiuse (${(100 * hybridShare).toFixed(1)}%)`)
  const perHour = (sim.speciations * 60) / total
  if (perHour > T.maxSpeciationsPerHour)
    failures.push(`Seme ${seed}: ${perHour.toFixed(0)} nuove specie all'ora`)
}
assert.equal(failures.length, 0, failures.join('\n'))
console.log('Prova lunga superata.')
