import { createServer } from 'node:http'
import type { Socket } from 'node:net'
import { randomInt } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, type WebSocket } from 'ws'
import { HZ } from '../src/engine/config.ts'
import { discover, housed, News, rescue, standing } from '../src/catalog.ts'
import { Encoder } from '../src/delta.ts'
import { family } from '../src/lineage.ts'
import { freed, refusal as denied, type Supply } from '../src/habitat.ts'
import {
  captive as describe,
  left,
  refusal,
  refusals,
  rules,
  type Captive,
  type Kind,
} from '../src/player.ts'
import type { Captured, Creature, Egg } from '../src/engine/simulation.ts'
import { Archive } from './archive.ts'
import { WorldHost, type Move } from './world.ts'
import { adminFrom, allowed, local, shelve, type Admin } from './renew.ts'
import { activity, clampView, frame, inside, overview, totals, type Rect } from './view.ts'
import { Players, type Account } from './players.ts'
import { Births, household, limits, limitsFrom, type Limits } from './limits.ts'
import { Market } from './market.ts'
import type { Deal } from '../src/market.ts'

const databaseOf = (file: string) => file.replace(/\.bin$/, '') + '.db'
const renewRefusals = {
  token: 'Serve la chiave di amministrazione del server.',
  local: 'Solo chi gioca dal computer del server può farlo ripartire.',
  disabled:
    'Questo server non permette di far nascere un mondo nuovo: va avviato con CK_ADMIN_TOKEN o --locale.',
}
// Messaggi al secondo concessi a ogni collegamento, con una piccola riserva per le raffiche:
// il gioco ne manda pochi (la vista ogni 150 ms, i clic). Quelli in più si scartano senza risposta.
const RATE = 20,
  BURST = 40
// Allo spegnimento, quanto si aspetta (ms) chi non chiude il collegamento da solo.
const GRACE = 1000
// Quanto può durare (ms) un tratto di simulazione prima di dare retta ai giocatori.
const SLICE = 25

/** Server del mondo condiviso. Uso:
 *   node --experimental-strip-types server/main.ts [porta] [file] [seme]
 * Il client si collega a ws://host:porta/world; i messaggi sono descritti nel README. */
export async function start(
  port = 8787,
  file = 'data/world.bin',
  seed = 42,
  database = databaseOf(file),
  renew?: () => void,
  // Chi può far ripartire il mondo: vedi `Admin` in renew.ts. Di base nessuno.
  admin: Admin = {},
  custom: Partial<Limits> = {},
) {
  const most = { ...limits, ...custom }
  const births = new Births(most.accounts)
  const host = await WorldHost.open(file, seed)
  const players = new Players(database)
  const market = new Market(players)
  const archive = new Archive(players.db, host.epoch)
  const { sim, chronicle } = host
  chronicle.archive = () => archive.keep(chronicle.lineage)
  host.pending = players.moves(host.epoch, host.applied)
  // Un mondo salvato subito ha la sua data di nascita: le mosse successive si possono sempre ripetere.
  await host.save()

  type Client = {
    socket: WebSocket
    // Collegato dal computer del server: con --locale può far ripartire il mondo senza chiave.
    local: boolean
    address: string
    // Ha già creato un naturalista: uno solo per collegamento.
    created?: boolean
    // Ha risposto all'ultimo controllo.
    alive: boolean
    view?: Rect
    focus: number
    player?: Account
    // Ha il mercato aperto: riceve ogni cambiamento.
    trading?: boolean
    traded?: number
    // Ciò che questo giocatore ha già ricevuto.
    encoder: Encoder
    species: Encoder
    news: News
    shown: { creatures: Set<number>; eggs: Set<number> }
    // Versione della tabella della flora già ricevuta (-1: ancora nessuna).
    flora: number
    // Secchio dei messaggi: si riempie di RATE gettoni al secondo, fino a BURST.
    bucket: { tokens: number; at: number }
  }
  const clients = new Set<Client>()
  const http = createServer((_, res) => {
    // Stato pubblico del mondo, utile per controllare che giri.
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        tick: sim.tick,
        behind: host.target() - sim.tick,
        creatures: sim.creatures.length,
        players: clients.size,
      }),
    )
  })
  // Anche chi non ha mai parlato, o ha mandato mezza richiesta: allo spegnimento vanno chiusi tutti.
  const sockets = new Set<Socket>()
  http.on('connection', (socket) => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
  })
  const send = (c: Client, data: unknown) => {
    if (c.socket.readyState !== 1) return
    // Chi non legge non deve riempire la memoria del server.
    if (c.socket.bufferedAmount > most.queue) return c.socket.terminate()
    c.socket.send(JSON.stringify(data))
  }
  const population = (species: string) => sim.creatures.reduce((n, c) => n + Number(c.species === species), 0)
  const encyclopedia = () => {
    const kept = players.captive()
    return players.encyclopedia().map((e) => {
      const n = population(e.name),
        captive = kept.get(e.name) ?? 0
      const { peak = n, eggs } = chronicle.catalog.species.get(e.name) ?? {}
      const status = standing({ population: n, peak, eggs, captive })
      return { ...e, cells: JSON.parse(e.cells), wild: n, captive, status }
    })
  }
  // Il cervello dell'ospite resta sul server: al browser bastano i dati da mostrare.
  const visit = (c: Captive): Captive => {
    const { creature, egg } = c.source as Captured & { egg?: Egg }
    return { ...c, source: { creature, egg } }
  }
  // La serra segue il tempo reale: si aggiorna quando qualcuno la guarda e, comunque, ogni dieci minuti.
  function tend(player: number, ask: { visit?: boolean; supply?: Supply } = {}) {
    if (host.behind()) return
    const done = players.tend(player, host.epoch, sim.tick, Date.now(), ask)
    const { buried } = done
    if (buried) {
      // La morte è già nel database: se il mondo non la registra si riparte.
      settle(() => {
        host.perform(buried.move)
        return buried.id
      })
      // Se era in vendita, l'annuncio si chiude; se non riesce ci pensa il controllo periodico.
      safely('Controllo del mercato', () => market.sweep(Date.now()))
    }
    return done
  }
  const wallet = (c: Client, now = Date.now()) => {
    if (!c.player) return
    if (tend(c.player.id, { visit: true })?.reward)
      send(c, { notice: `Bentornato: ${rules.visit} crediti per la visita di oggi.` })
    const p = players.state(c.player.id)
    // Le catture di oggi sono già calcolate con il giorno del server.
    const used = rules.daily - left(p, now)
    send(c, {
      player: { ...p, used, terrarium: p.terrarium.map(visit) },
      now,
      unread: market.unread(c.player.id),
    })
  }
  const catalog = (c: Client) => {
    housed(chronicle.catalog, players.captive())
    send(c, { catalog: c.species.encode({ species: c.news.pick(chronicle.catalog) }, true) })
  }
  // Gli scopritori sono nel database: il catalogo del mondo potrebbe essere più vecchio dopo un arresto brusco.
  const credit = () => {
    for (const e of players.encyclopedia()) discover(chronicle.catalog, e.name, e.tick, e.discoverer)
  }
  credit()

  const reply = (c: Client, action: string, ok: boolean, reason = '', extra: object = {}) =>
    send(c, { result: { action, ok, reason, ...extra } })
  // Ciò su cui un giocatore agisce deve essere dentro la sua vista.
  const visible = <T extends { x: number; y: number }>(c: Client, p: T | undefined): p is T =>
    !!p && !!c.view && inside(p, c.view, 200)

  let closing = false
  function handle(c: Client, m: Record<string, any>) {
    // Un messaggio ancora in viaggio non deve toccare un mondo già salvato.
    if (closing) return
    if ('view' in m) {
      const view = clampView(m.view)
      if (view) c.view = view
    }
    if (typeof m.focus === 'number') c.focus = m.focus
    if (typeof m.tree === 'number') {
      const find = { get: (id: number) => chronicle.lineage.get(id) ?? archive.get(id) }
      send(c, { tree: { root: m.tree, nodes: family(find, m.tree, 3) } })
    }
    if (m.login) {
      const { name, token } = m.login
      let limit = ''
      const result = players.login(String(name ?? ''), token, () => {
        if (c.created) limit = 'Hai già creato un naturalista: ricarica la pagina per crearne un altro.'
        else if (births.full(c.address))
          limit = 'Troppi naturalisti nuovi da questo indirizzo: riprova tra un’ora.'
        return limit
      })
      // Un avviso e non un rifiuto: al rifiuto il gioco risponde riprovando subito con un altro nome.
      if (limit) return send(c, { notice: limit })
      if ('error' in result) return reply(c, 'login', false, result.error)
      if (result.token !== String(token)) {
        c.created = true
        births.add(c.address)
      }
      c.player = result
      send(c, { login: result, encyclopedia: encyclopedia() })
      wallet(c)
      return
    }
    if (m.renew === true) {
      const verdict = renew ? allowed(admin, m.token, c.local) : 'disabled'
      if (verdict !== 'ok') return reply(c, 'renew', false, renewRefusals[verdict], { code: verdict })
      reply(c, 'renew', true)
      return renew!()
    }
    if (
      !(
        'study' in m ||
        'capture' in m ||
        'captureEgg' in m ||
        'release' in m ||
        'refill' in m ||
        'market' in m
      )
    )
      return
    if (!c.player) return reply(c, 'login', false, 'Prima entra con il tuo nome da naturalista.')
    if ('study' in m) study(c, c.player, m.study)
    else if ('market' in m) deal(c, c.player, m.market)
    else if ('refill' in m) supply(c, c.player, m.refill)
    else if ('release' in m) release(c, c.player, m.release, m.x, m.y)
    else if ('capture' in m) capture(c, c.player, 'creature', m.capture)
    else capture(c, c.player, 'egg', m.captureEgg)
  }

  function study(c: Client, player: Account, id: number) {
    const target = sim.creatures.find((x) => x.id === id)
    if (!visible(c, target)) return reply(c, 'study', false, 'Avvicinati con la lente.')
    const { species, color, genome } = target
    const first = players.discover(player.id, species, sim.tick, color, genome)
    if (first) {
      chronicle.census()
      credit()
      chronicle.note(player.name + ' ha catalogato ' + species + '.')
      for (const other of clients) {
        send(other, { encyclopedia: encyclopedia() })
        catalog(other)
      }
      wallet(c)
    }
    const reason = first ? 'Prima scoperta: la specie porta il tuo nome come scopritore.' : ''
    reply(c, 'study', true, reason, { species })
  }

  function capture(c: Client, player: Account, kind: Kind, id: number) {
    const action = kind === 'egg' ? 'captureEgg' : 'capture'
    const no = (code: string, reason: string) => reply(c, action, false, reason, { id, kind, code })
    if (host.behind() || !players.writable()) return no('busy', 'Il mondo si sta riallineando: riprova tra poco.')
    const list: (Creature | Egg)[] = kind === 'egg' ? sim.eggs : sim.creatures
    const target = list.find((x) => x.id === id)
    if (!visible(c, target)) return no('gone', 'È troppo lontana per il retino.')
    const now = Date.now(),
      entry = chronicle.catalog.species.get(target.species),
      free = !!entry && rescue({ ...entry, population: population(target.species) })
    const refused = refusal(players.state(player.id), kind, free, now)
    if (refused) return no(refused, refusals[refused])
    const verb =
      kind === 'egg' ? ' ha raccolto col retino un uovo di ' : ' ha catturato col retino un esemplare di '
    const move: Move = { take: id, kind, text: player.name + verb + target.species + '.' }
    const seen = structuredClone(target)
    const taken = host.perform(move) as Captured | undefined
    if (!taken) return no('gone', 'Scappata.')
    const guest = describe(kind, seen, taken, sim.tick)
    settle(() => players.keep(player.id, guest, free, host.epoch, move, now))
    for (const other of clients) other.shown[kind === 'egg' ? 'eggs' : 'creatures'].delete(id)
    const reason = free ? 'Specie in pericolo: la cattura è gratis e non conta nel limite di oggi.' : ''
    reply(c, action, true, reason, { id, kind, captive: visit(guest) })
    wallet(c)
  }

  function supply(c: Client, player: Account, kind: unknown) {
    if (kind !== 'water' && kind !== 'food') return
    const done = tend(player.id, { supply: kind })
    const reason = !done
      ? 'Il mondo si sta riallineando: riprova tra poco.'
      : done.refused && denied[done.refused]
    reply(c, 'refill', !reason, reason || '')
    wallet(c)
    publish()
  }

  function release(c: Client, player: Account, id: number, x: number, y: number) {
    const no = (reason: string) => reply(c, 'release', false, reason, { id })
    if (host.behind() || !players.writable()) return no('Il mondo si sta riallineando: riprova tra poco.')
    if (!Number.isFinite(x) || !Number.isFinite(y) || !visible(c, { x, y }))
      return no('Puoi liberarla solo dove stai guardando.')
    tend(player.id)
    const guest = players.state(player.id).terrarium.find((k) => k.id === id)
    if (!guest) {
      wallet(c)
      return no('Non è più nel tuo terrario.')
    }
    if (market.selling(player.id, id)) return no('È in vendita: prima ritira l’annuncio dal mercato.')
    const { kind, species } = guest
    const verb =
      kind === 'egg' ? ' ha rimesso nel mondo un uovo di ' : ' ha liberato nel mondo un esemplare di '
    const put = freed(guest)
    const move: Move = { put, x, y, text: player.name + verb + species + '.' }
    if (!host.perform(move))
      return no('Qui il mondo non ha spazio o energia per accoglierla. Riprova più tardi.')
    settle(() => players.take(player.id, id, host.epoch, sim.tick, move))
    reply(c, 'release', true, '', { id, kind, species })
    wallet(c)
  }

  const stall = (c: Client) => {
    // Chi riceve troppo piano aspetta il prossimo cambiamento.
    if (!c.player || !c.trading || c.socket.bufferedAmount > 1_000_000) return
    send(c, { market: market.board(c.player.id), now: Date.now(), unread: 0 })
    market.read(c.player.id)
  }
  /** Porta i cambiamenti del mercato a chi lo sta guardando e a chi ne è toccato. */
  function publish() {
    if (!market.dirty) return
    const touched = market.refresh()
    for (const c of clients) {
      stall(c)
      if (c.player && touched.has(c.player.id)) wallet(c)
    }
  }
  function deal(c: Client, player: Account, ask: unknown) {
    if (!ask || typeof ask !== 'object') return
    const wish = ask as Deal
    if (wish.do === 'open' || wish.do === 'close') {
      c.trading = wish.do === 'open'
      const now = Date.now()
      // Aprire a raffica non deve costare: il tabellone parte al massimo due volte al secondo.
      if (!c.trading || now - (c.traded ?? 0) < 500) return
      c.traded = now
      market.sweep(now)
      return market.dirty ? publish() : stall(c)
    }
    const no = (reason: string) => reply(c, 'market', false, reason, { deal: wish.do })
    if (host.behind()) return no('Il mondo si sta riallineando: riprova tra poco.')
    // Prima di decidere si aggiornano le serre coinvolte: un ospite potrebbe essere morto nel frattempo.
    const seller = 'id' in wish ? market.seller(wish.id) : undefined
    const buyer = 'buyer' in wish && Number.isInteger(wish.buyer) ? wish.buyer : undefined
    const known = new Set(players.keepers())
    for (const id of new Set([player.id, seller, buyer])) if (id !== undefined && known.has(id)) tend(id)
    const reason = market.perform(player.id, wish, Date.now())
    if (reason) no(reason)
    else reply(c, 'market', true, '', { deal: wish.do })
    publish()
  }

  // Per i lavori periodici: ogni scrittura nel database riesce tutta o per niente, quindi se è occupato
  // si riprova al giro dopo invece di fermare il server.
  function safely(what: string, work: () => void) {
    try {
      work()
    } catch (error) {
      console.error(what + ': non riuscito.', error)
    }
  }
  // Un errore dopo aver toccato il mondo lo lascerebbe in disaccordo con il terrario: meglio ripartire
  // dall'ultimo salvataggio, che ripete solo le mosse registrate davvero.
  function settle(record: () => number) {
    try {
      host.applied = record()
    } catch (error) {
      void crash()
      throw error
    }
  }

  const wss = new WebSocketServer({
    server: http,
    path: '/world',
    maxPayload: 4096,
    verifyClient: (_, done) => done(clients.size < most.clients, 503, 'Troppi collegamenti'),
  })
  wss.on('connection', (socket, request) => {
    const client: Client = {
      socket,
      // Dietro un proxy tutti sembrano locali: in quel caso nessuno lo è.
      local:
        !request.headers['x-forwarded-for'] &&
        !request.headers.forwarded &&
        local(request.socket.remoteAddress, request.headers.origin),
      address: household(request.socket.remoteAddress),
      alive: true,
      focus: 0,
      encoder: new Encoder(),
      species: new Encoder(),
      news: new News(),
      shown: { creatures: new Set(), eggs: new Set() },
      flora: -1,
      bucket: { tokens: BURST, at: Date.now() },
    }
    clients.add(client)
    send(client, { hello: { tick: sim.tick, seed: host.seed, epoch: host.epoch, hz: HZ } })
    send(client, { overview: overview(sim) })
    send(client, { zones: sim.weather.zones })
    send(client, { journal: chronicle.journal })
    catalog(client)
    socket.on('error', () => socket.close())
    socket.on('message', (raw) => {
      const b = client.bucket,
        now = Date.now()
      b.tokens = Math.min(BURST, b.tokens + ((now - b.at) * RATE) / 1000)
      b.at = now
      if (b.tokens < 1) return
      b.tokens--
      let message
      try {
        message = JSON.parse(String(raw))
      } catch {
        return // Messaggi malformati: si ignorano.
      }
      if (!message || typeof message !== 'object') return
      try {
        handle(client, message)
      } catch (error) {
        console.error('Richiesta non riuscita:', error)
      }
    })
    socket.on('pong', () => (client.alive = true))
    socket.on('close', () => clients.delete(client))
  })

  function show(c: Client) {
    // Chi riceve troppo piano salta qualche fotogramma, senza perdere le differenze.
    if (!c.view || c.socket.bufferedAmount > 1_000_000) return
    const lists: Record<string, readonly object[]> = frame(sim, c.view, 200, c.focus)
    // La tabella della flora viaggia col primo fotogramma e poi solo quando cambia, a differenze come il resto:
    // di una stirpe si mandano solo i tratti medi che cambiano.
    if (c.flora !== sim.floraRevision) lists.flora = sim.floraRows
    c.flora = sim.floraRevision
    const creatures = new Set((lists.creatures as { id: number }[]).map((x) => x.id)),
      eggs = new Set((lists.eggs as { id: number }[]).map((x) => x.id))
    // Uscite dalla vista ma ancora nel mondo: il client non deve mostrarle come morte.
    const away = [...c.shown.creatures].filter((id) => !creatures.has(id))
    const lost = [...c.shown.eggs].filter((id) => !eggs.has(id))
    const gone = [
      ...(away.length ? sim.creatures.filter((x) => away.includes(x.id)) : []),
      ...(lost.length ? sim.eggs.filter((x) => lost.includes(x.id)) : []),
    ].map((x) => x.id)
    c.shown = { creatures, eggs }
    send(c, {
      frame: {
        tick: sim.tick,
        ...totals(sim),
        storms: sim.weather.storms,
        left: gone,
        lists: c.encoder.encode(lists),
        activity: c.focus ? activity(sim, c.focus) : undefined,
      },
    })
  }
  const everyone = (ms: number, work: (c: Client) => void) =>
    setInterval(() => {
      for (const c of clients) work(c)
    }, ms)
  // Finché è indietro il mondo avanza a tratti, uno dopo l'altro: tra un tratto e il successivo si risponde a tutti.
  let next: NodeJS.Immediate | undefined
  const advance = () => {
    clearImmediate(next)
    if (closing) return
    host.advance(undefined, undefined, SLICE)
    next = host.sim.tick < host.target() ? setImmediate(advance) : undefined
  }
  const persist = async () => players.forget(host.epoch, await host.save())
  const timers = [
    setInterval(advance, 1000 / HZ),
    everyone(100, show),
    everyone(2000, (c) => send(c, { overview: overview(sim) })),
    everyone(5000, (c) => {
      send(c, { zones: sim.weather.zones })
      catalog(c)
    }),
    setInterval(() => {
      if (!chronicle.logged) return
      chronicle.logged = false
      for (const c of clients) send(c, { journal: chronicle.journal })
    }, 500),
    // Chi non ha risposto al controllo precedente non c'è più.
    everyone(most.heartbeat, (c) => {
      if (!c.alive) return c.socket.terminate()
      c.alive = false
      c.socket.ping()
    }),
    everyone(60_000, (c) => safely('Aggiornamento del giocatore', () => wallet(c))),
    setInterval(
      () =>
        safely('Controllo del mercato', () => {
          market.sweep(Date.now())
          publish()
        }),
      10_000,
    ),
    setInterval(
      () =>
        safely('Controllo delle serre', () => {
          for (const id of players.keepers()) safely('Controllo della serra ' + id, () => tend(id))
        }),
      600_000,
    ),
    setInterval(() => void persist().catch((e) => console.error('Salvataggio non riuscito:', e)), 30_000),
  ]
  await new Promise<void>((resolve) => http.listen(port, resolve))
  // Il mondo si ferma subito, prima di ogni attesa; poi si salutano i collegamenti.
  const close = async () => {
    closing = true
    for (const t of timers) clearInterval(t)
    for (const c of clients) c.socket.close()
    wss.close()
    const closed = new Promise((resolve) => http.close(resolve))
    const late = setTimeout(() => {
      for (const socket of sockets) socket.destroy()
    }, GRACE)
    await closed
    clearTimeout(late)
  }
  // Si chiude una volta sola: dopo un `crash` il mondo non va salvato nemmeno se arriva uno `stop`.
  let ending: Promise<void> | undefined
  const stop = () => (ending ??= finish())
  const crash = () => (ending ??= abandon())
  async function finish() {
    // Il salvataggio non aspetta la rete.
    const closed = close()
    try {
      await persist()
      // Se non riesce, alla prossima apertura si riscrive ciò che è nel mondo salvato.
      archive.keep(chronicle.lineage)
    } finally {
      await closed
      players.db.close()
    }
  }
  // Chiusura senza salvare: vedi `settle`.
  async function abandon() {
    await close()
    players.db.close()
    if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(1)
  }
  return {
    host,
    players,
    market,
    archive,
    http,
    stop,
    crash,
    port: (http.address() as { port: number }).port,
  }
}

/** Il server che sa anche ricominciare: spegne il mondo, lo archivia e ne fa nascere uno con un altro seme.
 * I giocatori collegati si ricollegano da soli. */
export async function serve(port = 8787, file = 'data/world.bin', seed = 42, admin: Admin = {}, custom: Partial<Limits> = {}) {
  let current: Awaited<ReturnType<typeof start>>
  let changing: Promise<void> | undefined
  const open = (chosen: number) => start(port, file, chosen, undefined, renew, admin, custom)
  const replace = async () => {
    const old = current.host.seed
    await current.stop()
    let failed = false
    try {
      console.log('Mondo archiviato in ' + (await shelve(file, databaseOf(file))))
    } catch (error) {
      failed = true
      console.error('Archiviazione non riuscita:', error)
    }
    // Se l'archivio non riesce si riapre il mondo di prima, e il diario lo dice.
    current = await open(failed ? old : randomInt(2 ** 32))
    if (failed)
      current.host.chronicle.note('Il mondo nuovo non è nato: quello attuale non si è potuto archiviare.')
    port = current.port
  }
  // Un secondo clic mentre il mondo sta cambiando non ne crea un altro.
  function renew() {
    changing ??= replace()
      .catch((error) => {
        console.error('Il mondo nuovo non è partito:', error)
        process.exitCode = 1
      })
      .finally(() => (changing = undefined))
  }
  current = await open(seed)
  port = current.port
  return {
    get current() {
      return current
    },
    async stop() {
      await changing
      await current.stop()
    },
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const [port, file, seed] = args.filter((a) => !a.startsWith('--'))
  // Nuovo mondo: CK_ADMIN_TOKEN=chiave per chiunque la conosca, --locale (o CK_LOCALE=1) per lo sviluppo.
  const admin = adminFrom(process.env, args)
  const server = await serve(Number(port ?? 8787), file ?? 'data/world.bin', Number(seed ?? 42), admin, limitsFrom(process.env))
  const { port: used, host } = server.current
  console.log(`Mondo condiviso su ws://localhost:${used}/world (tick ${host.sim.tick})`)
  const how = admin.token
    ? 'con la chiave CK_ADMIN_TOKEN'
    : admin.locale
      ? 'dal computer del server (--locale)'
      : 'spento'
  console.log('Nuovo mondo: ' + how)
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(
      signal,
      () =>
        void server.stop().then(
          () => process.exit(0),
          (error) => {
            console.error('Chiusura non riuscita:', error)
            process.exit(1)
          },
        ),
    )
}
