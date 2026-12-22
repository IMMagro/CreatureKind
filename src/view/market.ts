import './market.css'
import type { Catalog } from '../catalog.ts'
import type { Ancestor } from '../lineage.ts'
import { fee, priced, trade, type Board, type Deal, type Listing, type Mode, type Ware } from '../market.ts'
import { createPlayer, rules, type Player } from '../player.ts'
import type { Snapshot } from '../protocol.ts'
import { art, cellNames, drawPortrait } from './cells.ts'
import { icon } from './icons.ts'
import { duration } from './inspector.ts'

const dialog = document.createElement('dialog')
dialog.className = 'panel market'
dialog.setAttribute('aria-labelledby', 'mk-title')
dialog.innerHTML = `
 <div class="mk-top">
   ${icon('market')}<h2 id="mk-title">Mercato</h2>
   <div class="mk-tabs" role="group" aria-label="Sezioni">
     <button data-tab="browse">In vendita</button>
     <button data-tab="mine">Le tue vendite</button>
   </div>
   <span class="mk-purse" title="I tuoi crediti">${icon('coin')}<b id="mk-credits"></b></span>
   <button id="mk-close" aria-label="Chiudi mercato">${icon('close')}</button>
 </div>
 <p id="mk-status" role="status" hidden></p>
 <p id="mk-offline" hidden>Il mercato esiste solo nel mondo condiviso, dove ci sono altri naturalisti con cui scambiare.</p>
 <div id="mk-browse" class="mk-body">
   <div class="mk-index">
     <div class="mk-filters">
       <select id="mk-filter" aria-label="Mostra">
         <option value="all">Tutto</option>
         <option value="creature">Creature</option>
         <option value="egg">Uova</option>
         <option value="reach">Alla tua portata</option>
         <option value="offered">Con una tua offerta</option>
       </select>
       <select id="mk-sort" aria-label="Ordina">
         <option value="new">Più recenti</option>
         <option value="price">Prezzo più basso</option>
         <option value="end">In scadenza</option>
       </select>
     </div>
     <div id="mk-list"></div>
     <p id="mk-empty" hidden></p>
   </div>
   <article id="mk-entry"></article>
 </div>
 <div id="mk-mine" class="mk-body" hidden>
   <article id="mk-own"></article>
   <div id="mk-side"></div>
 </div>`
document.body.append(dialog)
const el = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#mk-' + id)!

let board: Board | undefined
let player: Player = createPlayer()
let catalog: Catalog | undefined
let tab: 'browse' | 'mine' = 'browse'
let chosen = 0
// Ciò che il giocatore sta scrivendo resta anche quando il mercato si aggiorna.
let draft: { mode: Mode; price: string } = { mode: 'fixed', price: '' }
let bid = { id: 0, amount: '' }
let kin = { root: 0, nodes: [] as Ancestor[] }
let handlers = {
  deal: (_: Deal) => {},
  tree: (_: number) => {},
  species: (_: string) => {},
}

type Child = Node | string | false | undefined
/** Crea un elemento. I nomi dei giocatori passano sempre come testo, mai come HTML. */
function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', ...children: Child[]) {
  const node = document.createElement(tag)
  if (className) node.className = className
  node.append(...children.filter((c): c is Node | string => !!c))
  return node
}
function press(text: string, click: () => void, className = '') {
  const b = make('button', className, text)
  b.onclick = click
  return b
}
/** Un'azione che sposta crediti chiede un secondo tocco sullo stesso pulsante. */
function sure(text: string, again: string, click: () => void, className = 'action') {
  let armed = 0
  const b = press(
    text,
    () => {
      if (armed) return click()
      b.textContent = again
      b.classList.add('sure')
      armed = window.setTimeout(() => {
        armed = 0
        b.textContent = text
        b.classList.remove('sure')
      }, 4000)
    },
    className,
  )
  return b
}
const coins = (n: number) => {
  const box = make('span', 'mk-price')
  box.innerHTML = icon('coin')
  box.append(String(n))
  return box
}
const credits = (n: number) => n + (n === 1 ? ' credito' : ' crediti')
function span(ms: number) {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  if (minutes < 60) return minutes + ' min'
  const h = Math.round(minutes / 60)
  return h < 48 ? h + ' h' : Math.round(h / 24) + ' giorni'
}
const ago = (at: number) => (Date.now() - at < 60_000 ? 'ora' : span(Date.now() - at) + ' fa')
const wild = (species: string) => catalog?.species.get(species)?.population ?? 0
const cost = (l: Listing) => (l.mode === 'fixed' ? l.price : Math.max(l.price, l.best))
const full = () => player.terrarium.length >= rules.capacity

function portrait(ware: Pick<Ware, 'kind' | 'color' | 'cells'>, w: number, h: number) {
  const canvas = make('canvas')
  canvas.width = w
  canvas.height = h
  canvas.setAttribute('aria-hidden', 'true')
  if (ware.kind === 'creature') drawPortrait(canvas, ware, 0)
  else {
    const ctx = canvas.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    const egg = art.egg,
      z = Math.floor((h * 0.8) / egg.height)
    const x = Math.round((w - egg.width * z) / 2),
      y = Math.round((h - egg.height * z) / 2)
    ctx.drawImage(egg, x, y, egg.width * z, egg.height * z)
    // La macchia del colore della specie, come nel terrario.
    ctx.fillStyle = '#' + ware.color.toString(16).padStart(6, '0')
    ctx.fillRect(Math.round(w / 2 - z), Math.round(h / 2), 2 * z, 2 * z)
  }
  return canvas
}
function traits(w: Ware) {
  const list: [string, string][] = []
  if (w.longevity > 1.3) list.push(['long', 'Longeva'])
  else if (w.longevity < 0.8) list.push(['short', 'Breve'])
  if (w.aquatic !== undefined)
    list.push(
      w.aquatic > 0.6
        ? ['water', 'Acquatica']
        : w.aquatic < 0.4
          ? ['land', 'Terrestre']
          : ['both', 'Anfibia'],
    )
  if (w.hybrid) list.push(['hybrid', 'Ibrido'])
  if (w.spines) list.push(['spines', 'Spinosa'])
  if (w.venom) list.push(['venom', 'Velenosa'])
  const box = make('div', 'tags')
  for (const [kind, text] of list) {
    const tag = make('span', '', text)
    tag.dataset.kind = kind
    box.append(tag)
  }
  return box
}
function meter(label: string, value: number, color: string) {
  const fill = make('div')
  fill.style.width = Math.max(0, Math.min(100, value)) + '%'
  fill.style.background = color
  return make('div', '', label, make('b', '', Math.round(value) + '%'), make('div', 'mk-track', fill))
}
const fact = (label: string, value: string) => make('div', '', label, make('b', '', value))

/** La scheda di ciò che si compra: corpo, età, salute, geni e famiglia. */
function sheet(w: Ware) {
  const egg = w.kind === 'egg'
  const n = wild(w.species)
  const photo = make('div', 'mk-photo', portrait(w, 200, 160))
  const intro = make(
    'div',
    'mk-intro',
    photo,
    make(
      'div',
      '',
      make('div', 'mk-kind', egg ? 'Uovo' : w.stage),
      make('h3', '', w.species),
      make(
        'p',
        'mk-dim',
        !n
          ? 'Estinta in natura'
          : n +
              (n === 1 ? ' libera nel mondo' : ' libere nel mondo') +
              (n <= rules.endangered ? ' · in pericolo' : ''),
      ),
      traits(w),
    ),
  )
  const v = w.vitals
  const vitals =
    v &&
    make(
      'div',
      'mk-vitals',
      meter('Salute', v.health, 'var(--mint)'),
      meter('Energia', v.energy, '#bde779'),
      meter('Idratazione', v.hydration, '#86dcff'),
    )
  const facts = make(
    'div',
    'mk-facts',
    !egg && fact('Età', duration(w.age)),
    !egg && fact('Vita trascorsa', Math.round((100 * w.age) / w.maxAge) + '%'),
    fact('Generazione', String(w.generation)),
    fact('Cellule', String(w.genome.length)),
  )
  const cells = make('div', 'mk-cells')
  const counts = new Map<string, number>()
  for (const c of w.genome) counts.set(c.type, (counts.get(c.type) ?? 0) + 1)
  for (const [type, n] of counts) {
    const img = make('img')
    img.src = art[type].toDataURL()
    img.alt = ''
    cells.append(make('span', '', img, `${cellNames[type]} ×${n}`))
  }
  return [intro, vitals, facts, make('h4', '', 'Corpo'), cells]
}

// Famiglia: la creatura in basso, sopra genitori e nonni. Un tocco risale al ramo di quell'antenato.
function family(w: Ware) {
  const box = make('div', 'mk-kin')
  const start = w.kind === 'egg' ? w.parent : w.id
  const by = new Map(kin.nodes.map((n) => [n.id, n]))
  const root = by.get(kin.root)
  if (!start) return (box.append(make('p', 'mk-dim', 'Fondatore: non ha antenati.')), box)
  if (!root) return (box.append(make('p', 'mk-dim', 'Ricerca degli antenati…')), box)
  const parents = (n?: Ancestor) => (n ? [n.parent, n.father].filter(Boolean) : [])
  const rows = [[root.id]]
  for (let i = 0; i < 2; i++) rows.push(rows[i].flatMap((id) => parents(by.get(id))))
  for (const ids of rows.reverse())
    if (ids.length)
      box.append(
        make(
          'div',
          'mk-row',
          ...ids.map((id) => {
            const n = by.get(id)
            const b = press('', () => ask(id))
            if (n) b.append(portrait({ kind: 'creature', color: n.color, cells: n.cells }, 80, 64))
            else b.append('?')
            b.append(make('small', '', '#' + id))
            b.disabled = !n || id === root.id
            b.title = n ? n.species + ' · generazione ' + n.generation : 'Antenato non più nel registro'
            b.setAttribute('aria-label', '#' + id + ' · ' + b.title)
            if (id === root.id) b.classList.add('root')
            return b
          }),
        ),
      )
  box.append(make('p', 'mk-dim', `#${root.id} · ${root.species} · generazione ${root.generation}`))
  // Per un uovo si parte dai genitori: non è ancora nel registro.
  const others = w.kind === 'egg' ? [w.parent, w.father] : [w.id]
  for (const id of others)
    if (id && id !== root.id)
      box.append(press(w.kind === 'egg' ? 'Genitore #' + id : 'Torna a #' + id, () => ask(id), 'mk-back'))
  return box
}
function ask(id: number) {
  kin = { root: id, nodes: [] }
  handlers.tree(id)
}

const words = (l: Listing) =>
  l.mode === 'fixed'
    ? 'Prezzo fisso'
    : l.offers
      ? l.offers === 1
        ? '1 offerta'
        : l.offers + ' offerte'
      : 'Aperto a offerte'

/** Riquadro con il prezzo e ciò che si può fare adesso. */
function counter(l: Listing) {
  const box = make('div', 'mk-counter')
  const left = 'Scade tra ' + span(l.expires - Date.now())
  const head = make(
    'div',
    'mk-line',
    make(
      'div',
      '',
      make('small', '', l.mode === 'fixed' ? 'Prezzo' : l.offers ? 'Offerta più alta' : 'Offerta minima'),
      coins(cost(l)),
    ),
    make(
      'div',
      'mk-dim',
      make('span', '', 'Vende ' + l.seller),
      make('span', '', left),
      !!l.last && make('span', '', `Ultima vendita: ${credits(l.last.price)}`),
    ),
  )
  box.append(head)
  if (l.mine) {
    box.append(
      make('p', 'mk-dim', 'È un tuo annuncio.'),
      press('Gestisci l’annuncio', () => turn('mine')),
    )
    return box
  }
  if (l.mode === 'fixed') {
    const buy = sure(`Compra per ${credits(l.price)}`, 'Tocca ancora per confermare', () =>
      handlers.deal({ do: 'buy', id: l.id }),
    )
    const why = full()
      ? 'Il tuo terrario è pieno: rilascia o vendi il tuo ospite per fare posto.'
      : player.credits < l.price
        ? `Ti mancano ${credits(l.price - player.credits)}.`
        : ''
    buy.disabled = !!why
    box.append(buy)
    if (why) box.append(make('p', 'mk-why', why))
    return box
  }
  if (bid.id !== l.id) bid = { id: l.id, amount: '' }
  const input = make('input')
  input.type = 'number'
  input.min = String(l.price)
  input.max = String(trade.max)
  input.inputMode = 'numeric'
  input.placeholder = String(Math.min(trade.max, Math.max(l.price, l.best + 1)))
  input.value = bid.amount
  input.setAttribute('aria-label', 'La tua offerta in crediti')
  const reach = player.credits + l.offer
  const send = press(
    l.offer ? 'Cambia offerta' : 'Fai un’offerta',
    () => handlers.deal({ do: 'offer', id: l.id, amount: Number(input.value || input.placeholder) }),
    'action',
  )
  const why = make('p', 'mk-why')
  const check = () => {
    bid.amount = input.value
    const n = Number(input.value || input.placeholder)
    why.textContent =
      !priced(n) || n < l.price
        ? `L’offerta minima è ${credits(l.price)}.`
        : n > reach
          ? `Puoi offrire al massimo ${credits(reach)}.`
          : ''
    send.disabled = !!why.textContent
  }
  input.oninput = check
  check()
  box.append(make('div', 'mk-line', input, send), why)
  if (l.offer)
    box.append(
      make(
        'div',
        'mk-line mk-held',
        make(
          'span',
          '',
          `Hai offerto ${credits(l.offer)}${l.offer < l.best ? ': c’è un’offerta più alta' : ''}.`,
        ),
        press('Ritira', () => handlers.deal({ do: 'retract', id: l.id })),
      ),
    )
  box.append(
    make(
      'p',
      'mk-dim',
      'I crediti offerti restano da parte e tornano se non va in porto. Sceglie chi vende.' +
        (full() ? ' Il tuo terrario è pieno: può accettare solo quando hai un posto libero.' : ''),
    ),
  )
  return box
}

function visibleListings() {
  const kind = el<HTMLSelectElement>('filter').value,
    sort = el<HTMLSelectElement>('sort').value
  return (board?.listings ?? [])
    .filter((l) =>
      kind === 'reach'
        ? !l.mine && l.price <= player.credits
        : kind === 'offered'
          ? l.offer > 0
          : kind === 'all' || l.ware.kind === kind,
    )
    .sort((a, b) =>
      sort === 'price' ? cost(a) - cost(b) : sort === 'end' ? a.expires - b.expires : b.id - a.id,
    )
}

// Ogni zona si ridisegna solo se cambia ciò che mostra: così non si perde il pulsante sotto il dito.
const drawn = new WeakMap<HTMLElement, string>()
function draw(box: HTMLElement, state: unknown, build: () => Child[]) {
  const key = JSON.stringify(state)
  if (drawn.get(box) === key) return
  drawn.set(box, key)
  // Chi stava scrivendo continua a scrivere nello stesso campo.
  const field = document.activeElement
  const at =
    field instanceof HTMLInputElement && box.contains(field)
      ? [...box.querySelectorAll('input')].indexOf(field)
      : -1
  box.replaceChildren(...build().filter((c): c is Node | string => !!c))
  if (at >= 0) box.querySelectorAll('input')[at]?.focus()
}
const minute = () => Math.floor(Date.now() / 60_000)

function browse() {
  const shown = visibleListings()
  draw(el('list'), [shown, chosen, minute()], () =>
    shown.map((l) => {
      const card = press('', () => pick(l.id), 'mk-card')
      card.setAttribute('aria-pressed', String(l.id === chosen))
      card.append(
        portrait(l.ware, 104, 82),
        make(
          'div',
          '',
          make('em', '', l.ware.species),
          make(
            'small',
            '',
            (l.ware.kind === 'egg' ? 'Uovo' : l.ware.stage) + ' · ' + (l.mine ? 'tuo' : l.seller),
          ),
          make('small', l.offer ? 'mk-yours' : '', l.offer ? 'La tua offerta: ' + l.offer : words(l)),
        ),
        make('div', 'mk-tag', coins(cost(l)), make('small', '', span(l.expires - Date.now()))),
      )
      return card
    }),
  )
  el('empty').hidden = shown.length > 0
  el('empty').textContent = !board
    ? 'Apertura del mercato…'
    : board.listings.length
      ? 'Nessun annuncio con questo filtro.'
      : 'Nessuno sta vendendo, per ora. Puoi essere tu a cominciare: cattura una creatura e mettila in vendita.'
  const l = board?.listings.find((x) => x.id === chosen)
  dialog.classList.toggle('mk-reading', !!l)
  draw(el('entry'), [l, l && wild(l.ware.species), player.credits, full(), kin, minute()], () =>
    l
      ? [
          press('‹ Tutti gli annunci', () => pick(0), 'mk-up'),
          counter(l),
          ...sheet(l.ware),
          make('h4', '', 'Famiglia'),
          family(l.ware),
          press('Scheda della specie', () => handlers.species(l.ware.species), 'mk-species'),
        ]
      : [
          make(
            'p',
            'mk-hint',
            board?.listings.length ? 'Scegli un annuncio per vedere corpo, età e famiglia.' : '',
          ),
        ],
  )
}
function pick(id: number) {
  chosen = id
  const w = board?.listings.find((l) => l.id === id)?.ware
  const start = w && (w.kind === 'egg' ? w.parent : w.id)
  if (start) ask(start)
  browse()
  el('entry').scrollTop = 0
}

function sellForm(guest: Player['terrarium'][number]) {
  const modes = make('div', 'mk-modes')
  const input = make('input')
  const label = make('small')
  const result = make('p', 'mk-dim')
  const publish = press(
    'Metti in vendita',
    () => handlers.deal({ do: 'sell', guest: guest.id, mode: draft.mode, price: Number(input.value) }),
    'action',
  )
  const check = () => {
    draft.price = input.value
    const n = Number(input.value)
    publish.disabled = !priced(n)
    result.textContent = priced(n)
      ? `${draft.mode === 'fixed' ? 'Incassi' : 'Incassi almeno'} ${credits(n - fee(n))}: la commissione è ${credits(fee(n))}.`
      : `Da ${trade.min} a ${trade.max} crediti. La commissione è il ${trade.commission * 100}%.`
  }
  const choice = (mode: Mode, title: string, text: string) => {
    const b = press('', () => {
      draft.mode = mode
      paint()
    })
    b.append(make('b', '', title), make('small', '', text))
    b.dataset.mode = mode
    return b
  }
  const paint = () => {
    for (const b of modes.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.mode === draft.mode))
    label.textContent = draft.mode === 'fixed' ? 'Prezzo' : 'Offerta minima'
    check()
  }
  modes.append(
    choice('fixed', 'Prezzo fisso', `Il primo che accetta compra. Dura ${trade.hours.fixed / 24} giorni.`),
    choice('offers', 'Ricevi offerte', `Scegli tu quella che preferisci. Dura ${trade.hours.offers} ore.`),
  )
  input.type = 'number'
  input.min = String(trade.min)
  input.max = String(trade.max)
  input.inputMode = 'numeric'
  input.placeholder = 'crediti'
  input.value = draft.price
  input.oninput = check
  paint()
  return [
    modes,
    make('label', 'mk-line', label, input, publish),
    result,
    make(
      'p',
      'mk-dim',
      guest.kind === 'egg'
        ? 'L’uovo resta nel tuo terrario finché non lo vendi.'
        : 'Resta nel tuo terrario finché non la vendi: continua a invecchiare e ha bisogno di acqua e cibo.',
    ),
  ]
}

function mine() {
  const guest = player.terrarium[0]
  const l = board?.listings.find((x) => x.mine)
  draw(el('own'), [guest?.id, guest?.stage, guest && wild(guest.species), l, l && minute()], () => {
    if (!guest)
      return [
        make('h3', 'mk-title', 'Non hai nulla da vendere'),
        make(
          'p',
          'mk-dim',
          'Cattura una creatura o un uovo col retino, oppure compra qualcosa dagli altri naturalisti.',
        ),
        press('Guarda cosa c’è in vendita', () => turn('browse')),
      ]
    const c = (guest.source as { creature?: Ware['vitals'] } | undefined)?.creature
    const ware: Ware = { ...guest, vitals: guest.kind === 'creature' && c ? c : undefined }
    const top = sheet(ware).slice(0, 2)
    if (!l) return [...top, make('h4', '', 'Come vuoi venderla'), ...sellForm(guest)]
    const bids = (l.bids ?? []).map((b) => {
      const accept = sure('Accetta', 'Conferma', () =>
        handlers.deal({ do: 'accept', id: l.id, buyer: b.buyer, amount: b.amount }),
      )
      accept.disabled = !b.room
      return make(
        'div',
        'mk-bid',
        make(
          'div',
          '',
          make('b', '', b.name),
          make(
            'small',
            '',
            b.room
              ? `${ago(b.at)} · incassi ${b.amount - fee(b.amount)}`
              : 'Terrario pieno: non può riceverla',
          ),
        ),
        coins(b.amount),
        accept,
        press('Rifiuta', () => handlers.deal({ do: 'reject', id: l.id, buyer: b.buyer })),
      )
    })
    return [
      ...top,
      make(
        'div',
        'mk-counter',
        make(
          'div',
          'mk-line',
          make(
            'div',
            '',
            make('small', '', l.mode === 'fixed' ? 'In vendita a' : 'Offerta minima'),
            coins(l.price),
          ),
          make(
            'div',
            'mk-dim',
            make('span', '', l.mode === 'fixed' ? `Incassi ${credits(l.price - fee(l.price))}` : words(l)),
            make('span', '', 'Scade tra ' + span(l.expires - Date.now())),
          ),
          press('Ritira annuncio', () => handlers.deal({ do: 'withdraw', id: l.id })),
        ),
      ),
      l.mode === 'offers' && make('h4', '', 'Offerte ricevute'),
      ...bids,
      l.mode === 'offers' &&
        !bids.length &&
        make('p', 'mk-dim', 'Ancora nessuna offerta. Ti avvisiamo qui appena ne arriva una.'),
    ]
  })
  const offers = (board?.listings ?? []).filter((x) => x.offer)
  const news = board?.news ?? []
  draw(el('side'), [offers, news, minute()], () => [
    make('h4', '', 'Le tue offerte'),
    ...offers.map((o) => {
      const b = press(
        '',
        () => {
          turn('browse')
          pick(o.id)
        },
        'mk-mini',
      )
      b.append(
        make('em', '', o.ware.species),
        make('small', '', o.offer < o.best ? 'Superata' : 'La più alta'),
        coins(o.offer),
      )
      return b
    }),
    !offers.length && make('p', 'mk-dim', 'Nessuna offerta in corso.'),
    make('h4', '', 'Movimenti'),
    ...news.map((n) => make('p', n.seen ? 'mk-news' : 'mk-news fresh', n.text, make('small', '', ago(n.at)))),
    !news.length && make('p', 'mk-dim', 'Qui trovi vendite, acquisti e offerte.'),
  ])
}

function refresh() {
  if (!dialog.open) return
  el('credits').textContent = String(player.credits)
  if (tab === 'browse') browse()
  else mine()
}
function turn(next: typeof tab) {
  tab = next
  for (const b of dialog.querySelectorAll<HTMLElement>('[data-tab]'))
    b.setAttribute('aria-pressed', String(b.dataset.tab === tab))
  el('browse').hidden = tab !== 'browse'
  el('mine').hidden = tab !== 'mine'
  refresh()
}
let timer = 0
function status(text: string, bad = false) {
  el('status').textContent = text
  el('status').hidden = false
  el('status').classList.toggle('bad', bad)
  clearTimeout(timer)
  timer = window.setTimeout(() => (el('status').hidden = true), 5000)
}

for (const b of dialog.querySelectorAll<HTMLElement>('[data-tab]'))
  b.onclick = () => turn(b.dataset.tab as typeof tab)
el('filter').onchange = el('sort').onchange = refresh
el('close').onclick = () => dialog.close()
dialog.onclose = () => {
  clearInterval(clock)
  handlers.deal({ do: 'close' })
}
dialog.onkeydown = (e) => {
  e.stopPropagation()
  if (e.key.toLowerCase() === 'm' && !(e.target instanceof HTMLInputElement)) dialog.close()
}
// Le scadenze scorrono anche se non cambia nient'altro.
let clock = 0

const done: Partial<Record<Deal['do'], string>> = {
  sell: 'Annuncio pubblicato.',
  withdraw: 'Annuncio ritirato.',
  buy: 'Comprata: ti aspetta nel terrario.',
  offer: 'Offerta inviata.',
  retract: 'Offerta ritirata: i crediti sono tornati.',
  accept: 'Venduta. I crediti sono tuoi.',
  reject: 'Offerta rifiutata.',
}

export const market = {
  get visible() {
    return dialog.open
  },
  on(next: typeof handlers) {
    handlers = next
  },
  /** `shared` è falso nel mondo locale, dove non c'è nessuno con cui scambiare. */
  open(shared: boolean) {
    if (dialog.open) return
    dialog.showModal()
    el('offline').hidden = shared
    dialog.classList.toggle('mk-closed', !shared)
    el('status').hidden = true
    turn(tab)
    if (!shared) return
    handlers.deal({ do: 'open' })
    clock = window.setInterval(refresh, 20_000)
  },
  close() {
    dialog.close()
  },
  update(next: Board) {
    board = next
    if (chosen && !board.listings.some((l) => l.id === chosen)) chosen = 0
    refresh()
  },
  purse(next: Player) {
    player = next
    refresh()
  },
  census(next: Catalog) {
    catalog = next
    refresh()
  },
  tree(next: NonNullable<Snapshot['tree']>) {
    if (next.root !== kin.root || !dialog.open) return
    kin = next
    refresh()
  },
  answer({ ok, deal, reason }: NonNullable<Snapshot['traded']>) {
    if (deal === 'close') return
    if (ok && deal === 'sell') draft = { mode: 'fixed', price: '' }
    if (ok && deal === 'offer') bid = { id: 0, amount: '' }
    if (ok && deal === 'buy') chosen = 0
    status(ok ? (done[deal] ?? 'Fatto.') : reason, !ok)
    // Dopo un rifiuto il pulsante torna com'era, anche se i dati non sono cambiati.
    drawn.delete(el('entry'))
    drawn.delete(el('own'))
    refresh()
  },
}
