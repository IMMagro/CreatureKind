import './market.css'
import { standing, type Catalog } from '../catalog.ts'
import type { Ancestor } from '../lineage.ts'
import { fee, priced, trade, type Board, type Deal, type Listing, type Mode, type Ware } from '../market.ts'
import { createPlayer, rules, type Player } from '../player.ts'
import type { Snapshot } from '../protocol.ts'
import { art, cellNames, drawPortrait } from './cells.ts'
import { icon } from './icons.ts'
import { duration } from './inspector.ts'
import { arrange, hourNow, MarketScene, type Stand } from './market-scene.ts'
import { calm } from './motion.ts'

const dialog = document.createElement('dialog')
dialog.className = 'market'
dialog.tabIndex = -1
dialog.setAttribute('aria-labelledby', 'mk-title')
dialog.innerHTML = `
 <div id="mk-world">
   <canvas id="mk-scene" aria-hidden="true"></canvas>
   <div id="mk-lane"><div id="mk-road"></div></div>
 </div>
 <div class="mk-top">
   <div class="mk-wood mk-name">${icon('market')}<h2 id="mk-title">Mercato</h2></div>
   <select class="mk-wood" id="mk-filter" aria-label="Mostra">
     <option value="all">Tutte le bancarelle</option>
     <option value="creature">Creature</option>
     <option value="egg">Uova</option>
     <option value="reach">Alla tua portata</option>
     <option value="offered">Con una tua offerta</option>
   </select>
   <select class="mk-wood" id="mk-sort" aria-label="Ordina">
     <option value="new">Più recenti</option>
     <option value="price">Prezzo più basso</option>
     <option value="end">In scadenza</option>
   </select>
   <span class="mk-wood mk-purse" title="I tuoi crediti">${icon('coin')}<b id="mk-credits"></b></span>
   <button class="mk-wood" id="mk-close" aria-label="Chiudi mercato">${icon('close')}</button>
 </div>
 <button class="mk-wood mk-arrow" id="mk-prev" aria-label="Vai a sinistra">‹</button>
 <button class="mk-wood mk-arrow" id="mk-next" aria-label="Vai a destra">›</button>
 <p id="mk-empty" class="mk-wood" hidden></p>
 <div id="mk-panel" role="region" tabindex="-1" aria-label="Scheda" hidden>
   <button id="mk-shut" aria-label="Chiudi la scheda">${icon('close')}</button>
   <article id="mk-entry"></article>
 </div>
 <p id="mk-status" role="status" hidden></p>`
document.body.append(dialog)
const el = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#mk-' + id)!

let board: Board | undefined
let player: Player = createPlayer()
let catalog: Catalog | undefined
// Che cosa si sta guardando da vicino: un annuncio, il proprio banco, la bacheca o niente.
let place: '' | 'listing' | 'own' | 'board' = ''
let chosen = 0
let shared = true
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
  let armed = 0,
    asked = 0
  const rest = () => {
    clearTimeout(armed)
    armed = 0
    b.textContent = text
    b.classList.remove('sure')
  }
  const b = press(
    text,
    () => {
      if (armed) {
        // Un doppio clic non basta: la conferma va letta.
        if (performance.now() - asked < 600) return
        rest()
        return click()
      }
      b.textContent = again
      b.classList.add('sure')
      asked = performance.now()
      armed = window.setTimeout(rest, 4000)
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
const state = (species: string) => {
  const entry = catalog?.species.get(species)
  return entry && standing(entry)
}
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
          ? state(w.species) === 'solo uova'
            ? 'In natura restano solo uova'
            : 'Estinta in natura'
          : n +
              (n === 1 ? ' libera nel mondo' : ' libere nel mondo') +
              (state(w.species) === 'critica' ? ' · in pericolo' : ''),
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
            b.dataset.key = 'kin' + id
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
      press('Vai alla tua bancarella', () => visit('own')),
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
  // Chi usa la tastiera resta sullo stesso campo o pulsante; se è sparito, riparte dalla scheda.
  const held = document.activeElement
  const fields = () => [...box.querySelectorAll<HTMLElement>('button, input')]
  const at = fields().indexOf(held as HTMLElement)
  const name = (held as HTMLElement | null)?.dataset.key
  box.replaceChildren(...build().filter((c): c is Node | string => !!c))
  if (at < 0) return
  const next = name ? fields().find((f) => f.dataset.key === name) : fields()[at]
  next?.focus({ preventScroll: true })
  if (document.activeElement !== next) (place ? el('panel') : dialog).focus({ preventScroll: true })
}
const minute = () => Math.floor(Date.now() / 60_000)

// La via: una bancarella per annuncio. I pulsanti stanno sopra il disegno e scorrono con lui.
const scene = new MarketScene(el<HTMLCanvasElement>('scene'))
let stands: Stand[] = []
let width = 0
function road() {
  const shown = visibleListings().filter((l) => !l.mine)
  const own = board?.listings.find((l) => l.mine)
  const z = scene.zoom
  ;({ stands, width } = arrange(own, shown))
  scene.set(stands, width)
  // Con la scheda aperta anche l'ultima bancarella deve poter stare al centro della parte libera.
  const spare = place && !narrow() ? el('panel').offsetWidth : 0
  el('road').style.width = Math.max(width * z, innerWidth) + spare + 'px'
  const guest = player.terrarium[0]
  const news = board?.news.filter((n) => !n.seen).length ?? 0
  const state = [shown, own, guest?.id, news, chosen, place, z, scene.h, minute()]
  draw(el('road'), state, () => stands.map((s) => stand(s, own, news)))
  const text = !shared
    ? 'Le bancarelle aprono solo nel mondo condiviso, dove ci sono altri naturalisti con cui scambiare.'
    : !board
      ? 'Le bancarelle stanno aprendo…'
      : shown.length
        ? ''
        : board.listings.some((l) => !l.mine)
          ? 'Nessuna bancarella con questo filtro.'
          : 'Oggi non vende nessuno. Puoi aprire tu la prima bancarella!'
  el('empty').textContent = text
  el('empty').hidden = !text || !!place
}
function stand(s: Stand, own: Listing | undefined, news: number) {
  const z = scene.zoom
  const l = s.key === 'own' ? own : board?.listings.find((x) => String(x.id) === s.key)
  const b = press(
    '',
    () => (s.key === 'board' || s.key === 'own' ? visit(s.key) : pick(Number(s.key))),
    'mk-stand',
  )
  b.dataset.key = s.key
  b.style.left = s.x * z + 'px'
  b.style.top = (scene.base - s.h) * z + 'px'
  b.style.width = s.w * z + 'px'
  b.style.height = s.h * z + 'px'
  const active =
    s.key === 'board' || s.key === 'own' ? place === s.key : place === 'listing' && s.key === String(chosen)
  b.setAttribute('aria-pressed', String(active))
  const plate = (title: string, text: string, own = false) =>
    make('div', own ? 'mk-plate own' : 'mk-plate', make('b', '', title), make('small', '', text))
  if (s.key === 'board')
    b.append(plate('Bacheca', news ? (news === 1 ? '1 novità' : news + ' novità') : 'Movimenti e offerte'))
  else if (!l)
    b.append(plate('La tua bancarella', player.terrarium.length ? 'Metti in vendita' : 'Ancora vuota', true))
  else {
    const tag = make('div', 'mk-tag', coins(cost(l)))
    tag.style.top = 105 * z + 'px'
    tag.style.height = 20 * z + 'px'
    tag.style.fontSize = Math.round(9.5 * z) + 'px'
    const kind = l.ware.kind === 'egg' ? 'Uovo' : l.ware.stage
    const how = l.offer ? 'La tua offerta: ' + l.offer : words(l)
    b.append(
      tag,
      plate(l.ware.species, l.mine ? `La tua · ${words(l)}` : `${kind} · ${how}`, l.mine || !!l.offer),
    )
    b.title = `${l.seller} · scade tra ${span(l.expires - Date.now())}`
  }
  return b
}
const narrow = () => innerWidth <= 760 && innerHeight > innerWidth
/** Porta una bancarella al centro della parte di schermo che resta libera. */
function center(key: string, jump = false) {
  const s = stands.find((x) => x.key === key)
  if (!s) return
  const free = innerWidth - (place && !narrow() ? el('panel').offsetWidth : 0)
  el('lane').scrollTo({
    left: (s.x + s.w / 2) * scene.zoom - free / 2,
    behavior: jump || calm() ? 'instant' : 'smooth',
  })
}
function listing() {
  const l = board?.listings.find((x) => x.id === chosen)
  draw(el('entry'), ['listing', l, l && wild(l.ware.species), player.credits, full(), kin, minute()], () =>
    l
      ? [
          counter(l),
          ...sheet(l.ware),
          make('h4', '', 'Famiglia'),
          family(l.ware),
          press('Scheda della specie', () => handlers.species(l.ware.species), 'mk-species'),
        ]
      : [],
  )
}
function pick(id: number) {
  chosen = id
  const w = board?.listings.find((l) => l.id === id)?.ware
  const start = w && (w.kind === 'egg' ? w.parent : w.id)
  if (start) ask(start)
  visit(id ? 'listing' : '')
}
/** Si avvicina a un posto della via e ne apre la scheda; senza posto torna a passeggiare. */
function visit(next: typeof place) {
  const before = place === 'listing' ? String(chosen) : place
  const opened = next && next !== place
  const held = document.activeElement
  const inside = held === document.body || el('panel').contains(held)
  place = next
  el('panel').hidden = !place
  dialog.classList.toggle('mk-near', !!place)
  // Sul telefono la scheda copre la metà bassa: la via si alza e la bancarella resta in vista.
  const top = (scene.base - 136) * scene.zoom
  el('world').style.translate = place && narrow() ? `0 ${-Math.max(0, top - 6)}px` : ''
  if (place !== 'listing') chosen = 0
  refresh()
  if (opened) {
    el('panel').scrollTop = 0
    el('panel').focus({ preventScroll: true })
  }
  if (place) center(place === 'listing' ? String(chosen) : place)
  // Chi usa la tastiera riparte dalla bancarella che stava guardando.
  else if (before && inside)
    (dialog.querySelector<HTMLElement>(`[data-key="${before}"]`) ?? dialog).focus({ preventScroll: true })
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

function stallOwn() {
  const guest = player.terrarium[0]
  const l = board?.listings.find((x) => x.mine)
  draw(el('entry'), ['own', guest?.id, guest?.stage, guest && wild(guest.species), l, l && minute()], () => {
    if (!guest)
      return [
        make('h3', 'mk-title', 'La tua bancarella è vuota'),
        make(
          'p',
          'mk-dim',
          'Cattura una creatura o un uovo col retino, oppure compra qualcosa dagli altri naturalisti.',
        ),
        press('Fai un giro tra le bancarelle', () => visit('')),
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
      accept.dataset.key = 'yes' + b.buyer
      const reject = press('Rifiuta', () => handlers.deal({ do: 'reject', id: l.id, buyer: b.buyer }))
      reject.dataset.key = 'no' + b.buyer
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
            b.room ? `${ago(b.at)} · incassi ${b.amount - fee(b.amount)}` : 'Ora non ha posto',
          ),
        ),
        coins(b.amount),
        accept,
        reject,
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
}
function notices() {
  const offers = (board?.listings ?? []).filter((x) => x.offer)
  const news = board?.news ?? []
  draw(el('entry'), ['board', offers, news, minute()], () => [
    make('h4', '', 'Le tue offerte'),
    ...offers.map((o) => {
      const b = press('', () => pick(o.id), 'mk-mini')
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
  road()
  if (place === 'listing') listing()
  else if (place === 'own') stallOwn()
  else if (place === 'board') notices()
}
let timer = 0
function status(text: string, bad = false) {
  el('status').textContent = text
  el('status').hidden = false
  el('status').classList.toggle('bad', bad)
  clearTimeout(timer)
  timer = window.setTimeout(() => (el('status').hidden = true), 5000)
}

// Lo scorrimento è quello del riquadro trasparente sopra il disegno, che lo segue a ogni fotogramma.
const lane = el('lane')
const canvas = el<HTMLCanvasElement>('scene')
let clock = 0
let loop = 0
let last = 0
let shownAt = -1
function frame(now: number) {
  loop = requestAnimationFrame(frame)
  const left = lane.scrollLeft
  const moved = left !== shownAt
  // Il passeggio è fluido; da fermi bastano dodici disegni al secondo, uno solo con meno movimento.
  if (!moved && now - last < (calm() ? 1000 : 80)) return
  last = now
  shownAt = left
  const z = scene.zoom
  const at = Math.floor(left / z)
  canvas.style.translate = -(left - at * z) + 'px'
  const key = place === 'listing' ? String(chosen) : place
  scene.draw(at, now, key)
  el<HTMLButtonElement>('prev').disabled = left < 4
  el<HTMLButtonElement>('next').disabled = left > lane.scrollWidth - lane.clientWidth - 4
}
function fit() {
  scene.resize(innerWidth, innerHeight)
  shownAt = -1
  visit(place)
}
const step = (way: number) =>
  lane.scrollBy({
    left: way * Math.max(142 * scene.zoom, innerWidth * 0.6),
    behavior: calm() ? 'instant' : 'smooth',
  })
el('prev').onclick = () => step(-1)
el('next').onclick = () => step(1)
lane.addEventListener(
  'wheel',
  (e) => {
    if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return
    e.preventDefault()
    lane.scrollLeft += e.deltaY * (e.deltaMode ? 30 : 1)
  },
  { passive: false },
)
// Col mouse la via si trascina; se si è trascinato, il rilascio non apre la bancarella sotto.
let drag: { x: number; left: number; moved: boolean } | undefined
lane.onpointerdown = (e) => {
  if (e.pointerType === 'mouse' && e.button === 0)
    drag = { x: e.clientX, left: lane.scrollLeft, moved: false }
}
window.addEventListener('pointermove', (e) => {
  if (!drag) return
  const by = e.clientX - drag.x
  if (Math.abs(by) > 6) drag.moved = true
  if (drag.moved) lane.scrollLeft = drag.left - by
})
let dragged = 0
window.addEventListener('pointerup', () => {
  if (drag?.moved) dragged = performance.now()
  drag = undefined
})
lane.addEventListener(
  'click',
  (e) => {
    if (performance.now() - dragged < 60) e.stopPropagation()
    // Un tocco sulla strada, fuori dalle bancarelle, chiude la scheda.
    else if (place && !(e.target as Element).closest('.mk-stand')) visit('')
  },
  true,
)
window.addEventListener('resize', () => {
  if (dialog.open) fit()
})

el('filter').onchange = el('sort').onchange = () => {
  visit('')
  lane.scrollLeft = narrow() ? lane.scrollLeft : 0
}
el('shut').onclick = () => visit('')
el('close').onclick = () => dialog.close()
// Esc chiude prima la scheda, poi il mercato.
dialog.oncancel = (e) => {
  if (!place) return
  e.preventDefault()
  visit('')
}
dialog.onclose = () => {
  clearInterval(clock)
  cancelAnimationFrame(loop)
  if (shared) handlers.deal({ do: 'close' })
}
dialog.onkeydown = (e) => {
  e.stopPropagation()
  if (e.repeat) {
    // Invio tenuto premuto ripete il clic: confermerebbe da solo un acquisto.
    if (e.key === 'Enter') e.preventDefault()
    return
  }
  if (
    e.key.toLowerCase() === 'm' &&
    !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)
  )
    dialog.close()
}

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
  /** `isShared` è falso nel mondo locale, dove non c'è nessuno con cui scambiare. */
  open(isShared: boolean, at: '' | 'own' = '') {
    if (dialog.open) return
    shared = isShared
    dialog.classList.toggle('mk-closed', !shared)
    dialog.showModal()
    dialog.focus()
    el('status').hidden = true
    scene.hour = hourNow()
    place = ''
    fit()
    if (at) visit(at)
    // Sul telefono si entra davanti alla prima bancarella, non alla bacheca.
    else if (narrow()) center(stands[2]?.key ?? 'own', true)
    else lane.scrollLeft = 0
    loop = requestAnimationFrame(frame)
    // Le scadenze scorrono anche se non cambia nient'altro.
    clock = window.setInterval(() => {
      scene.hour = hourNow()
      refresh()
    }, 20_000)
    if (shared) handlers.deal({ do: 'open' })
  },
  close() {
    dialog.close()
  },
  update(next: Board) {
    const first = !board
    board = next
    if (place === 'listing' && !board.listings.some((l) => l.id === chosen)) visit('')
    else refresh()
    if (first && !place && narrow()) center(stands[2]?.key ?? 'own', true)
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
    if (ok && deal === 'buy') visit('')
    status(ok ? (done[deal] ?? 'Fatto.') : reason, !ok)
    // Dopo un rifiuto il pulsante torna com'era, anche se i dati non sono cambiati.
    drawn.delete(el('entry'))
    refresh()
  },
}
