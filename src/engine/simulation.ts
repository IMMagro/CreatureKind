import { Brain, causes, gaussian, look, strength } from './brain.ts'
import { Experience } from './experience.ts'
import { ecology as E, HZ, light, cognition as C, pace, applyPace } from './config.ts'
import { Grid, sector } from './grid.ts'
import { Soil, SOIL, SOIL_COLS } from './soil.ts'
import { Nutrients, NUTRIENT, NUTRIENT_COLS, type NutrientFlows } from './nutrients.ts'
import { Climate, epoch, ZONE, ZONE_COLS, ZONE_ROWS, type Zone } from './climate.ts'
import {
  bleed,
  fitness,
  healCost,
  healing,
  healthy,
  injure,
  mend,
  metabolize,
  toxicity,
  visibleWounds,
  type Condition,
  type Wound,
} from './condition.ts'
import { rng, W, H, wrap, delta, type Point, type Terrain } from './terrain.ts'

import { growBody, deform, contactImpulse, type Motion } from './soft.ts'
import { collide, hull, locomote, terminal, type Hull, type Spin } from './locomotion.ts'
import {
  BODY_SCALE,
  cartesian,
  exposure,
  homologous,
  growthOrder,
  anatomy,
  founder,
  mutate,
  place,
  primordial,
  touching,
  type Cell,
  type Kind,
} from './body.ts'
export type Creature = Point & {
  power: number
  armed: boolean
  id: number
  species: string
  color: number
  cells: Cell[]
  genome: Cell[]
  growth: number
  father: number
  health: number
  fatigue: number
  pain: number
  fear: number
  reserve: number
  biting: boolean
  origin: string
  parent: number
  generation: number
  energy: number
  hydration: number
  angle: number
  age: number
  // Gene della longevità (1 = vita media della specie fondatrice).
  longevity: number
  // Figlio di due specie diverse.
  hybrid: boolean
  // Gene acqua/terra: 0 terrestre (zampe, polmoni), 1 acquatica (pinne, branchie).
  aquatic: number
  // Giovane, adulta o anziana, con la forza che ne deriva (1 = adulta).
  stage: string
  vigor: number
  // Vita massima di questo individuo in secondi (gene della longevità compreso).
  maxAge: number
  mood: string
  // Porta il seme di una pianta mangiata: lo lascerà dove si trova tra qualche secondo.
  // Gene delle spine: ferisce chi la morde.
  spines?: boolean
  // Gene del veleno (0–1): fa ammalare chi ne mangia la carne. Assente = innocua.
  toxin?: number
  venom?: boolean
  // Gene del tasso di mutazione: probabilità che il corpo di un figlio muti. Assente nei mondi già evoluti.
  mutability?: number
  // Quota della forza muscolare che le resta (0–1): fame, sete, veleno e motori feriti. L'età è in `vigor`.
  fitness: number
  // Concentrazione del veleno nel sangue: 1 è grave. Assente se il sangue è pulito.
  toxicity?: number
  // Ferite aperte o in via di guarigione, sulla cellula colpita. Assenti se è integra.
  wounds?: Wound[]
  // Quanto le manca l'ossigeno in acqua profonda (0–1). Assente se respira.
  choking?: number
}

// Una forma nuova resta una varietà della specie madre (stesso nome e colore)
// finché un gruppo di individui non dura abbastanza: solo allora diventa specie.
type Lineage = {
  species: string
  cells: Cell[]
  color: number
  pending?: boolean
  since?: number
  // Habitat dei fondatori di questa stirpe (solo per la prima generazione).
  aquatic?: number
}
// Di chi era: il veleno resta nella carne e il colore la rende riconoscibile. Assenti nei mondi più vecchi.
export type Remains = Point & {
  energy: number
  initial: number
  born: number
  toxin?: number
  color?: number
}
/** Escremento. Dimensione: `initial`; composizione: `plant` (quota vegetale, il resto è carne) e `seeds`;
 * decomposizione: da 0 (fresco) a 1 con 1 − energy / initial. */
export type Dropping = Point & {
  id: number
  energy: number
  initial: number
  born: number
  plant: number
  seeds: number
}
type Alga = Point & { index: number; born?: number }
type State = {
  motion: Motion
  experience: Experience
  escaping: boolean
  drinking: boolean
  sleeping: boolean
  // Figlio di due specie diverse: più difficile che si riproduca a sua volta.
  hybrid?: boolean
  counts: Partial<Record<Kind, number>>
  biteAt: number
  signalAt: number
  // Urto ricevuto dalle membrane nell'ultimo passo, nel riferimento del mondo: serve solo a deformare il
  // corpo (soft.ts deform), non lo sposta. Assente nei salvataggi più vecchi.
  impactX: number
  impactY: number
  // Velocità del corpo nel mondo (unità/s): persiste fra un passo e l'altro. Assente nei salvataggi più vecchi.
  vx: number
  vy: number
  // Velocità angolare (rad/s, positiva verso +v): anche la rotazione ha inerzia. Assente nei salvataggi più vecchi.
  omega: number
  // Direzione di fuga: chi scappa vi sterza coi propri motori, non vi si gira all'istante.
  flee?: number
  // Forma idrodinamica e muscoli del corpo a riposo espresso (locomotion.ts), ricalcolata alla crescita.
  hull?: Hull
  // Bioma in cui si trova (0 acqua profonda … 3 prato, 2 anche sul ghiaccio): decide quanto può correre.
  biome?: number
  brain: Brain
  lineage: Lineage
  life: number
  // Spesa extra di metabolismo dovuta alla longevità (negativa se vive poco).
  upkeep: number
  // Superficie esposta all'acqua del corpo espresso a riposo (unità del corpo). Assente nei salvataggi più vecchi.
  surface?: number
  cost: number
  sight: number
  // Direzione di ogni occhio rispetto al muso.
  eyes: number[]
  guts: number
  matureAt: number
  digestUntil: number
  fleeUntil: number
  // Tick in cui lascerà il seme di un'alga mangiata (0 = nessuno).
  // Tick in cui cadrà ogni seme che la creatura porta, nell'intestino o attaccato al corpo.
  seeds?: number[]
  // Ciò che non ha digerito e uscirà con il prossimo escremento.
  waste?: { energy: number; plant: number; seeds: number }
  // Nuotava quando l'acqua è gelata: resta sotto il ghiaccio finché non torna a terra.
  under?: boolean
  // Veleno e ferite (condition.ts).
  condition: Condition
}
// I Symbol non entrano nello structured clone del messaggio dal worker.
const state = Symbol('metabolism')
type Animal = Creature & { [state]: State }

/** Numero fra 0 e 1 sempre uguale per la stessa coppia di identità, in qualunque ordine. */
export function fate(a: number, b: number) {
  let h = Math.imul(Math.min(a, b) + 1, 0x9e3779b1) ^ Math.imul(Math.max(a, b) + 1, 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
}

// Tutte le creature hanno gli stessi campi nello stesso ordine, anche quelli facoltativi (undefined) e anche dopo
// un caricamento: V8 le tratta così come una sola forma e ogni lettura resta veloce. Per lo stesso motivo un campo
// facoltativo si toglie assegnando undefined, mai con delete. Un campo nuovo dimenticato qui è un errore di tipo.
type Uniform<T> = { [K in keyof Required<T>]: T[K] }
function uniform(c: Creature, s: State): Animal {
  const internal: Uniform<State> = {
    motion: s.motion,
    experience: s.experience,
    escaping: s.escaping,
    drinking: s.drinking,
    sleeping: s.sleeping,
    hybrid: s.hybrid,
    counts: s.counts,
    biteAt: s.biteAt,
    signalAt: s.signalAt,
    impactX: s.impactX,
    impactY: s.impactY,
    vx: s.vx,
    vy: s.vy,
    omega: s.omega,
    flee: s.flee,
    hull: s.hull,
    biome: s.biome,
    brain: s.brain,
    lineage: s.lineage,
    life: s.life,
    upkeep: s.upkeep,
    surface: s.surface,
    cost: s.cost,
    sight: s.sight,
    eyes: s.eyes,
    guts: s.guts,
    matureAt: s.matureAt,
    digestUntil: s.digestUntil,
    fleeUntil: s.fleeUntil,
    seeds: s.seeds,
    waste: s.waste,
    under: s.under,
    condition: s.condition,
  }
  const body: Uniform<Creature> & { [state]: State } = {
    x: c.x,
    y: c.y,
    power: c.power,
    armed: c.armed,
    id: c.id,
    species: c.species,
    color: c.color,
    cells: c.cells,
    genome: c.genome,
    growth: c.growth,
    father: c.father,
    health: c.health,
    fatigue: c.fatigue,
    pain: c.pain,
    fear: c.fear,
    reserve: c.reserve,
    biting: c.biting,
    origin: c.origin,
    parent: c.parent,
    generation: c.generation,
    energy: c.energy,
    hydration: c.hydration,
    angle: c.angle,
    age: c.age,
    longevity: c.longevity,
    hybrid: c.hybrid,
    aquatic: c.aquatic,
    stage: c.stage,
    vigor: c.vigor,
    maxAge: c.maxAge,
    mood: c.mood,
    spines: c.spines,
    toxin: c.toxin,
    venom: c.venom,
    mutability: c.mutability,
    fitness: c.fitness,
    toxicity: c.toxicity,
    wounds: c.wounds,
    choking: c.choking,
    [state]: internal,
  }
  return body
}

export type Egg = Point & {
  id: number
  born: number
  hatch: number
  color: number
  species: string
  parent: number
  father: number
}
export type Signal = Point & { id: number; born: number; color: number; strength: number }
function d2(a: Point, b: Point) {
  return delta(a.x - b.x, W) ** 2 + delta(a.y - b.y, H) ** 2
}
/** La zona energetica di un punto. */
export function region(p: Point) {
  const n = E.regions
  return Math.floor((p.y * n) / H) * n + Math.floor((p.x * n) / W)
}
// Giovani lenti e fragili, adulti al massimo, anziani sempre più lenti e deboli.
export function vigor(fraction: number) {
  if (fraction < E.youthUntil) return E.youthVigor + ((1 - E.youthVigor) * fraction) / E.youthUntil
  if (fraction <= E.elderFrom) return 1
  return 1 - ((1 - E.elderVigor) * Math.min(1, fraction - E.elderFrom)) / (1 - E.elderFrom)
}
export function stage(fraction: number) {
  return fraction < E.youthUntil ? 'Giovane' : fraction <= E.elderFrom ? 'Adulta' : 'Anziana'
}
// Quanto il mezzo di un bioma nuoce a un corpo, secondo il gene acqua/terra: all'asciutto le branchie e la pelle
// si seccano (la sete cresce di dryRate per questo fattore), nell'acqua profonda i polmoni annegano. L'acqua bassa
// va bene a tutti. Prima delle leggi 2 valgono le soglie di allora.
function drying(aquatic: number, free: boolean) {
  return free ? aquatic ** E.dryPower : Math.max(0, aquatic - 0.5) * 2
}
function choking(aquatic: number, free: boolean) {
  return free ? (1 - aquatic) ** E.breathPower : Math.max(0, 0.4 - aquatic) / 0.4
}
function hostility(biome: number, aquatic: number, free: boolean) {
  return biome >= 2 ? drying(aquatic, free) : biome === 0 ? choking(aquatic, free) : 0
}
// Quota del pasto che si digerisce: lo stomaco scompone i vegetali, la carne le proteine, e un intestino misto
// ha per ciascun cibo solo la parte di tessuto adatta. Il resto passa negli escrementi (absorb).
function digests(s: { guts: number; counts: Partial<Record<string, number>> }, plant: boolean) {
  const meat = s.counts.meat ?? 0
  return s.guts + meat ? (plant ? s.guts : meat) / (s.guts + meat) : 1
}
function traits(cells: Cell[], aquatic: number) {
  const counts: State['counts'] = {}
  for (const { type } of cells) counts[type] = (counts[type] ?? 0) + 1
  const { range, eyes } = anatomy(cells)
  return {
    counts,
    sight: range,
    eyes,
    guts: counts.gut ?? 0,
    surface: exposure(cells),
    hull: hull(cells, aquatic),
    cost: E.basalCost + cells.reduce((s, c) => s + E.cellCost[c.type], 0),
  }
}
const colors = [0xff72ab, 0x67ffb1, 0xff9a47, 0xa28aff, 0x46d5ff, 0xff6d56, 0xffda49, 0xf58aff]
const roots = ['Velo', 'Auri', 'Rivi', 'Calo', 'Lumi', 'Melo', 'Ocu', 'Viri', 'Sola', 'Pico', 'Sile', 'Filo']
const endings = ['poda', 'phora', 'nella', 'mora', 'phyta', 'vora', 'spira', 'forma']
const epithets = [
  'viridis',
  'lucida',
  'minor',
  'stellata',
  'palustris',
  'aurea',
  'agilis',
  'dulcis',
  'nova',
  'rara',
  'alba',
  'aquatica',
]

export function distance(a: Cell[], b: Cell[]) {
  const counts = new Map<Kind, number>()
  for (const c of a) counts.set(c.type, (counts.get(c.type) ?? 0) + 1)
  for (const c of b) counts.set(c.type, (counts.get(c.type) ?? 0) - 1)
  const difference = [...counts.values()].reduce((s, n) => s + Math.abs(n), 0)
  const matches = homologous(a, b, true).filter((j) => j !== undefined).length
  return difference + Math.max(a.length, b.length) - matches
}

// Massimizza la separazione dalle specie vive. Il campione cambia ad
// ogni speciazione, senza consumare numeri casuali della simulazione.
function nextColor(families: Lineage[], animals: Creature[]) {
  const named = families.filter((f) => !f.pending).length
  if (named < colors.length) return colors[named]
  const active = new Set(animals.map((c) => c.color))
  const assigned = new Set(families.filter((f) => !f.pending).map((f) => f.color))
  const targets = active.size ? active : assigned
  const random = rng(named)
  let best = 0,
    score = -1
  for (let i = 0; i < 512; i++) {
    const r = 48 + Math.floor(random() * 208),
      g = 48 + Math.floor(random() * 208),
      b = 48 + Math.floor(random() * 208)
    const rgb = (r << 16) | (g << 8) | b
    if (Math.max(r, g, b) < 192 || assigned.has(rgb)) continue
    let nearest = Infinity
    for (const c of targets) {
      const d = (r - (c >> 16)) ** 2 + (g - ((c >> 8) & 255)) ** 2 + (b - (c & 255)) ** 2
      nearest = Math.min(nearest, d)
      if (nearest <= score) break
    }
    if (nearest > score) {
      score = nearest
      best = rgb
    }
  }
  return best
}

export class Simulation {
  eggs: Egg[] = []
  private young = new Map<number, Animal>()
  signals: Signal[] = []
  private signalGrid = new Grid<Signal>()
  bites = 0
  /** Morsi finiti sulle spine. */
  pricks = 0
  /** Pasti che hanno avvelenato chi mangiava e prede evitate per disgusto. */
  poisonings = 0
  refusals = 0
  // Semi caduti dagli animali e quanti di questi sono diventati piante.
  shed = 0
  sprouted = 0
  hatches = 0
  /** Uova nate da due specie diverse (ibridi). */
  hybrids = 0
  climate: Point | null = null
  soil: Soil
  /** Nutrienti disciolti nell'acqua: vivi solo dalle leggi 3, altrimenti restano a zero. */
  nutrients: Nutrients
  /** Registro dell'energia (diagnostico, non salvato), cumulativo dalla nascita o dal caricamento del mondo.
   * Entrate: alghe nuove (`grown`), essudati nel campo disciolto (nutrients.flows.exuded) e gesti del giocatore che
   * aggiungono energia (`added`: semina, rilascio dal terrario, `dissolve`). Uscite: metabolismo e movimento
   * (`metabolized`), calore delle carcasse e degli escrementi che non si sciolgono (`rotted`), degradazione del
   * disciolto (nutrients.flows.leached), creature e uova prese col retino (`removed`) e gli sprechi di `wasted`:
   * - birth: costo della divisione oltre alle cellule del figlio; mating: involucro di ogni uovo (eggOverhead);
   * - fidelity: costo della copia precisa del genoma; signal e bite: segnali emessi e morsi dati;
   * - digestion: ciò che non si digerisce e non diventa escremento (leggi 1 e 2);
   * - overflow: il pasto che non sta né nel corpo né nelle riserve.
   * Ogni variazione di energia del mondo passa da qui: totalEnergy() cambia esattamente di sources() − sinks(). */
  ledger = {
    grown: 0,
    metabolized: 0,
    rotted: 0,
    added: 0,
    removed: 0,
    wasted: { birth: 0, mating: 0, fidelity: 0, signal: 0, bite: 0, digestion: 0, overflow: 0 },
  }
  // Clima per zone (diverso dallo strumento "Clima" del giocatore, che è climate).
  weather: Climate
  // Semi trasportati dagli erbivori: germogliano dove vengono lasciati.
  dropped: Point[] = []
  private destination: Point | null = null
  tick = 0
  births = 0
  deaths = 0
  creatures: Animal[] = []
  food: Alga[] = []
  remains: Remains[] = []
  remainsGrid = new Grid<Remains>()
  droppings: Dropping[] = []
  // Le uova sono cibo per chi ha cellule carnivore (non della stessa specie).
  eggGrid = new Grid<Egg>()
  eggsEaten = 0
  captures = 0
  releases = 0
  // Somma delle età alla morte, per misurare la durata media della vita.
  lifetimes = 0
  peakGeneration = 1
  peakPopulation = 0
  /** Varietà diventate specie durante la simulazione (i fondatori esclusi). */
  speciations = 0
  private map: Terrain
  private random: ReturnType<typeof rng>
  private foodGrid = new Grid<Alga>()
  private animalGrid = new Grid<Animal>()
  private families: Lineage[] = []
  private nextId = 1
  private growth = 0

  /** Il mondo è nato da forme semplici: i corpi piccoli mutano più in fretta. I salvataggi precedenti no. */
  primordial = false
  /** Versione delle leggi con cui è nato il mondo: chi è già salvato tiene le sue. Dalla 2 ci sono veleno e disgusto,
   * mutazione ereditabile, zone energetiche, cicli lunghi, acqua e terra senza soglie. Dalla 3 ci sono i nutrienti
   * disciolti: i fondatori nascono senza stomaco e assorbono dall'acqua attraverso la superficie esposta. */
  laws = 1

  /** Quante piante può ancora accogliere ogni zona energetica: si ricalcola una volta al secondo. */
  private vacancy: number[] = []

  /** `laws` sceglie le leggi di un mondo primordiale nuovo (predefinite le più recenti); le prove calibrate
   * sull'ecologia delle leggi 2, dove i fondatori mangiano già alghe, possono ancora chiederle. */
  constructor(map: Terrain, start: 'mature' | 'primordial' | 'empty' = 'mature', laws = 3) {
    this.map = map
    this.soil = new Soil(map)
    this.nutrients = new Nutrients(map)
    this.weather = new Climate(map)
    this.random = rng(map.seed ^ 0x99acdd)
    if (start === 'empty') return
    this.primordial = start === 'primordial'
    if (this.primordial) this.laws = Math.max(2, laws)
    if (this.laws >= 3) this.nutrients.fill(E.nutrientInitial)
    // I mondi già evoluti non consumano questo numero casuale: restano identici a prima.
    const side = this.primordial && this.random() < 0.5 ? 1 : -1
    for (let i = 0; this.primordial && i < E.primordialLineages; i++) {
      const cells = primordial(i, i < E.primordialLineages / 2 ? side : -side, this.laws >= 3)
      this.family(cells).aquatic = E.primordialAquatic[i % E.primordialAquatic.length]
    }
    for (let i = 0; !this.primordial && i < E.lineages; i++) {
      // Varietà iniziale delle diete. Nessun ripopolamento durante la simulazione.
      const cells = founder(
        this.random,
        i < Math.round(E.lineages * E.predatorChance),
        i % Math.round(1 / E.eggChance) === 0,
      )
      if (this.families.some((f) => distance(f.cells, cells) === 0)) {
        i--
        continue
      }
      this.family(cells).aquatic = E.aquaticLineages[i % E.aquaticLineages.length]
    }
    const founders = this.primordial ? E.primordialFounders : E.founders
    for (let i = 0; i < founders; i++) {
      // Con pochi fondatori ogni stirpe ne ha comunque almeno due.
      const lineage = this.primordial ? this.families[i % this.families.length] : this.pick(this.families)
      // I fondatori acquatici nascono in acqua, quelli terrestri sulla terra.
      const near = this.primordial ? map.shore.filter((s) => region(s) === i % E.regions ** 2) : []
      const shore = near.length ? near : map.shore
      let p = this.scatter(this.pick(shore), E.spreadFounders)
      // Le prime forme di vita nascono tutte in acqua.
      const fits = () => (this.primordial ? map.at(p.x, p.y) <= 1 : this.suits(p, lineage.aquatic ?? 0))
      for (let tries = 0; tries < (this.primordial ? 200 : 20) && !fits(); tries++)
        p = this.scatter(this.pick(shore), E.spreadFounders)
      this.spawn(
        p,
        E.founderMinEnergy + this.random() * (E.founderMaxEnergy - E.founderMinEnergy),
        undefined,
        undefined,
        lineage,
      )
    }
    while (this.food.length < E.maxAlgae) this.grow()
    // La vegetazione iniziale è già adulta.
    for (const f of this.food) f.born = -E.bushSeconds * HZ
  }

  private suits(p: Point, aquatic: number) {
    const biome = this.map.at(p.x, p.y)
    return aquatic > 0.6 ? biome <= 1 : aquatic < 0.4 ? biome >= 1 : true
  }

  private pick<T>(items: T[]) {
    return items[Math.floor(this.random() * items.length)]
  }

  private scatter(p: Point, radius: number) {
    const angle = this.random() * Math.PI * 2
    const r = Math.sqrt(this.random()) * radius
    return { x: wrap(p.x + r * Math.cos(angle), W), y: wrap(p.y + r * Math.sin(angle), H) }
  }

  private family(cells: Cell[]) {
    const name = this.pick(roots) + this.pick(endings) + ' ' + this.pick(epithets)
    const used = new Set(this.families.map((f) => f.species))
    let species = name
    // Le varietà estinte escono dall'elenco: il numero può essere già di un'altra specie.
    for (let n = this.families.length + 1; used.has(species); n++) species = name + ' ' + n
    const lineage: Lineage = { cells, species, color: nextColor(this.families, this.creatures) }
    this.families.push(lineage)
    return lineage
  }

  private variety(cells: Cell[], from: Lineage): Lineage {
    const lineage = { cells, species: from.species, color: from.color, pending: true, since: -1 }
    this.families.push(lineage)
    return lineage
  }

  // Una volta al secondo: le varietà con abbastanza individui da abbastanza
  // tempo diventano specie, quelle estinte vengono dimenticate.
  private census() {
    const members = new Map<Lineage, Animal[]>()
    for (const c of [...this.creatures, ...this.young.values()]) {
      const l = c[state].lineage
      if (!l.pending) continue
      const list = members.get(l)
      if (list) list.push(c)
      else members.set(l, [c])
    }
    this.families = this.families.filter((l) => !l.pending || members.has(l))
    for (const [l, list] of members) {
      const alive = list.filter((c) => !this.young.has(c.id)).length
      if (alive < E.speciesMinMembers) {
        l.since = -1
        continue
      }
      if (l.since! < 0) l.since = this.tick
      if (this.tick - l.since! < E.speciesConfirmSeconds * HZ) continue
      const named = this.family(l.cells)
      this.families.splice(this.families.indexOf(named), 1)
      Object.assign(l, { species: named.species, color: named.color, pending: false })
      this.speciations++
      for (const c of list) {
        c.species = l.species
        c.color = l.color
      }
      for (const e of this.eggs) {
        const c = this.young.get(e.id)
        if (c && c[state].lineage === l) {
          e.species = l.species
          e.color = l.color
        }
      }
    }
  }

  private mutate(parent: Creature, mate?: Creature, rate?: number) {
    // Conserva la struttura materna e incrocia i tipi nei loci omologhi.
    const match = mate ? homologous(parent.genome, mate.genome) : []
    const cells = parent.genome.map((c, i) => {
      const other = mate && match[i] !== undefined ? mate.genome[match[i]] : undefined
      return other && c.type !== 'core' && other.type !== 'core' && this.random() < 0.5
        ? { ...c, type: other.type, elasticity: other.elasticity, adhesion: other.adhesion }
        : c
    })
    const simple = this.primordial && cells.length < E.simpleUntil
    if (this.random() < (rate ?? (simple ? E.simpleMutation : E.bodyMutation)))
      if (simple)
        mutate(cells, this.random, this.random(), E.simpleAddUntil, E.simpleRemoveUntil, E.primordialDiet)
      else if (this.primordial)
        mutate(cells, this.random, this.random(), E.addUntil, E.removeUntil, E.primordialDiet)
      else mutate(cells, this.random)
    return cells
  }

  // Media dei genitori più una piccola mutazione; i fondatori variano di più.
  private inherit(parent?: Animal, mate?: Animal) {
    const base = parent ? (mate ? (parent.longevity + mate.longevity) / 2 : parent.longevity) : 1
    const sigma = parent ? E.longevitySigma : E.founderLongevity
    const value = base * Math.exp(gaussian(this.random) * sigma)
    return Math.min(E.longevityMax, Math.max(E.longevityMin, value))
  }

  private habitat(lineage: Lineage, parent?: Animal, mate?: Animal) {
    const base = parent
      ? mate
        ? (parent.aquatic + mate.aquatic) / 2
        : parent.aquatic
      : (lineage.aquatic ?? 0.12)
    const sigma = parent ? E.aquaticSigma : E.founderAquaticSigma
    return Math.min(1, Math.max(0, base + gaussian(this.random) * sigma))
  }

  // Le spine si ereditano da un genitore; di rado compaiono o si perdono. I mondi già evoluti
  // non le sviluppano e non consumano numeri casuali: la loro storia resta la stessa.
  private thorns(parent?: Animal, mate?: Animal) {
    if (!parent || !this.primordial) return false
    const has = !!(mate && this.random() < 0.5 ? mate : parent).spines
    return this.random() < (has ? E.spineLoss : E.spineGain) ? !has : has
  }

  // Il tasso con cui un figlio muta è già il suo, ereditato e appena variato.
  private mutability(parent?: Animal, mate?: Animal) {
    if (this.laws < 2) return
    if (!parent) return E.founderMutability
    const own = (c: Animal) => c.mutability ?? E.founderMutability
    const base = mate ? (own(parent) + own(mate)) / 2 : own(parent)
    const value = base * Math.exp(gaussian(this.random) * E.mutabilitySigma)
    return Math.min(E.mutabilityMax, Math.max(E.mutabilityMin, value))
  }

  // Anche il veleno viene da un genitore; compare da zero e cambia per mutazione.
  private venom(parent?: Animal, mate?: Animal) {
    if (!parent || this.laws < 2) return 0
    const base = (mate && this.random() < 0.5 ? mate : parent).toxin ?? 0
    if (this.random() >= E.toxinMutation) return base
    return Math.min(1, Math.max(0, base + gaussian(this.random) * E.toxinSigma))
  }

  private spawn(position: Point, energy: number, parent?: Animal, mate?: Animal, founder?: Lineage) {
    let lineage = parent
      ? parent[state].lineage
      : // Nei mondi primordiali le stirpi fondatrici sono meno di E.lineages: si sceglie fra quelle che ci sono.
        (founder ?? this.families[Math.floor(this.random() * Math.min(E.lineages, this.families.length))])
    const mutability = this.mutability(parent, mate)
    const cells = growthOrder(parent ? this.mutate(parent, mate, mutability) : [...lineage.cells])
    // Tra corpi di poche cellule basta meno per essere diversi: due organi nuovi su tre cellule cambiano tutto.
    const apart = this.primordial
      ? Math.min(E.speciesDistance, lineage.cells.length + E.simpleDistance)
      : E.speciesDistance
    if (distance(cells, lineage.cells) >= apart) {
      lineage = this.families.find((f) => distance(f.cells, cells) === 0) ?? this.variety(cells, lineage)
    }
    const color = lineage.color
    const longevity = this.inherit(parent, mate)
    const aquatic = this.habitat(lineage, parent, mate)
    const spines = this.thorns(parent, mate)
    const toxin = this.venom(parent, mate)
    const count = (type: Kind) => cells.filter((c) => c.type === type).length
    const visible = parent ? cells.slice(0, Math.ceil(cells.length * (mate ? E.eggGrowth : 0.5))) : cells
    const angle = this.random() * 2 * Math.PI
    const pose: Cell[] = []
    const motion = growBody(pose, cells, visible.length, angle)
    const born: Animal = {
      ...position,
      power: 0,
      armed: false,
      id: this.nextId++,
      angle,
      energy,
      hydration: parent
        ? parent.hydration
        : E.founderMinHydration + this.random() * (100 - E.founderMinHydration),
      generation: parent ? Math.max(parent.generation, mate?.generation ?? 0) + 1 : 1,
      parent: parent?.id ?? 0,
      species: lineage.species,
      color,
      cells: pose,
      genome: cells,
      growth: mate ? E.eggGrowth : parent ? 0.5 : 1,
      father: mate?.id ?? 0,
      health: 100,
      fatigue: 0,
      pain: 0,
      fear: 0,
      reserve: 0,
      biting: false,
      origin: parent?.species ?? '',
      age: 0,
      longevity,
      aquatic,
      ...(mutability !== undefined && { mutability }),
      ...(spines && { spines }),
      ...(toxin && { toxin, venom: toxin >= E.toxinVisible }),
      hybrid: !!mate && !!parent && mate.species !== parent.species,
      stage: 'Giovane',
      vigor: E.youthVigor,
      fitness: 1,
      toxicity: undefined,
      wounds: undefined,
      choking: undefined,
      maxAge: 0,
      mood: 'Calma',
      [state]: {
        motion,
        impactX: 0,
        impactY: 0,
        vx: 0,
        vy: 0,
        omega: 0,
        brain: new Brain(
          count('brain'),
          this.random,
          parent?.[state].brain,
          mate?.[state].brain,
          !!count('meat'),
          mutability === undefined ? undefined : (E.weightMutation * mutability) / E.founderMutability,
        ),
        lineage,
        life: E.lifespan * longevity * (1 + (this.random() * 2 - 1) * E.lifespanVariation),
        upkeep:
          E.basalCost * E.longevityCost * (longevity - 1) + (spines ? E.spineCost : 0) + E.toxinCost * toxin,
        ...traits(visible, aquatic),
        experience: new Experience(this.map.seed ^ Math.imul(this.nextId - 1, 0x9e3779b1)),
        escaping: false,
        drinking: false,
        sleeping: false,
        hybrid: !!mate && !!parent && mate.species !== parent.species,
        biteAt: 0,
        signalAt: 0,
        matureAt:
          (E.maturity + this.random() * E.maturitySpread) *
          (mate ? E.eggMaturity : 1) *
          longevity ** E.longevityMaturity,
        digestUntil: 0,
        fleeUntil: 0,
        // Chi nasce sotto il ghiaccio, anche da un uovo, è sotto come la madre.
        under: parent?.[state].under,
        condition: healthy(),
      },
    }
    const animal = uniform(born, born[state])
    animal.maxAge = animal[state].life
    if (parent && mutability !== undefined) {
      const fidelity = E.fidelityCost * (1 - mutability)
      animal.energy -= fidelity
      this.ledger.wasted.fidelity += fidelity
    }
    if (mate) {
      // Il costo di una covata copre le cellule effettive e l’involucro.
      animal.energy -= E.cellEnergy * cells.length
      const { id, x, y, species, color, parent, father } = animal
      // Le incubazioni hanno durate diverse: la coda resta ordinata per schiusa.
      const hatch = this.tick + Math.round(HZ * animal[state].life * E.incubationShare)
      let at = this.eggs.length
      while (at > 0 && this.eggs[at - 1].hatch > hatch) at--
      this.eggs.splice(at, 0, {
        id,
        x,
        y,
        species,
        color,
        parent,
        father,
        born: this.tick,
        hatch,
      })
      this.eggGrid.add(this.eggs[at])
      this.young.set(id, animal)
    } else this.enter(animal)
  }

  private enter(animal: Animal) {
    this.assess(animal)
    this.creatures.push(animal)
    this.peakGeneration = Math.max(this.peakGeneration, animal.generation)
    this.peakPopulation = Math.max(this.peakPopulation, this.creatures.length)
    this.animalGrid.add(animal)
  }

  private addAlga(position: Point) {
    const alga = { ...position, index: this.food.length, born: this.tick }
    this.ledger.grown += E.algaeEnergy
    this.food.push(alga)
    this.foodGrid.add(alga)
  }

  // La parte di energia di ogni zona, meno ciò che è già nelle sue creature, uova, carcasse e piante.
  private survey() {
    const count = E.regions ** 2
    const used = new Array<number>(count).fill(0)
    for (const c of this.creatures)
      used[region(c)] += c.energy + c.reserve + (c[state].waste?.energy ?? 0) + E.cellEnergy * c.genome.length
    for (const egg of this.eggs) {
      const c = this.young.get(egg.id)!
      used[region(egg)] += c.energy + E.cellEnergy * c.genome.length
    }
    for (const r of this.remains) used[region(r)] += r.energy
    const field = this.nutrients.amount
    for (let i = 0; i < field.length; i++)
      if (field[i])
        used[
          region({
            x: ((i % NUTRIENT_COLS) + 0.5) * NUTRIENT,
            y: (Math.floor(i / NUTRIENT_COLS) + 0.5) * NUTRIENT,
          })
        ] += field[i]
    for (const d of this.droppings) used[region(d)] += d.energy
    const plants = new Array<number>(count).fill(0)
    for (const f of this.food) plants[region(f)]++
    this.vacancy = used.map(
      (energy, i) =>
        Math.min(E.maxAlgae / count, Math.floor((E.energyBudget / count - energy) / E.algaeEnergy)) -
        plants[i],
    )
  }
  // Vero se nella zona di `p` c'è ancora posto per una pianta, che da ora lo occupa.
  private settle(p: Point) {
    if (!this.vacancy.length) return true
    const i = region(p)
    if (this.vacancy[i] <= 0) return false
    this.vacancy[i]--
    return true
  }

  // Un seme da un cespuglio a caso; un'alga ancora giovane non ne produce.
  private seed() {
    const parent = this.pick(this.food)
    if (!this.ripe(parent)) return
    return this.scatter(parent, E.seedRadius)
  }

  // Ogni unità di crescita prova qualche volta a mettere radici: la quantità di
  // cibo resta quella del bilancio, la vegetazione decide solo dove nasce.
  private grow() {
    for (let attempt = 0; attempt < E.seedAttempts; attempt++) {
      // Spore portate dal vento lungo le rive: riportano la vita dove si è spenta.
      // Dove gela non attecchiscono: d'inverno il cibo cala davvero.
      if (!this.food.length || this.random() < E.sporeChance || attempt === E.seedAttempts - 1) {
        let p = this.scatter(this.pick(this.map.shore), E.spreadAlgae)
        if (this.map.at(p.x, p.y) === 0) p = this.pick(this.map.shore)
        if (this.weather.growth(this.weather.at(p.x, p.y)) > 0 && this.settle(p)) this.addAlga(p)
        return
      }
      // Semi: da un seme lasciato da un erbivoro, dalla zona fertile o da un cespuglio vicino.
      const waiting =
        attempt === 0 && this.dropped.length ? Math.floor(this.random() * this.dropped.length) : -1
      const p =
        waiting >= 0
          ? this.dropped[waiting]
          : this.climate && this.random() < E.climateFraction
            ? this.scatter(this.climate, E.climateRadius)
            : this.seed()
      if (!p) continue
      const crowd = this.foodGrid.nearby[sector(p)][4].length
      const warmth = this.weather.growth(this.weather.at(p.x, p.y))
      // Un seme caduto aspetta che finisca il gelo; poi ha una sola occasione, che dipende dal terreno.
      if (waiting >= 0) {
        if (warmth <= 0) continue
        this.dropped.splice(waiting, 1)
      }
      const fertile = this.soil.at(p.x, p.y) * warmth
      if (this.random() < fertile && crowd < E.crowding && this.settle(p)) {
        this.addAlga(p)
        if (waiting >= 0) this.sprouted++
        return
      }
    }
  }

  private ripe(f: { born?: number }) {
    return this.tick - (f.born ?? 0) >= E.bushSeconds * HZ
  }
  // Un seme parte con l'animale e cadrà dopo un tempo variabile intorno a `seconds`.
  private carry(c: Animal, seconds: number) {
    const seeds = (c[state].seeds ??= [])
    if (seeds.length < E.maxCarried) seeds.push(this.tick + Math.round((0.5 + this.random()) * seconds * HZ))
  }
  private defecate(c: Animal) {
    const waste = c[state].waste
    if (!waste?.energy) return
    const { energy, plant, seeds } = waste
    this.droppings.push({
      id: this.nextId++,
      x: c.x,
      y: c.y,
      energy,
      initial: energy,
      born: this.tick,
      plant: plant / energy,
      seeds,
    })
    c[state].waste = { energy: 0, plant: 0, seeds: 0 }
  }
  // Una volta al secondo: l'energia persa torna disponibile per le piante e concima il punto; alla fine restano i semi.
  private decompose() {
    this.droppings = this.droppings.filter((d) => {
      const left = d.initial * Math.max(0, 1 - (this.tick - d.born) / (E.dungSeconds * HZ))
      // In acqua una parte di ciò che si decompone si scioglie: nutre chi assorbe dalla superficie.
      const lost = d.energy - left
      const solute = this.nutrients.add(d.x, d.y, lost * E.decayDissolve)
      this.nutrients.flows.excreted += solute
      this.ledger.rotted += lost - solute
      this.soil.change(d.x, d.y, E.dungManure * lost)
      d.energy = left
      if (left > 0) return true
      for (let i = 0; i < d.seeds; i++) this.sow(d)
      return false
    })
  }
  private sow({ x, y }: Point) {
    this.shed++
    if (this.dropped.length >= E.maxDropped) this.dropped.shift()
    this.dropped.push({ x, y })
  }
  private shedSeeds(c: Animal, all = false) {
    const seeds = c[state].seeds
    if (!seeds) return
    const left = all ? [] : seeds.filter((at) => at > this.tick)
    for (let i = left.length; i < seeds.length; i++) this.sow(c)
    // Mai `delete` su questi oggetti: V8 li declassa a dizionari e ogni lettura successiva rallenta.
    c[state].seeds = left.length ? left : undefined
  }
  // Chiunque sfiori un cespuglio può portarne via un seme, anche senza mangiarlo.
  private brush(c: Animal) {
    for (const f of this.foodGrid.nearby[sector(c)][4]) {
      if (!this.ripe(f) || d2(c, f) > E.biteRadius ** 2) continue
      if (this.random() < E.seedCling) this.carry(c, E.seedClingTime)
      return
    }
  }

  private eat(c: Animal) {
    for (const bucket of this.foodGrid.nearby[sector(c)]) {
      for (const f of bucket) {
        const x = delta(f.x - c.x, W),
          y = delta(f.y - c.y, H)
        if (x * x + y * y > E.biteRadius ** 2) continue
        this.foodGrid.remove(f)
        const last = this.food.pop()!
        if (last !== f) {
          last.index = f.index
          this.food[f.index] = last
        }
        this.absorb(c, E.algaeEnergy, digests(c[state], true), true)
        c[state].digestUntil = this.tick + (E.digestionSeconds * HZ) / c[state].guts
        this.soil.change(f.x, f.y, -E.grazeDepletion)
        if (this.ripe(f) && this.random() < E.seedSurvival) {
          const waste = c[state].waste
          if (!waste) this.carry(c, E.seedTransit)
          else if (waste.seeds < E.maxCarried) waste.seeds++
        }
        return
      }
    }
  }

  // Il corpo trattiene ciò che digerisce; dalle leggi 3 il resto si accumula nell'intestino invece di sparire.
  private absorb(
    c: Animal,
    meal: number,
    efficiency: number,
    plant = false,
    cause: readonly number[] = causes.eating,
  ) {
    const undigested = this.laws < 3 ? 0 : plant ? E.undigestedPlant : E.undigestedMeat
    const amount = meal * efficiency * (1 - undigested)
    if (this.laws >= 3) {
      const waste = (c[state].waste ??= { energy: 0, plant: 0, seeds: 0 })
      waste.energy += meal - amount
      if (plant) waste.plant += meal - amount
    } else this.ledger.wasted.digestion += meal - amount
    c[state].experience.remember('food', c)
    c[state].brain.reward(C.foodReward, cause)
    const available = c.energy + amount
    const stored = c.reserve + Math.max(0, available - 100)
    c.reserve = Math.min((c[state].counts.reserve ?? 0) * E.reserveCapacity, stored)
    this.ledger.wasted.overflow += stored - c.reserve
    c.energy = Math.min(100, available)
  }
  // Osmotrofia (leggi 3): attraverso la superficie esposta passa, al secondo, nutrientUptake × superficie ×
  // quantità disciolta nella casella. Ciò che entra esce esattamente dal campo; senza posto nel corpo non entra.
  private osmosis(c: Animal) {
    const s = c[state]
    s.surface ??= exposure(c.genome.slice(0, c.cells.length))
    const room = 100 - c.energy + (s.counts.reserve ?? 0) * E.reserveCapacity - c.reserve
    if (room <= 0) return
    const i = this.nutrients.index(c.x, c.y)
    const want = (E.nutrientUptake * s.surface * c.growth * this.nutrients.amount[i]) / HZ
    const got = this.nutrients.take(i, Math.min(want, room))
    const into = Math.max(0, Math.min(got, 100 - c.energy))
    c.energy += into
    c.reserve += got - into
  }
  // Il male di un pasto: il veleno entra nell'intestino e agisce nei secondi dopo, ma chi ha un cervello collega subito il male alla preda.
  private suffer(c: Animal, prey: { toxin?: number; color: number }, amount: number, wound = 0) {
    if (this.laws < 2) return
    const dose = ((E.toxinDamage * amount) / E.biteEnergy) * (prey.toxin ?? 0) * (1 - (c.toxin ?? 0))
    const s = c[state]
    if (dose > 0) {
      s.condition.gut += dose
      this.poisonings++
    }
    s.experience.taste(prey.color, dose + wound, s.counts.brain ?? 0)
  }
  // Più ha fame, più è disposta a mangiare ciò che l'ha fatta star male.
  private disgusted(c: Animal, color: number) {
    if (c[state].experience.aversion(color) <= 1 - c.energy / 100) return false
    this.refusals++
    return true
  }
  private flesh(c: Animal) {
    return this.laws < 2 ? {} : { color: c.color, ...(c.toxin && { toxin: c.toxin }) }
  }
  // Un uovo è una preda immobile: lo si mangia solo con l'impulso ad attaccare (hunt); le carcasse sempre.
  private scavenge(c: Animal, hunt: boolean) {
    for (const bucket of hunt ? this.eggGrid.nearby[sector(c)] : [])
      for (const egg of bucket) {
        if (egg.species === c.species || d2(c, egg) > E.meatRange ** 2) continue
        if (this.disgusted(c, egg.color)) continue
        // L'uovo vale ciò che il genitore ha investito: energia e cellule del nascituro.
        const young = this.young.get(egg.id)!
        const energy = young.energy + E.cellEnergy * young.genome.length
        const amount = Math.min(energy, E.meatMeal)
        this.eggGrid.remove(egg)
        this.eggs.splice(this.eggs.indexOf(egg), 1)
        this.young.delete(egg.id)
        this.eggsEaten++
        if (energy > amount) {
          const r = {
            x: egg.x,
            y: egg.y,
            energy: energy - amount,
            initial: energy - amount,
            born: this.tick,
            ...this.flesh(young),
          }
          this.remains.push(r)
          this.remainsGrid.add(r)
        }
        this.absorb(c, amount, digests(c[state], false), false, causes.biting)
        this.suffer(c, young, amount)
        c[state].digestUntil = this.tick + E.digestionSeconds * HZ
        return
      }
    for (const bucket of this.remainsGrid.nearby[sector(c)])
      for (const r of bucket) {
        if (!r.energy || d2(c, r) > E.meatRange ** 2) continue
        if (r.color !== undefined && this.disgusted(c, r.color)) continue
        const amount = Math.min(r.energy, E.meatMeal)
        // Riduci anche la massa di riferimento per evitare che ricompaia al tick successivo.
        r.initial *= 1 - amount / r.energy
        r.energy -= amount
        this.absorb(c, amount, digests(c[state], false))
        if (r.color !== undefined) this.suffer(c, { toxin: r.toxin, color: r.color }, amount)
        c[state].digestUntil = this.tick + E.digestionSeconds * HZ
        return
      }
  }
  /** Ferisce `c` sulla cellula più vicina a chi la colpisce. Restituisce il danno immediato; il resto dipende da
   * quanto sanguinerà. Nei mondi nati prima delle leggi 2 il danno è tutto immediato. */
  private wound(c: Animal, damage: number, from: Point) {
    if (this.laws < 2) return damage
    const x = delta(from.x - c.x, W),
      y = delta(from.y - c.y, H)
    // Direzione del colpo nel riferimento del corpo.
    const u = x * Math.cos(c.angle) + y * Math.sin(c.angle),
      v = y * Math.cos(c.angle) - x * Math.sin(c.angle)
    const scale = BODY_SCALE * c.growth
    let hit = 0,
      nearest = Infinity
    c.cells.forEach((cell, i) => {
      const p = place(cell)
      const d = (p.u * scale - u) ** 2 + (p.v * scale - v) ** 2
      if (d < nearest) {
        nearest = d
        hit = i
      }
    })
    injure(c[state].condition, hit, damage)
    c.wounds = visibleWounds(c[state].condition)
    return damage * E.biteShock
  }
  // I corpi grandi si toccano con i nuclei ancora lontani: la distanza fra i nuclei da sola non basta.
  private touches(c: Animal, other: Animal) {
    const x = delta(c.x - other.x, W),
      y = delta(c.y - other.y, H)
    const reach = BODY_SCALE * (c[state].motion.reach * c.growth + other[state].motion.reach * other.growth)
    return x * x + y * y < reach * reach && touching(c, other, x, y)
  }
  private bite(c: Animal) {
    const s = c[state]
    const near = this.animalGrid.nearby[sector(c)]
    // I 9 settori arrivano almeno a 150 unità; due corpi molto lunghi si toccano anche fino a 197.
    const long = BODY_SCALE * s.motion.reach * c.growth > 50
    for (const bucket of long ? [...near, ...this.animalGrid.beyond(c)] : near)
      for (const prey of bucket) {
        if (prey.species === c.species || prey.health <= 0) continue
        if (c.power <= prey.power || prey.energy <= E.biteCost) continue
        if (d2(c, prey) > E.biteReach ** 2 && !this.touches(c, prey)) continue
        if (this.disgusted(c, prey.color)) continue
        const damage =
          ((E.biteDamage * c.vigor * c.fitness * (1 + E.frailty * (1 - prey.vigor))) /
            (1 + E.armorShield * (prey[state].counts.armor ?? 0))) *
          (prey.spines ? 1 - E.spineShield : 1)
        const shock = this.wound(prey, damage, c)
        prey.health = Math.max(0, prey.health - shock)
        prey.pain = Math.min(100, prey.pain + damage)
        prey[state].experience.remember('attacker', c, c.id)
        prey[state].experience.remember('danger', prey)
        prey[state].brain.reward(C.painReward, causes.moving)
        if (this.canEscape(prey, c)) {
          prey[state].fleeUntil = this.tick + E.fearSeconds * HZ
          // Direzione opposta a chi morde: la preda vi sterza coi propri motori (advance).
          prey[state].flee = Math.atan2(delta(prey.y - c.y, H), delta(prey.x - c.x, W))
        }
        const meal = Math.min(prey.energy, (damage * E.biteEnergy) / E.biteDamage)
        prey.energy -= meal
        c.energy -= E.biteCost
        this.ledger.wasted.bite += E.biteCost
        this.absorb(c, meal, digests(s, false), false, causes.biting)
        this.bites++
        s.biteAt = this.tick + E.biteInterval * HZ
        c.biting = true
        let wound = 0
        if (prey.spines) {
          // La corazza di chi morde attenua anche le punture.
          wound = E.spineWound / (1 + E.armorShield * (s.counts.armor ?? 0))
          c.health = Math.max(0, c.health - this.wound(c, wound, prey))
          c.pain = Math.min(100, c.pain + wound)
          s.brain.reward(C.painReward, causes.biting)
          this.pricks++
        }
        this.suffer(c, prey, meal, wound)
        return
      }
  }
  private communicate(c: Animal) {
    const s = c[state],
      strength = s.brain.outputs[5]
    let heard = 0
    for (const bucket of this.signalGrid.nearby[sector(c)])
      for (const wave of bucket) {
        if (wave.id === c.id) continue
        const factor = 1 - Math.sqrt(d2(c, wave)) / E.signalRange
        if (factor > 0) heard += factor * wave.strength
      }
    if (this.tick >= s.signalAt && Math.abs(strength) > E.signalThreshold && c.energy > E.signalCost) {
      const wave = { id: c.id, x: c.x, y: c.y, color: c.color, strength, born: this.tick }
      this.signals.push(wave)
      this.signalGrid.add(wave)
      s.signalAt = this.tick + E.signalPeriod * HZ
      c.energy -= E.signalCost
      this.ledger.wasted.signal += E.signalCost
    }
    return Math.tanh(heard)
  }
  private pair(c: Animal) {
    if (
      !c[state].counts.repro ||
      c.energy < E.mateReserve ||
      this.creatures.length + this.eggs.length + 2 > E.safetyLimit
    )
      return false
    for (const bucket of this.animalGrid.nearby[sector(c)])
      for (const other of bucket) {
        if (
          c === other ||
          !other[state].counts.repro ||
          other.age < other[state].matureAt ||
          other.energy < E.mateReserve ||
          other.health <= 0 ||
          other[state].sleeping
        )
          continue
        if (d2(c, other) > E.matingRange ** 2) continue
        // Nella propria specie basta essere compatibili. Tra specie diverse
        // solo se i corpi sono molto simili, e anche allora raramente.
        const gap = distance(c.genome, other.genome)
        const cross = other.species !== c.species
        if (cross ? gap > E.hybridDistance : gap > E.compatibility) continue
        // L'esito è fisso per ogni coppia e per ogni ibrido: ritirandolo a ogni pensiero, due specie affini rimaste
        // vicine finirebbero sempre per incrociarsi e ogni ibrido sarebbe fertile.
        if (cross && fate(c.id, other.id) >= E.hybridChance) continue
        if ([c, other].some((p) => p[state].hybrid && fate(p.id, 0) >= E.hybridFertility)) continue
        if (cross) this.hybrids += 2
        for (const p of [c, other]) {
          p.energy -= E.mateCost
          p[state].matureAt = p.age + E.mateRecovery * p.longevity ** E.longevityMaturity
        }
        this.spawn(this.scatter(c, E.divisionRadius), E.mateCost - E.eggOverhead, c, other)
        this.spawn(this.scatter(other, E.divisionRadius), E.mateCost - E.eggOverhead, other, c)
        this.ledger.wasted.mating += 2 * E.eggOverhead
        return true
      }
    return false
  }
  /**
   * Velocità che una creatura può davvero raggiungere ora, nel mezzo in cui si trova, con la spinta
   * data (`command`, come in locomote: oltre 1 nella fuga) e il vigore dell'età.
   */
  private reach(c: Animal, command: number) {
    const s = c[state]
    s.hull ??= hull(c.genome.slice(0, c.cells.length), c.aquatic)
    return terminal(s.hull, s.biome ?? this.map.at(c.x, c.y), command * c.vigor * c.fitness)
  }
  // Fuggire ha senso se a tutta forza si corre abbastanza rispetto all'inseguitore, ciascuno nel proprio mezzo:
  // un nuotatore che a terra si trascina non scappa, in acqua sì.
  private canEscape(c: Animal, other: Animal) {
    if (c.energy <= E.minEscapeEnergy) return false
    const own = this.reach(c, E.flightSpeed)
    return own > 0 && own >= this.reach(other, 1) * E.escapeMargin
  }
  private assess(c: Animal) {
    const { mouth = 0, armor = 0 } = c[state].counts
    c.armed = mouth > 0
    c.power = strength(c.cells.length, mouth, armor, c.health, c.energy)
  }
  /** Energia al secondo che tengono in vita e fanno lavorare gli organi. `command` è la spinta chiesta ai motori.
   * Segnali e accoppiamenti si pagano già quando avvengono: qui quelle cellule contano solo a riposo. */
  private running(c: Animal, command: number) {
    const s = c[state]
    if (this.laws < 3) return s.cost
    const { gut = 0, meat = 0, eye = 0, brain = 0, motor = 0, mouth = 0, signal = 0, repro = 0 } = s.counts
    const cost = E.cellCost
    let idle = signal * cost.signal + repro * cost.repro + motor * cost.motor * (1 - Math.min(1, command))
    if (this.tick >= s.digestUntil) idle += gut * cost.gut + meat * cost.meat
    if (s.sleeping) idle += eye * cost.eye + brain * cost.brain
    if (!c.biting) idle += mouth * cost.mouth
    return s.cost - (1 - E.restingShare) * idle
  }
  /**
   * Pelle: senza bisogno di occhi, ogni fianco del muso sente quanto gli nuoce il mezzo che tocca, appena davanti
   * al corpo (skinReach, a ±skinAngle dalla rotta): l'asciutto per chi ha branchie, l'acqua profonda per chi ha
   * polmoni, nella stessa misura in cui poi seccano o annegano (hostility). Ingressi 40 (fianco verso +v) e 41.
   * È solo un'informazione: cosa farne lo decidono il cervello e la selezione.
   */
  private feel(c: Animal, input: Float32Array) {
    const free = this.laws >= 2,
      above = free ? c[state].under === false : c.aquatic < 0.5
    for (let k = 0; k < 2; k++) {
      const a = c.angle + (k ? -E.skinAngle : E.skinAngle)
      const x = c.x + Math.cos(a) * E.skinReach,
        y = c.y + Math.sin(a) * E.skinReach
      const ground = this.map.at(x, y)
      const biome = ground === 1 && above && this.weather.at(x, y).ice ? 2 : ground
      input[40 + k] = hostility(biome, c.aquatic, free)
    }
  }
  private think(c: Animal) {
    const s = c[state],
      brain = s.brain
    const input = brain.senses
    const mind = s.experience,
      personality = mind.personality
    const threat = s.sight
      ? (look(
          c,
          c.angle,
          s.sight,
          this.map,
          // Ciascuno sente ciò che sa digerire: chi ha stomaco e carne, tutto.
          !s.guts
            ? [this.remainsGrid, this.eggGrid]
            : s.counts.meat
              ? [this.foodGrid, this.remainsGrid, this.eggGrid]
              : this.foodGrid,
          this.animalGrid,
          input,
          (id) => mind.recognizes(id),
          s.eyes,
          mind.tastes?.length ? (color) => mind.aversion(color) : undefined,
        ) as Animal | undefined)
      : undefined
    mind.recall(c, c.angle, input)
    const canFlee = !!threat && this.canEscape(c, threat)

    input[15] = c.energy / 100
    input[16] = 1 - c.hydration / 100
    input[17] = ((1 - c.age / s.life) * c.health) / 100
    input[18] = brain.speed
    input[19] = this.tick < s.fleeUntil ? 1 : 0
    input[20] = c.pain / 100
    input[21] = s.counts.signal ? this.communicate(c) : 0
    this.feel(c, input)
    brain.decide(canFlee)
    // La personalità modula le uscite. Lo sterzo perde precisione con la stanchezza.
    const social = (input[8] + input[9] - input[5] - input[6]) * C.socialSteer * personality.sociability
    const noise =
      Math.sin(c.id + this.tick / E.thinkEvery) *
      (C.exploration * personality.curiosity + C.tiredNoise * (c.fatigue / 100) ** 2)
    brain.turn = Math.max(-1, Math.min(1, brain.turn + social + noise))
    s.escaping =
      canFlee &&
      Math.max(input[28], input[29], input[30], input[31], input[32]) + input[39] * C.attackerFear >
        E.dangerThreshold + personality.boldness * C.approachRisk
    if (s.escaping) brain.speed = Math.min(1, brain.speed + C.caution * (1 - personality.boldness))

    // Nausea: più veleno c'è nel sangue, più a lungo lo stomaco rifiuta altro cibo dopo un pasto.
    const nausea = E.toxinNausea * (c.toxicity ?? 0) * E.digestionSeconds * HZ
    const appetite = this.tick >= s.digestUntil + nausea
    if (s.counts.meat && appetite && brain.eat && this.tick >= s.digestUntil) {
      // Se attaccare lo decide il cervello (l'uscita «morso», con l'istinto della fame dei fondatori), non una
      // soglia di energia: restano solo i limiti fisici, la forza (bite) e l'energia per pagare il morso. Uno
      // stomaco pieno non trattiene il boccone: l'eccesso va perso (absorb).
      const hunt = brain.outputs[4] > (1 - personality.aggression) * C.aggressionThreshold
      this.scavenge(c, hunt)
      if (
        s.counts.mouth &&
        hunt &&
        c.energy > E.biteCost &&
        this.tick >= s.biteAt &&
        this.tick >= s.digestUntil
      )
        this.bite(c)
    }
    if (s.guts && appetite && brain.eat && this.tick >= s.digestUntil) this.eat(c)
    // Un partner disponibile consente una covata prima della divisione autonoma.
    if (c.age >= s.matureAt && this.pair(c)) return
    if (
      brain.divide &&
      c.energy >= E.divisionReserve &&
      c.age >= s.matureAt &&
      this.creatures.length + this.eggs.length < E.safetyLimit
    ) {
      c.energy = (c.energy - E.birthCost) / 2
      s.matureAt = c.age + E.recovery * c.longevity ** E.longevityMaturity
      this.spawn(this.scatter(c, E.divisionRadius), c.energy, c)
      // Il costo della divisione paga le cellule del figlio (contate a parte); il resto si disperde.
      this.ledger.wasted.birth += E.birthCost - E.cellEnergy * this.creatures.at(-1)!.genome.length
      this.births++
    }
  }

  /**
   * Contatti fra membrane, controllati a ogni passo per ogni coppia una sola volta (dal più giovane id al più
   * vecchio, nell'ordine delle creature: deterministico). Nessuna forza a distanza: due corpi interagiscono
   * solo se le loro membrane si compenetrano davvero. In quel caso (a) si scambiano quantità di moto lungo la
   * normale del contatto (bump): l'urto e la membrana compressa, che li separa come una molla, agiscono sulle
   * velocità, quindi contano massa, attrito del mezzo e muscoli; (b) solo una compenetrazione profonda (nascite,
   * crescita) riceve anche una correzione di posizione, divisa in proporzione inversa alla massa e limitata.
   */
  private contacts() {
    // Settore di partenza di chi viene spostato: la griglia si aggiorna dopo, per non cambiarla mentre la si
    // percorre.
    const moved = new Map<Animal, number>()
    // Nessun corpo arriva più lontano di così: chi sta oltre si scarta dalla sola distanza.
    let longest = 0
    for (const c of this.creatures) longest = Math.max(longest, c[state].motion.reach * c.growth)
    for (const c of this.creatures) {
      const a = c[state]
      const most = (BODY_SCALE * (a.motion.reach * c.growth + longest)) ** 2
      for (const bucket of this.animalGrid.nearby[sector(c)]) {
        for (const other of bucket) {
          if (other.id <= c.id) continue
          const x = delta(c.x - other.x, W),
            y = delta(c.y - other.y, H)
          if (x * x + y * y >= most) continue
          const b = other[state]
          // Il raggio di ricerca comprende anche cellule lontane dal nucleo.
          const reach = BODY_SCALE * (a.motion.reach * c.growth + b.motion.reach * other.growth)
          if (x * x + y * y >= reach * reach) continue
          const hit = contactImpulse(c.cells, a.motion, c.angle, c.growth, other, x, y)
          if (!hit.depth) continue
          // Anche l'altra membrana si deforma, dalla sua parte.
          const back = contactImpulse(other.cells, b.motion, other.angle, other.growth, c, -x, -y)
          a.impactX += hit.x * E.contactImpact
          a.impactY += hit.y * E.contactImpact
          b.impactX += back.x * E.contactImpact
          b.impactY += back.y * E.contactImpact
          // Normale del contatto, dall'altro verso c: la direzione media delle cellule che si toccano; se si
          // annulla, la congiungente dei centri; se coincidono, una direzione fissa.
          let nx = hit.x - back.x,
            ny = hit.y - back.y
          if (!nx && !ny) {
            nx = x
            ny = y
          }
          if (!nx && !ny) nx = -1
          const length = Math.hypot(nx, ny)
          nx /= length
          ny /= length
          const depth = BODY_SCALE * hit.depth
          const bias = Math.min(E.contactMaxSpeed, Math.max(0, depth - E.contactSlop) * E.contactStiffness)
          this.bump(c, other, nx, ny, bias)
          const correction = Math.min(
            E.contactMaxCorrection,
            Math.max(0, depth - E.contactDeep) * E.contactShare,
          )
          if (correction <= 0) continue
          const ia = 1 / a.hull!.mass,
            ib = 1 / b.hull!.mass
          const share = ia / (ia + ib)
          if (!moved.has(c)) moved.set(c, sector(c))
          if (!moved.has(other)) moved.set(other, sector(other))
          c.x = wrap(c.x + nx * correction * share, W)
          c.y = wrap(c.y + ny * correction * share, H)
          other.x = wrap(other.x - nx * correction * (1 - share), W)
          other.y = wrap(other.y - ny * correction * (1 - share), H)
        }
      }
    }
    for (const [c, before] of moved)
      if (before !== sector(c)) {
        this.animalGrid.remove(c, before)
        this.animalGrid.add(c)
      }
  }

  /**
   * Scambio di quantità di moto fra due corpi le cui membrane si toccano; (nx, ny) punta da `other` verso
   * `c`. Le masse vengono dal corpo (locomotion.ts hull). Ogni coppia a contatto passa di qui una sola volta
   * per passo (contacts); se i corpi già si allontanano lungo la normale non si scambia niente.
   */
  private bump(c: Animal, other: Animal, nx: number, ny: number, bias = 0) {
    const a = c[state],
      b = other[state]
    a.hull ??= hull(c.genome.slice(0, c.cells.length), c.aquatic)
    b.hull ??= hull(other.genome.slice(0, other.cells.length), other.aquatic)
    collide(a, a.hull.mass, b, b.hull.mass, nx, ny, bias)
  }

  /** Veleno e ferite per un passo: danno, dolore, acqua persa e forza che resta. Restituisce l'energia spesa. */
  private ail(c: Animal) {
    const k = c[state].condition
    let spent = 0
    if (k.gut || k.blood) {
      const { damage, energy } = metabolize(k, c.cells.length, c.toxin ?? 0)
      c.health = Math.max(0, c.health - damage)
      c.pain = Math.min(100, c.pain + damage)
      spent = energy
      c.toxicity = Math.round(toxicity(k, c.cells.length) * 20) / 20 || undefined
    } else c.toxicity = undefined
    if (k.wounds.length) {
      const lost = bleed(k, c.hydration)
      c.health = Math.max(0, c.health - lost)
      c.hydration -= lost * E.bleedThirst
    }
    // Ciò che si vede si aggiorna qualche volta al secondo, e subito quando una ferita compare o si chiude.
    if (k.wounds.length !== (c.wounds?.length ?? 0) || (c.wounds && (this.tick + c.id) % E.thinkEvery === 0))
      c.wounds = visibleWounds(k)
    c.fitness = fitness(k, c.cells, c.energy, c.hydration)
    return spent
  }
  /** Guarigione per un passo: ricostruisce salute e chiude le ferite. Restituisce l'energia spesa. */
  private recover(c: Animal) {
    if (this.laws < 2) {
      c.health = Math.min(100, c.health + E.healRate / HZ)
      return 0
    }
    if (c.health >= 100 && !c[state].condition.wounds.length) return 0
    const k = c[state].condition
    const amount = healing(k, c.cells.length, c.energy, c.hydration)
    c.health = Math.min(100, c.health + amount)
    mend(k, amount)
    return healCost(amount, c.cells.length)
  }

  private advance(c: Animal) {
    const s = c[state],
      brain = s.brain
    const zone = this.weather.at(c.x, c.y)
    const ground = this.map.at(c.x, c.y)
    // L'acqua bassa ghiacciata si attraversa come la sabbia e non si beve;
    // chi è acquatico nuota sotto il ghiaccio.
    // Dalle leggi 2 non decide un numero ma da dove si arriva: chi nuotava resta sotto, chi viene da terra sopra.
    const free = this.laws >= 2
    // Chi non è mai stato in nessuno dei due posti (appena liberata) si comporta come chi nuota.
    const above = free ? s.under === false : c.aquatic < 0.5
    const biome = ground === 1 && zone.ice && above ? 2 : ground
    s.biome = biome
    if (free) s.under = biome <= 1
    const fear = this.tick < s.fleeUntil
    const wet = biome <= 1,
      aquatic = c.aquatic
    // Le acquatiche si idratano nuotando; le altre si fermano a bere in acqua bassa.
    // Dalle leggi 2 tutte assorbono acqua, quanto permette il gene: chi ne assorbe abbastanza non deve fermarsi.
    const soak = !free && wet && aquatic >= 0.5
    if (wet && this.laws >= 3) this.osmosis(c)
    if (free && wet)
      c.hydration = Math.min(100, c.hydration + (E.drinkPerSecond * aquatic ** E.soakPower) / HZ)
    const drink = biome === 1 && !soak && c.hydration < E.drinkBelow && !fear
    if (drink && !s.drinking) {
      s.experience.remember('water', c)
      s.brain.reward(C.drinkReward, causes.moving)
    }
    s.drinking = drink
    const breathless = biome !== 0 ? 0 : choking(aquatic, free)
    if (breathless > 0) {
      // Polmoni in acqua profonda: annega a poco a poco.
      const damage = (E.drownDamage * breathless) / HZ
      c.health = Math.max(0, c.health - damage)
      c.pain = Math.min(100, c.pain + damage)
    }
    // Si assegna undefined invece di togliere il campo: `delete` rallenterebbe ogni creatura per sempre.
    c.choking = breathless > 0 ? Math.round(breathless * 10) / 10 || undefined : undefined
    const ailing = this.laws >= 2 ? this.ail(c) : 0
    c.age += 1 / HZ
    if (s.seeds) this.shedSeeds(c)
    if (s.waste && s.waste.energy >= E.dungPerCell * c.cells.length) this.defecate(c)
    if ((this.tick + c.id) % HZ === 0) this.brush(c)
    const fraction = c.age / s.life
    c.vigor = vigor(fraction)
    c.stage = stage(fraction)
    c.hydration =
      drink || soak
        ? Math.min(100, c.hydration + E.drinkPerSecond / HZ)
        : c.hydration - (E.thirstPerSecond * (wet ? 1 : 1 + E.dryRate * drying(aquatic, free))) / HZ
    if (c.growth < 1 && c.energy > E.growthReserve) {
      c.growth = Math.min(1, c.growth + 0.5 / (HZ * E.growSeconds))
      const size = Math.ceil(c.genome.length * c.growth)
      if (size !== c.cells.length) {
        growBody(c.cells, c.genome, size, c.angle, s.motion)
        Object.assign(s, traits(c.genome.slice(0, size), aquatic))
      }
    }
    c.fear = Math.max(0, ((s.fleeUntil - this.tick) * 100) / (E.fearSeconds * HZ))
    c.pain = Math.max(0, c.pain - E.painRecovery / HZ)
    const mended = c.health > 0 && !fear && (free || !breathless) ? this.recover(c) : 0
    c.biting = s.biteAt - this.tick > (E.biteInterval - E.biteDuration) * HZ
    c.fatigue = Math.max(
      0,
      Math.min(100, c.fatigue + (s.sleeping ? -E.sleepRecovery : E.fatigueRate * brain.speed) / HZ),
    )
    if (!fear && !s.sleeping && c.fatigue >= E.sleepAt) s.experience.sleep()
    s.sleeping = !fear && (s.sleeping ? c.fatigue > E.wakeAt : c.fatigue >= E.sleepAt)
    if (c.energy < E.reserveAt && c.reserve > 0) {
      const amount = Math.min(c.reserve, 100 - c.energy)
      c.reserve -= amount
      c.energy += amount
    }
    // Velocità desiderata, come frazione della velocità di regime nel mezzo: diventa una spinta in locomote().
    const command = drink || s.sleeping ? 0 : c.vigor * c.fitness * (fear ? E.flightSpeed : brain.speed)
    s.hull ??= hull(c.genome.slice(0, c.cells.length), aquatic)
    const velocity = { vx: s.vx, vy: s.vy }
    const phase = c.id * 2.39996323 + (2 * Math.PI * E.gaitHz * this.tick) / HZ
    // Velocità angolare chiesta ai motori: quella del cervello (sterzo × turnSpeed); nella fuga verso la direzione
    // opposta al pericolo; nessuna mentre dorme (gira solo per le spinte fuori asse e si ferma per attrito). Chi
    // beve resta fermo ma può girarsi sul posto.
    const spin: Spin = { omega: s.omega }
    if (fear && s.flee !== undefined) {
      const off = Math.atan2(Math.sin(s.flee - c.angle), Math.cos(s.flee - c.angle))
      spin.target = Math.max(-1, Math.min(1, off * E.fleeSteer)) * E.turnSpeed * E.flightSpeed
    } else if (!fear && !s.sleeping) spin.target = brain.turn * E.turnSpeed
    // La deformazione del corpo (soft.ts) disperde parte della forza dei muscoli: costa, non fa risparmiare.
    const moved = locomote(s.hull, velocity, c.angle, command, biome, phase, 1 / HZ, spin, s.motion.drag)
    s.vx = velocity.vx
    s.vy = velocity.vy
    s.omega = spin.omega
    // Il freddo costa energia (meno a chi ha riserve di grasso e un corpo grande);
    // il caldo fa venire sete.
    const chill = Math.max(0, E.coldBelow - zone.temperature)
    const insulation = 1 + 0.5 * (s.counts.reserve ?? 0) + 0.05 * c.cells.length
    const heat = Math.max(0, zone.temperature - E.heatAbove)
    c.hydration -= (E.heatThirst * heat) / HZ
    const burned =
      ailing +
      mended +
      ((E.coldCost * chill) / insulation +
        this.running(c, command) +
        s.upkeep +
        (E.movementCost * moved.work * HZ) / E.workUnit) /
        HZ
    c.energy -= burned
    this.ledger.metabolized += burned
    if (c.health <= 0 || c.energy <= 0 || c.hydration <= 0 || c.age >= s.life) return false
    this.assess(c)
    // Sfalsare il pensiero riduce il carico per tick senza alterare la fisica.
    if (!s.sleeping && (this.tick + c.id) % E.thinkEvery === 0) this.think(c)
    c.mood = fear
      ? 'Spaventata'
      : drink
        ? 'Beve'
        : s.sleeping
          ? 'Dorme'
          : s.escaping
            ? 'In fuga'
            : c.biting
              ? 'Morde'
              : this.tick < s.digestUntil
                ? 'Si nutre'
                : c.hydration < E.thirstyAt
                  ? 'Assetata'
                  : c.energy < E.hungryAt
                    ? 'Affamata'
                    : s.counts.meat && brain.eat
                      ? 'In caccia'
                      : s.counts.repro && c.age >= s.matureAt && c.energy >= E.mateReserve
                        ? 'In cerca di partner'
                        : Math.hypot(velocity.vx, velocity.vy) < 1
                          ? 'Riposa'
                          : 'Calma'
    const before = sector(c)
    // Spostamento dovuto alla velocità. Il corpo ruota attorno al baricentro, non al nucleo: girando, il nucleo
    // (la posizione della creatura) descrive un piccolo arco attorno a esso.
    const { cu, cv } = s.hull
    const turned = c.angle + moved.turn
    const dx =
        velocity.vx / HZ +
        (cv * Math.sin(turned) - cu * Math.cos(turned)) -
        (cv * Math.sin(c.angle) - cu * Math.cos(c.angle)),
      dy =
        velocity.vy / HZ +
        (-cu * Math.sin(turned) - cv * Math.cos(turned)) -
        (-cu * Math.sin(c.angle) - cv * Math.cos(c.angle))
    c.angle = turned
    const step = moved.forward
    // L'urto del passo precedente deforma il corpo; poi si azzera e contacts() lo riaccumula.
    deform(c.cells, c.genome, s.motion, c.angle, step, this.tick, s.impactX, s.impactY)
    s.impactX = s.impactY = 0
    // Il corpo si sposta solo per la propria velocità; i contatti agiscono dopo, in contacts().
    c.x = wrap(c.x + dx, W)
    c.y = wrap(c.y + dy, H)
    if (before !== sector(c)) {
      this.animalGrid.remove(c, before)
      this.animalGrid.add(c)
    }
    return true
  }

  step() {
    this.tick++
    if (this.tick % HZ === 0) this.census()
    if (this.destination && this.climate) {
      const x = delta(this.destination.x - this.climate.x, W),
        y = delta(this.destination.y - this.climate.y, H)
      const scale = Math.min(1, E.climateSpeed / (HZ * Math.hypot(x, y)))
      this.climate.x = wrap(this.climate.x + x * scale, W)
      this.climate.y = wrap(this.climate.y + y * scale, H)
    }
    while (this.signals.length && this.tick - this.signals[0].born >= E.signalLife * HZ)
      this.signalGrid.remove(this.signals.shift()!)
    while (this.eggs.length && this.eggs[0].hatch <= this.tick) {
      const egg = this.eggs.shift()!
      this.eggGrid.remove(egg)
      this.enter(this.young.get(egg.id)!)
      this.young.delete(egg.id)
      this.births++
      this.hatches++
    }
    for (let i = this.remains.length - 1; i >= 0; i--) {
      const r = this.remains[i]
      const fraction = 1 - (this.tick - r.born) / (E.decaySeconds * HZ)
      const before = r.energy
      r.energy = r.initial * Math.max(0, fraction)
      // Dalle leggi 3 parte di ciò che la carcassa perde si scioglie nell'acqua; il resto è calore.
      const lost = Math.max(0, before - r.energy)
      const solute = this.laws >= 3 ? this.nutrients.add(r.x, r.y, lost * E.decayDissolve) : 0
      this.nutrients.flows.dissolved += solute
      this.ledger.rotted += lost - solute
      if (fraction <= 0 || r.energy <= 0) {
        // La carcassa decomposta concima il terreno in proporzione alla sua massa.
        this.soil.change(r.x, r.y, E.manure * r.initial)
        this.remainsGrid.remove(r)
        this.remains.splice(i, 1)
      }
    }
    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i]
      if (!this.advance(c)) {
        this.shedSeeds(c, true)
        this.defecate(c)
        // La carcassa vale esattamente ciò che restava: l'ultimo passo di metabolismo può aver portato l'energia
        // sotto zero, e quel debito si paga con le riserve e le cellule invece di nascere dal nulla.
        const energy = c.energy + c.reserve + E.cellEnergy * c.genome.length
        const r = { x: c.x, y: c.y, energy, initial: energy, born: this.tick, ...this.flesh(c) }
        this.remains.push(r)
        this.remainsGrid.add(r)
        this.animalGrid.remove(c)
        const last = this.creatures.pop()!
        if (last !== c) this.creatures[i] = last
        this.deaths++
        this.lifetimes += c.age
      }
    }
    this.contacts()
    if (this.tick % HZ === 0) {
      this.soil.recover(E.soilRecovery)
      if (this.laws >= 3) this.dissolved()
      this.weather.update(
        this.tick,
        this.random,
        (i) => this.zoneFertility(i),
        this.laws >= 2 ? epoch(this.map.seed, this.tick) : undefined,
      )
      if (this.laws >= 3) this.decompose()
      if (this.laws >= 2) this.survey()
    }
    this.growth += (E.algaePerSecond * (E.minGrowth + light(this.tick) * E.sunBonus)) / HZ
    if (this.growth < 1) return
    const limit = this.capacity()
    while (this.growth >= 1) {
      this.growth--
      if (this.food.length < limit) this.grow()
    }
  }

  // Le cellule sono già pagate alla nascita. La decomposizione libera
  // gradualmente spazio per la ricrescita senza creare nuova energia.
  get worldSeed() {
    return this.map.seed
  }
  /** Energia di una creatura (o di un uovo) come la conta storedEnergy(). */
  private held(c: Animal, egg = false) {
    const cells = E.cellEnergy * c.genome.length
    return egg ? c.energy + cells : c.energy + c.reserve + (c[state].waste?.energy ?? 0) + cells
  }
  /** Tutta l'energia del mondo: corpi, uova, carcasse, escrementi, disciolto e alghe. */
  totalEnergy() {
    return this.storedEnergy() + this.food.length * E.algaeEnergy
  }
  /** Entrate e uscite cumulative del registro (vedi `ledger`). */
  sources() {
    return this.ledger.grown + this.nutrients.flows.exuded + this.ledger.added
  }
  sinks() {
    const l = this.ledger
    const wasted = Object.values(l.wasted).reduce((a, b) => a + b, 0)
    return l.metabolized + l.rotted + this.nutrients.flows.leached + l.removed + wasted
  }
  storedEnergy() {
    return (
      this.creatures.reduce(
        (sum, c) =>
          sum + c.energy + c.reserve + (c[state].waste?.energy ?? 0) + E.cellEnergy * c.genome.length,
        0,
      ) +
      this.eggs.reduce((sum, egg) => {
        const c = this.young.get(egg.id)!
        return sum + c.energy + E.cellEnergy * c.genome.length
      }, 0) +
      this.remains.reduce((sum, r) => sum + r.energy, 0) +
      this.nutrients.total() +
      this.droppings.reduce((sum, d) => sum + d.energy, 0)
    )
  }
  /** Un secondo di vita del campo disciolto: essudati delle alghe in acqua (la fonte esterna, come la luce per
   * le alghe stesse), degradazione batterica e diffusione. Gli essudati non superano mai energyBudget. */
  private dissolved() {
    const each = E.nutrientExudation * (E.minGrowth + light(this.tick) * E.sunBonus)
    let room = E.energyBudget - this.storedEnergy() - this.food.length * E.algaeEnergy
    for (const f of this.food) {
      if (room < each) break
      const added = this.nutrients.add(f.x, f.y, each)
      this.nutrients.flows.exuded += added
      room -= added
    }
    this.nutrients.decay(E.nutrientLoss)
    this.nutrients.diffuse(E.nutrientDiffusion)
  }
  /** Aggancio per escrementi e altri scarti: scioglie `amount` di energia nell'acqua in (x, y) e restituisce quanto
   * si è disciolto, 0 sulla terra asciutta o nei mondi nati prima delle leggi 3. Chi chiama ha già tolto quell'energia
   * da dove stava e decide lui del resto (per esempio lasciarlo sul terreno). */
  dissolve(x: number, y: number, amount: number) {
    if (this.laws < 3) return 0
    const added = this.nutrients.add(x, y, amount)
    this.nutrients.flows.excreted += added
    this.ledger.added += added
    return added
  }
  private capacity(extra = 0) {
    const reserves = this.storedEnergy() + extra
    return Math.min(E.maxAlgae, Math.floor((E.energyBudget - reserves) / E.algaeEnergy))
  }

  climateAt(x: number, y: number) {
    this.climate ??= { x, y }
    this.destination = { x, y }
    return true
  }
  activity(id: number) {
    const c = this.creatures.find((c) => c.id === id)
    if (!c) return
    const { senses, memory, outputs } = c[state].brain
    const { personality, memories } = c[state].experience
    const tastes = c[state].experience.tastes ?? []
    return { senses, memory, outputs, personality, memories, tastes, learned: c[state].brain.learned }
  }
  // Salva lo stato privato esplicitamente. Le griglie vanno ricostruite
  // nello stesso ordine per preservare la scelta del primo vicino.
  exportState() {
    const pack = (c: Animal) => ({ animal: c, internal: c[state] })
    const {
      tick,
      births,
      deaths,
      hatches,
      hybrids,
      eggsEaten,
      lifetimes,
      captures,
      releases,
      bites,
      pricks,
      poisonings,
      refusals,
      shed,
      sprouted,
      peakPopulation,
      peakGeneration,
      speciations,
      food,
      remains,
      eggs,
      signals,
      climate,
    } = this
    return {
      tick,
      births,
      deaths,
      hatches,
      hybrids,
      eggsEaten,
      lifetimes,
      captures,
      releases,
      bites,
      pricks,
      poisonings,
      refusals,
      shed,
      sprouted,
      peakPopulation,
      peakGeneration,
      speciations,
      food,
      remains,
      eggs,
      signals,
      climate,
      creatures: this.creatures.map(pack),
      young: [...this.young.values()].map(pack),
      families: this.families,
      nextId: this.nextId,
      primordial: this.primordial,
      laws: this.laws,
      vacancy: this.vacancy,
      growth: this.growth,
      destination: this.destination,
      droppings: this.droppings,
      foodOrder: this.foodGrid.ordered(),
      animalOrder: this.animalGrid.ordered().map((c) => c.id),
      remainsOrder: this.remainsGrid.ordered(),
      eggOrder: this.eggGrid.ordered().map((e) => e.id),
      signalOrder: this.signalGrid.ordered(),
      randomState: this.random.getState(),
      soil: this.soil.fertility,
      ...(this.laws >= 3 && {
        nutrients: { amount: this.nutrients.amount, flows: this.nutrients.flows } as {
          amount: Float64Array
          flows: NutrientFlows
        },
      }),
      weather: { zones: this.weather.zones, storms: this.weather.storms },
      dropped: this.dropped,
      // Ritmo della biologia con cui è stato creato il mondo (terrario o mondo aperto).
      pace,
    }
  }
  private static restoreBody(c: Creature, s: State) {
    // Salvataggi e ospiti del terrario di prima degli stati graduali: il veleno in corso torna nell'intestino.
    const old = s as State & { poison?: number }
    s.condition ??= { ...healthy(), gut: old.poison ?? 0 }
    delete old.poison
    delete (c as { sick?: boolean }).sick
    c.fitness ??= 1
    if (s.motion) return
    c.genome = [...cartesian(c.genome)]
    s.lineage.cells = [...cartesian(s.lineage.cells)]
    const size = c.cells.length
    c.cells = []
    s.motion = growBody(c.cells, c.genome, size, c.angle)
  }
  // Porta al formato attuale una creatura salvata, sia con il mondo sia come ospite del terrario.
  private static upgrade(animal: Creature, internal: State, seed: number) {
    Simulation.restoreBody(animal, internal)
    Brain.restore(internal.brain)
    if (!internal.experience) {
      internal.experience = new Experience(seed ^ Math.imul(animal.id, 0x9e3779b1))
      internal.drinking = internal.escaping = false
      Object.assign(internal, traits(animal.cells, animal.aquatic ?? 0.12))
    } else Object.setPrototypeOf(internal.experience, Experience.prototype)
    animal.longevity ??= 1
    animal.aquatic ??= 0.12
    animal.hybrid ??= !!internal.hybrid
    animal.vigor ??= 1
    animal.stage ??= 'Adulta'
    animal.maxAge ??= internal.life
    internal.upkeep ??= 0
    // Mondi salvati prima della locomozione per forze: la creatura riparte da ferma.
    internal.vx ??= 0
    internal.vy ??= 0
    // Mondi salvati prima della rotazione per momenti: riparte senza girare, e la forma si ricalcola.
    internal.omega ??= 0
    if (internal.hull && internal.hull.inertia === undefined) delete internal.hull
    delete (internal as { spin?: number }).spin
    // Mondi salvati con la vecchia repulsione a distanza: lo spostamento salvato non serve più.
    const pushed = internal as { pushX?: number; pushY?: number }
    delete pushed.pushX
    delete pushed.pushY
    internal.impactX ??= 0
    internal.impactY ??= 0
    // Mondi salvati prima della fisica del corpo: occhi orientati e rotazione si ricavano dal corpo.
    if (!internal.eyes) internal.eyes = anatomy(animal.cells).eyes
    // I mondi salvati prima portavano un solo seme, segnato anche sulla creatura.
    const old = internal as { seedAt?: number }
    if (old.seedAt) internal.seeds = [old.seedAt]
    delete old.seedAt
    delete (animal as { carryingSeed?: boolean }).carryingSeed
  }
  static restore(map: Terrain, data: SavedWorld) {
    if (data.pace && data.pace !== pace) applyPace(data.pace)
    const sim = new Simulation(map, 'empty')
    const {
      creatures,
      young,
      foodOrder,
      animalOrder,
      remainsOrder,
      signalOrder,
      eggOrder,
      randomState,
      pace: _,
      soil,
      weather,
      nutrients,
      ...rest
    } = data
    Object.assign(sim, rest)
    for (const family of sim.families) family.cells = [...cartesian(family.cells)]
    sim.random.setState(randomState)
    if (soil) sim.soil.fertility.set(soil)
    if (weather) {
      sim.weather.zones = weather.zones
      sim.weather.storms = weather.storms
    }
    sim.dropped ??= []
    sim.pricks ??= 0
    sim.poisonings ??= 0
    sim.refusals ??= 0
    sim.shed ??= 0
    sim.droppings ??= []
    sim.sprouted ??= 0
    // I mondi salvati prima dell’inizio primordiale tengono le loro regole di mutazione.
    sim.primordial ??= false
    sim.laws = data.laws ?? 1
    // Un mondo delle leggi 3 salvato senza il campo riparte dal campo iniziale.
    if (nutrients) {
      sim.nutrients.amount.set(nutrients.amount)
      sim.nutrients.flows = { ...sim.nutrients.flows, ...nutrients.flows }
    } else if (sim.laws >= 3) sim.nutrients.fill(E.nutrientInitial)
    sim.vacancy ??= []
    const unpack = ({ animal, internal }: SavedWorld['creatures'][number]) => {
      Simulation.upgrade(animal, internal, map.seed)
      return uniform(animal, internal)
    }
    sim.creatures = creatures.map(unpack)
    // La forza è salvata con la creatura: ricalcolarla ora la cambierebbe rispetto al
    // mondo originale. Solo i salvataggi molto vecchi, che non l'hanno, la ricalcolano.
    for (const c of sim.creatures) if (c.power === undefined) sim.assess(c)
    for (const c of young.map(unpack)) sim.young.set(c.id, c)
    const byId = new Map(sim.creatures.map((c) => [c.id, c]))
    for (const id of animalOrder) sim.animalGrid.add(byId.get(id)!)
    for (const item of foodOrder) sim.foodGrid.add(item)
    for (const item of remainsOrder) sim.remainsGrid.add(item)
    // Salvataggi precedenti: nessun ordine delle uova, si usa quello di schiusa.
    const eggs = new Map(sim.eggs.map((e) => [e.id, e]))
    for (const id of eggOrder ?? sim.eggs.map((e) => e.id)) sim.eggGrid.add(eggs.get(id)!)
    sim.eggsEaten ??= 0
    sim.lifetimes ??= 0
    sim.captures ??= 0
    sim.releases ??= 0
    for (const wave of signalOrder) sim.signalGrid.add(wave)
    return sim
  }
  private zoneFertility(i: number) {
    const per = ZONE / SOIL
    const x0 = (i % ZONE_COLS) * per,
      y0 = Math.floor(i / ZONE_COLS) * per
    let sum = 0
    for (let y = 0; y < per; y++)
      for (let x = 0; x < per; x++) sum += this.soil.fertility[(y0 + y) * SOIL_COLS + x0 + x]
    return sum / (per * per)
  }

  /** Clima e piante per la grafica: zone 32 × 18 e alghe con il loro stadio. */
  environment(): {
    cols: number
    rows: number
    zones: Zone[]
    plants: (Point & { stage: 'seed' | 'sprout' | 'bush' })[]
  } {
    const age = (f: Alga) => (this.tick - (f.born ?? 0)) / HZ
    return {
      cols: ZONE_COLS,
      rows: ZONE_ROWS,
      zones: this.weather.zones,
      plants: this.food.map((f) => ({
        x: f.x,
        y: f.y,
        stage: age(f) < E.sproutSeconds ? 'seed' : age(f) < E.bushSeconds ? 'sprout' : 'bush',
      })),
    }
  }

  // Retino: toglie una creatura viva dal mondo (niente carcassa, non è una morte)
  // e la restituisce intera, cervello ed esperienza compresi, per il terrario.
  capture(id: number): Captured | undefined {
    const i = this.creatures.findIndex((c) => c.id === id)
    if (i < 0) return
    const c = this.creatures[i]
    this.animalGrid.remove(c)
    const last = this.creatures.pop()!
    if (last !== c) this.creatures[i] = last
    this.captures++
    this.ledger.removed += this.held(c)
    return structuredClone({ creature: { ...c }, internal: c[state] })
  }
  // Retino su un uovo: l'uovo sparisce e il nascituro viene restituito con esso.
  captureEgg(id: number): (Captured & { egg: Egg; at: number }) | undefined {
    const egg = this.eggs.find((e) => e.id === id)
    const c = this.young.get(id)
    if (!egg || !c) return
    this.eggs.splice(this.eggs.indexOf(egg), 1)
    this.eggGrid.remove(egg)
    this.young.delete(id)
    this.captures++
    this.ledger.removed += this.held(c, true)
    // `at` è il tick della raccolta: al rilascio l'incubazione riprende da qui.
    return structuredClone({ egg, at: this.tick, creature: { ...c }, internal: c[state] })
  }

  // Rilascio dal terrario: la creatura (o l'uovo) torna nel mondo nel punto dato,
  // se c'è posto ed energia. Se il suo id è già in uso ne riceve uno nuovo.
  release(captive: Captured & { kind?: 'creature' | 'egg'; egg?: Egg; at?: number }, x: number, y: number) {
    const body = captive.creature
    const internal = structuredClone(captive.internal) as State
    const energy =
      body.energy + body.reserve + (internal.waste?.energy ?? 0) + E.cellEnergy * body.genome.length
    if (this.creatures.length + this.eggs.length >= E.safetyLimit || this.capacity(energy) < this.food.length)
      return false
    const copy: Creature = structuredClone(body)
    const taken = this.creatures.some((c) => c.id === copy.id) || this.young.has(copy.id)
    if (taken || copy.id >= this.nextId) copy.id = taken ? this.nextId++ : copy.id
    this.nextId = Math.max(this.nextId, copy.id + 1)
    Simulation.upgrade(copy, internal, this.map.seed)
    copy.x = wrap(x, W)
    copy.y = wrap(y, H)
    // Posata dal retino: parte da ferma.
    internal.vx = internal.vy = internal.omega = 0
    // La stirpe torna quella del mondo, se la specie esiste ancora; altrimenti rinasce. Una varietà in attesa ha
    // il nome della specie madre: si riconosce dal corpo.
    const lineage =
      this.families.find(
        (f) => f.species === copy.species && distance(f.cells, internal.lineage.cells) === 0,
      ) ??
      this.families.find((f) => f.species === copy.species && !f.pending) ??
      this.families.find((f) => f.species === copy.species)
    if (lineage) internal.lineage = lineage
    else this.families.push(internal.lineage)
    const animal = uniform(copy, internal)
    if (captive.kind === 'egg' || captive.egg) {
      // L'attesa già fatta prima della raccolta resta valida: mancano solo i tick rimasti.
      const total = captive.egg ? captive.egg.hatch - captive.egg.born : 0
      const done = captive.egg
        ? Math.max(0, Math.min(total, (captive.at ?? captive.egg.born) - captive.egg.born))
        : 0
      const egg: Egg = {
        id: animal.id,
        x: animal.x,
        y: animal.y,
        species: animal.species,
        color: animal.color,
        parent: animal.parent,
        father: animal.father,
        born: this.tick - done,
        hatch: this.tick + Math.max(1, total - done),
      }
      let at = this.eggs.length
      while (at > 0 && this.eggs[at - 1].hatch > egg.hatch) at--
      this.eggs.splice(at, 0, egg)
      this.eggGrid.add(egg)
      this.young.set(animal.id, animal)
      this.ledger.added += this.held(animal, true)
    } else {
      this.enter(animal)
      this.ledger.added += this.held(animal)
    }
    this.releases++
    return true
  }

  feed(x: number, y: number) {
    // A capienza raggiunta il gesto sposta alghe esistenti senza creare energia.
    const limit = this.capacity()
    if (limit <= 0) return false
    for (let i = 0; i < E.feedCount; i++) {
      const position = this.scatter({ x, y }, E.feedRadius)
      if (this.food.length < limit) this.addAlga(position)
      else {
        const alga = this.pick(this.food)
        this.foodGrid.remove(alga)
        Object.assign(alga, position)
        this.foodGrid.add(alga)
      }
    }
    return true
  }

  touch(x: number, y: number) {
    let touched = false
    for (const c of this.creatures) {
      const dx = delta(c.x - x, W),
        dy = delta(c.y - y, H)
      if (dx * dx + dy * dy > E.touchRadius ** 2) continue
      c[state].flee = Math.atan2(dy, dx)
      c[state].fleeUntil = this.tick + E.fearSeconds * HZ
      c[state].brain.turn = 0
      c.mood = 'Spaventata'
      touched = true
    }
    return touched
  }

  seedAt(x: number, y: number) {
    if (
      this.creatures.length + this.eggs.length >= E.safetyLimit ||
      this.capacity(E.seedEnergy + E.cellEnergy * E.maxCells) < this.food.length
    )
      return false
    this.spawn({ x: wrap(x, W), y: wrap(y, H) }, E.seedEnergy)
    this.ledger.added += this.held(this.creatures.at(-1)!)
    return true
  }
}

/** Ciò che il retino consegna: dati pubblici e stato interno (cervello, esperienza). */
export type Captured = { creature: Creature; internal: unknown }
export type SavedWorld = ReturnType<Simulation['exportState']>
