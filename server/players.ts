import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { serialize, deserialize } from 'node:v8'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { keep, rules, type Captive, type Player } from '../src/player.ts'
import type { Logged, Move } from './world.ts'

export type Account = { id: number; name: string; token: string }

/** Giocatori, crediti, terrari ed enciclopedia comune, in un database SQLite. */
export class Players {
  db: DatabaseSync

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      create table if not exists players (
        id integer primary key, name text unique not null, token text not null,
        created integer not null, last_capture integer not null default 0,
        day text not null default '', captures_today integer not null default 0,
        credits integer not null default ${rules.start});
      create table if not exists terrarium (
        id integer primary key, player integer not null, kind text not null,
        species text not null, captured integer not null, data blob not null);
      create table if not exists species (
        name text primary key, discoverer integer not null, discovered integer not null,
        tick integer not null, color integer not null, cells text not null);
      create table if not exists moves (
        id integer primary key autoincrement, world integer not null, tick integer not null, data blob not null);
    `)
    // Database creati prima dei crediti.
    const columns = this.db.prepare('pragma table_info(players)').all() as { name: string }[]
    if (!columns.some((c) => c.name === 'credits'))
      this.db.exec(`alter table players add column credits integer not null default ${rules.start}`)
  }

  /** Entra con il token salvato nel browser, oppure crea un naturalista nuovo con quel nome. */
  login(name: string, token?: string): Account | { error: string } {
    if (token) {
      const row = this.db.prepare('select id, name, token from players where token = ?').get(String(token)) as
        | Account
        | undefined
      if (row) return row
    }
    const clean = name.trim().slice(0, 24)
    if (!clean) return { error: 'Serve un nome da naturalista.' }
    if (this.db.prepare('select 1 from players where name = ?').get(clean)) return { error: 'Questo nome è già preso.' }
    const fresh = randomBytes(18).toString('base64url')
    const { lastInsertRowid } = this.db
      .prepare('insert into players (name, token, created) values (?, ?, ?)')
      .run(clean, fresh, Date.now())
    return { id: Number(lastInsertRowid), name: clean, token: fresh }
  }

  /** Crediti, limiti e ospiti, nella stessa forma usata dal gioco locale. */
  state(player: number): Player {
    const row = this.db
      .prepare('select credits, last_capture as last, day, captures_today as used from players where id = ?')
      .get(player) as Omit<Player, 'terrarium'>
    const guests = this.db.prepare('select data from terrarium where player = ? order by id').all(player) as {
      data: Uint8Array
    }[]
    return { ...row, terrarium: guests.map((g) => deserialize(g.data) as Captive) }
  }

  // Terrario, crediti e registro delle mosse cambiano insieme o non cambiano affatto.
  private transaction<T>(work: () => T) {
    this.db.exec('begin immediate')
    try {
      const result = work()
      this.db.exec('commit')
      return result
    } catch (error) {
      this.db.exec('rollback')
      throw error
    }
  }
  private log(world: number, tick: number, move: Move) {
    const { lastInsertRowid } = this.db
      .prepare('insert into moves (world, tick, data) values (?, ?, ?)')
      .run(world, tick, serialize(move))
    return Number(lastInsertRowid)
  }

  /** Mette nel terrario e paga. Restituisce il numero della mossa registrata. */
  keep(player: number, captive: Captive, population: number, world: number, move: Move, now = Date.now()) {
    const p = this.state(player)
    keep(p, captive, population, now)
    return this.transaction(() => {
      this.db
        .prepare('update players set credits = ?, last_capture = ?, day = ?, captures_today = ? where id = ?')
        .run(p.credits, p.last, p.day, p.used, player)
      this.db
        .prepare('insert into terrarium (player, kind, species, captured, data) values (?, ?, ?, ?, ?)')
        .run(player, captive.kind, captive.species, now, serialize(captive))
      return this.log(world, captive.caught, move)
    })
  }

  /** Toglie dal terrario l'ospite liberato. Restituisce il numero della mossa registrata. */
  take(player: number, guest: number, world: number, tick: number, move: Move) {
    return this.transaction(() => {
      const rows = this.db.prepare('select id, data from terrarium where player = ?').all(player) as {
        id: number
        data: Uint8Array
      }[]
      const row = rows.find((r) => (deserialize(r.data) as Captive).id === guest)
      if (!row) throw new Error('Ospite non trovato')
      this.db.prepare('delete from terrarium where id = ?').run(row.id)
      return this.log(world, tick, move)
    })
  }

  /** Mosse non ancora comprese nell'ultimo salvataggio del mondo. */
  moves(world: number, after: number): Logged[] {
    const rows = this.db
      .prepare('select id, tick, data from moves where world = ? and id > ? order by id')
      .all(world, after) as { id: number; tick: number; data: Uint8Array }[]
    return rows.map((r) => ({ id: r.id, tick: r.tick, move: deserialize(r.data) as Move }))
  }
  forget(world: number, upTo: number) {
    this.db.prepare('delete from moves where world = ? and id <= ?').run(world, upTo)
  }

  /** Quanti esemplari di ogni specie sono nei terrari di tutti. */
  captive() {
    const rows = this.db.prepare('select species, count(*) as n from terrarium group by species').all() as {
      species: string
      n: number
    }[]
    return new Map(rows.map((r) => [r.species, r.n]))
  }

  /** Il primo che cataloga una specie ne è lo scopritore, per sempre, e riceve i crediti della scoperta. */
  discover(player: number, name: string, tick: number, color: number, cells: unknown) {
    return this.transaction(() => {
      const result = this.db
        .prepare(
          'insert or ignore into species (name, discoverer, discovered, tick, color, cells) values (?, ?, ?, ?, ?, ?)',
        )
        .run(name, player, Date.now(), tick, color, JSON.stringify(cells))
      if (!result.changes) return false
      this.db.prepare('update players set credits = credits + ? where id = ?').run(rules.discovery, player)
      return true
    })
  }

  encyclopedia() {
    return this.db
      .prepare(
        `select s.name, p.name as discoverer, s.discovered, s.tick, s.color, s.cells
         from species s join players p on p.id = s.discoverer order by s.discovered`,
      )
      .all() as { name: string; discoverer: string; discovered: number; tick: number; color: number; cells: string }[]
  }
}
