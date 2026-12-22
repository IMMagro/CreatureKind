import type { Cell } from './engine/body.ts'
import type { Creature } from './engine/simulation.ts'
import type { Snapshot } from './protocol.ts'
import { merge, News, type Catalog, type Entry } from './catalog.ts'

// Passaggio delle creature dal worker alla pagina, venti volte al secondo. Copiare ogni cellula come oggetto
// costava più di tutto il resto del fotogramma: il corpo a riposo (`genome`) non cambia durante la vita, quindi
// viaggia una volta sola; posizioni e legami delle cellule cresciute vanno in due vettori unici per tutte le
// creature. A differenza di `wire.ts`, che risparmia rete, qui non si arrotonda niente.

type Light = Omit<Creature, 'cells' | 'genome'> & { size: number; genome?: Cell[] }
export type Parcel = Omit<Snapshot, 'creatures' | 'catalog'> & {
  creatures: Light[]
  // x e y di ogni cellula, poi la maschera dei legami (−1 se manca), nell'ordine delle creature.
  pose: Float64Array<ArrayBuffer>
  links: Int32Array<ArrayBuffer>
  // Solo le specie forse cambiate dall'ultimo invio.
  catalog?: { species: Entry[]; tick: number }
}

/** Nel worker. I messaggi arrivano tutti e in ordine: ciò che è partito una volta è noto anche alla pagina. */
export class Packer {
  private sent = new Set<number>()
  private news = new News()

  pack({ creatures, catalog, ...rest }: Snapshot): Parcel {
    let total = 0
    for (const c of creatures) total += c.cells.length
    const pose = new Float64Array(2 * total),
      links = new Int32Array(total)
    const known = new Set<number>()
    let k = 0
    const light = creatures.map((c): Light => {
      const { cells, genome, ...fields } = c
      for (const cell of cells) {
        pose[2 * k] = cell.x
        pose[2 * k + 1] = cell.y
        links[k++] = cell.bonds ?? -1
      }
      known.add(c.id)
      const item: Light = { ...fields, size: cells.length }
      if (!this.sent.has(c.id)) item.genome = genome
      return item
    })
    this.sent = known
    const parcel: Parcel = { ...rest, creatures: light, pose, links }
    if (catalog) parcel.catalog = { species: this.news.pick(catalog), tick: catalog.tick }
    return parcel
  }
}

/** Nella pagina: le creature intere, con lo stesso genoma (stesso oggetto) a ogni fotogramma. */
export class Unpacker {
  private genomes = new Map<number, Cell[]>()
  private catalog?: Catalog

  unpack({ creatures, pose, links, catalog, ...rest }: Parcel): Snapshot {
    const genomes = new Map<number, Cell[]>()
    let k = 0
    const whole = creatures.map(({ size, genome: fresh, ...fields }): Creature => {
      const genome = fresh ?? this.genomes.get(fields.id)!
      genomes.set(fields.id, genome)
      const cells = new Array<Cell>(size)
      for (let i = 0; i < size; i++, k++) {
        const cell = { ...genome[i], x: pose[2 * k], y: pose[2 * k + 1] }
        if (links[k] >= 0) cell.bonds = links[k]
        cells[i] = cell
      }
      return { ...fields, genome, cells }
    })
    this.genomes = genomes
    const frame: Snapshot = { ...rest, creatures: whole }
    if (catalog) frame.catalog = this.catalog = merge(this.catalog, catalog)
    return frame
  }
}
