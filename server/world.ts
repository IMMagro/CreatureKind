import { readFile, rename, writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { serialize, deserialize } from 'node:v8'
import { Terrain } from '../src/engine/terrain.ts'
import { Simulation, type Captured, type Egg, type SavedWorld } from '../src/engine/simulation.ts'
import { HZ } from '../src/engine/config.ts'
import { Chronicle } from '../src/chronicle.ts'
import type { Catalog } from '../src/catalog.ts'
import type { Ancestor } from '../src/lineage.ts'
import type { Entry } from '../src/protocol.ts'
import type { Kind } from '../src/player.ts'

/** Un intervento di un giocatore sul mondo, ripetibile dopo un arresto brusco. */
export type Move = { text: string } & (
  | { take: number; kind: Kind }
  // Ospite morto in serra: nel mondo cambia solo la genealogia.
  | { bury: number }
  | { put: Captured & { kind: Kind; egg?: Egg; at?: number }; x: number; y: number }
)
export type Logged = { id: number; tick: number; move: Move }

/** L'unico mondo condiviso. Avanza con un orologio globale: il tick giusto è
 * sempre quello che corrisponde al tempo reale trascorso dalla nascita del mondo,
 * per tutti i giocatori, senza pausa né accelerazione. Si salva su disco e, dopo
 * un riavvio, recupera il tempo perso simulandolo. */
export type Saved = {
  version: 1
  seed: number
  epoch: number
  world: SavedWorld
  // Assenti nei salvataggi precedenti al registro del mondo.
  applied?: number
  catalog?: Catalog
  journal?: Entry[]
  lineage?: Ancestor[]
}

export class WorldHost {
  sim: Simulation
  seed: number
  epoch: number
  file: string
  chronicle: Chronicle
  /** Ultima mossa dei giocatori compresa nello stato del mondo. */
  applied: number
  /** Mosse da ripetere al loro tick durante il recupero dopo un arresto brusco. */
  pending: Logged[] = []
  private saving: Promise<unknown> = Promise.resolve()

  private constructor(sim: Simulation, seed: number, epoch: number, file: string, saved?: Saved) {
    this.sim = sim
    this.seed = seed
    this.epoch = epoch
    this.file = file
    this.applied = saved?.applied ?? 0
    this.chronicle = new Chronicle(sim, {
      catalog: saved?.catalog,
      journal: saved?.journal,
      lineage: saved?.lineage && new Map(saved.lineage.map((a) => [a.id, a])),
    })
    this.chronicle.census()
  }

  /** Apre il mondo salvato o, se non c'è, ne crea uno nuovo con il seme dato. */
  static async open(file: string, seed: number, now = Date.now()) {
    try {
      const saved = deserialize(await readFile(file)) as Saved
      const sim = Simulation.restore(new Terrain(saved.seed), saved.world)
      return new WorldHost(sim, saved.seed, saved.epoch, file, saved)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      return new WorldHost(new Simulation(new Terrain(seed), 'primordial'), seed, now, file)
    }
  }

  /** Il tick che il mondo dovrebbe avere adesso secondo l'orologio globale. */
  target(now = Date.now()) {
    return Math.floor(((now - this.epoch) * HZ) / 1000)
  }

  /** Vero mentre recupera il tempo perso: si può guardare ma non intervenire. */
  behind(now = Date.now()) {
    return this.pending.length > 0 || this.target(now) - this.sim.tick > 5 * HZ
  }

  /** Avanza fino all'orologio globale, al massimo di `limit` passi per chiamata
   * (il recupero dopo un riavvio si spalma su più chiamate). Restituisce i passi fatti. */
  advance(now = Date.now(), limit = HZ * 30) {
    let steps = 0
    this.replay()
    while (this.sim.tick < this.target(now) && steps < limit) {
      this.sim.step()
      steps++
      if (this.sim.tick % HZ === 0) this.chronicle.census()
      this.replay()
    }
    return steps
  }
  // La simulazione è riproducibile: rifare le mosse allo stesso tick ridà lo stesso mondo.
  private replay() {
    while (this.pending.length && this.pending[0].tick <= this.sim.tick) {
      const { id, move } = this.pending.shift()!
      this.perform(move)
      this.applied = id
    }
  }

  /** Esegue un intervento: restituisce la creatura presa, `true` per un rilascio, niente se non riesce. */
  perform(move: Move): Captured | boolean | undefined {
    const { sim, chronicle } = this
    let done: Captured | boolean | undefined
    if ('take' in move) {
      done = move.kind === 'egg' ? sim.captureEgg(move.take) : sim.capture(move.take)
      const node = done && chronicle.lineage.get(move.take)
      if (node) node.caught = true
    } else if ('bury' in move) {
      const node = chronicle.lineage.get(move.bury)
      if (node) {
        delete node.caught
        node.died = sim.tick
      }
      done = true
    } else {
      done = sim.release(move.put, move.x, move.y)
      // Da subito: se muore prima del prossimo censimento deve risultare morta, non ancora nel retino.
      const node = done && chronicle.lineage.get(move.put.creature.id)
      if (node) delete node.caught
    }
    if (done) chronicle.note(move.text)
    return done
  }

  /** Salvataggio atomico: scrive un file temporaneo e lo rinomina. Restituisce l'ultima mossa compresa. */
  save() {
    const next = this.saving.catch(() => {}).then(() => this.write())
    this.saving = next
    return next
  }
  private async write() {
    const { catalog, journal, lineage } = this.chronicle
    const { seed, epoch, applied } = this
    const world = this.sim.exportState()
    const data: Saved = { version: 1, seed, epoch, applied, world, catalog, journal, lineage: [...lineage.values()] }
    // Prima di ogni attesa: il mondo continua ad avanzare mentre il disco lavora.
    const bytes = serialize(data)
    await mkdir(dirname(this.file), { recursive: true })
    const temporary = this.file + '.tmp'
    await writeFile(temporary, bytes)
    await rename(temporary, this.file)
    return applied
  }
}
