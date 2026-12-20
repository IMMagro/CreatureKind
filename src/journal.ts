import { DAY, HZ } from './engine/config.ts'
import type { Simulation } from './engine/simulation.ts'
import type { Entry } from './protocol.ts'

type Census = Pick<
  Simulation,
  'tick' | 'births' | 'bites' | 'hatches' | 'eggsEaten' | 'hybrids' | 'speciations'
> & {
  creatures: { species: string }[]
  eggs: unknown[]
}

// I contatori persistono anche dopo che una voce è uscita dalle ultime 80.
export class Diary {
  changed = true
  private entries: Entry[]
  private day: number
  private known = new Set<string>()
  private births = 0
  private first = new Set<keyof typeof events>()

  constructor(sim: Census, entries: Entry[], day = DAY) {
    this.entries = entries
    this.day = day
    this.known = new Set(sim.creatures.map((c) => c.species))
    this.births = sim.births
    this.observe(sim, true)
    if (!entries.length)
      this.note(
        sim.tick,
        `Ho contato ${sim.creatures.length} creature di ${this.known.size} specie lungo le rive.`,
      )
  }
  note(tick: number, text: string) {
    this.entries.unshift({ tick, text })
    this.entries.length = Math.min(80, this.entries.length)
    this.changed = true
  }
  private observe(sim: Census, loading = false) {
    for (const key of eventKeys) {
      if (this.first.has(key)) continue
      const occurred = key === 'eggs' ? sim.eggs.length || sim.hatches || sim.eggsEaten : sim[key]
      if (!occurred) continue
      this.first.add(key)
      if (!loading) this.note(sim.tick, events[key])
    }
  }
  step(sim: Census) {
    if (this.first.size < eventKeys.length) this.observe(sim)
    if (sim.tick % HZ === 0) this.census(sim)
  }
  census({ tick, creatures, births }: Census) {
    const names = new Set(creatures.map((c) => c.species))
    if (tick && tick % (HZ * this.day) === 0)
      this.note(tick, `All’alba ho contato ${creatures.length} creature e ${names.size} specie vive.`)
    if (Math.floor(births / 500) > Math.floor(this.births / 500))
      this.note(tick, `Ho registrato ${births} nascite.`)
    for (const name of names) if (!this.known.has(name)) this.note(tick, 'È comparsa la specie ' + name + '.')
    for (const name of this.known)
      if (!names.has(name)) this.note(tick, 'Non vedo più esemplari di ' + name + '.')
    this.known = names
    this.births = births
  }
}

const events = {
  bites: 'Primo morso osservato. Le prede si disperdono.',
  eggs: 'Ho trovato le prime uova.',
  hatches: 'Si è schiuso il primo uovo.',
  births: 'Ho visto nascere la seconda generazione.',
  hybrids: 'Primo ibrido. Due specie affini hanno deposto uova insieme.',
  speciations: 'Prima nuova specie confermata. Una varietà ha formato una popolazione stabile.',
  eggsEaten: 'Primo uovo mangiato da un predatore.',
}
const eventKeys = Object.keys(events) as (keyof typeof events)[]
