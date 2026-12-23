import '@fontsource/jersey-10/latin.css'
import '@fontsource-variable/nunito-sans'
import './style.css'
import './view/hud.css'
import './view/journal.css'
import './view/inspector.css'
import { drawRuler } from './view/ruler.ts'
import { Terrain, type Point } from './engine/terrain.ts'
import { DAY, HZ, light } from './engine/config.ts'
import { seasonName } from './engine/climate.ts'
import type { Creature } from './engine/simulation.ts'
import { MAX_VIEW, type Command, type Snapshot, type Speed, type Tool } from './protocol.ts'
import { createPlayer, left, price, refusal, refusals, rules, wait, type Player } from './player.ts'
import { terrarium } from './view/terrarium.ts'
import { market } from './view/market.ts'
import { clearTree, drawTree, onTree } from './view/tree.ts'
import { Scene } from './view/scene.ts'
import { inspect } from './view/inspector.ts'
import { inspectEgg } from './view/eggcard.ts'
import { codex } from './view/codex.ts'
import { rescue, type Catalog } from './catalog.ts'
import { recentSeeds } from './storage.ts'
import { Remote } from './remote.ts'
import { Unpacker, type Parcel } from './bodies.ts'
import type { Reply } from './protocol.ts'
import { icons, icon, cursor } from './view/icons.ts'
import { navigation } from './view/controls.ts'
import { Ambience } from './view/audio.ts'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const all = (s: string) => document.querySelectorAll<HTMLElement>(s)
const write = (s: string, value: string | number) => {
  const el = $(s)
  if (el.textContent !== String(value)) el.textContent = String(value)
}
all('[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon!)))
const favicon = document.createElement('link')
favicon.rel = 'icon'
favicon.href = icons.logo
document.head.append(favicon)

// Con ?mondo=ws://host:porta/world si gioca nel mondo condiviso, dove decide il server.
// Senza, il mondo gira in questo browser e serve solo per le prove.
const shared = new URLSearchParams(location.search).get('mondo')
const remote = shared ? new Remote(shared, () => observer.value.trim()) : undefined
const worker = remote ?? new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const send = (command: Command) => worker.postMessage(command)
const audio = new Ambience()
const scene = new Scene(),
  cam = scene.cam
// Il server non manda più di MAX_VIEW: la telecamera non si allontana oltre.
if (remote) cam.span = MAX_VIEW
const seedParam = new URLSearchParams(location.search).get('seed')
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
let seed = Number(seedParam) >>> 0
let catalog: Catalog
let destination: URL | undefined
let lastWarning = ''
const observer = $<HTMLInputElement>('#observer')
try {
  observer.value = localStorage.getItem('ck.observer') ?? ''
} catch {}
observer.onchange = () => {
  try {
    localStorage.setItem('ck.observer', observer.value.trim())
  } catch {}
}
function known(c: Creature) {
  return !!catalog?.species.get(c.species)?.discoverer
}
function save(manual = false) {
  if (frame && !remote) send({ save: { x: cam.x, y: cam.y, z: cam.z }, manual })
}
function openBook(species?: string) {
  show()
  codex.open(species)
}
$('#book').onclick = () => openBook()
$('#study').onclick = () => {
  const c = frame.creatures.find((c) => c.id === cam.selected)
  if (!c) return
  if (known(c)) openBook(c.species)
  else send({ study: c.species, id: c.id, observer: observer.value.trim() || 'Naturalista locale' })
}
// Con ?dev la pagina espone scena e ultimo fotogramma, per prove e catture di schermo.
const dev = new URLSearchParams(location.search).has('dev')
if (dev) Object.assign(window, { ck: { scene, frame: () => frame } })
const home = { x: 0, y: 0 }
let frame: Snapshot,
  speed: Speed = 1,
  lastSpeed: Speed = 1,
  tool: Tool = 'observe'
let panel = '',
  messageTimer = 0
let player = createPlayer()
// Radice dell'albero genealogico mostrato nella scheda (di norma la creatura scelta).
let treeRoot = 0,
  treeAsked = 0
let netBusy = false
// Raggio del cerchio di mira del retino, in pixel.
const AIM = 64
const aim = $('#aim')
aim.style.width = aim.style.height = 2 * AIM + 'px'
let pointer = { x: -1, y: -1 }
$('#world').style.setProperty('--net', cursor('net'))
function toast(text: string) {
  // La finestra del terrario copre gli avvisi: li mostra lei.
  if (terrarium.visible) return terrarium.message(text)
  const output = $('output')
  write('output', text)
  output.hidden = false
  // Riaprirlo lo riporta in cima, anche sopra una finestra aperta nel frattempo.
  output.hidePopover?.()
  output.showPopover?.()
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => (output.hidden = true), 2000)
}
function show(next = '') {
  panel = next
  $('aside').hidden = !next
  $('aside').scrollTop = 0
  all('aside section').forEach((el) => (el.hidden = el.id !== next))
  if (next === 'settings') void listWorlds()
  if (next !== 'eggCard' && scene.egg) {
    scene.egg = 0
    send({ focus: 0 })
  }
  if (next !== 'inspect') {
    treeRoot = 0
    clearTree()
    if (cam.selected) send({ focus: 0 })
    cam.selected = 0
    cam.follow = false
    scene.rays = false
  }
}
function selectTool(t: Tool) {
  tool = t
  scene.reach = t === 'net' ? AIM : 0
  aim.hidden = t !== 'net' || pointer.x < 0
  show()
  $('#world').dataset.tool = t
  all('[data-tool]').forEach((el) => {
    el.classList.toggle('active', el.dataset.tool === t)
    el.setAttribute('aria-pressed', String(el.dataset.tool === t))
  })
}
function population(species: string) {
  if (remote) return catalog?.species.get(species)?.population ?? 0
  let n = 0
  for (const c of frame.creatures) if (c.species === species) n++
  return n
}
function inDanger(species: string) {
  const entry = catalog?.species.get(species)
  return !!entry && rescue({ ...entry, population: population(species) })
}
// Che cosa c'è sotto il puntatore: una creatura, altrimenti un uovo.
function targetAt(x: number, y: number) {
  const locked = tool === 'net' ? scene.nearest(x, y) : undefined
  if (tool === 'net' && !locked) return
  const creatureId = locked?.id ?? scene.hit(x, y)
  const c = frame.creatures.find((c) => c.id === creatureId)
  if (c) return { kind: 'creature' as const, id: c.id, species: c.species, point: c }
  const eggId = locked?.id ?? scene.hitEgg(x, y)
  const egg = frame.eggs.find((e) => e.id === eggId)
  if (egg) return { kind: 'egg' as const, id: egg.id, species: egg.species, point: egg }
}
// Sul telefono la scheda copre la metà bassa: il soggetto si porta una volta sola nella parte libera,
// con lo stesso scarto che la scena usa con Segui.
function reveal(p: Point) {
  if (innerWidth <= 680) cam.center({ x: p.x, y: p.y + (innerHeight * 0.21) / cam.scale })
}
function click(x: number, y: number) {
  const target = targetAt(x, y)
  if (tool === 'net') {
    if (!target) return toast('Punta il retino su una creatura o su un uovo')
    const reason = refusal(player, target.kind, inDanger(target.species), Date.now())
    if (reason) return toast(refusals[reason])
    if (netBusy) return
    netBusy = true
    show()
    send({ net: target.kind, id: target.id })
    return
  }
  if (!target) return show()
  if (target.kind === 'egg') {
    show('eggCard')
    scene.egg = target.id
    inspectEgg(target.point, frame.tick)
    reveal(target.point)
    send({ focus: target.id })
    audio.ping()
  } else select(target.point)
}
function select(c: Creature) {
  cam.selected = c.id
  cam.follow = false
  show('inspect')
  reveal(c)
  treeRoot = c.id
  treeAsked = 0
  send({ focus: c.id })
  inspect(c, frame, known(c), false, scene.rays)
  audio.ping()
}
function setSpeed(next: Speed, notify = true) {
  speed = next
  if (speed) lastSpeed = speed
  if (notify) send({ speed })
  const pause = $('#pause')
  pause.innerHTML = icon(speed ? 'pause' : 'play')
  pause.title = speed ? 'Pausa (Spazio)' : 'Riprendi (Spazio)'
  pause.setAttribute('aria-label', speed ? 'Pausa' : 'Riprendi')
  pause.classList.toggle('active', !speed)
  all('[data-speed]').forEach((el) => el.classList.toggle('active', Number(el.dataset.speed) === speed))
}

// Pulsante del retino: costo, catture rimaste oggi e barra di ricarica.
function netButton(now = Date.now()) {
  write('#netCost', rules.creature)
  const remaining = left(player, now)
  const pips = $('#netLeft')
  write('#netLeft', remaining + '/' + rules.daily)
  pips.title = 'Catture rimaste oggi: ' + remaining + ' su ' + rules.daily
  pips.setAttribute('aria-label', pips.title)
  $('#net').classList.toggle('spent', remaining <= 0 || player.terrarium.length >= rules.capacity)
  write('#credits', player.credits)
  write('#tankCount', player.terrarium.length + '/' + rules.capacity)
  $('#tank').classList.toggle('full', player.terrarium.length > 0)
  const h = player.habitat
  const needy = player.terrarium[0]?.kind === 'creature' && !!h && (h.water <= 0 || h.food <= 0)
  $('#tank').classList.toggle('needy', needy)
  const tank = needy ? 'Terrario (T): una ciotola è vuota' : 'Terrario (T)'
  if ($('#tank').title !== tank) $('#tank').title = $('#tank').ariaLabel = tank
}
// Avvisa una volta sola quando una ciotola si svuota o l'ospite muore, anche dopo un'assenza.
let worry: string | undefined
function hunger({ habitat: h, terrarium: guests }: Player) {
  if (!h) return
  const guest = guests[0]
  const need = h.water > 0 ? (h.food > 0 ? '' : 'è finito il cibo') : h.food > 0 ? 'è finita l’acqua' : 'sono finiti acqua e cibo'
  const now = h.lost && !guest ? 'morte ' + h.lost.id : guest?.kind === 'creature' && need ? need : ''
  if (now === worry) return
  worry = now
  if (h.lost && !guest) {
    try {
      if (localStorage.getItem('ck.lutto') === now) return
      localStorage.setItem('ck.lutto', now)
    } catch {}
    return `La tua ${h.lost.species} è morta di ${h.lost.cause}.`
  }
  // Se il terrario è aperto lo dice già il pannello.
  if (now && !terrarium.visible) return `Nel terrario ${need}: aprilo con T.`
}
function update(s: Snapshot) {
  const prev = frame
  frame = s
  if (s.caught?.ok) scene.taken.add(s.caught.id)
  scene.accept(s, map)
  if (s.player) {
    player = s.player
    netButton()
    terrarium.update(player, s.tick)
    market.purse(player)
  }
  if (s.market) market.update(s.market)
  if (s.traded) market.answer(s.traded)
  if (s.unread !== undefined) {
    write('#shopNews', s.unread)
    $('#shopNews').hidden = !s.unread
  }
  if (s.caught) {
    netBusy = false
    const { ok, kind, reason, captive } = s.caught
    if (ok && captive) {
      scene.captureEffect(captive)
      audio.chime('study', 1)
      toast(kind === 'egg' ? 'Uovo raccolto: è nel tuo terrario (T)' : 'Catturata: è nel tuo terrario (T)')
      selectTool('observe')
    } else
      toast(
        reason === 'gone'
          ? 'Troppo tardi: non c’è più.'
          : reason === 'unsupported'
            ? 'Il retino non è ancora collegato al mondo.'
            : reason === 'busy'
              ? 'Il mondo si sta riallineando: riprova tra poco.'
              : reason === 'offline'
                ? 'Il mondo condiviso non risponde: riprova tra poco.'
                : refusals[reason || 'cooldown'],
      )
  }
  if (s.released) {
    if (s.released.ok) {
      terrarium.close()
      scene.flash(cam, 0xa3ffbb)
      toast(s.released.kind === 'egg' ? 'Uovo rimesso nel mondo.' : 'Liberata nel mondo: buona fortuna.')
    } else if (s.released.reason) toast(s.released.reason)
    else toast('Qui il mondo non ha spazio o energia per accoglierla. Riprova altrove o più tardi.')
  }
  if (s.tree) market.tree(s.tree)
  if (s.tree && s.tree.root === treeRoot) drawTree(s.tree.root, s.tree.nodes, cam.selected, s.tick)
  if (s.catalog) {
    if (catalog && s.catalog.species.size > catalog.species.size) {
      const newSpecies = s.creatures.find((c) => !catalog.species.has(c.species))
      if (newSpecies) {
        const { x, y } = cam.screen(newSpecies)
        audio.chime('study', Math.max(0, 1 - Math.hypot(x - innerWidth / 2, y - innerHeight / 2) / 600))
      }
    }
    catalog = s.catalog
    codex.update(catalog)
    market.census(catalog)
  }
  if (s.resume) {
    home.x = cam.x
    home.y = cam.y
    if (s.resume.view) {
      cam.center(s.resume.view)
      cam.z = s.resume.view.z
      cam.limit()
    }
    setSpeed(s.resume.speed, false)
    // Senza i controlli del tempo un mondo salvato in pausa resterebbe fermo per sempre.
    if (!dev && speed !== 1) setSpeed(1)
    $('#loading').hidden = true
    if (remote) toast('Sei nel mondo condiviso')
    else if (s.resume.loaded)
      toast(s.resume.recovered ? 'Mondo ripreso · +' + s.resume.recovered + ' s' : 'Mondo ripreso')
  }
  // All'ingresso l'avviso conta più del benvenuto, che altrimenti lo coprirebbe.
  if (s.resume) worry = undefined
  const ready = $('#loading').hidden
  const news = [s.notice, ready && (s.player || s.resume) && hunger(player)].filter(Boolean).join(' ')
  if (news) toast(news)
  if (s.studied) {
    audio.chime('study', 1)
    openBook(s.studied)
  }
  if (s.journal) {
    $('#entries').replaceChildren(
      ...s.journal.map((entry) => {
        const p = document.createElement('p'),
          b = document.createElement('b')
        b.textContent =
          'Giorno ' +
          (1 + Math.floor(entry.tick / (HZ * DAY))) +
          ' · ' +
          Math.floor((entry.tick / HZ) % DAY) +
          ' s'
        p.append(b, entry.text)
        p.dataset.event = entry.text.startsWith('Primo ibrido.')
          ? 'hybrid'
          : entry.text.startsWith('Prima specie confermata.')
            ? 'species'
            : entry.text.startsWith('Primo uovo mangiato.')
              ? 'egg'
              : ''
        return p
      }),
    )
  }
  if (prev) {
    const kind =
      s.hatches > prev.hatches
        ? 'hatch'
        : s.births > prev.births
          ? 'birth'
          : s.bites > prev.bites
            ? 'bite'
            : undefined
    if (kind) {
      let volume = 0
      for (const c of s.creatures) {
        if (kind === 'bite' ? !c.biting : !c.parent || c.age > 0.5 || (kind === 'hatch' && !c.father))
          continue
        const { x, y } = cam.screen(c)
        volume = Math.max(volume, 1 - Math.hypot(x - innerWidth / 2, y - innerHeight / 2) / 600)
      }
      if (volume > 0) audio.chime(kind, volume)
    }
  }
  write('#day', 1 + Math.floor(s.tick / (HZ * DAY)))
  // Il sole è più alto a un quarto del ciclo: lì cade il mezzogiorno.
  const minutes = Math.floor((((s.tick / (HZ * DAY)) % 1) * 24 + 6) * 6) * 10
  write(
    '#hour',
    String(Math.floor(minutes / 60) % 24).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0'),
  )
  write('#eggs', s.eggTotal ?? s.eggs.length)
  write('#hatches', s.hatches)
  write('#bites', s.bites)
  write('#eggsEaten', s.eggsEaten)
  write('#hybrids', s.hybrids)
  write('#speciations', s.speciations)
  if (scene.egg) {
    const id = scene.egg
    const egg = s.eggs.find((e) => e.id === id)
    const born = egg ? undefined : s.creatures.find((c) => c.id === id)
    if (egg) inspectEgg(egg, s.tick)
    else if (born) {
      select(born)
      toast('L’uovo si è schiuso.')
    } else {
      show()
      toast('L’uovo è stato mangiato.')
    }
  }
  write('#season', seasonName(s.tick))
  const zone = scene.zone()
  if (zone) {
    write('#weather', Math.round(zone.temperature) + '°')
    write(
      '#precipitation',
      zone.precipitation === 'rain'
        ? 'Pioggia'
        : zone.precipitation === 'snow'
          ? 'Neve'
          : zone.ice
            ? 'Ghiaccio'
            : '',
    )
  }
  let species = 0
  if (s.dots) for (const e of catalog?.species.values() ?? []) species += Number(e.population > 0)
  else species = new Set(s.creatures.map((c) => c.species)).size
  const night = light(s.tick) < 0.32
  if (night !== !!$('#dayIcon').querySelector('.moon')) $('#dayIcon').innerHTML = icon(night ? 'moon' : 'sun')
  write('#population', s.dots?.length ?? s.creatures.length)
  write('#species', species)
  write('#births', s.births)
  write('#deaths', s.deaths)
  if (cam.selected) {
    const c = s.creatures.find((c) => c.id === cam.selected)
    if (c) inspect(c, s, known(c), cam.follow, scene.rays)
    else {
      show()
      toast('La creatura ha concluso il suo ciclo di vita.')
    }
  }
  // L'albero si aggiorna ogni pochi secondi: gli antenati vivi possono morire.
  if (treeRoot && performance.now() - treeAsked > 4000) {
    treeAsked = performance.now()
    send({ tree: treeRoot })
  }
  audio.update(s.tick, s.dots?.length ?? s.creatures.length)
}

function follow() {
  if (cam.selected) cam.follow = !cam.follow
}
$('#follow').onclick = follow
$('#sight').onclick = () => {
  scene.rays = !scene.rays
  $('#sight').classList.toggle('on', scene.rays)
}
$('#pause').onclick = () => setSpeed(speed ? 0 : lastSpeed)
$('#time').hidden = !dev || !!remote
// Salvataggi e semi riguardano solo il mondo locale.
all(remote ? '.local' : '.shared').forEach((el) => (el.hidden = true))
$('#renew').onclick = () => {
  if (
    confirm(
      'Far nascere un mondo nuovo? Quello attuale, con il tuo naturalista e le scoperte, viene archiviato sul server.',
    )
  )
    send({ renew: true })
}
// Con i controlli del tempo la barra non ci sta: in prova si rinuncia al marchio.
document.body.classList.toggle('dev', dev)
$('#tank').onclick = () => openTank()
function openTank() {
  show()
  terrarium.update(player, frame.tick)
  terrarium.open()
}
terrarium.on(
  (captive) => send({ release: captive.id, x: cam.x, y: cam.y }),
  (species) => {
    terrarium.close()
    openBook(species)
  },
  (supply) => send({ refill: supply }),
)
$('#shop').onclick = () => openMarket()
function openMarket(at?: 'own') {
  show()
  market.open(!!remote, at)
}
if (remote)
  terrarium.onSell(() => {
    terrarium.close()
    openMarket('own')
  })
market.on({
  deal: (deal) => send({ market: deal }),
  tree: (id) => send({ tree: id }),
  species: (species) => {
    market.close()
    openBook(species)
  },
})
onTree(
  (id) => {
    treeRoot = id
    treeAsked = performance.now()
    send({ tree: id })
  },
  (id) => {
    const c = frame.creatures.find((c) => c.id === id)
    if (!c) return toast('Non è più nel mondo.')
    cam.center(c)
    select(c)
  },
)
$('#close').onclick = () => show()
all('[data-panel]').forEach(
  (el) => (el.onclick = () => show(panel === el.dataset.panel ? '' : el.dataset.panel)),
)
all('[data-tool]').forEach((el) => (el.onclick = () => selectTool(el.dataset.tool as Tool)))
all('[data-speed]').forEach((el) => (el.onclick = () => setSpeed(Number(el.dataset.speed) as Speed)))
const number = (s: string) => $<HTMLInputElement>(s).valueAsNumber
all('#settings input[type=range]').forEach(
  (el) => (el.oninput = () => audio.set(number('#music'), number('#sounds'))),
)

async function listWorlds() {
  try {
    const options = await recentSeeds()
    const select = $<HTMLSelectElement>('#recent')
    select.replaceChildren(...options.map((n) => new Option(String(n), String(n), false, n === seed)))
  } catch {
    write('#status', 'Archivio non disponibile.')
  }
}
function restart(next: number, fresh = false) {
  const url = new URL(location.href)
  url.searchParams.set('seed', String(next))
  if (fresh)
    try {
      sessionStorage.setItem('ck.fresh', String(next))
    } catch {}
  destination = url
  // Se il mondo non si è aperto non c'è nulla da salvare, e nessuna risposta da aspettare.
  if (frame && $('#loading').hidden) save(true)
  else location.assign(url)
}
$('#recent').onchange = () => restart(Number($<HTMLSelectElement>('#recent').value))
$('#save').onclick = () => save(true)
$('form').onsubmit = (e) => {
  e.preventDefault()
  if (number('#seed') === seed) toast('Questo mondo è già aperto')
  else restart(number('#seed'))
}
all('#new, [data-new]').forEach((el) => (el.onclick = () => restart(randomSeed())))
const reset = () => {
  if (
    confirm(
      'Ricominciare dal seme ' + seed + '? Verranno sostituiti mondo, diario e scoperte di questa partita.',
    )
  )
    restart(seed, true)
}
all('#reset, [data-reset]').forEach((el) => (el.onclick = reset))
$('#unsaved').onclick = () => show('settings')
window.onkeydown = (e) => {
  if (!frame) return
  if (codex.visible) {
    if (e.key.toLowerCase() === 'e' && !e.repeat && !(e.target instanceof HTMLInputElement)) codex.close()
    return
  }
  if (terrarium.visible) {
    if (e.key.toLowerCase() === 't' && !e.repeat) terrarium.close()
    return
  }
  if (market.visible) return
  if (e.key === 'Escape') {
    selectTool('observe')
    return
  }
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.altKey || e.metaKey) return
  const key = e.key.toLowerCase()
  if (dev && !remote && key === ' ') e.preventDefault()
  if (key === '+' || key === '-') cam.zoom(key === '+' ? 1 : -1)
  // Un tasto tenuto premuto non deve aprire e chiudere i pannelli a raffica.
  if (e.repeat) return
  if (dev && !remote && key === ' ') $('#pause').click()
  if (dev && !remote && ['1', '2', '3'].includes(key)) setSpeed(([1, 2, 10] as const)[Number(key) - 1])
  if (key === 'f') follow()
  if (key === 'r') selectTool(tool === 'net' ? 'observe' : 'net')
  if (key === 't') openTank()
  if (key === 'm') openMarket()
  if (key === 'e') openBook()
  if (key === 'd') $('[data-panel=journal]').click()
  if (key === '?') $('[data-panel=help]').click()
}

// Etichetta accanto al bersaglio del retino: prezzo, oppure perché non si può.
const tip = $('#netTip')
window.addEventListener('pointermove', (e) => {
  pointer = { x: e.clientX, y: e.clientY }
  aim.hidden = tool !== 'net' || e.target !== $('#world')
  aim.style.transform = `translate(${e.clientX - AIM}px,${e.clientY - AIM}px)`
})
function netTip() {
  // Le creature si muovono anche a puntatore fermo: il bersaglio si ricalcola a ogni fotogramma.
  const target = tool === 'net' && !aim.hidden ? targetAt(pointer.x, pointer.y) : undefined
  if (tool === 'net') {
    scene.hover = target?.kind === 'creature' ? target.id : 0
    scene.hoverEgg = target?.kind === 'egg' ? target.id : 0
    const center = target ? cam.screen(target.point) : pointer
    aim.style.transform = `translate(${center.x - AIM}px,${center.y - AIM}px)`
  }
  tip.hidden = !target
  aim.classList.toggle('locked', !!target)
  if (!target) return
  const free = inDanger(target.species)
  const reason = refusal(player, target.kind, free, Date.now())
  const cost = price(target.kind, free)
  const text = reason
    ? {
        full: 'Terrario pieno',
        cooldown: 'In ricarica',
        limit: 'Catture finite',
        credits: 'Crediti insufficienti',
      }[reason]
    : cost
      ? cost + ' crediti'
      : 'In pericolo · gratis'
  const label = (target.kind === 'egg' ? 'Uovo · ' : '') + target.species
  if (tip.dataset.label !== label || tip.dataset.price !== text) {
    tip.dataset.label = label
    tip.dataset.price = text
    const name = document.createElement('em')
    name.textContent = label
    tip.replaceChildren(name, document.createTextNode(text))
  }
  tip.classList.toggle('no', !!reason)
  tip.classList.toggle('free', !reason && !cost)
  const { x, y } = cam.screen(target.point)
  const left = Math.max(4, Math.min(innerWidth - tip.offsetWidth - 4, x - tip.offsetWidth / 2))
  const top = y > AIM + tip.offsetHeight + 10 ? y - AIM - tip.offsetHeight - 10 : y + AIM + 10
  tip.style.transform = `translate(${Math.round(left)}px,${Math.round(top)}px)`
}
function loop(now: number) {
  scene.render(now, !speed)
  drawRuler(cam.scale)
  if (panel === 'inspect') write('#follow', cam.follow ? 'Lascia' : 'Segui')
  if (frame) {
    const rest = wait(player, Date.now())
    $('#net').style.setProperty('--cool', (rest / (10 * rules.cooldown)).toFixed(1) + '%')
    netTip()
  }
  requestAnimationFrame(loop)
}
// `rescue` offre un altro mondo quando è questo a non aprirsi: il salvataggio non si tocca da solo.
function cover(text: string, rescue = false) {
  write('#loadingText', text)
  $('#rescue').hidden = !rescue || !!remote
  $('#loading').hidden = false
}
const error = (rescue = false) => cover('Impossibile avviare il mondo. Ricarica la pagina.', rescue)
worker.onerror = () => error(true)
selectTool('observe')
navigation(scene, click, home)

let map: Terrain
async function start() {
  if (remote) seed = await remote.seed
  else if (seedParam === null) seed = (await recentSeeds().catch(() => []))[0] ?? randomSeed()
  const url = new URL(location.href)
  if (!remote) url.searchParams.set('seed', String(seed))
  history.replaceState(null, '', url)
  let fresh = false
  try {
    fresh = sessionStorage.getItem('ck.fresh') === String(seed)
    sessionStorage.removeItem('ck.fresh')
  } catch {}
  $<HTMLInputElement>('#seed').value = String(seed)
  map = new Terrain(seed)
  await scene.init(map)
  const bodies = new Unpacker()
  worker.onmessage = ({ data }: { data: (Reply & { failed?: boolean }) | Parcel }) => {
    if ('loading' in data) {
      cover(data.loading, data.failed)
      return
    }
    if ('saved' in data) {
      write('#status', data.error ?? 'Salvato alle ' + new Date(data.saved).toLocaleTimeString('it-IT'))
      $('#unsaved').hidden = !data.error
      $('#unsaved').title = data.error ?? ''
      if (data.error) {
        if (lastWarning !== data.error || data.manual) toast(data.error)
        lastWarning = data.error
        if (destination && confirm('Salvataggio non riuscito. Uscire comunque?')) location.assign(destination)
        else {
          destination = undefined
          try {
            sessionStorage.removeItem('ck.fresh')
          } catch {}
        }
      } else {
        lastWarning = ''
        if (data.manual) {
          if (destination) location.assign(destination)
          else toast('Mondo salvato')
        }
      }
      return
    }
    update('pose' in data ? bodies.unpack(data) : data)
  }
  send({ start: seed, fresh })
  if (remote) {
    let sent = ''
    setInterval(() => {
      const look = {
        x: Math.round(cam.x - innerWidth / 2 / cam.scale),
        y: Math.round(cam.y - innerHeight / 2 / cam.scale),
        w: Math.ceil(innerWidth / cam.scale),
        h: Math.ceil(innerHeight / cam.scale),
      }
      const view = JSON.stringify(look)
      if (view !== sent) send({ look })
      sent = view
    }, 150)
  }
  setInterval(() => {
    if (speed) save()
    netButton()
  }, 10000)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save()
  })
  window.addEventListener('pagehide', () => {
    if (!destination) save()
  })
  requestAnimationFrame(loop)
}
start().catch((e) => {
  error()
  console.error(e)
})
