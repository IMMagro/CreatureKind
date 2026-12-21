import type { Simulation } from './engine/simulation.ts'
import type { Entry } from './protocol.ts'
import { DAY, HZ } from './engine/config.ts'
import { epoch } from './engine/climate.ts'
import { createCatalog, updateCatalog, type Catalog } from './catalog.ts'
import { prune, record, type Lineage } from './lineage.ts'

type Counters = {
  births: number
  bites: number
  hatches: number
  eggs: number
  eggsEaten: number
  hybrids: number
  speciations: number
}
export type Memories = { catalog?: Catalog; journal?: Entry[]; lineage?: Lineage }

/** Catalogo, diario e genealogia di un mondo: li tiene il server o, nelle prove, il worker locale. */
export class Chronicle {
  sim: Simulation
  catalog: Catalog
  journal: Entry[]
  lineage: Lineage
  // Segnalano a chi trasmette che c'è qualcosa di nuovo da inviare.
  changed = true
  logged = true
  /** Chiamata prima di potare il registro: il server vi archivia gli antenati per sempre. */
  archive?: () => void
  /** Antenati da non potare oltre a quelli dei vivi. */
  keep: () => number[] = () => []
  private known = new Set<string>()
  private previous?: Counters

  constructor(sim: Simulation, memories: Memories = {}) {
    this.sim = sim
    this.catalog = memories.catalog ?? createCatalog()
    this.journal = memories.journal ?? []
    this.lineage = memories.lineage ?? new Map()
  }

  note(text: string) {
    this.journal.unshift({ tick: this.sim.tick, text })
    this.journal.length = Math.min(80, this.journal.length)
    this.logged = true
  }

  // I grandi periodi del clima si annunciano quando cominciano: si confronta l'alba di oggi con quella di ieri.
  private weather() {
    const { primordial, worldSeed: seed, tick } = this.sim
    if (!primordial) return
    const now = epoch(seed, tick),
      before = epoch(seed, tick - HZ * DAY)
    const begins = (value: (e: typeof now) => number, limit: number) => value(now) >= limit && value(before) < limit
    if (begins((e) => e.drought, 0.15)) this.note('Comincia una lunga siccità: le piante cresceranno meno.')
    if (begins((e) => -e.temperature, 1.5)) this.note('Comincia un’epoca fredda, più lunga di un inverno.')
    if (begins((e) => e.temperature, 1.5)) this.note('Comincia un’epoca calda, più lunga di un’estate.')
  }

  /** Da chiamare una volta al secondo di mondo, e all'apertura. */
  census() {
    const { tick, creatures, births, bites, hatches, eggs, eggsEaten, hybrids, speciations } = this.sim
    const names = new Set(creatures.map((c) => c.species))
    const { previous, known } = this
    updateCatalog(this.catalog, creatures, tick)
    record(this.lineage, creatures, tick)
    if (tick % (60 * HZ) === 0) {
      this.archive?.()
      prune(this.lineage, [...this.keep(), ...eggs.flatMap((e) => [e.parent, e.father])])
    }
    this.changed = true
    if (!previous) {
      if (!this.journal.length)
        this.note(`Ho contato ${creatures.length} creature di ${names.size} specie lungo le rive.`)
    } else {
      if (tick % (HZ * DAY) === 0)
        this.note(`All’alba ho contato ${creatures.length} creature e ${names.size} specie vive.`)
      if (!previous.bites && bites) this.note('Primo morso osservato. Le prede si disperdono.')
      if (!previous.eggs && eggs.length && !hatches) this.note('Ho trovato le prime uova.')
      if (!previous.hatches && hatches) this.note('Si è schiuso il primo uovo.')
      if (!previous.births && births) this.note('Ho visto nascere la seconda generazione.')
      if (!previous.eggsEaten && eggsEaten)
        this.note('Primo uovo mangiato. Un predatore di un’altra specie ha lasciato solo frammenti di guscio.')
      if (!previous.hybrids && hybrids)
        this.note('Primo ibrido. Due specie affini hanno avuto un piccolo insieme.')
      if (!previous.speciations && speciations)
        this.note('Prima specie confermata. Una varietà si è stabilizzata ed è diventata una specie a sé.')
      if (Math.floor(births / 500) > Math.floor(previous.births / 500))
        this.note(`Ho registrato ${births} nascite.`)
      for (const name of names) if (!known.has(name)) this.note('È comparsa la specie ' + name + '.')
      for (const name of known) if (!names.has(name)) this.note('Non vedo più esemplari di ' + name + '.')
    }
    if (tick % (HZ * DAY) === 0) this.weather()
    this.known = names
    this.previous = { births, bites, hatches, eggs: eggs.length, eggsEaten, hybrids, speciations }
  }
}