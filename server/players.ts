import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes } from 'node:crypto'
import { serialize, deserialize } from 'node:v8'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { live, refill, visit, type Supply } from '../src/habitat.ts'
import { keep, rules, type Captive, type Player } from '../src/player.ts'
import type { Logged, Move } from './world.ts'

export type Account = { id: number; name: string; token: string }

// Nel database c'è solo l'impronta del token: chi legge il file non può entrare al posto dei giocatori.
// I token sono casuali e lunghi, quindi basta SHA-256 senza sale.
const hashed = (token: string) => createHash('sha256').update(token).digest('hex')

/** Giocatori, crediti, terrari ed enciclopedia comune, in un database SQLite. */
export class Players {
  db: DatabaseSync

  constructor(file: string) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
    this.db = new DatabaseSync(file)
    // Con il registro WAL chi legge da un altro programma non blocca il server; se scrive, lo si aspetta un poco.
    this.db.exec('pragma busy_timeout = 1000')
    try {
      this.db.exec('pragma journal_mode = wal')
    } catch (error) {
      console.warn('Il database è in uso da un altro programma, il registro WAL resta spento:', error)
    }
    this.db.exec(`
      create table if not exists players (
        id integer primary key, name text unique not null, token text not null,
        created integer not null, last_capture integer not null default 0,
        day text not null default '', captures_today integer not null default 0,
        credits integer not null default ${rules.start}, habitat text);
      create table if not exists terrarium (
        id integer primary key, player integer not null, kind text not null,
        species text not null, captured integer not null, data blob not null);
      create table if not exists species (
        name text primary key, discoverer integer not null, discovered integer not null,
        tick integer not null, color integer not null, cells text not null);
      create table if not exists moves (
        id integer primary key autoincrement, world integer not null, tick integer not null, data blob not null);
    `)
    // Database creati prima dei crediti o della serra.
    const columns = this.db.prepare('pragma table_info(players)').all() as { name: string }[]
    if (!columns.some((c) => c.name === 'credits'))
      this.db.exec(`alter table players add column credits integer not null default ${rules.start}`)
    if (!columns.some((c) => c.name === 'habitat'))
      this.db.exec('alter table players add column habitat text')
    // Versione 1: i token in chiaro dei database precedenti diventano impronte. I browser tengono il
    // token in chiaro e continuano a entrare come prima.
    const { user_version: version } = this.db.prepare('pragma user_version').get() as { user_version: number }
    if (version < 1)
      this.transaction(() => {
        const rows = this.db.prepare('select id, token from players').all() as { id: number; token: string }[]
        const update = this.db.prepare('update players set token = ? where id = ?')
        for (const r of rows) update.run(hashed(r.token), r.id)
        this.db.exec('pragma user_version = 1')
      })
  }

  /** Entra con il token salvato nel browser, oppure crea un naturalista nuovo con quel nome,
   * se `refuse` non dà un motivo per non farlo. */
  login(name: string, token?: string, refuse = () => ''): Account | { error: string } {
    if (token) {
      const row = this.db
        .prepare('select id, name from players where token = ?')
        .get(hashed(String(token))) as Omit<Account, 'token'> | undefined
      if (row) return { ...row, token: String(token) }
    }
    const clean = name.trim().slice(0, 24)
    if (!clean) return { error: 'Serve un nome da naturalista.' }
    if (this.db.prepare('select 1 from players where name = ?').get(clean))
      return { error: 'Questo nome è già preso.' }
    const reason = refuse()
    if (reason) return { error: reason }
    const fresh = randomBytes(18).toString('base64url')
    const { lastInsertRowid } = this.db
      .prepare('insert into players (name, token, created) values (?, ?, ?)')
      .run(clean, hashed(fresh), Date.now())
    return { id: Number(lastInsertRowid), name: clean, token: fresh }
  }

  /** Crediti, limiti e ospiti, nella stessa forma usata dal gioco locale. */
  state(player: number): Player {
    const row = this.db
      .prepare(
        'select credits, last_capture as last, day, captures_today as used, habitat from players where id = ?',
      )
      .get(player) as Omit<Player, 'terrarium' | 'habitat'> & { habitat: string | null }
    const guests = this.db.prepare('select data from terrarium where player = ? order by id').all(player) as {
      data: Uint8Array
    }[]
    const habitat = row.habitat ? JSON.parse(row.habitat) : undefined
    return { ...row, habitat, terrarium: guests.map((g) => deserialize(g.data) as Captive) }
  }

  // Terrario, crediti e registro delle mosse cambiano insieme o non cambiano affatto.
  transaction<T>(work: () => T) {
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
  /** Falso se un altro programma tiene bloccato il database: meglio saperlo prima di toccare il mondo. */
  writable() {
    try {
      this.transaction(() => {})
      return true
    } catch {
      return false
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
        .prepare(
          'update players set credits = ?, last_capture = ?, day = ?, captures_today = ?, habitat = ? where id = ?',
        )
        .run(p.credits, p.last, p.day, p.used, JSON.stringify(p.habitat), player)
      this.db
        .prepare('insert into terrarium (player, kind, species, captured, data) values (?, ?, ?, ?, ?)')
        .run(player, captive.kind, captive.species, now, serialize(captive))
      return this.log(world, captive.caught, move)
    })
  }

  /** Porta la serra di un giocatore fino a `now`, con il premio di visita se è collegato e, su richiesta,
   * una ciotola da riempire. Se l'ospite è morto restituisce la mossa da applicare al mondo. */
  tend(
    player: number,
    world: number,
    tick: number,
    now: number,
    ask: { visit?: boolean; supply?: Supply } = {},
  ) {
    return this.transaction(() => {
      const p = this.state(player)
      const guest = p.terrarium[0]
      const reward = !!ask.visit && visit(p, now)
      const dead = live(p, now)
      // Chi trova l'ospite morto non paga il cibo.
      const refused = ask.supply && !dead ? refill(p, ask.supply) : ''
      this.db
        .prepare('update players set credits = ?, habitat = ? where id = ?')
        .run(p.credits, JSON.stringify(p.habitat), player)
      if (dead) {
        this.db
          .prepare(
            'delete from terrarium where id = (select id from terrarium where player = ? order by id limit 1)',
          )
          .run(player)
        const { name } = this.db.prepare('select name from players where id = ?').get(player) as {
          name: string
        }
        const text = `Nella serra di ${name} è morta di ${dead.cause} una ${dead.species}.`
        const move: Move = { bury: dead.id, text }
        return { reward, refused, buried: { id: this.log(world, tick, move), move } }
      }
      if (guest)
        this.db
          .prepare(
            'update terrarium set data = ? where id = (select id from terrarium where player = ? order by id limit 1)',
          )
          .run(serialize(guest), player)
      return { reward, refused }
    })
  }
  /** Giocatori che hanno un ospite, anche se non sono collegati. */
  keepers() {
    return (this.db.prepare('select distinct player from terrarium').all() as { player: number }[]).map(
      (r) => r.player,
    )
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
      .all() as {
      name: string
      discoverer: string
      discovered: number
      tick: number
      color: number
      cells: string
    }[]
  }
}
