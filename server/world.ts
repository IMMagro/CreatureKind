import { readFile, rename, writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { serialize, deserialize } from 'node:v8'
import { Terrain } from '../src/engine/terrain.ts'
import { Simulation, type SavedWorld } from '../src/engine/simulation.ts'
import { HZ } from '../src/engine/config.ts'

/** L'unico mondo condiviso. Avanza con un orologio globale: il tick giusto è
 * sempre quello che corrisponde al tempo reale trascorso dalla nascita del mondo,
 * per tutti i giocatori, senza pausa né accelerazione. Si salva su disco e, dopo
 * un riavvio, recupera il tempo perso simulandolo. */
export type Saved = { version: 1; seed: number; epoch: number; world: SavedWorld }

export class WorldHost {
  sim: Simulation
  seed: number
  epoch: number
  file: string

  private constructor(sim: Simulation, seed: number, epoch: number, file: string) {
    this.sim = sim
    this.seed = seed
    this.epoch = epoch
    this.file = file
  }

  /** Apre il mondo salvato o, se non c'è, ne crea uno nuovo con il seme dato. */
  static async open(file: string, seed: number, now = Date.now()) {
    try {
      const saved = deserialize(await readFile(file)) as Saved
      const sim = Simulation.restore(new Terrain(saved.seed), saved.world)
      return new WorldHost(sim, saved.seed, saved.epoch, file)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      return new WorldHost(new Simulation(new Terrain(seed)), seed, now, file)
    }
  }

  /** Il tick che il mondo dovrebbe avere adesso secondo l'orologio globale. */
  target(now = Date.now()) {
    return Math.floor(((now - this.epoch) * HZ) / 1000)
  }

  /** Avanza fino all'orologio globale, al massimo di `limit` passi per chiamata
   * (il recupero dopo un riavvio si spalma su più chiamate). Restituisce i passi fatti. */
  advance(now = Date.now(), limit = HZ * 30) {
    let steps = 0
    while (this.sim.tick < this.target(now) && steps < limit) {
      this.sim.step()
      steps++
    }
    return steps
  }

  /** Salvataggio atomico: scrive un file temporaneo e lo rinomina. */
  async save() {
    const data: Saved = { version: 1, seed: this.seed, epoch: this.epoch, world: this.sim.exportState() }
    await mkdir(dirname(this.file), { recursive: true })
    const temporary = this.file + '.tmp'
    await writeFile(temporary, serialize(data))
    await rename(temporary, this.file)
  }
}
