import assert from 'node:assert/strict'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'

// Mondi nati da creature di 3 o 4 cellule: non si estinguono, acquistano organi e trovano da soli i predatori.
// Dalle leggi 3 i fondatori non hanno stomaco e vivono dei nutrienti disciolti: la tabella mostra quando
// compaiono per mutazione lo stomaco (inglobare particelle), la carne e la bocca, e quanto assorbono dall'acqua.
// Uso: npm run survival:primordial [-- minuti [seme...]] (predefinito 180 minuti e tre semi).
const [minutes = 180, ...chosen] = process.argv.slice(2).map(Number)
const seeds = chosen.length ? chosen : [42, 20261220, 817]
const minute = HZ * 60
const failures: string[] = []

for (const seed of seeds) {
  const sim = new Simulation(new Terrain(seed), 'primordial')
  const share = (kind: string) =>
    Math.round(
      (100 * sim.creatures.filter((c) => c.genome.some((x) => x.type === kind)).length) /
        sim.creatures.length,
    )
  const row = () => ({
    minuti: sim.tick / minute,
    creature: sim.creatures.length,
    cellule: +(sim.creatures.reduce((s, c) => s + c.genome.length, 0) / sim.creatures.length).toFixed(2),
    generazione: sim.peakGeneration,
    specie: new Set(sim.creatures.map((c) => c.species)).size,
    'occhi %': share('eye'),
    'cervello %': share('brain'),
    'stomaco %': share('gut'),
    'carne %': share('meat'),
    'bocca %': share('mouth'),
    'riproduttive %': share('repro'),
    'corazza %': share('armor'),
    'spine %': Math.round((100 * sim.creatures.filter((c) => c.spines).length) / sim.creatures.length),
    mutazione: +(sim.creatures.reduce((s, c) => s + (c.mutability ?? 0), 0) / sim.creatures.length).toFixed(
      3,
    ),
    schiuse: sim.hatches,
    nascite: sim.births,
    morsi: sim.bites,
    punture: sim.pricks,
    'veleno %': Math.round((100 * sim.creatures.filter((c) => c.venom).length) / sim.creatures.length),
    avvelenamenti: sim.poisonings,
    rifiuti: sim.refusals,
    disciolto: Math.round(sim.nutrients.total()),
    // Energia assorbita dall'acqua per creatura e per minuto, nell'ultimo intervallo.
    'assorbe/min': +(
      (sim.nutrients.flows.absorbed - absorbed) /
      Math.max(1, sim.creatures.length) /
      15
    ).toFixed(2),
    escrementi: sim.droppings.length,
    'semi caduti': sim.shed,
    'semi germogliati': sim.sprouted,
  })
  const appeared: Record<string, number> = {}
  const spread: Record<string, number> = {}
  const emerge = () => {
    for (const kind of ['gut', 'meat', 'mouth']) {
      const n = sim.creatures.filter((c) => c.genome.some((x) => x.type === kind)).length
      if (n && appeared[kind] === undefined) appeared[kind] = +(sim.tick / minute).toFixed(1)
      if (n >= 0.1 * sim.creatures.length && spread[kind] === undefined)
        spread[kind] = +(sim.tick / minute).toFixed(1)
    }
  }
  let absorbed = 0
  const rows = [row()]
  let min = sim.creatures.length
  // Bilancio chiuso: l'energia del mondo cambia esattamente di entrate − uscite del registro.
  const balance = () => sim.storedEnergy() + sim.food.length * E.algaeEnergy - sim.sources() + sim.sinks()
  const start = balance()
  let residual = 0
  for (let t = 1; t <= minutes * minute; t++) {
    sim.step()
    min = Math.min(min, sim.creatures.length)
    assert.ok(sim.creatures.length > 0, `Seme ${seed}: estinzione al minuto ${t / minute}`)
    if (t % HZ === 0) assert.ok(sim.storedEnergy() + sim.food.length * E.algaeEnergy <= E.energyBudget)
    if (t % HZ === 0) {
      residual = Math.max(residual, Math.abs(balance() - start) / sim.totalEnergy())
      assert.ok(residual < 1e-6, `Seme ${seed}: bilancio non chiuso al minuto ${t / minute} (${residual})`)
    }
    if (t % HZ === 0) emerge()
    if (t % (15 * minute) === 0) {
      rows.push(row())
      absorbed = sim.nutrients.flows.absorbed
    }
  }
  console.log(
    `Seme ${seed}, popolazione minima ${min}, massima ${sim.peakPopulation}, scarto del bilancio ${residual.toExponential(1)}`,
  )
  console.table(rows)
  const f = sim.nutrients.flows
  console.log('Prima comparsa (minuto):', appeared, ' oltre il 10% della popolazione:', spread)
  console.log(
    'Flussi del disciolto:',
    Object.fromEntries(Object.entries(f).map(([k, v]) => [k, Math.round(v)])),
    ' metabolismo:',
    Math.round(sim.ledger.metabolized),
  )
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
