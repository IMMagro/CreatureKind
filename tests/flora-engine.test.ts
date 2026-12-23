import test from 'node:test'
import assert from 'node:assert/strict'
import { ecology as E, HZ } from '../src/engine/config.ts'
import {
  fecundity,
  forms,
  geneDistance,
  lifeSeconds,
  matureSeconds,
  plantEnergy,
  quality,
  row,
  sameRows,
  mutateGene,
  maxPlantEnergy,
  type Gene,
} from '../src/engine/flora.ts'
import { Simulation, type Creature, type Plant } from '../src/engine/simulation.ts'
import { rng, Terrain } from '../src/engine/terrain.ts'
import { plant } from '../src/wire.ts'

const map = new Terrain(42)
const gene = (name: string) => forms.find((f) => f.name === name)!.gene
const base: Gene = {
  aquatic: 0.2,
  size: 0.4,
  thorns: 0,
  toxin: 0,
  fruit: 0,
  spread: { water: 1 / 3, wind: 1 / 3, animal: 1 / 3 },
  grow: 1,
}
type Inner = {
  guts: number
  counts: Record<string, number>
  digestUntil: number
  condition: { gut: number; blood: number; wounds: unknown[] }
  seeds?: number[]
  waste?: { seeds: number; genes?: unknown[] }
  experience: { aversion(color: number): number }
}
// Accesso alle parti private del motore che le prove usano.
type World = {
  graze(c: Creature): void
  sprout(room: number): number
  offspring(seed: { gene: Gene; lineage: number }): { gene: Gene; lineage: number }
  addPlant(p: { x: number; y: number }, seed: { gene: Gene; lineage: number }, given?: boolean): Plant
  removePlant(f: Plant): void
  floraLineages: { id: number; color: number; ref: Gene; form: number }[]
  floraCensus(): void
  vacancy: number[]
  random: () => number
  climate: unknown
}
const open = (sim: Simulation) => sim as unknown as World
const inner = (c: Creature) => {
  const key = Object.getOwnPropertySymbols(c)[0]
  return (c as unknown as Record<symbol, Inner>)[key]
}
function clear(sim: Simulation) {
  while (sim.food.length) open(sim).removePlant(sim.food[0])
}
// Un erbivoro di prova: lo stomaco e un cervello che ricorda i sapori.
function herbivore(sim: Simulation) {
  const c = sim.creatures[0]
  // Nessun'altra pianta a portata di morso: conta solo quella della prova.
  for (const f of [...sim.food])
    if (Math.hypot(f.x - c.x, f.y - c.y) < 3 * E.biteRadius) open(sim).removePlant(f)
  const s = inner(c)
  s.guts = 1
  s.counts.gut = 1
  s.counts.brain = 1
  // Dalle leggi 5 si mangia da dove sta lo stomaco: la cellula deve esserci davvero.
  c.cells[1] = { ...c.cells[1], type: 'gut' }
  c.energy = 30
  c.health = 100
  return c
}
// Una pianta adulta con i tratti dati, esattamente sotto la creatura.
function under(sim: Simulation, c: Creature, g: Gene) {
  const lineage = open(sim).floraLineages[0].id
  const f = open(sim).addPlant({ x: c.x, y: c.y }, { gene: g, lineage }, true)
  f.born = sim.tick - Math.ceil(matureSeconds(g) * HZ) - 1
  return f
}

test('i tratti delle piante costano: nessuna pianta ha tutto', () => {
  // Difese, frutto e taglia tolgono figli; la crescita rapida li dà ma accorcia la vita.
  assert.ok(fecundity({ ...base, thorns: 1 }) < fecundity(base))
  assert.ok(fecundity({ ...base, toxin: 1 }) < fecundity(base))
  assert.ok(fecundity({ ...base, fruit: E.flora.maxFruit }) < fecundity(base))
  assert.ok(fecundity({ ...base, size: 1 }) < fecundity(base))
  assert.ok(fecundity({ ...base, grow: 2 }) > fecundity(base))
  assert.ok(lifeSeconds({ ...base, grow: 2 }) < lifeSeconds(base))
  assert.ok(matureSeconds({ ...base, grow: 2 }) < matureSeconds(base))
  // Taglia e frutto valgono più energia e la grande vive di più.
  assert.ok(plantEnergy({ ...base, size: 1 }) > plantEnergy(base))
  assert.ok(plantEnergy({ ...base, fruit: 0.5 }) > plantEnergy(base))
  assert.ok(lifeSeconds({ ...base, size: 1 }) > lifeSeconds(base))
  // La pianta grande, difesa e col frutto è la meno feconda di tutte.
  const all = { ...base, size: 1, thorns: 1, toxin: 1, fruit: E.flora.maxFruit }
  for (const f of forms) assert.ok(fecundity(all) < fecundity(f.gene), f.name)
  // Le forme di partenza sono punti distinti dello spazio dei tratti.
  for (const a of forms) for (const b of forms) if (a !== b) assert.ok(geneDistance(a.gene, b.gene) > 0.3)
})

test('in acqua la luce cala con la profondità e il disciolto limita chi galleggia', () => {
  const plankton = gene('plancton'),
    rooted = gene('radicata'),
    grass = gene('erba')
  // Fondo buio: le radicate vivono nell'acqua bassa, il plancton anche al largo.
  assert.ok(quality(rooted, 0, 1, 0.12, 2) < 0.1 * quality(rooted, 1, 1, 0.9, 2))
  assert.ok(quality(plankton, 0, 1, 0.12, 2) > 5 * quality(rooted, 0, 1, 0.12, 2))
  // Al largo, col fondale povero, il plancton dipende dal disciolto; le radicate si nutrono dal fondale.
  assert.ok(quality(plankton, 0, 1, 0.12, 0) < 0.3 * quality(plankton, 0, 1, 0.12, 6))
  assert.ok(quality(rooted, 1, 1, 0.9, 0) > 0.8 * quality(rooted, 1, 1, 0.9, 6))
  // L'acqua bassa, rimescolata col fondale, nutre il plancton più del largo.
  assert.ok(quality(plankton, 1, 1, 0.9, 2) > 2 * quality(plankton, 0, 1, 0.12, 2))
  // Le piante di terra non vivono in acqua e quelle d'acqua non vivono all'asciutto; col gelo nessuna cresce.
  assert.ok(quality(grass, 3, 1, 0.6, 0) > 3 * quality(plankton, 3, 1, 0.6, 0))
  assert.equal(quality(grass, 3, 0, 0.6, 0), 0)

  // Nel mondo: il plancton seminato al largo fa figli secondo il disciolto, e quelli che nascono lo consumano.
  const births = (dissolved: number) => {
    const sim = new Simulation(map, 'primordial')
    clear(sim)
    open(sim).vacancy = []
    open(sim).climate = undefined
    sim.dropped = []
    sim.nutrients.fill(dissolved)
    const lineage = open(sim).floraLineages.find((l) => l.ref === plankton)!.id
    const deep = []
    for (let y = 20; y < 3600 && deep.length < 60; y += 97)
      for (let x = 20; x < 6400 && deep.length < 60; x += 211) if (map.at(x, y) === 0) deep.push({ x, y })
    for (const p of deep) open(sim).addPlant(p, { gene: plankton, lineage }, true).born = -1e6
    sim.weather.growth = () => 1
    const before = sim.nutrients.total()
    let born = 0
    // Un tentativo per occasione: conta la probabilità che un seme attecchisca, non quante occasioni servono.
    const flora = E.flora as { attempts: number }
    const attempts = flora.attempts
    flora.attempts = 1
    for (let i = 0; i < 4000; i++) if (open(sim).sprout(1e9)) born++
    flora.attempts = attempts
    return { born, uptake: sim.nutrients.flows.uptake, used: before - sim.nutrients.total() }
  }
  const poor = births(0.05),
    rich = births(4)
  // Il disciolto conta per metà del nutrimento di chi galleggia (l'altra metà sale dal fondale), e conta dove il seme
  // attecchisce: con l'acqua ricca ne nascono molti di più, ma non per un fattore fisso.
  assert.ok(rich.born > 1.4 * poor.born, `${poor.born} → ${rich.born}`)
  assert.ok(rich.uptake > 0 && Math.abs(rich.used - rich.uptake) < 1e-6)
})

test('le spine pungono e tolgono parte del boccone, il veleno fa ammalare e si impara dal colore', () => {
  const meal = (g: Gene, hunger = 30) => {
    const sim = new Simulation(map, 'primordial')
    const c = herbivore(sim)
    c.energy = hunger
    const f = under(sim, c, g)
    const energy = c.energy,
      before = sim.totalEnergy()
    open(sim).graze(c)
    // Il boccone passa dalla pianta alla creatura e al suo intestino: nessuna energia nasce o sparisce.
    assert.ok(Math.abs(sim.totalEnergy() - before) < 1e-9)
    return { sim, c, f, gained: c.energy - energy }
  }
  const plain = meal({ ...base, size: 1 }),
    thorny = meal({ ...base, size: 1, thorns: 1 }),
    // Il gusto amaro si sente d'istinto: solo chi è affamato mangia la pianta velenosa.
    toxic = meal({ ...base, size: 1, toxin: 0.9 }, 5),
    picky = meal({ ...base, size: 1, toxin: 0.9 })
  assert.ok(picky.f.grazed === undefined && picky.sim.refusals === 1 && picky.sim.poisonings === 0)
  // Una pianta grande non finisce in un morso: resta brucata.
  assert.ok(plain.f.grazed! > 0 && plain.f.grazed! < 1 && plain.sim.food.includes(plain.f))
  assert.equal(plain.c.health, 100)
  assert.ok(thorny.gained < 0.5 * plain.gained, `${thorny.gained} ${plain.gained}`)
  assert.ok(thorny.c.health < 100 && thorny.c.pain > 0)
  assert.equal(thorny.sim.scratches, 1)
  // Il veleno entra nell'intestino e da lì nel sangue, come per gli animali velenosi.
  assert.ok(inner(toxic.c).condition.gut > 0 && toxic.sim.poisonings === 1)
  for (let i = 0; i < 2 * HZ; i++) toxic.sim.step()
  assert.ok(inner(toxic.c).condition.blood > 0 && (toxic.c.toxicity ?? 0) > 0)
  // Le spine aprono una ferita vera, sulla cellula verso la pianta.
  assert.ok(inner(thorny.c).condition.wounds.length > 0)
  // Ha imparato il disgusto per il colore della stirpe: a stomaco non vuoto la lascia stare.
  assert.ok(inner(toxic.c).experience.aversion(toxic.f.color!) > 0.5)
  toxic.c.energy = 60
  inner(toxic.c).digestUntil = 0
  const grazed = toxic.f.grazed
  open(toxic.sim).graze(toxic.c)
  assert.equal(toxic.f.grazed, grazed)
  assert.ok(toxic.sim.refusals > 0)
})

test('il frutto premia chi lo mangia e porta via i semi, più delle piante senza frutto', () => {
  const carried = (g: Gene) => {
    let seeds = 0,
      fruit = 0
    for (let trial = 0; trial < 120; trial++) {
      const sim = new Simulation(map, 'primordial')
      // Ogni prova ha i suoi numeri casuali, altrimenti si ripete sempre lo stesso caso.
      open(sim).random = rng(trial + 1)
      const c = herbivore(sim)
      const f = under(sim, c, g)
      const health = c.health
      open(sim).graze(c)
      const s = inner(c)
      seeds += (s.waste?.seeds ?? 0) + (s.seeds?.length ?? 0)
      if (c.health === health && f.grazed !== undefined) fruit++
    }
    return { seeds, fruit }
  }
  // Un frutto grande quanto un morso: tutto il morso va nel frutto, senza toccare le spine.
  const berry = carried({
    ...base,
    size: 1,
    fruit: 0.5,
    thorns: 1,
    spread: { water: 0, wind: 0.2, animal: 0.8 },
  })
  const bare = carried({ ...base, thorns: 1, spread: { water: 0, wind: 0.8, animal: 0.2 } })
  assert.ok(berry.seeds > 2 * bare.seeds, `${bare.seeds} → ${berry.seeds}`)
  // Il frutto si mangia per primo e non punge anche se la pianta ha le spine.
  assert.equal(berry.fruit, 120)
  assert.equal(bare.fruit, 0)
})

test('una stirpe si divide quando i tratti si allontanano, e le stirpi vive restano poche', () => {
  const sim = new Simulation(map, 'primordial')
  const w = open(sim)
  const first = w.floraLineages[0]
  // Un figlio vicino resta nella stirpe; uno lontano ne fonda una con un colore vicino a quello della madre.
  const near = w.offspring({ gene: first.ref, lineage: first.id })
  assert.equal(near.lineage, first.id)
  const far = { ...first.ref, size: Math.min(1, first.ref.size + 0.5), thorns: 0.5 }
  const split = w.offspring({ gene: far, lineage: first.id })
  assert.notEqual(split.lineage, first.id)
  const made = w.floraLineages.find((l) => l.id === split.lineage)!
  assert.notEqual(made.color, first.color)
  assert.equal(made.form, first.form)
  // Al limite delle stirpi un figlio lontano va alla stirpe più vicina.
  while (w.floraLineages.length < E.flora.maxLineages)
    w.floraLineages.push({ ...first, id: 10_000 + w.floraLineages.length })
  const merged = w.offspring({ gene: { ...far, toxin: 1 }, lineage: first.id })
  assert.equal(merged.lineage, split.lineage)
  assert.equal(w.floraLineages.length, E.flora.maxLineages)
  // Le stirpi senza piante si dimenticano al censimento.
  w.floraCensus()
  assert.ok(w.floraLineages.length <= forms.length)
})

test('nel mondo la flora evolve: nascono stirpi, restano meno di 200 e la tabella le descrive', () => {
  const sim = new Simulation(map, 'primordial')
  assert.equal(sim.laws, 14)
  assert.equal(sim.floraRows.length, forms.length)
  const revision = sim.floraRevision
  // Una stirpe nuova chiede molte generazioni di piante: si aspetta la prima, entro 30 minuti.
  for (let i = 0; i < 30 * 60 && sim.floraRows.length <= forms.length; i++)
    for (let j = 0; j < HZ; j++) sim.step()
  assert.ok(sim.floraRows.length > forms.length && sim.floraRows.length < 200, String(sim.floraRows.length))
  assert.ok(sim.floraRevision > revision)
  const ids = new Set(sim.floraRows.map((r) => r.id))
  for (const f of sim.food) assert.ok(ids.has(f.lineage!))
  for (const r of sim.floraRows) {
    for (const v of [r.aquatic, r.size, r.thorns, r.toxin, r.fruit, r.grow, ...Object.values(r.spread)])
      assert.equal(Math.round(v * 100) / 100, v)
    assert.ok(Math.abs(r.spread.water + r.spread.wind + r.spread.animal - 1) < 0.02)
  }
  // Per la grafica: stirpe e parte brucata con due decimali, assente se zero.
  const f = sim.food[0]
  // Un germoglio che cresce (leggi 12) non appare brucato: qui serve una pianta fatta.
  delete f.growing
  f.grazed = 0.123456
  assert.deepEqual(plant(f), { x: f.x, y: f.y, born: f.born, lineage: f.lineage, grazed: 0.12 })
  delete f.grazed
  assert.equal('grazed' in plant(f), false)
  // I mondi delle leggi precedenti non hanno stirpi di piante.
  const old = new Simulation(map, 'primordial', 3)
  assert.equal(old.floraRows.length, 0)
  assert.deepEqual(Object.keys(plant(old.food[0])), ['x', 'y', 'born'])
})

test('dalle leggi 4 si scioglie solo ciò che cade proprio nell’acqua, non sulla riva della stessa casella', () => {
  type Soaking = { soak(x: number, y: number, amount: number): number }
  const shore = (sim: Simulation) => {
    for (let y = 0; y < map.tiles.length; y += 7) {
      const p = { x: ((y * 37) % 6400) + 0.5, y: (y % 3600) + 0.5 }
      if (map.at(p.x, p.y) > 1 && sim.nutrients.wet[sim.nutrients.index(p.x, p.y)]) return p
    }
    throw new Error('nessuna riva')
  }
  const now = new Simulation(map, 'primordial'),
    before = new Simulation(map, 'primordial', 3)
  const p = shore(now)
  assert.equal((now as unknown as Soaking).soak(p.x, p.y, 5), 0)
  assert.equal((before as unknown as Soaking).soak(p.x, p.y, 5), 5)
})

test('i semenzali muoiono vicino a piante uguali e all’ombra di quelle più alte', () => {
  type Escaping = { escape(gene: Gene, p: { x: number; y: number }): number }
  const sim = new Simulation(map, 'primordial')
  clear(sim)
  const p = { x: 1000, y: 1000 },
    lineage = open(sim).floraLineages[0].id
  const fill = (g: Gene) => {
    clear(sim)
    for (let i = 0; i < 10; i++) open(sim).addPlant({ x: p.x + i, y: p.y }, { gene: g, lineage }, true)
  }
  const escape = (g: Gene) => (sim as unknown as Escaping).escape(g, p)
  const grass = gene('erba'),
    shrub = gene('spinoso'),
    plankton = gene('plancton')
  // Fra le proprie simili i nemici specializzati ne uccidono di più che fra piante diverse e della stessa taglia.
  fill(grass)
  const amongKin = escape(grass)
  fill({ ...plankton, size: grass.size })
  assert.ok(amongKin < 0.8 * escape(grass), `${amongKin}`)
  // Sotto i cespugli l'erba resta all'ombra; il cespuglio fra l'erba no.
  fill(shrub)
  const shaded = escape(grass)
  fill(grass)
  assert.ok(shaded < 0.8 * escape(shrub))
  clear(sim)
  assert.equal(escape(grass), 1)
})

test('i conti veloci della flora danno esattamente i valori di prima', () => {
  const random = rng(7)
  const [lo, hi] = E.flora.growRange
  // La distanza fra tratti con l'elenco delle differenze, come la si calcolava prima.
  const reference = (a: Gene, b: Gene) =>
    Math.sqrt(
      [
        a.aquatic - b.aquatic,
        a.size - b.size,
        a.thorns - b.thorns,
        a.toxin - b.toxin,
        (a.fruit - b.fruit) / E.flora.maxFruit,
        (a.grow - b.grow) / (hi - lo),
        a.spread.water - b.spread.water,
        a.spread.wind - b.spread.wind,
        a.spread.animal - b.spread.animal,
      ].reduce((s, x) => s + x * x, 0),
    )
  const genes = forms.map((f) => f.gene)
  for (let i = 0; i < 300; i++) genes.push(mutateGene(genes[Math.floor(random() * genes.length)], random))
  for (let i = 0; i < 300; i++) {
    const a = genes[Math.floor(random() * genes.length)],
      b = genes[Math.floor(random() * genes.length)]
    assert.equal(geneDistance(a, b), reference(a, b))
  }
  // Le medie della tabella in una passata sono quelle di una somma per tratto.
  const lineage = { id: 1, color: 0x123456, ref: genes[0], form: 0 }
  const list = genes.slice(6, 80)
  const avg = (f: (g: Gene) => number) =>
    Math.round((list.reduce((s, g) => s + f(g), 0) / list.length) * 100) / 100
  const r = row(lineage, list)
  assert.deepEqual(
    [r.aquatic, r.size, r.thorns, r.toxin, r.fruit, r.grow],
    [
      avg((g) => g.aquatic),
      avg((g) => g.size),
      avg((g) => g.thorns),
      avg((g) => g.toxin),
      avg((g) => g.fruit),
      avg((g) => g.grow),
    ],
  )
  assert.deepEqual(r.spread, {
    water: avg((g) => g.spread.water),
    wind: avg((g) => g.spread.wind),
    animal: avg((g) => g.spread.animal),
  })
  assert.ok(sameRows([r], [structuredClone(r)]))
  assert.ok(!sameRows([r], [{ ...r, spread: { ...r.spread, wind: r.spread.wind + 0.01 } }]))
  assert.ok(!sameRows([r], []))
  // Nessuna pianta vale più della più ricca possibile.
  for (const g of genes) assert.ok(plantEnergy(g) <= maxPlantEnergy())
})

test('leggi 7: siccità e suolo esausto abbassano il raccolto, nelle leggi 6 no', () => {
  type Weather = { harvest?: number; growth: number; soil: { fertility: Float32Array }; weather: { zones: { humidity: number }[] } }
  const grown = (laws: number, worsen: (w: Weather) => void) => {
    const sim = new Simulation(new Terrain(42), 'primordial', laws)
    const w = sim as unknown as Weather & { floraSecond(): void }
    worsen(w)
    w.floraSecond()
    const before = w.growth
    sim.tick = 1
    // Solo la luce raccolta in un passo, senza ciò che poi ne spendono i semi.
    const sprout = open(sim)
    sprout.sprout = () => 0
    w.growth = 0
    sim.step()
    return { light: w.growth, before }
  }
  const same = () => {}
  const dry = (w: Weather) => w.weather.zones.forEach((z) => (z.humidity *= 0.3))
  const spent = (w: Weather) => w.soil.fertility.forEach((v, i, all) => (all[i] = v * 0.5))
  assert.ok(grown(7, dry).light < grown(7, same).light * 0.85)
  assert.ok(grown(7, spent).light < grown(7, same).light * 0.7)
  assert.equal(grown(6, dry).light, grown(6, same).light)
  assert.equal(grown(6, spent).light, grown(6, same).light)
})

test('leggi 7: una pianta brucata ricresce più piano su terreno esausto', () => {
  const back = (fertile: number) => {
    const sim = new Simulation(new Terrain(42), 'primordial')
    const w = sim as unknown as { floraSecond(): void; soil: { fertility: Float32Array }; growth: number }
    w.soil.fertility.forEach((v, i, all) => (all[i] = v * fertile))
    for (const f of sim.food) f.grazed = 0.8
    w.growth = 1e6
    w.floraSecond()
    return sim.food.reduce((sum, f) => sum + 0.8 - (f.grazed ?? 0), 0)
  }
  assert.ok(back(0.3) < back(1) * 0.6)
})
