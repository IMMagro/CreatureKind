import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import { serialize, deserialize } from 'node:v8'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

/** Regole del retino nel mondo condiviso (per ora senza crediti). */
export const rules = {
  captureCooldown: 60_000, // ms tra una cattura e l'altra
  capturesPerDay: 5,
  terrariumSlots: 1, // terrario base: una creatura
  endangeredBelow: 6, // sotto questo numero di esemplari liberi la cattura è libera dal limite
}

export type Player = { id: number; name: string; token: string }
export type Kept = { id: number; kind: 'creature' | 'egg'; species: string; captured: number; data: unknown }

/** Giocatori, terrari ed enciclopedia comune, in un database SQLite. */
export class Players {
  db: DatabaseSync

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    this.db.exec(`
      create table if not exists players (
        id integer primary key, name text unique not null, token text not null,
        created integer not null, last_capture integer not null default 0,
        day text not null default '', captures_today integer not null default 0);
      create table if not exists terrarium (
        id integer primary key, player integer not null, kind text not null,
        species text not null, captured integer not null, data blob not null);
      create table if not exists species (
        name text primary key, discoverer integer not null, discovered integer not null,
        tick integer not null, color integer not null, cells text not null);
    `)
  }

  /** Entra con il token salvato nel browser, oppure crea un naturalista nuovo con quel nome. */
  login(name: string, token?: string): Player | { error: string } {
    if (token) {
      const row = this.db.prepare('select id, name, token from players where token = ?').get(token) as
        | Player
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

  /** Può usare il retino adesso? Restituisce il motivo se no. */
  canCapture(player: number, endangered: boolean, now = Date.now()) {
    const row = this.db.prepare('select last_capture, day, captures_today from players where id = ?').get(player) as {
      last_capture: number
      day: string
      captures_today: number
    }
    const today = new Date(now).toISOString().slice(0, 10)
    const used = row.day === today ? row.captures_today : 0
    const kept = (this.db.prepare('select count(*) as n from terrarium where player = ?').get(player) as { n: number })
      .n
    if (kept >= rules.terrariumSlots) return 'Il terrario è pieno.'
    if (now - row.last_capture < rules.captureCooldown) return 'Il retino si sta ricaricando.'
    if (!endangered && used >= rules.capturesPerDay) return 'Hai già usato tutte le catture di oggi.'
    return ''
  }

  keep(player: number, kind: Kept['kind'], species: string, data: unknown, endangered: boolean, now = Date.now()) {
    const today = new Date(now).toISOString().slice(0, 10)
    this.db
      .prepare(
        `update players set last_capture = ?,
           captures_today = case when day = ? then captures_today + ? else ? end, day = ? where id = ?`,
      )
      .run(now, today, endangered ? 0 : 1, endangered ? 0 : 1, today, player)
    const { lastInsertRowid } = this.db
      .prepare('insert into terrarium (player, kind, species, captured, data) values (?, ?, ?, ?, ?)')
      .run(player, kind, species, now, serialize(data))
    return Number(lastInsertRowid)
  }

  terrarium(player: number): Kept[] {
    const rows = this.db
      .prepare('select id, kind, species, captured, data from terrarium where player = ? order by id')
      .all(player) as { id: number; kind: Kept['kind']; species: string; captured: number; data: Uint8Array }[]
    return rows.map((r) => ({ ...r, data: deserialize(r.data) }))
  }

  /** Toglie dal terrario (per il rilascio). */
  take(player: number, id: number) {
    const kept = this.terrarium(player).find((k) => k.id === id)
    if (kept) this.db.prepare('delete from terrarium where id = ?').run(id)
    return kept
  }

  /** Quanti esemplari di ogni specie sono nei terrari di tutti. */
  captive() {
    const rows = this.db.prepare('select species, count(*) as n from terrarium group by species').all() as {
      species: string
      n: number
    }[]
    return new Map(rows.map((r) => [r.species, r.n]))
  }

  /** Il primo che cataloga una specie ne è lo scopritore, per sempre. */
  discover(player: number, name: string, tick: number, color: number, cells: unknown) {
    const result = this.db
      .prepare(
        'insert or ignore into species (name, discoverer, discovered, tick, color, cells) values (?, ?, ?, ?, ?, ?)',
      )
      .run(name, player, Date.now(), tick, color, JSON.stringify(cells))
    return result.changes > 0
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
