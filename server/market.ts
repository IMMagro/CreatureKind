import { serialize, deserialize } from 'node:v8'
import { createHabitat } from '../src/habitat.ts'
import {
  fee,
  priced,
  room,
  trade,
  type Bid,
  type Board,
  type Deal,
  type Listing,
  type Mode,
  type News,
  type Ware,
} from '../src/market.ts'
import type { Captive } from '../src/player.ts'
import { rest } from '../src/wire.ts'
import type { Captured } from '../src/engine/simulation.ts'
import type { Players } from './players.ts'

/** Un annuncio uguale per tutti: `board` aggiunge ciò che riguarda chi guarda. */
type Card = { row: Row; seller: string; ware: Ware; bids: Bid[]; last: Listing['last'] }
type Row = {
  id: number
  seller: number
  guest: number
  species: string
  mode: Mode
  price: number
  created: number
  expires: number
}
const HOUR = 3_600_000
const range = `Il prezzo va da ${trade.min} a ${trade.max} crediti.`
const gone = 'Questo annuncio non c’è più.'

function ware(guest: Captive): Ware {
  const { source, ...shown } = guest
  const c = (source as Captured | undefined)?.creature
  const vitals =
    guest.kind === 'creature' && c
      ? { health: c.health, energy: c.energy, hydration: c.hydration }
      : undefined
  return { ...shown, genome: [...rest(guest.genome)], vitals }
}

/** Il mercato tra giocatori. L'ospite in vendita resta nel terrario di chi vende, dove continua a
 * invecchiare; con la vendita passa a chi compra. I crediti di un'offerta sono messi da parte
 * subito e tornano indietro se non va in porto. Il mondo non cambia: nessuna mossa da registrare. */
export class Market {
  /** Giocatori con crediti, ospiti o movimenti cambiati dall'ultima pubblicazione. */
  touched = new Set<number>()
  dirty = false
  private cache?: { at: number; cards: Card[] }
  private players: Players

  constructor(players: Players) {
    this.players = players
    players.db.exec(`
      create table if not exists listings (
        id integer primary key autoincrement, seller integer not null, guest integer not null,
        species text not null, mode text not null, price integer not null, created integer not null, expires integer not null,
        unique (seller, guest));
      create table if not exists offers (
        listing integer not null, buyer integer not null, amount integer not null, at integer not null,
        primary key (listing, buyer));
      create table if not exists sales (
        id integer primary key autoincrement, species text not null, kind text not null,
        price integer not null, at integer not null, seller integer not null, buyer integer not null);
      create index if not exists sales_species on sales (species, kind);
      create table if not exists news (
        id integer primary key autoincrement, player integer not null, text text not null,
        about text not null default '', at integer not null, seen integer not null default 0);
      create index if not exists news_player on news (player);
    `)
  }

  private get db() {
    return this.players.db
  }
  private row(id: number) {
    return this.db.prepare('select * from listings where id = ?').get(id) as Row | undefined
  }
  private rows() {
    return this.db.prepare('select * from listings order by id desc').all() as Row[]
  }
  private bids(id: number) {
    return this.db
      .prepare(
        `select o.buyer, p.name, o.amount, o.at from offers o join players p on p.id = o.buyer
         where o.listing = ? order by o.amount desc, o.at`,
      )
      .all(id) as { buyer: number; name: string; amount: number; at: number }[]
  }
  private guest(player: number, id: number) {
    return this.players.state(player).terrarium.find((g) => g.id === id)
  }
  private free(player: number) {
    return room(this.players.state(player).terrarium.length)
  }
  private name(player: number) {
    return (this.db.prepare('select name from players where id = ?').get(player) as { name: string }).name
  }
  private pay(player: number, amount: number) {
    this.db.prepare('update players set credits = credits + ? where id = ?').run(amount, player)
    this.touched.add(player)
  }
  /** Aggiunge un movimento. Con `about` prende il posto del precedente sullo stesso argomento. */
  private tell(player: number, text: string, now: number, about = '') {
    if (about) this.db.prepare('delete from news where player = ? and about = ?').run(player, about)
    this.db
      .prepare('insert into news (player, text, about, at) values (?, ?, ?, ?)')
      .run(player, text, about, now)
    this.db
      .prepare(
        `delete from news where player = ? and id not in
         (select id from news where player = ? order by id desc limit ?)`,
      )
      .run(player, player, trade.news)
    this.touched.add(player)
  }
  /** Toglie un'offerta e restituisce i crediti messi da parte. Restituisce falso se non c'era. */
  private refund(listing: number, buyer: number) {
    const bid = this.db
      .prepare('delete from offers where listing = ? and buyer = ? returning amount')
      .get(listing, buyer) as { amount: number } | undefined
    if (bid) this.pay(buyer, bid.amount)
    return bid?.amount
  }
  /** Chiude un annuncio e rimborsa le offerte rimaste, dicendo il perché a chi le aveva fatte. */
  private shut(l: Row, why: string, now: number) {
    for (const { buyer } of this.bids(l.id)) {
      const amount = this.refund(l.id, buyer)
      this.tell(buyer, `${why} I tuoi ${amount} crediti sono tornati.`, now)
    }
    this.db.prepare('delete from listings where id = ?').run(l.id)
    this.touched.add(l.seller)
  }

  selling(player: number, guest: number) {
    return !!this.db.prepare('select 1 from listings where seller = ? and guest = ?').get(player, guest)
  }
  seller(id: unknown) {
    return Number.isInteger(id) ? this.row(id as number)?.seller : undefined
  }
  unread(player: number) {
    const { n } = this.db
      .prepare('select count(*) as n from news where player = ? and seen = 0')
      .get(player) as { n: number }
    return n
  }
  read(player: number) {
    this.db.prepare('update news set seen = 1 where player = ?').run(player)
  }

  /** Chiude gli annunci scaduti e quelli il cui ospite non c'è più. */
  sweep(now: number) {
    for (const l of this.rows()) {
      const guest = this.guest(l.seller, l.guest)
      if (guest && now < l.expires) continue
      this.players.transaction(() => {
        this.shut(
          l,
          guest
            ? `L’annuncio per ${l.species} è scaduto.`
            : `La ${l.species} per cui avevi fatto un’offerta è morta.`,
          now,
        )
        this.tell(
          l.seller,
          guest
            ? `L’annuncio per ${l.species} è scaduto: resta nel tuo terrario.`
            : `La ${l.species} che avevi messo in vendita è morta: l’annuncio è chiuso.`,
          now,
        )
      })
      this.dirty = true
    }
  }

  /** Esegue una richiesta. Restituisce il motivo se non si può, altrimenti niente. */
  perform(player: number, deal: Exclude<Deal, { do: 'open' | 'close' }>, now: number): string {
    this.sweep(now)
    const refused = this.players.transaction(() => this.decide(player, deal, now))
    if (!refused) this.dirty = true
    return refused
  }
  // Ogni controllo viene prima della prima scrittura: un rifiuto non lascia nulla a metà.
  private decide(player: number, deal: Exclude<Deal, { do: 'open' | 'close' }>, now: number): string {
    if (deal.do === 'sell') {
      const { mode, price } = deal
      if (mode !== 'fixed' && mode !== 'offers') return 'Scegli come vendere.'
      if (!priced(price)) return range
      const guest = this.guest(player, deal.guest)
      if (!guest) return 'Non è più nel tuo terrario.'
      if (this.selling(player, guest.id)) return 'È già in vendita.'
      this.db
        .prepare(
          'insert into listings (seller, guest, species, mode, price, created, expires) values (?, ?, ?, ?, ?, ?, ?)',
        )
        .run(player, guest.id, guest.species, mode, price, now, now + trade.hours[mode] * HOUR)
      return ''
    }
    const l = Number.isInteger(deal.id) ? this.row(deal.id) : undefined
    const guest = l && this.guest(l.seller, l.guest)
    if (!l || !guest) return gone
    const { species } = guest

    if (deal.do === 'retract') return this.refund(l.id, player) === undefined ? 'Non hai offerte qui.' : ''
    if (deal.do === 'withdraw' || deal.do === 'accept' || deal.do === 'reject') {
      if (l.seller !== player) return 'Questo annuncio non è tuo.'
      if (deal.do === 'withdraw') {
        this.shut(l, `${this.name(player)} ha ritirato l’annuncio per ${species}.`, now)
        return ''
      }
      const bid = this.bids(l.id).find((b) => b.buyer === deal.buyer)
      if (!bid) return 'Questa offerta è stata ritirata.'
      if (deal.do === 'reject') {
        this.refund(l.id, bid.buyer)
        this.tell(
          bid.buyer,
          `${this.name(player)} ha rifiutato la tua offerta per ${species}. I tuoi ${bid.amount} crediti sono tornati.`,
          now,
        )
        return ''
      }
      if (bid.amount !== deal.amount) return 'L’offerta è cambiata: controlla la cifra.'
      if (!this.free(bid.buyer))
        return `Il terrario di ${bid.name} è pieno: puoi aspettare che si liberi o scegliere un’altra offerta.`
      // I crediti di questa offerta sono già da parte: non si restituiscono, vanno a chi vende.
      this.db.prepare('delete from offers where listing = ? and buyer = ?').run(l.id, bid.buyer)
      this.hand(l, guest, bid.buyer, bid.amount, now)
      return ''
    }

    if (l.seller === player) return 'È un tuo annuncio.'
    const { credits } = this.players.state(player)
    if (deal.do === 'buy') {
      if (l.mode !== 'fixed') return 'Qui si vende con offerte.'
      if (!this.free(player)) return 'Il tuo terrario è pieno: prima libera un posto.'
      if (credits < l.price) return 'Non hai abbastanza crediti.'
      this.pay(player, -l.price)
      this.hand(l, guest, player, l.price, now)
      return ''
    }
    if (deal.do === 'offer') {
      if (l.mode !== 'offers') return 'Qui il prezzo è fisso.'
      if (!priced(deal.amount)) return range
      if (deal.amount < l.price) return `L’offerta minima è ${l.price} crediti.`
      const held = this.bids(l.id).find((b) => b.buyer === player)?.amount ?? 0
      if (held === deal.amount) return 'Hai già offerto questa cifra.'
      if (credits + held < deal.amount) return 'Non hai abbastanza crediti.'
      this.refund(l.id, player)
      this.pay(player, -deal.amount)
      this.db
        .prepare('insert into offers (listing, buyer, amount, at) values (?, ?, ?, ?)')
        .run(l.id, player, deal.amount, now)
      this.tell(
        l.seller,
        `${this.name(player)} offre ${deal.amount} crediti per ${species}.`,
        now,
        `offer:${l.id}:${player}`,
      )
      return ''
    }
    return 'Richiesta sconosciuta.'
  }

  /** Consegna l'ospite a chi ha già pagato e i crediti, meno la commissione, a chi vende. */
  private hand(l: Row, guest: Captive, buyer: number, price: number, now: number) {
    const rows = this.db.prepare('select id, data from terrarium where player = ?').all(l.seller) as {
      id: number
      data: Uint8Array
    }[]
    const row = rows.find((r) => (deserialize(r.data) as Captive).id === guest.id)!
    this.db.prepare('delete from terrarium where id = ?').run(row.id)
    this.db
      .prepare('insert into terrarium (player, kind, species, captured, data) values (?, ?, ?, ?, ?)')
      .run(buyer, guest.kind, guest.species, now, serialize(guest))
    // La serra di chi compra riparte da adesso con le scorte che aveva.
    const habitat = {
      ...(this.players.state(buyer).habitat ?? createHabitat()),
      updated: now,
      back: undefined,
      lost: undefined,
    }
    this.db.prepare('update players set habitat = ? where id = ?').run(JSON.stringify(habitat), buyer)
    this.pay(l.seller, price - fee(price))
    this.db
      .prepare('insert into sales (species, kind, price, at, seller, buyer) values (?, ?, ?, ?, ?, ?)')
      .run(guest.species, guest.kind, price, now, l.seller, buyer)
    const what = (guest.kind === 'egg' ? 'un uovo di ' : '') + guest.species
    const [from, to] = [this.name(l.seller), this.name(buyer)]
    this.shut(l, `${from} ha venduto ${what} a un altro naturalista.`, now)
    this.tell(
      l.seller,
      `Hai venduto ${what} a ${to}: ${price - fee(price)} crediti, tolta la commissione.`,
      now,
    )
    this.tell(buyer, `Hai comprato ${what} da ${from} per ${price} crediti: è nel tuo terrario.`, now)
  }

  // Le schede si ricalcolano solo quando qualcosa cambia, o dopo qualche secondo per età e salute.
  private cards(now: number) {
    if (this.cache && !this.dirty && now - this.cache.at < 10_000) return this.cache.cards
    const cards: Card[] = []
    for (const row of this.rows()) {
      const guest = this.guest(row.seller, row.guest)
      if (!guest) continue
      const last = this.db
        .prepare('select price, at from sales where species = ? and kind = ? order by id desc limit 1')
        .get(guest.species, guest.kind) as Listing['last']
      cards.push({
        row,
        seller: this.name(row.seller),
        ware: ware(guest),
        bids: this.bids(row.id).map((b) => ({ ...b, room: this.free(b.buyer) })),
        last: last && { ...last },
      })
    }
    this.cache = { at: now, cards }
    return cards
  }
  /** Da chiamare quando i cambiamenti vanno mostrati: le schede ripartono da capo. */
  refresh() {
    this.dirty = false
    this.cache = undefined
    const touched = new Set(this.touched)
    this.touched.clear()
    return touched
  }

  /** Il mercato visto da un giocatore. */
  board(player: number, now = Date.now()): Board {
    const listings = this.cards(now).map(({ row, seller, ware, bids, last }): Listing => {
      const { id, mode, price, created, expires } = row,
        mine = row.seller === player
      return {
        ...{ id, seller, mine, mode, price, created, expires, ware, last },
        offers: bids.length,
        best: bids[0]?.amount ?? 0,
        offer: bids.find((b) => b.buyer === player)?.amount ?? 0,
        bids: mine ? bids : undefined,
      }
    })
    const news = this.db
      .prepare('select id, text, at, seen from news where player = ? order by id desc')
      .all(player) as (Omit<News, 'seen'> & { seen: number })[]
    return { listings, news: news.map((n) => ({ ...n, seen: !!n.seen })) }
  }
}
