/**
 * Un mondo di prova con la demografia di chi porta una certa cellula: per capire se un tratto cala perché
 * chi lo porta vive peggio (selezione), perché le mutazioni lo cancellano, o per caso.
 *
 *   node --experimental-strip-types lab/varieta/mondo.ts '{"seed":42,"start":"primordial","minutes":180}'
 *
 * Opzioni: seed, start (primordial | mature), laws (leggi di un mondo primordiale nuovo), minutes, every (minuti per riga, 15), set (costanti di ecology da
 * cambiare, già al ritmo del mondo; "cellCost.repro" per i costi delle cellule), from (mondo salvato da cui
 * partire), dado (altro tiro di dadi dallo stesso mondo di partenza), save (dove salvare alla fine), label. Stampa una riga JSON per intervallo.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { deserialize, serialize } from 'node:v8'
import { Simulation, distance } from '../../src/engine/simulation.ts'
import { Terrain } from '../../src/engine/terrain.ts'

import { ecology, HZ } from '../../src/engine/config.ts'
import { sector } from '../../src/engine/grid.ts'

const o = JSON.parse(process.argv[2])
const E = ecology as unknown as Record<string, any>
const MIN = HZ * 60
const map = new Terrain(o.seed)
const sim: any = o.from
  ? Simulation.restore(map, deserialize(readFileSync(o.from)))
  : new Simulation(map, o.start ?? 'primordial', o.laws)
if (o.dado) for (let i = 0; i < o.dado * 1000; i++) sim.random()
for (const [k, v] of Object.entries(o.set ?? {})) {
  const [a, b] = k.split('.')
  if (!(a in E) || (b && !(b in E[a]))) throw new Error('Costante sconosciuta: ' + k)
  if (b) E[a][b] = v
  else E[a] = v
}

const brainOf = (c: any) => c[Object.getOwnPropertySymbols(c).find((s) => s.description === 'metabolism')!].brain
const TRAITS = { sesso: 'repro', carne: 'meat' } as const
type Trait = keyof typeof TRAITS
const has = (c: any, t: Trait) => c.genome.some((x: any) => x.type === TRAITS[t])
const add = (r: Record<string, number>, k: string, n = 1) => (r[k] = (r[k] ?? 0) + n)
// Le classi: ha il tratto o no, in tutto e a parità di taglia (chi porta una cellula in più è anche più grande).
const classes = (c: any, t: Trait) => {
  const own = has(c, t) ? 'si' : 'no',
    n = c.genome.length
  return [own, own + (n <= 6 ? ' piccoli' : n <= 8 ? ' medi' : ' grandi')]
}
const fresh = () => ({ sesso: {}, carne: {} }) as any
const count = (c: any, t: Trait, k: string, n = 1) => {
  for (const q of classes(c, t)) add((demo[t][q] ??= {}), k, n)
}
let demo = fresh(),
  food: Record<string, number> = {}

// Ogni nascita: chi la fa, come, e se il figlio ha ancora il tratto del genitore.
const spawn = sim.spawn.bind(sim)
sim.spawn = (p: any, e: number, parent?: any, mate?: any, founder?: any) => {
  const id = sim.nextId
  spawn(p, e, parent, mate, founder)
  if (!parent) return
  const child = mate ? sim.young.get(id) : sim.creatures.at(-1)
  if (o.parassiti && hosts.size) host(child, parent, mate)
  for (const t of Object.keys(TRAITS) as Trait[]) {
    count(parent, t, mate ? 'uova' : 'divisioni')
    if (!mate && has(child, t) !== has(parent, t)) count(parent, t, 'cambia')
  }
}
const advance = sim.advance.bind(sim)
sim.advance = (c: any) => {
  const alive = advance(c)
  if (!alive)
    for (const t of Object.keys(TRAITS) as Trait[]) {
      const cause = c.health <= 0 ? 'ferite' : c.energy <= 0 ? 'fame' : c.hydration <= 0 ? 'sete' : 'vecchiaia'
      count(c, t, 'morti')
      count(c, t, cause)
      if (c.father) count(c, t, 'morti da uovo')
      if (c.growth < 1) count(c, t, 'morti piccole')
    }
  return alive
}
const absorb = sim.absorb.bind(sim)
sim.absorb = (c: any, meal: number, efficiency: number, plant = false, cause?: readonly number[]) => {
  add(food, plant ? 'piante' : cause ? 'vivi' : 'carcasse', meal * efficiency)
  return cause ? absorb(c, meal, efficiency, plant, cause) : absorb(c, meal, efficiency, plant)
}

// Istinto d'inseguimento (prova): la vista della preda entra nel primo neurone, quello che già sterza verso il cibo.
// Nei mondi primordiali l'istinto `pursuit` sta nel settimo neurone, che i fondatori (quattro neuroni) non hanno.
if (o.istinto)
  for (const c of [...sim.creatures, ...sim.young.values()]) {
    const g = brainOf(c).genome
    for (const [i, w] of Object.entries({ 30: -1.6, 31: -1, 33: 1, 34: 1.6 })) g[+i] += w
  }

// Parassiti (prova): ogni corpo ha tre serrature ereditarie; un ceppo entra solo dove le sue tre chiavi combaciano.
// Il figlio per divisione ha le serrature della madre, quello da uovo un miscuglio dei due genitori.
type Host = { locks: number[]; strain?: number[]; since: number; immune: string[] }
const hosts = new Map<number, Host>()
const P = { chiavi: 4, muta: 0.01, raggio: 90, contagio: 0.03, guarisce: 1 / 240, consumo: 0.12, spore: 0.0001, ...o.parassiti }
const pick = () => Math.floor(sim.random() * P.chiavi)
const host = (c: any, parent?: any, mate?: any): Host => {
  let h = hosts.get(c.id)
  if (h) return h
  const a = parent && host(parent).locks,
    b = mate && host(mate).locks
  const locks = [0, 1, 2].map((i) =>
    !a || sim.random() < P.muta ? pick() : b && sim.random() < 0.5 ? b[i] : a[i],
  )
  hosts.set(c.id, (h = { locks, since: 0, immune: [] }))
  return h
}
const plague = () => {
  // In una popolazione che comincia ora le serrature vanno per specie, come se le stirpi le avessero da sempre.
  if (!hosts.size) {
    const kin = new Map<string, number[]>()
    for (const c of sim.creatures) {
      if (!kin.has(c.species)) kin.set(c.species, [pick(), pick(), pick()])
      hosts.set(c.id, { locks: kin.get(c.species)!.map((k) => (sim.random() < 0.15 ? pick() : k)), since: 0, immune: [] })
    }
  }
  let ill = 0
  const fits = (h: Host, s: number[]) => !h.strain && s.every((k, i) => k === h.locks[i]) && !h.immune.includes(s.join())
  for (const c of sim.creatures) {
    const h = host(c)
    if (!h.strain) {
      if (sim.random() < P.spore) h.strain = [...h.locks]
      continue
    }
    ill++
    c.energy -= P.consumo
    if (sim.random() < P.guarisce) {
      h.immune.push(h.strain.join())
      h.strain = undefined
      continue
    }
    for (const bucket of sim.animalGrid.nearby[sector(c)])
      for (const other of bucket) {
        const dx = other.x - c.x,
          dy = other.y - c.y
        if (other === c || dx * dx + dy * dy > P.raggio ** 2 || sim.random() >= P.contagio) continue
        const s = sim.random() < P.muta * 3 ? h.strain.map((k) => (sim.random() < 1 / 3 ? pick() : k)) : h.strain
        if (fits(host(other), s)) host(other).strain = s
      }
  }
  return ill / sim.creatures.length
}
let malati = 0

const every = o.every ?? 15
const r1 = (n: number) => +n.toFixed(3)
for (let t = 1; t <= o.minutes * MIN; t++) {
  sim.step()
  if (!sim.creatures.length) {
    console.log(JSON.stringify({ label: o.label, seed: o.seed, estinto: t / MIN }))
    break
  }
  // Tempo vissuto (in minuti) da chi ha e da chi non ha il tratto: il denominatore dei tassi.
  if (o.parassiti && t % HZ === 0) malati = plague()
  if (t % HZ === 0)
    for (const c of sim.creatures)
      for (const k of Object.keys(TRAITS) as Trait[]) count(c, k, 'vissuto', 1 / 60)
  if (t % (every * MIN)) continue
  const n = sim.creatures.length
  const kinds = new Map<string, number>()
  for (const c of sim.creatures) kinds.set(c.species, (kinds.get(c.species) ?? 0) + 1)
  // Differenza media fra due corpi presi a caso: varietà vera, qualunque nome portino.
  let gap = 0
  for (let i = 0; i < 400; i++) {
    const a = sim.creatures[(i * 7919) % n],
      b = sim.creatures[(i * 104729 + 31) % n]
    gap += distance(a.genome, b.genome) / 400
  }
  const shares = [...kinds.values()].map((x) => x / n)
  for (const k of Object.values(demo) as any[])
    for (const r of Object.values(k) as any[]) for (const q in r) r[q] = r1(r[q])
  console.log(
    JSON.stringify({
      label: o.label,
      seed: o.seed,
      minuto: sim.tick / MIN,
      creature: n,
      sesso: r1(sim.creatures.filter((c: any) => has(c, 'sesso')).length / n),
      carne: r1(sim.creatures.filter((c: any) => has(c, 'carne')).length / n),
      specie: kinds.size,
      prima: r1(Math.max(...shares)),
      // Numero di specie «equivalenti»: esponenziale dell'entropia, non si lascia ingannare dalle rare.
      effettive: r1(Math.exp(-shares.reduce((s, p) => s + p * Math.log(p), 0))),
      cellule: r1(sim.creatures.reduce((s: number, c: any) => s + c.genome.length, 0) / n),
      mutazione: r1(sim.creatures.reduce((s: number, c: any) => s + (c.mutability ?? E.bodyMutation), 0) / n),
      corpi: r1(gap),
      ...(o.parassiti && { malati: r1(malati), serrature: new Set(sim.creatures.map((c: any) => host(c).locks.join())).size }),
      speciazioni: sim.speciations,
      uovaMangiate: sim.eggsEaten,
      schiuse: sim.hatches,
      piante: sim.food.length,
      conteggi: Object.fromEntries(kinds),
      cibo: Object.fromEntries(Object.entries(food).map(([k, v]) => [k, Math.round(v)])),
      demo,
    }),
  )
  demo = fresh()
  food = {}
}
if (o.save) writeFileSync(o.save, serialize(sim.exportState()))
