import { ecology, HZ } from './engine/config.ts'
import { ZONE_COLS, ZONE_ROWS, type Storm, type Zone } from './engine/climate.ts'
import type { Creature, Dropping, Egg, Remains, Signal } from './engine/simulation.ts'
import type { Entry as Species } from './catalog.ts'
import type { FloraRow } from './engine/flora.ts'
import { Decoder, type Changes } from './delta.ts'
import { today, type Captive, type Kind, type Player } from './player.ts'
import type { Board, Deal } from './market.ts'
import type { Command, Entry, Reply, Snapshot } from './protocol.ts'
import { unpack, type Packed } from './wire.ts'

type Totals = Pick<
  Snapshot,
  'births' | 'deaths' | 'bites' | 'hatches' | 'eggsEaten' | 'hybrids' | 'speciations' | 'storms'
>
type Message = {
  hello?: { tick: number; seed: number }
  overview?: { dots: number[]; eggs: number }
  zones?: Zone[]
  journal?: Entry[]
  catalog?: Changes
  login?: { name: string; token: string }
  player?: Player
  now?: number
  unread?: number
  market?: Board
  notice?: string
  tree?: Snapshot['tree']
  frame?: Totals & {
    tick: number
    left: number[]
    lists: Changes
    activity?: Snapshot['activity']
    storms: Storm[]
  }
  result?: {
    action: string
    ok: boolean
    reason: string
    code?: string
    id?: number
    kind?: Kind
    species?: string
    captive?: Captive
    deal?: Deal['do']
  }
}

const empty: Totals = {
  births: 0,
  deaths: 0,
  bites: 0,
  hatches: 0,
  eggsEaten: 0,
  hybrids: 0,
  speciations: 0,
  storms: [] as Storm[],
}

/** Il mondo condiviso visto dal gioco: stessi comandi e stesse risposte del worker locale,
 * ma a decidere è il server. Se la connessione cade, riprova da solo. */
export class Remote {
  onmessage: ((event: { data: Reply }) => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  /** Il seme del mondo, noto appena il server risponde: serve a disegnare il terreno. */
  seed: Promise<number>
  private url: string
  private name: () => string
  private socket?: WebSocket
  private known?: number
  private resolve!: (seed: number) => void
  private retry = 0
  private started = false
  private opened = false
  private world = new Decoder()
  // Creature ricostruite: il decodificatore crea un oggetto nuovo solo quando qualcosa cambia.
  private bodies = new WeakMap<Packed, Creature>()
  // Il clic su «Nuovo mondo» in corso: la chiave si chiede al massimo una volta per clic.
  private renewing = false
  private species = new Decoder()
  private totals = empty
  private tick = 0
  private view?: { x: number; y: number; w: number; h: number }
  private focus = 0
  // Mercato aperto: dopo una caduta della connessione va richiesto di nuovo.
  private trading = false
  private dots: Snapshot['dots']
  private eggs = 0
  // Novità da consegnare con il prossimo fotogramma.
  private extra: Partial<Snapshot> = {}

  constructor(url: string, name: () => string) {
    this.url = url
    this.name = name
    this.seed = new Promise((resolve) => (this.resolve = resolve))
    this.connect()
  }

  postMessage(command: Command) {
    if ('start' in command) {
      this.started = true
      this.emit()
    } else if ('look' in command) this.send({ view: (this.view = command.look) })
    else if ('focus' in command) this.send({ focus: (this.focus = command.focus) })
    else if ('tree' in command) this.send({ tree: command.tree })
    else if ('study' in command) this.send({ study: command.id })
    else if ('market' in command) {
      const { market } = command
      if (market.do === 'open' || market.do === 'close') this.trading = market.do === 'open'
      if (!this.send({ market }))
        this.emit({
          traded: {
            ok: false,
            deal: market.do,
            reason: 'Il mondo condiviso non risponde: riprova tra poco.',
          },
        })
    } else if ('refill' in command) this.send({ refill: command.refill })
    else if ('net' in command) {
      const sent = this.send(command.net === 'egg' ? { captureEgg: command.id } : { capture: command.id })
      if (!sent) this.emit({ caught: { ok: false, kind: command.net, id: command.id, reason: 'offline' } })
    } else if ('renew' in command) {
      this.renewing = true
      if (!this.renew()) this.emit({ notice: 'Il server non risponde: riprova tra poco.' })
    } else if ('release' in command) this.send({ release: command.release, x: command.x, y: command.y })
    // Velocità e salvataggio non esistono nel mondo condiviso: il tempo è uguale per tutti.
  }

  private send(data: object) {
    if (this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(data))
    return true
  }
  private tell(data: Reply) {
    this.onmessage?.({ data })
  }

  private connect() {
    const socket = (this.socket = new WebSocket(this.url))
    socket.onmessage = ({ data }) => this.receive(JSON.parse(data) as Message)
    socket.onclose = () => {
      this.opened = false
      // Una richiesta in viaggio non avrà risposta: il retino non deve restare bloccato.
      if (this.started) this.emit({ caught: { ok: false, kind: 'creature', id: 0, reason: 'offline' } })
      this.tell({ loading: 'Collegamento al mondo condiviso…' })
      this.retry = Math.min(10_000, this.retry ? this.retry * 2 : 500)
      setTimeout(() => this.connect(), this.retry)
    }
  }

  private key() {
    return 'ck.token.' + this.url
  }
  // La chiave di amministrazione (CK_ADMIN_TOKEN sul server), ricordata in questo browser.
  private renew() {
    let token: string | undefined
    try {
      token = localStorage.getItem('ck.admin.' + this.url) ?? undefined
    } catch {}
    return this.send({ renew: true, token })
  }
  private login(name = this.name()) {
    let token: string | undefined
    try {
      token = localStorage.getItem(this.key()) ?? undefined
    } catch {}
    this.send({ login: { name: name || 'Naturalista ' + (1000 + Math.floor(Math.random() * 9000)), token } })
  }

  private receive(m: Message) {
    if (m.hello) {
      // Il server ha cambiato mondo: il terreno va ridisegnato da capo.
      if (this.known !== undefined && this.known !== m.hello.seed) return location.reload()
      this.known = m.hello.seed
      this.tick = m.hello.tick
      this.retry = 0
      this.world = new Decoder()
      this.species = new Decoder()
      this.login()
      if (this.view) this.send({ view: this.view, focus: this.focus })
    }
    if (m.overview) {
      const { dots, eggs } = m.overview
      this.eggs = eggs
      this.dots = []
      for (let i = 0; i < dots.length; i += 3)
        this.dots.push({ x: dots[i], y: dots[i + 1], color: dots[i + 2] })
      // Il seme si annuncia quando si sa anche dove sono le creature: la vista parte da una costa abitata.
      this.resolve(this.known!)
    }
    if (m.zones) this.extra.climateZones = { cols: ZONE_COLS, rows: ZONE_ROWS, zones: m.zones }
    if (m.journal) this.extra.journal = m.journal
    if (m.catalog) {
      this.species.apply(m.catalog)
      this.extra.catalog = {
        species: new Map(this.species.list<Species>('species').map((e) => [e.name, e])),
        tick: this.tick,
      }
    }
    if (m.login) {
      try {
        localStorage.setItem(this.key(), m.login.token)
      } catch {}
      if (this.trading) this.send({ market: { do: 'open' } })
    }
    if (m.unread !== undefined) this.extra.unread = m.unread
    if (m.market) {
      // Scadenze e date si leggono con l'orologio di questo computer.
      const shift = Date.now() - m.now!
      this.emit({
        market: {
          listings: m.market.listings.map((l) => ({
            ...l,
            created: l.created + shift,
            expires: l.expires + shift,
          })),
          news: m.market.news.map((n) => ({ ...n, at: n.at + shift })),
        },
      })
    }
    if (m.player) {
      // La ricarica si conta con l'orologio di questo computer, che può differire dal server.
      const shift = Date.now() - m.now!
      const last = m.player.last && m.player.last + shift
      const h = m.player.habitat
      const dry = { ...h?.dry }
      if (dry.water) dry.water += shift
      if (dry.food) dry.food += shift
      const habitat = h && { ...h, dry, updated: h.updated + shift }
      this.extra.player = { ...m.player, last, day: today(Date.now()), habitat }
    }
    if (m.notice) this.emit({ notice: m.notice })
    if (m.tree) this.emit({ tree: m.tree })
    if (m.result) this.result(m.result)
    if (m.frame) {
      const { tick, lists, left, activity, ...totals } = m.frame
      this.world.apply(lists)
      // Quanti tick separano due fotogrammi: serve a muovere le creature senza scatti.
      const span = Math.max(1, Math.min(HZ, tick - this.tick))
      this.tick = tick
      this.totals = totals
      if (!this.opened && this.started) {
        this.opened = true
        this.extra.resume = { speed: 1, recovered: 0, loaded: false }
      }
      // La tabella della flora arriva a differenze nel primo fotogramma e quando cambia: la si consegna intera.
      const flora = lists.flora ? this.world.list<FloraRow>('flora') : undefined
      this.emit({ left, span, activity: activity ?? undefined, ...(flora && { flora }) })
    }
  }

  private result({
    action,
    ok,
    reason,
    code,
    id = 0,
    kind = 'creature',
    species = '',
    captive,
    deal,
  }: NonNullable<Message['result']>) {
    if (action === 'login') {
      // Il nome è di un altro naturalista: si entra con un numero in coda, senza fermare il gioco.
      if (!ok)
        this.login(
          ((this.name() || 'Naturalista') + ' ').slice(0, 19) + Math.floor(1000 + Math.random() * 9000),
        )
    } else if (action === 'capture' || action === 'captureEgg') {
      this.emit({
        caught: ok
          ? { ok, kind, id, captive }
          : { ok, kind, id, reason: code as NonNullable<Snapshot['caught']>['reason'] },
      })
    } else if (action === 'release') this.emit({ released: { ok, id, species, kind, reason } })
    else if (action === 'renew') {
      const ask = !ok && code === 'token' && this.renewing
      this.renewing = false
      const key = ask ? prompt('Chiave di amministrazione del server (CK_ADMIN_TOKEN):')?.trim() : ''
      if (key) {
        try {
          localStorage.setItem('ck.admin.' + this.url, key)
        } catch {}
        this.renew()
      } else this.emit({ notice: ok ? 'Sta nascendo un mondo nuovo…' : reason })
    } else if (action === 'market') this.emit({ traded: { ok, deal: deal!, reason } })
    else if (action === 'refill') {
      if (!ok) this.emit({ notice: reason })
    } else if (action === 'study') {
      if (ok) this.emit({ studied: species })
      else this.emit({ notice: reason })
    }
  }

  private emit(news: Partial<Snapshot> = {}) {
    if (!this.started) {
      Object.assign(this.extra, news)
      return
    }
    // Resti ed escrementi si consumano con l'età: il server non ritrasmette la loro energia.
    const aged = <T extends { initial: number; born: number; rot?: number }>(name: string, seconds: number) =>
      this.world.list<T>(name).map((r) => ({
        ...r,
        energy: r.initial * Math.max(0, 1 - ((r.rot ?? 1) * (this.tick - r.born)) / (seconds * HZ)),
      }))
    const remains = aged<Remains>('remains', ecology.decaySeconds)
    const droppings = aged<Dropping>('droppings', ecology.dungSeconds)
    const snapshot: Snapshot = {
      tick: this.tick,
      creatures: this.world.list<Packed>('creatures').map((p) => {
        let c = this.bodies.get(p)
        if (!c) this.bodies.set(p, (c = unpack(p)))
        return c
      }),
      food: this.world.list('food'),
      eggs: this.world.list<Egg>('eggs'),
      signals: this.world.list<Signal>('signals'),
      remains,
      droppings,
      climate: null,
      ...this.totals,
      left: [],
      dots: this.dots,
      eggTotal: this.eggs,
      ...this.extra,
      ...news,
    }
    this.extra = {}
    this.tell(snapshot)
  }
}
