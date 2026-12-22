import type { DatabaseSync } from 'node:sqlite'
import type { Ancestor, Lineage } from '../src/lineage.ts'

/** Genealogia permanente: conserva ogni creatura censita, anche quando il registro in memoria la pota.
 * Specie, colore e corpo si ripetono fra parenti e stanno una volta sola in `forms`. */
export class Archive {
  private db: DatabaseSync
  private world: number
  private stored = new WeakMap<Ancestor, string>()
  // Antenati che il registro ha potato mentre il database non rispondeva.
  private missed = new Map<number, Ancestor>()

  constructor(db: DatabaseSync, world: number) {
    this.db = db
    this.world = world
    db.exec(`
      create table if not exists forms (
        id integer primary key, species text not null, color integer not null, cells text not null,
        unique (species, color, cells));
      create table if not exists ancestors (
        world integer not null, id integer not null, parent integer not null, father integer not null,
        form integer not null, generation integer not null, born integer not null, died integer,
        primary key (world, id)) without rowid;
    `)
  }

  private mark(a: Ancestor) {
    return a.species + '|' + a.color + '|' + a.died
  }

  /** Come `store`, ma se il database non risponde mette da parte ciò che manca e lo scrive la volta dopo. */
  keep(lineage: Lineage) {
    try {
      this.store(lineage)
    } catch (error) {
      for (const a of lineage.values()) if (this.stored.get(a) !== this.mark(a)) this.missed.set(a.id, a)
      console.error('Archivio della genealogia: non riuscito, si riprova al prossimo giro.', error)
    }
  }

  /** Scrive gli antenati nuovi o cambiati dall'ultima volta. */
  store(lineage: Lineage) {
    const form = this.db.prepare('insert or ignore into forms (species, color, cells) values (?, ?, ?)')
    const find = this.db.prepare('select id from forms where species = ? and color = ? and cells = ?')
    const put = this.db.prepare('insert or replace into ancestors values (?, ?, ?, ?, ?, ?, ?, ?)')
    this.db.exec('begin')
    try {
      const written: [Ancestor, string][] = []
      for (const a of [...this.missed.values(), ...lineage.values()]) {
        const mark = this.mark(a)
        if (this.stored.get(a) === mark) continue
        const cells = JSON.stringify(a.cells)
        form.run(a.species, a.color, cells)
        const { id } = find.get(a.species, a.color, cells) as { id: number }
        put.run(this.world, a.id, a.parent, a.father, id, a.generation, a.born, a.died ?? null)
        written.push([a, mark])
      }
      this.db.exec('commit')
      for (const [a, mark] of written) this.stored.set(a, mark)
      this.missed.clear()
    } catch (error) {
      this.db.exec('rollback')
      throw error
    }
  }

  get(id: number): Ancestor | undefined {
    const missed = this.missed.get(id)
    if (missed) return missed
    const row = this.db
      .prepare(
        `select a.id, parent, father, species, color, cells, generation, born, died
         from ancestors a join forms f on f.id = a.form where world = ? and a.id = ?`,
      )
      .get(this.world, id) as (Omit<Ancestor, 'cells' | 'died'> & { cells: string; died: number | null }) | undefined
    return row && { ...row, cells: JSON.parse(row.cells), died: row.died ?? undefined }
  }
}
