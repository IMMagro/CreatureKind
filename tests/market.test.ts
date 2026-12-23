import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { Market } from '../server/market.ts'
import { Players } from '../server/players.ts'
import { start } from '../server/main.ts'
import { fee, trade, type Deal, type Mode } from '../src/market.ts'
import { rules, type Captive, type Kind } from '../src/player.ts'

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 0, 10, 12)
type Ask = Exclude<Deal, { do: 'open' | 'close' }>

// Un ospite finto ma completo: ciò che sta in `internal` non deve mai uscire dal server.
const SECRET = 'cervello-segreto'
function guest(id: number, kind: Kind = 'creature', species = 'Specie ' + (id % 3)): Captive {
  const genome = [
    { type: 'core' as const, x: 0, y: 0, radius: 0.5, elasticity: 0.5, adhesion: 0.5 },
    { type: 'eye' as const, x: 1, y: 0, radius: 0.5, elasticity: 0.5, adhesion: 0.5 },
  ]
  const shown = {
    id,
    species,
    color: 0x336699,
    genome,
    cells: genome,
    growth: 1,
    age: 100,
    maxAge: 100_000,
    longevity: 1,
    generation: 3,
    parent: 1,
    father: 2,
    stage: 'Giovane',
    vigor: 1,
    hybrid: false,
    aquatic: 0.2,
    x: 10,
    y: 20,
  }
  const creature = { ...shown, health: 90, energy: 80, hydration: 70 }
  const egg = { id, born: 0, hatch: 900, color: shown.color, species, parent: 1, father: 2, x: 10, y: 20 }
  const internal = { brain: { weights: [SECRET] }, experience: { memory: [1, 2, 3] } }
  return { ...shown, kind, caught: 5, source: { creature, internal, ...(kind === 'egg' && { egg, at: 5 }) } }
}

// Un mercato in memoria con un giocatore per nome.
function fair(...names: string[]) {
  const players = new Players(':memory:')
  const market = new Market(players)
  const ids = names.map((name) => (players.login(name) as { id: number }).id)
  // Di una specie in pericolo: la cattura è gratis e i crediti restano quelli di partenza.
  const give = (player: number, captive: Captive, now = T0) =>
    players.keep(player, captive, true, 1, { take: captive.id, kind: captive.kind, text: '' }, now)
  const credits = (player: number) => players.state(player).credits
  const guests = (player: number) => players.state(player).terrarium.map((g) => g.id)
  const purse = (player: number, amount: number) =>
    players.db.prepare('update players set credits = ? where id = ?').run(amount, player)
  const ok = (player: number, deal: Ask, now = T0) => assert.equal(market.perform(player, deal, now), '')
  const no = (player: number, deal: unknown, why: RegExp, now = T0) => {
    const before = everything(players)
    assert.match(market.perform(player, deal as Ask, now), why)
    assert.deepEqual(everything(players), before, 'un rifiuto non cambia nulla')
  }
  const sell = (player: number, id: number, mode: Mode, price: number, now = T0) => {
    ok(player, { do: 'sell', guest: id, mode, price }, now)
    return market.board(player).listings[0].id
  }
  const news = (player: number) => market.board(player).news.map((n) => n.text)
  return { players, market, ids, give, credits, guests, purse, ok, no, sell, news }
}
const everything = ({ db }: Players) =>
  ['players', 'terrarium', 'listings', 'offers', 'sales', 'news'].map((t) =>
    db.prepare(`select * from ${t} order by 1, 2`).all(),
  )
// I crediti dei giocatori, quelli messi da parte e quelli persi in commissioni.
function wealth({ db }: Players) {
  const sum = (sql: string) => (db.prepare(sql).get() as { n: number | null }).n ?? 0
  const sales = db.prepare('select price from sales').all() as { price: number }[]
  return (
    sum('select sum(credits) as n from players') +
    sum('select sum(amount) as n from offers') +
    sales.reduce((n, s) => n + fee(s.price), 0)
  )
}

test('La commissione è il dieci per cento arrotondato in su, per ogni prezzo ammesso', () => {
  for (let price = trade.min; price <= trade.max; price++) assert.equal(fee(price), Math.ceil(price / 10))
})

test('Prezzo fisso: il primo che accetta paga, riceve l’ospite e la commissione è di chi vende', () => {
  const { players, market, ids, give, credits, guests, ok, no, sell, news } = fair('Anna', 'Bruno', 'Carla')
  const [anna, bruno, carla] = ids
  give(anna, guest(7))
  const id = sell(anna, 7, 'fixed', 25)
  // In vendita ma ancora nel terrario di chi vende.
  assert.deepEqual(guests(anna), [7])
  assert.ok(market.selling(anna, 7))
  const [listing] = market.board(bruno).listings
  assert.equal(listing.seller, 'Anna')
  assert.equal(listing.mine, false)
  assert.equal(listing.expires - listing.created, 72 * HOUR)
  no(anna, { do: 'sell', guest: 7, mode: 'offers', price: 30 }, /già in vendita/)
  no(anna, { do: 'buy', id }, /tuo annuncio/)
  no(bruno, { do: 'offer', id, amount: 30 }, /fisso/)
  no(bruno, { do: 'withdraw', id }, /non è tuo/)
  const before = wealth(players)
  const original = players.state(anna).terrarium[0]
  ok(bruno, { do: 'buy', id })
  assert.equal(credits(bruno), rules.start - 25)
  assert.equal(credits(anna), rules.start + 25 - 3)
  assert.equal(wealth(players), before)
  assert.deepEqual(guests(anna), [])
  // Passa tutto, cervello compreso: chi compra deve poterla rimettere nel mondo.
  assert.deepEqual(players.state(bruno).terrarium, [original])
  assert.ok(!market.selling(anna, 7) && !market.selling(bruno, 7))
  no(carla, { do: 'buy', id }, /non c’è più/)
  assert.match(news(anna)[0], /venduto Specie 1 a Bruno: 22 crediti/)
  assert.match(news(bruno)[0], /comprato Specie 1 da Anna per 25 crediti/)
  // Chi ha comprato può rivendere, e l'annuncio nuovo mostra l'ultimo prezzo della specie.
  sell(bruno, 7, 'offers', 5)
  assert.equal(market.board(carla).listings[0].last?.price, 25)
})

test('Chi compra deve avere un posto libero e abbastanza crediti', () => {
  const { ids, give, no, sell, purse, ok, guests } = fair('Anna', 'Bruno', 'Carla')
  const [anna, bruno, carla] = ids
  give(anna, guest(1))
  give(bruno, guest(2))
  const id = sell(anna, 1, 'fixed', rules.start)
  no(bruno, { do: 'buy', id }, /pieno/)
  purse(carla, rules.start - 1)
  no(carla, { do: 'buy', id }, /abbastanza crediti/)
  purse(carla, rules.start)
  ok(carla, { do: 'buy', id })
  assert.deepEqual([anna, bruno, carla].map(guests), [[], [2], [1]])
})

test('Offerte: crediti messi da parte, rilanci, ritiro, rifiuto e scelta di chi vende', () => {
  const { players, market, ids, give, credits, guests, ok, no, sell, purse, news } = fair(...'ABCDE')
  const [a, b, c, d, e] = ids
  give(a, guest(4))
  const id = sell(a, 4, 'offers', 10)
  assert.equal(market.board(b).listings[0].expires, T0 + 24 * HOUR)
  const before = wealth(players)
  no(b, { do: 'buy', id }, /offerte/)
  no(b, { do: 'offer', id, amount: 9 }, /minima è 10/)
  no(b, { do: 'offer', id, amount: rules.start + 1 }, /abbastanza crediti/)
  no(a, { do: 'offer', id, amount: 20 }, /tuo annuncio/)
  no(b, { do: 'retract', id }, /Non hai offerte/)
  ok(b, { do: 'offer', id, amount: 40 })
  assert.equal(credits(b), rules.start - 40)
  // Il rilancio conta anche i crediti già messi da parte e sostituisce l'offerta di prima.
  ok(b, { do: 'offer', id, amount: rules.start })
  assert.equal(credits(b), 0)
  ok(c, { do: 'offer', id, amount: 20 })
  ok(d, { do: 'offer', id, amount: 30 })
  ok(e, { do: 'offer', id, amount: 15 })
  assert.equal(wealth(players), before)
  // Le offerte una per una le vede solo chi vende; gli altri quante sono, la più alta e la propria.
  assert.deepEqual(
    market.board(a).listings[0].bids!.map((x) => [x.name, x.amount, x.room]),
    [
      ['B', rules.start, true],
      ['D', 30, true],
      ['C', 20, true],
      ['E', 15, true],
    ],
  )
  const seen = market.board(c).listings[0]
  assert.deepEqual([seen.offers, seen.best, seen.offer, seen.bids], [4, rules.start, 20, undefined])
  ok(b, { do: 'retract', id })
  assert.equal(credits(b), rules.start)
  no(a, { do: 'accept', id, buyer: b }, /ritirata/)
  no(c, { do: 'accept', id, buyer: c }, /non è tuo/)
  no(c, { do: 'reject', id, buyer: d }, /non è tuo/)
  ok(a, { do: 'reject', id, buyer: e })
  assert.equal(credits(e), rules.start)
  assert.match(news(e)[0], /rifiutato.*15 crediti sono tornati/)
  // Il terrario di chi ha offerto si è riempito: non si può accettare, ma l'offerta resta.
  give(d, guest(5))
  no(a, { do: 'accept', id, buyer: d, amount: 30 }, /pieno/)
  assert.equal(market.board(a).listings[0].bids!.find((x) => x.buyer === d)!.room, false)
  // Prezzo pagato: l'offerta, anche se nel frattempo chi compra ha speso tutto il resto.
  const spent = credits(c)
  purse(c, 0)
  // Se la cifra è cambiata mentre chi vende leggeva, non si vende a sorpresa.
  no(a, { do: 'accept', id, buyer: c, amount: 21 }, /cambiata/)
  ok(a, { do: 'accept', id, buyer: c, amount: 20 })
  assert.deepEqual([a, b, c, d, e].map(credits), [rules.start + 18, rules.start, 0, rules.start, rules.start])
  assert.equal(wealth(players), before - spent)
  assert.deepEqual([a, b, c, d, e].map(guests), [[], [], [4], [5], []])
  assert.match(news(d)[0], /30 crediti sono tornati/)
  assert.deepEqual(market.board(a).listings, [])
})

test('Ritiro e scadenza chiudono l’annuncio, restituiscono le offerte e lasciano l’ospite dov’è', () => {
  const { players, market, ids, give, credits, guests, ok, no, sell, news } = fair('Anna', 'Bruno')
  const [anna, bruno] = ids
  give(anna, guest(3))
  const first = sell(anna, 3, 'offers', 10)
  ok(bruno, { do: 'offer', id: first, amount: 30 })
  ok(anna, { do: 'withdraw', id: first })
  assert.equal(credits(bruno), rules.start)
  assert.match(news(bruno)[0], /Anna ha ritirato/)
  // Un annuncio nuovo ha un numero nuovo: chi guardava il vecchio non può agire su questo.
  const second = sell(anna, 3, 'offers', 10)
  assert.notEqual(second, first)
  no(bruno, { do: 'offer', id: first, amount: 10 }, /non c’è più/)
  ok(bruno, { do: 'offer', id: second, amount: 30 })
  market.sweep(T0 + 24 * HOUR - 1)
  assert.equal(credits(bruno), rules.start - 30)
  market.sweep(T0 + 24 * HOUR)
  assert.equal(credits(bruno), rules.start)
  assert.deepEqual(guests(anna), [3])
  assert.deepEqual(market.board(bruno).listings, [])
  // Anche senza il controllo periodico, a un annuncio scaduto non si compra più.
  const third = sell(anna, 3, 'fixed', 10)
  assert.match(market.perform(bruno, { do: 'buy', id: third }, T0 + 72 * HOUR), /non c’è più/)
  assert.equal(credits(bruno), rules.start)
  assert.deepEqual(guests(anna), [3])
  assert.equal(wealth(players), 2 * rules.start)
})

test('L’ospite in vendita continua a invecchiare e, se muore, le offerte tornano indietro', () => {
  const { players, market, ids, give, credits, guests, ok, no, sell, news } = fair('Anna', 'Bruno')
  const [anna, bruno] = ids
  give(anna, guest(6))
  // L'età cambia già dopo un'ora, e la scheda sul mercato la segue.
  const id = sell(anna, 6, 'offers', 10)
  ok(bruno, { do: 'offer', id, amount: 20 })
  players.tend(anna, 1, 10, T0 + HOUR)
  const { ware } = market.board(bruno).listings[0]
  assert.ok(ware.age > 100)
  assert.ok(ware.vitals!.hydration > 70)
  // Le ciotole restano vuote per giorni: l'annuncio qui è tenuto aperto apposta.
  players.db.prepare('update listings set expires = ?').run(T0 + 99 * 24 * HOUR)
  const late = T0 + 9 * 24 * HOUR
  assert.ok(players.tend(anna, 1, 20, late).buried)
  assert.deepEqual(market.board(bruno).listings, [])
  assert.match(market.perform(anna, { do: 'accept', id, buyer: bruno, amount: 1 }, late), /non c’è più/)
  assert.equal(credits(bruno), rules.start)
  assert.equal(credits(anna), rules.start)
  assert.deepEqual([anna, bruno].map(guests), [[], []])
  assert.ok(news(anna)[0].includes('morta') && news(bruno)[0].includes('20 crediti sono tornati'))
  no(bruno, { do: 'retract', id }, /non c’è più/, late)
})

test('La serra di chi compra riparte dalla consegna: l’ospite non sconta il tempo in cui era vuota', () => {
  const { players, ids, give, ok, sell } = fair('Anna', 'Bruno')
  const [anna, bruno] = ids
  // La serra di Bruno è ferma da un mese.
  players.tend(bruno, 1, 0, T0 - 30 * 24 * HOUR)
  give(anna, guest(8))
  ok(bruno, { do: 'buy', id: sell(anna, 8, 'fixed', 5) })
  assert.equal(players.tend(bruno, 1, 0, T0 + 60_000).buried, undefined)
  const { terrarium, habitat } = players.state(bruno)
  assert.equal(habitat!.updated, T0 + 60_000)
  assert.ok(terrarium[0].age - 100 < 60)
  assert.equal(players.captive().get(terrarium[0].species), 1)
})

test('Il cervello non compare mai nel tabellone, né per le creature né per le uova', () => {
  const { market, ids, give, ok, sell } = fair('Anna', 'Bruno', 'Carla')
  const [anna, bruno, carla] = ids
  give(anna, guest(1))
  give(bruno, guest(2, 'egg'))
  sell(anna, 1, 'fixed', 10)
  const id = sell(bruno, 2, 'offers', 10)
  ok(carla, { do: 'offer', id, amount: 12 })
  for (const p of ids) {
    const board = market.board(p)
    assert.equal(board.listings.length, 2)
    assert.doesNotMatch(JSON.stringify(board), new RegExp(`${SECRET}|internal|brain|experience|source`))
  }
  const [egg, creature] = market.board(carla).listings
  assert.equal(egg.ware.vitals, undefined)
  assert.deepEqual(creature.ware.vitals, { health: 90, energy: 80, hydration: 70 })
  // Un uovo passa di mano con l'attesa già fatta.
  ok(bruno, { do: 'accept', id, buyer: carla, amount: 12 })
  assert.match(market.board(carla).news[0].text, /un uovo di/)
})

test('Le richieste malformate si rifiutano senza toccare nulla', () => {
  const { ids, give, no, sell } = fair('Anna', 'Bruno')
  const [anna, bruno] = ids
  give(anna, guest(1))
  const numbers = [undefined, null, '10', 10.5, -10, 0, 4, 10_000, 1e300, NaN, Infinity, [10], { n: 10 }]
  for (const price of numbers) no(anna, { do: 'sell', guest: 1, mode: 'fixed', price }, /prezzo va da/)
  for (const mode of [undefined, 'hours', '__proto__', 'constructor', ['fixed'], 1])
    no(anna, { do: 'sell', guest: 1, mode, price: 10 }, /come vendere/)
  for (const id of [undefined, '1', 2, -1, null, [1]])
    no(anna, { do: 'sell', guest: id, mode: 'fixed', price: 10 }, /Non è più/)
  const id = sell(anna, 1, 'offers', 5)
  for (const amount of numbers) no(bruno, { do: 'offer', id, amount }, /prezzo va da/)
  for (const verb of ['buy', 'offer', 'retract', 'withdraw', 'accept', 'reject'])
    for (const wrong of [undefined, null, String(id), id + 0.5, 1e300, -1, [id], { id }, true])
      no(bruno, { do: verb, id: wrong, amount: 10, buyer: bruno }, /non c’è più/)
  for (const buyer of [undefined, null, String(bruno), 1e300, -1, anna, {}])
    no(anna, { do: 'accept', id, buyer }, /ritirata/)
  for (const verb of [undefined, null, '', 'constructor', 7, {}]) no(bruno, { do: verb, id }, /sconosciuta/)
})

test('Se qualcosa si rompe a metà di una vendita non resta traccia di niente', () => {
  const { players, ids, give, sell, market, ok } = fair('Anna', 'Bruno')
  const [anna, bruno] = ids
  give(anna, guest(1))
  const id = sell(anna, 1, 'fixed', 10)
  const before = everything(players)
  // L'ultima scrittura della consegna fallisce, quando ospite e crediti sono già passati di mano.
  players.db.exec(`create trigger broken before insert on news begin select raise(abort, 'rotto'); end`)
  assert.throws(() => market.perform(bruno, { do: 'buy', id }, T0), /rotto/)
  assert.deepEqual(everything(players), before)
  players.db.exec('drop trigger broken')
  ok(bruno, { do: 'buy', id })
})

// Numeri a caso ma sempre gli stessi, a partire da un seme.
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32
  }
}

// Chi compare più volte capita più spesso.
const chances = [
  ...(['sell', 'sell', 'buy', 'buy', 'offer', 'offer', 'offer', 'accept', 'accept', 'reject'] as const),
  ...(['withdraw', 'retract', 'catch', 'catch', 'release', 'food', 'tend', 'tend', 'sweep'] as const),
]
const modes: Mode[] = ['fixed', 'offers']

test('Su migliaia di operazioni a caso i crediti si conservano e nessun ospite è doppio o perduto', () => {
  for (const seed of [1, 42, 2026]) {
    const { players, market, ids, give } = fair(...'ABCDEFGH')
    const random = dice(seed)
    const below = (n: number) => Math.floor(random() * n)
    const pick = <T>(list: readonly T[]) => list[below(list.length)]
    const alive = new Set<number>()
    const total = ids.length * rules.start
    const done: Record<string, number> = {}
    const count = (what: string) => (done[what] = (done[what] ?? 0) + 1)
    let now = T0,
      next = 1,
      eaten = 0
    for (let step = 0; step < 2500; step++) {
      // Di solito passano pochi minuti; ogni tanto giorni interi, e qualche ospite muore di fame.
      now += random() < 0.02 ? below(6 * 24 * HOUR) : below(HOUR / 6)
      const player = pick(ids)
      const terrarium = players.state(player).terrarium
      const listings = market.board(player).listings
      const what = pick(chances)
      const label = `seme ${seed}, passo ${step}, ${what}`
      if (what === 'catch') {
        // Qualche serra resta sempre vuota, altrimenti nessuno potrebbe comprare.
        if (terrarium.length < rules.capacity && alive.size < 5) {
          give(player, guest(next, random() < 0.2 ? 'egg' : 'creature'), now)
          alive.add(next++)
        }
      } else if (what === 'release') {
        const [mine] = terrarium
        // Come fa il server: un ospite in vendita non si libera.
        if (mine && random() < 0.3 && !market.selling(player, mine.id)) {
          players.take(player, mine.id, 1, step, { bury: mine.id, text: '' })
          alive.delete(mine.id)
        }
      } else if (what === 'tend' || what === 'food') {
        for (const supply of what === 'food' ? (['water', 'food'] as const) : [undefined]) {
          const before = players.state(player).credits
          const { buried } = players.tend(player, 1, step, now, { supply })
          eaten += before - players.state(player).credits
          if (buried && 'bury' in buried.move) {
            alive.delete(buried.move.bury)
            count('morte')
          }
        }
      } else if (what === 'sweep') market.sweep(now)
      else {
        // Quasi sempre una richiesta sensata, a volte una su un annuncio, un prezzo o un giocatore a caso.
        const id = random() < 0.9 ? (pick(listings)?.id ?? 1) : below(400)
        const waiting = players.db
          .prepare(
            'select l.id, l.seller, o.buyer, o.amount from offers o join listings l on l.id = o.listing',
          )
          .all() as { id: number; seller: number; buyer: number; amount: number }[]
        const bid = random() < 0.8 ? pick(waiting) : undefined
        const buyer = bid?.buyer ?? pick(ids)
        const answers = what === 'accept' || what === 'reject'
        const actor = (answers ? bid?.seller : what === 'retract' && bid?.buyer) || player
        const ask: Ask =
          what === 'sell'
            ? { do: what, guest: terrarium[0]?.id ?? 0, mode: pick(modes), price: 3 + below(30) }
            : what === 'offer'
              ? { do: what, id, amount: 3 + below(60) }
              : what === 'accept'
                ? { do: what, id: bid?.id ?? id, buyer, amount: bid?.amount ?? 5 }
                : what === 'reject'
                  ? { do: what, id: bid?.id ?? id, buyer }
                  : { do: what, id: what === 'retract' ? (bid?.id ?? id) : id }
        market.sweep(now)
        const before = everything(players)
        const refused = market.perform(actor, ask, now)
        if (refused) assert.deepEqual(everything(players), before, label)
        else count(what)
      }
      assert.equal(wealth(players) + eaten, total, label)
      const found = ids.flatMap((p) => {
        const { credits, terrarium } = players.state(p)
        assert.ok(credits >= 0 && Number.isInteger(credits), label)
        assert.ok(terrarium.length <= rules.capacity, label)
        return terrarium.map((g) => g.id)
      })
      assert.deepEqual(
        found.sort((a, b) => a - b),
        [...alive].sort((a, b) => a - b),
        label,
      )
      const orphans = 'select count(*) as n from offers where listing not in (select id from listings)'
      assert.equal((players.db.prepare(orphans).get() as { n: number }).n, 0, label)
    }
    // Chiusi tutti gli annunci non resta nulla in sospeso.
    market.sweep(now + 100 * HOUR)
    assert.equal(everything(players)[2].length + everything(players)[3].length, 0)
    assert.equal(wealth(players) + eaten, total)
    // La sequenza deve aver provato davvero ogni caso.
    for (const what of ['sell', 'buy', 'offer', 'accept', 'reject', 'withdraw', 'retract', 'morte'])
      assert.ok(done[what] >= 3, `seme ${seed}: ${what} ${done[what]}`)
  }
})

// Un giocatore finto: invia messaggi e aspetta la prima risposta che soddisfa una condizione.
async function player(port: number) {
  const socket = new WebSocket(`ws://localhost:${port}/world`)
  const inbox: Record<string, any>[] = []
  const all: string[] = []
  socket.on('message', (raw) => {
    all.push(String(raw))
    inbox.push(JSON.parse(String(raw)))
  })
  await new Promise((resolve) => socket.on('open', resolve))
  const wait = async (match: (m: Record<string, any>) => boolean) => {
    const until = Date.now() + 3000
    while (Date.now() < until) {
      const i = inbox.findIndex(match)
      if (i >= 0) return inbox.splice(i, 1)[0]
      await new Promise((r) => setTimeout(r, 20))
    }
    throw new Error('Nessuna risposta')
  }
  const ask = (data: unknown, match: (m: Record<string, any>) => boolean) => {
    socket.send(JSON.stringify(data))
    return wait(match)
  }
  return { socket, ask, wait, all }
}
const result = (action: string) => (m: Record<string, any>) => m.result?.action === action

test('Una vendita attraverso il server resta tale anche dopo un arresto brusco', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  let server = await start(0, file, 42)
  try {
    const anna = await player(server.port)
    const bruno = await player(server.port)
    assert.equal((await bruno.ask({ market: { do: 'open' } }, result('login'))).result.ok, false)
    const a = (await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login
    const b = (await bruno.ask({ login: { name: 'Bruno' } }, (m) => m.login)).login
    // Una specie che era numerosa ed è ridotta a pochi individui: la cattura è gratis.
    const c = server.host.sim.creatures[0]
    server.host.chronicle.catalog.species.get(c.species)!.peak = 50
    const view = { x: c.x - 100, y: c.y - 100, w: 200, h: 200 }
    anna.socket.send(JSON.stringify({ view }))
    assert.ok((await anna.ask({ capture: c.id }, result('capture'))).result.ok)
    assert.deepEqual((await bruno.ask({ market: { do: 'open' } }, (m) => m.market)).market.listings, [])
    // Richieste senza senso: nessuna risposta o un rifiuto, e il server resta in piedi.
    for (const market of [null, 7, 'open', [], {}, { do: 'buy' }, { do: 'accept', id: 1, buyer: { x: 1 } }])
      bruno.socket.send(JSON.stringify({ market }))
    const sell = { do: 'sell', guest: c.id, mode: 'fixed', price: 20 }
    assert.ok((await anna.ask({ market: sell }, result('market'))).result.ok)
    // Bruno ha il mercato aperto: il tabellone nuovo arriva da solo, senza il cervello.
    const { listings } = (await bruno.wait((m) => m.market?.listings.length)).market
    assert.equal(listings[0].ware.id, c.id)
    assert.ok(listings[0].ware.vitals.health > 0)
    assert.equal(listings[0].ware.source, undefined)
    const release = { release: c.id, x: c.x, y: c.y }
    const held = (await anna.ask(release, result('release'))).result
    assert.equal(held.ok, false)
    assert.match(held.reason, /in vendita/)
    assert.equal(server.players.state(a.id).terrarium.length, 1)
    const bought = { market: { do: 'buy', id: listings[0].id } }
    assert.ok((await bruno.ask(bought, (m) => m.result?.deal === 'buy' && m.result.ok)).result.ok)
    const { player: purse } = await bruno.wait((m) => m.player?.terrarium.length === 1)
    assert.equal(purse.credits, rules.start - 20)
    // Anna ha il mercato chiuso ma vede subito i crediti e l'avviso da leggere.
    const paid = await anna.wait((m) => m.player?.credits === rules.start + 18)
    assert.equal(paid.player.terrarium.length, 0)
    assert.ok(paid.unread > 0)
    // Né tabellone né terrario portano fuori lo stato interno della creatura.
    const trail = [...anna.all, ...bruno.all].filter((t) => /^\{"(market|player|result)"/.test(t))
    assert.ok(trail.length > 5)
    for (const text of trail) assert.doesNotMatch(text, /"(internal|brain|experience|weights)"/)
    // Si spegne senza salvare: su disco c'è ancora il mondo di prima della cattura.
    await server.crash()
    server = await start(0, file, 42)
    const until = Date.now() + 5000
    while (server.host.behind() && Date.now() < until) await new Promise((r) => setTimeout(r, 20))
    const wild = () => server.host.sim.creatures.filter((x) => x.id === c.id).length
    const kept = (id: number) => server.players.state(id).terrarium.map((g) => g.id)
    assert.equal(wild(), 0)
    assert.deepEqual([kept(a.id), kept(b.id)], [[], [c.id]])
    assert.equal(server.players.state(a.id).credits, rules.start + 18)
    assert.equal(server.players.state(b.id).credits, rules.start - 20)
    assert.deepEqual(server.market.board(b.id).listings, [])
    // Chi vendeva non può più liberarla; chi ha comprato sì, una volta sola.
    const [seller, buyer] = [await player(server.port), await player(server.port)]
    await seller.ask({ login: { token: a.token } }, (m) => m.login)
    await buyer.ask({ login: { token: b.token } }, (m) => m.login)
    for (const p of [seller, buyer]) p.socket.send(JSON.stringify({ view }))
    assert.equal((await seller.ask(release, result('release'))).result.ok, false)
    const freed = (await buyer.ask(release, result('release'))).result
    assert.ok(freed.ok, freed.reason)
    assert.equal(wild(), 1)
    assert.deepEqual([kept(a.id), kept(b.id)], [[], []])
  } finally {
    await server.stop()
    await rm(dir, { recursive: true })
  }
})

test('Offerte ripetute non cancellano gli altri movimenti', () => {
  const { ids, give, sell, ok, no, news } = fair('Anna', 'Bruno')
  const [anna, bruno] = ids
  give(anna, guest(1))
  const id = sell(anna, 1, 'offers', 5)
  for (let i = 0; i < 30; i++) ok(bruno, { do: 'offer', id, amount: 5 + (i % 2) })
  no(bruno, { do: 'offer', id, amount: 6 }, /già offerto/)
  assert.equal(news(anna).length, 1)
  assert.match(news(anna)[0], /offre 6 crediti/)
})
