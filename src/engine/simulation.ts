import { Brain, look } from './brain.ts'
import { ecology as E, HZ, light } from './config.ts'
import { Grid, sector } from './grid.ts'
import { rng, W, H, wrap, delta, type Point, type Terrain } from './terrain.ts'

export type Cell = keyof typeof E.cellCost
export type Creature = Point & {
  id: number
  species: string
  color: number
  cells: Cell[]
  parent: number
  generation: number
  energy: number
  hydration: number
  angle: number
  age: number
  mood: string
}

type Lineage = { species: string; cells: Cell[]; color: number }
type Alga = Point & { index: number }
type State = {
  pushX: number
  pushY: number
  brain: Brain
  lineage: Lineage
  life: number
  cost: number
  speed: number
  sight: number
  guts: number
  matureAt: number
  digestUntil: number
  fleeUntil: number
}
// I Symbol non entrano nello structured clone del messaggio dal worker.
const state = Symbol('metabolism')
type Animal = Creature & { [state]: State }

const organs: Cell[] = ['eye', 'gut', 'brain', 'motor']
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

function distance(a: Cell[], b: Cell[]) {
  let mismatches = Math.abs(a.length - b.length)
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) mismatches++
  }
  return mismatches
}

export class Simulation {
  tick = 0
  births = 0
  deaths = 0
  creatures: Animal[] = []
  food: Alga[] = []
  private map: Terrain
  private random: () => number
  private foodGrid = new Grid<Alga>()
  private animalGrid = new Grid<Animal>()
  private families: Lineage[] = []
  private nextId = 1
  private growth = 0

  constructor(map: Terrain) {
    this.map = map
    this.random = rng(map.seed ^ 0x99acdd)
    for (let i = 0; i < E.lineages; i++) {
      const cells: Cell[] = ['core', ...organs]
      const extras = Math.floor(this.random() * 4)
      for (let j = 0; j < extras; j++) cells.push(this.pick(organs))
      for (let k = cells.length - 1; k > 1; k--) {
        const j = 1 + Math.floor(this.random() * k)
        ;[cells[k], cells[j]] = [cells[j], cells[k]]
      }
      this.family(cells)
    }
    for (let i = 0; i < E.founders; i++) {
      const p = this.scatter(this.pick(map.shore), E.spreadFounders)
      this.spawn(p, E.founderMinEnergy + this.random() * (E.founderMaxEnergy - E.founderMinEnergy))
    }
    while (this.food.length < E.maxAlgae) this.grow()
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
    const species = this.families.some((f) => f.species === name)
      ? name + ' ' + (this.families.length + 1)
      : name
    const lineage = { cells, species, color: colors[this.families.length % colors.length] }
    this.families.push(lineage)
    return lineage
  }

  private mutate(parent: Creature) {
    const cells = [...parent.cells]
    if (this.random() < E.bodyMutation) {
      // L'indice 0 è sempre il nucleo: nessuna mutazione può rimuoverlo.
      const i = 1 + Math.floor(this.random() * (cells.length - 1))
      const kind = this.random()
      if (cells.length === 1 || (kind < 0.36 && cells.length < E.maxCells)) cells.push(this.pick(organs))
      else if (kind < 0.62) cells.splice(i, 1)
      else if (kind < 0.86) cells[i] = this.pick(organs)
      else [cells[i], cells[1]] = [cells[1], cells[i]]
    }
    return cells
  }

  private spawn(position: Point, energy: number, parent?: Animal) {
    let lineage = parent ? parent[state].lineage : this.families[Math.floor(this.random() * E.lineages)]
    const cells = parent ? this.mutate(parent) : [...lineage.cells]
    if (distance(cells, lineage.cells) >= E.speciesDistance) {
      lineage = this.families.find((f) => distance(f.cells, cells) === 0) ?? this.family(cells)
    }
    let color = lineage.color
    if (parent && parent.species === lineage.species) {
      color = this.random() < E.colorMutation ? this.pick(colors) : parent.color
    }
    const count = (type: Cell) => cells.filter((c) => c === type).length
    const eyes = count('eye'),
      motors = count('motor')
    const animal: Animal = {
      ...position,
      id: this.nextId++,
      angle: this.random() * 2 * Math.PI,
      energy,
      hydration: parent
        ? parent.hydration
        : E.founderMinHydration + this.random() * (100 - E.founderMinHydration),
      generation: parent ? parent.generation + 1 : 1,
      parent: parent?.id ?? 0,
      species: lineage.species,
      color,
      cells,
      age: 0,
      mood: 'Calma',
      [state]: {
        pushX: 0,
        pushY: 0,
        brain: new Brain(count('brain'), this.random, parent?.[state].brain),
        lineage,
        life: E.lifespan * (1 + (this.random() * 2 - 1) * E.lifespanVariation),
        cost: E.basalCost + cells.reduce((sum, cell) => sum + E.cellCost[cell], 0),
        speed: E.speed * Math.sqrt(motors) * Math.sqrt(6 / cells.length),
        sight: eyes ? Math.min(E.maxVision, E.vision + E.visionBonus * (eyes - 1)) : 0,
        guts: count('gut'),
        matureAt: E.maturity + this.random() * E.maturitySpread,
        digestUntil: 0,
        fleeUntil: 0,
      },
    }
    this.creatures.push(animal)
    this.animalGrid.add(animal)
  }

  private addAlga(position: Point) {
    const alga = { ...position, index: this.food.length }
    this.food.push(alga)
    this.foodGrid.add(alga)
  }

  private grow() {
    let p = this.scatter(this.pick(this.map.shore), E.spreadAlgae)
    // L'acqua profonda riceve meno nutrienti.
    if (this.map.at(p.x, p.y) === 0) p = this.pick(this.map.shore)
    this.addAlga(p)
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
        c.energy = Math.min(100, c.energy + E.algaeEnergy)
        c[state].digestUntil = this.tick + (E.digestionSeconds * HZ) / c[state].guts
        return
      }
    }
  }

  private think(c: Animal) {
    const s = c[state],
      brain = s.brain
    const input = brain.senses
    if (s.sight) look(c, c.angle, s.sight, this.map, this.foodGrid, this.animalGrid, input)
    input[15] = c.energy / 100
    input[16] = 1 - c.hydration / 100
    input[17] = 1 - c.age / s.life
    input[18] = brain.speed
    input[19] = this.tick < s.fleeUntil ? 1 : 0
    brain.decide()
    if (s.guts && brain.eat && this.tick >= s.digestUntil) this.eat(c)
    if (brain.divide && c.energy >= E.divisionReserve && c.age >= s.matureAt && this.creatures.length < E.maxPopulation) {
      c.energy = (c.energy - E.birthCost) / 2
      s.matureAt = c.age + E.recovery
      this.spawn(this.scatter(c, E.divisionRadius), c.energy, c)
      this.births++
    }
  }

  // Membrane elastiche. Ogni individuo riceve una piccola spinta dal gruppo,
  // anche quando il vicino si trova dall'altro lato della mappa.
  private separate(c: Animal, cell: number) {
    let pushX = 0,
      pushY = 0
    for (const bucket of this.animalGrid.nearby[cell]) {
      for (const other of bucket) {
        if (other === c) continue
        const x = delta(c.x - other.x, W),
          y = delta(c.y - other.y, H)
        const d2 = x * x + y * y
        if (d2 >= E.spacing ** 2) continue
        if (d2 === 0) {
          pushX += c.id > other.id ? 1 : -1
          continue
        }
        const force = E.repulsion * (E.spacing / Math.sqrt(d2) - 1)
        pushX += force * x
        pushY += force * y
      }
    }
    c[state].pushX = pushX / E.thinkEvery
    c[state].pushY = pushY / E.thinkEvery
  }

  private advance(c: Animal) {
    const s = c[state],
      brain = s.brain
    const biome = this.map.at(c.x, c.y)
    const fear = this.tick < s.fleeUntil
    const drink = biome === 1 && c.hydration < E.drinkBelow && !fear
    c.age += 1 / HZ
    c.hydration =
      biome === 1 ? Math.min(100, c.hydration + E.drinkPerSecond / HZ) : c.hydration - E.thirstPerSecond / HZ
    const speed = drink ? 0 : s.speed * (fear ? E.flightSpeed : brain.speed)
    c.energy -= (s.cost + (E.movementCost * speed) / E.speed) / HZ
    if (c.energy <= 0 || c.hydration <= 0 || c.age >= s.life) return false
    // Sfalsare il pensiero riduce il carico per tick senza alterare la fisica.
    if ((this.tick + c.id) % E.thinkEvery === 0) this.think(c)
    c.mood = fear
      ? 'Spaventata'
      : drink
        ? 'Beve'
        : this.tick < s.digestUntil
          ? 'Si nutre'
          : c.hydration < E.thirstyAt
            ? 'Assetata'
            : c.energy < E.hungryAt
              ? 'Affamata'
              : speed < 1
                ? 'Riposa'
                : 'Calma'
    const before = sector(c)
    if ((this.tick + c.id) % E.thinkEvery === 0) this.separate(c, before)
    c.angle += (brain.turn * E.turnSpeed) / HZ
    const step = (speed * E.terrainSpeed[biome]) / HZ
    c.x = wrap(c.x + s.pushX + step * Math.cos(c.angle), W)
    c.y = wrap(c.y + s.pushY + step * Math.sin(c.angle), H)
    if (before !== sector(c)) {
      this.animalGrid.remove(c, before)
      this.animalGrid.add(c)
    }
    return true
  }

  step() {
    this.tick++
    for (let i = this.creatures.length - 1; i >= 0; i--) {
      const c = this.creatures[i]
      if (!this.advance(c)) {
        this.animalGrid.remove(c)
        const last = this.creatures.pop()!
        if (last !== c) this.creatures[i] = last
        this.deaths++
      }
    }
    this.growth += (E.algaePerSecond * (E.minGrowth + light(this.tick) * E.sunBonus)) / HZ
    const limit = this.capacity()
    while (this.growth >= 1) {
      this.growth--
      if (this.food.length < limit) this.grow()
    }
  }

  private capacity(extra = 0) {
    const reserves = this.creatures.reduce((sum, c) => sum + c.energy, extra)
    return Math.min(E.maxAlgae, Math.floor((E.energyBudget - reserves) / E.algaeEnergy))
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
      c.angle = Math.atan2(dy, dx)
      c[state].fleeUntil = this.tick + E.fearSeconds * HZ
      c[state].brain.turn = 0
      c.mood = 'Spaventata'
      touched = true
    }
    return touched
  }

  seedAt(x: number, y: number) {
    if (this.creatures.length >= E.maxPopulation || this.capacity(E.seedEnergy) < this.food.length)
      return false
    this.spawn({ x: wrap(x, W), y: wrap(y, H) }, E.seedEnergy)
    return true
  }
}
