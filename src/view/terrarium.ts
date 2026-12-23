import './terrarium.css'
import { DAY, HZ } from '../engine/config.ts'
import type { Captured, Egg } from '../engine/simulation.ts'
import { forecast, hours, lifeLeft, refusal, type Cause, type Supply } from '../habitat.ts'
import { rules, type Captive, type Player } from '../player.ts'
import { canvasDraw, drawCreature } from './cells.ts'
import { cartesian } from '../engine/body.ts'
import { eggPortrait } from './eggs.ts'
import { lamps, paintGreenhouse, paintPool, pool, surface } from './greenhouse.ts'
import { Routine, type Act, type Mind, type Scene } from './guest.ts'
import { skyTint } from './light.ts'
import { calm } from './motion.ts'
import { icon, paint as sprite } from './icons.ts'
import { duration } from './inspector.ts'

const dialog = document.createElement('dialog')
dialog.className = 'panel terrarium'
dialog.setAttribute('aria-labelledby', 'tr-title')
dialog.innerHTML = `
 <div class="tr-top">
   ${icon('terrarium')}<h2 id="tr-title">Terrario</h2>
   <span class="tr-biome">Serra base</span>
   <span id="tr-slots" title="Posti occupati">${icon('population')}<b id="tr-count"></b></span>
   <span class="tr-purse" title="Crediti">${icon('coin')}<b id="tr-credits"></b></span>
   <button id="tr-close" aria-label="Chiudi terrario">${icon('close')}</button>
 </div>
 <div class="tr-tank">
   <canvas id="tr-canvas" width="324" height="108" role="img"></canvas>
 </div>
 <p id="tr-warning" role="alert" hidden></p>
 <p id="tr-message" role="status"></p>
 <div id="tr-bowls" hidden></div>
 <div id="tr-empty">
   <h3>La serra è vuota</h3>
   <p id="tr-lost" role="status"></p>
   <p class="mouse">Chiudi la serra con <kbd>T</kbd> e scegli il retino con <kbd>R</kbd> per raccogliere un uovo o catturare una creatura.</p>
   <p class="touch">Chiudi la serra, tocca Retino in basso e poi una creatura o un uovo da portare qui.</p>
 </div>
 <div id="tr-guest" hidden>
   <div class="tr-overview">
     <div><h3 id="tr-name"></h3><span id="tr-kind"><span id="tr-stage"></span><i id="tr-doing"></i></span></div>
     <div id="tr-vitals"></div>
     <button id="tr-details" aria-expanded="false" aria-controls="tr-profile">${icon('observe')}<span id="tr-toggle"></span></button>
   </div>
   <div id="tr-profile" hidden>
     <div id="tr-tags" class="tags"></div>
     <div class="tr-facts">
       <div>Cattura <b id="tr-when"></b></div>
       <div id="tr-ageRow">Età <b id="tr-age"></b></div>
       <div>Generazione <b id="tr-gen"></b></div>
       <div>Cellule <b id="tr-cells"></b></div>
       <div>Genitori <b id="tr-parents"></b></div>
     </div>
   </div>
   <p id="tr-note"></p>
   <div class="tr-buttons">
     <button id="tr-species">${icon('book')}Scheda della specie</button>
     <button id="tr-sell">${icon('market')}Vendi al mercato</button>
     <button id="tr-cancel" hidden>Annulla</button>
     <button id="tr-release" aria-describedby="tr-note"></button>
   </div>
 </div>`
document.body.append(dialog)

const el = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#tr-' + id)!
const canvas = el<HTMLCanvasElement>('canvas')
const ctx = canvas.getContext('2d')!
const draw = canvasDraw(ctx)
// Punti della tela per ogni pixel della scena. La membrana ha 2,5 punti per pixel di scena: con un
// multiplo di 2,5 ogni suo punto cade intero e la creatura ha lo stesso dettaglio che ha nel mondo.
let sharp = 5
function resize() {
  sharp = (canvas.clientWidth * devicePixelRatio) / 324 > 5.5 ? 10 : 5
  if (canvas.width === 324 * sharp) return
  canvas.width = 324 * sharp
  canvas.height = 108 * sharp
}
let guest: Captive | undefined
let animation = 0,
  lastFrame = 0,
  progress = 0
let levels = { water: 1, food: 1 }

// Terra asciutta con due ciotole, oppure vasca e ciotola del cibo per chi vive nell'acqua.
type Layout = Scene & { backdrop?: HTMLCanvasElement }
const land: Layout = { from: 74, to: 250, water: 105, food: 205 }
const shore = { water: pool.x, food: 214, pool: { from: pool.x - 42, to: pool.x + 42 } }
const pond: Layout = { ...shore, from: pool.x - 42, to: 184 }
// Le anfibie escono anche dalla vasca, fino in fondo al sentiero.
const bank: Layout = { ...shore, from: pool.x - 42, to: 250 }
let layout = land,
  routine = new Routine(land)
let water: { level: number; canvas: HTMLCanvasElement } | undefined
const swims = (c?: Captive) => c?.kind === 'creature' && (c.aquatic ?? 0) >= 0.4
const handlers = {
  release: (_: Captive) => {},
  species: (_: string) => {},
  refill: (_: Supply) => {},
  sell: undefined as (() => void) | undefined,
}

// Una scheda per ciotola: miniatura ritagliata dalla serra, livello, durata e pulsante.
const supplies = (['water', 'food'] as const).map((supply) => {
  const water = supply === 'water'
  const card = document.createElement('div')
  card.className = 'tr-bowl'
  card.innerHTML = `
    <canvas width="36" height="19" aria-hidden="true"></canvas>
    <div>
      <h4>${water ? 'Acqua' : 'Cibo'} <b></b></h4>
      <div class="tr-track"><div></div></div>
      <small></small>
    </div>
    <button>Riempi · ${rules[supply] ? rules[supply] + ' crediti' : 'gratis'}</button>`
  el('bowls').append(card)
  const button = card.querySelector('button')!
  // Spento resta raggiungibile da tastiera, e senza crediti spiega perché.
  button.onclick = () => {
    if (button.ariaDisabled !== 'true') handlers.refill(supply)
    else if (button.title) terrarium.message(button.title)
  }
  return {
    supply,
    card,
    button,
    color: water ? '#86dcff' : '#bde779',
    thumb: card.querySelector('canvas')!.getContext('2d')!,
    name: card.querySelector('h4')!.firstChild as Text,
    score: card.querySelector('b')!,
    fill: card.querySelector<HTMLElement>('.tr-track div')!,
    text: card.querySelector('small')!,
  }
})
function ellipse(x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color
  for (let dy = -ry; dy <= ry; dy++) {
    const dx = Math.round(rx * Math.sqrt(1 - (dy * dy) / ((ry + 0.5) * (ry + 0.5))))
    ctx.fillRect(x - dx, y + dy, dx * 2 + 1, 1)
  }
}
// Il fondale ha le ciotole piene: sotto l'85% ridisegniamo l'interno con quello che resta.
function contents() {
  if (layout.pool) {
    const level = Math.ceil(levels.water * 20) / 20
    if (water?.level !== level) water = { level, canvas: paintPool(level) }
    ctx.drawImage(water.canvas, 0, 0)
  }
  for (const { supply } of supplies) {
    const level = levels[supply],
      water = supply === 'water',
      x = layout[supply]
    if (level > 0.85 || (water && layout.pool)) continue
    ellipse(x, 79, 11, 2, water ? '#1b3a63' : '#5a2a2c')
    if (level <= 0) continue
    const rx = Math.max(3, Math.round(4 + 7 * level))
    ellipse(x, 80, rx, 1, water ? '#49b8ee' : '#6fae45')
    ctx.fillStyle = water ? '#c9f6ff' : '#ffb85d'
    ctx.fillRect(x - Math.floor(rx / 2), 79, 3, 1)
    if (!water) {
      ctx.fillStyle = '#e0574f'
      ctx.fillRect(x + 1, 80, 2, 1)
    }
  }
}
/** Durata leggibile in giorni e ore reali. */
function span(ms: number, precise = false) {
  const h = Math.round(ms / 3_600_000)
  if (h < 1) return 'meno di un’ora'
  if (h < (precise ? 24 : 48)) return h === 1 ? 'un’ora' : h + ' ore'
  const days = precise ? Math.floor(h / 24) : Math.round(h / 24),
    rest = precise ? h % 24 : 0
  return (
    (days === 1 ? '1 giorno' : days + ' giorni') +
    (rest ? ' e ' + (rest === 1 ? 'un’ora' : rest + ' ore') : '')
  )
}
const about = (text: string) => (text.startsWith('meno') ? text : 'circa ' + text)
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

// Un fumetto dice a colpo d'occhio che cosa manca.
const bubble = (rows: string) =>
  sprite(rows, { k: '#182537', w: '#f7fff0', b: '#238cce', c: '#56dafa', g: '#489338', h: '#a4dd46' })
const thoughts = {
  water: bubble(`
  kkkkkkk
 kwwwbwwwk
kwwwwbwwwwk
kwwwbbbwwwk
kwwbcbbbwwk
kwwbcbbbwwk
kwwwbbbwwwk
 kwwwwwwwk
  kkwwkkk
    kwk
     k`),
  food: bubble(`
  kkkkkkk
 kwwwwwwwk
kwwwwwhhwwk
kwwwhhhgwwk
kwwhhghgwwk
kwwhghggwwk
kwwggggwwwk
 kwkwwwwwk
  kkwwkkk
    kwk
     k`),
}

// Ingombro del corpo rispetto al centro, a riposo e rivolto a destra.
function extent(c: Captive) {
  const parts = cartesian(c.cells)
  const span = (pick: (p: { x: number; y: number }) => number) =>
    (6 * Math.max(...parts.map(pick)) + 7) * (c.growth || 1)
  return {
    front: span((p) => p.x),
    back: span((p) => -p.x),
    below: span((p) => p.y),
    above: span((p) => -p.y),
  }
}
function footing(c: Captive) {
  const parts = cartesian(c.cells)
  const low = Math.max(...parts.map((p) => p.y))
  const feet = parts.filter((p) => p.y > low - 0.8)
  return ((6 * feet.reduce((n, p) => n + p.x, 0)) / feet.length) * (c.growth || 1)
}
function mind(c: Captive): Mind {
  const body = (c.source as Captured | undefined)?.creature
  const hour = new Date().getHours()
  return {
    ...levels,
    hydration: body?.hydration ?? 100,
    energy: body?.energy ?? 100,
    health: body?.health ?? 100,
    night: hour >= 21 || hour < 6,
    shore: layout.pool && surface(levels.water).rx,
    reach: Math.min(24, Math.round(extent(c).front)),
  }
}
const doing: Record<Act, string> = {
  rest: 'si riposa',
  walk: 'esplora',
  drink: 'beve',
  eat: 'mangia',
  sleep: 'dorme',
  wait: 'aspetta',
}
let facing = 1
function creature(c: Captive, t: number, dt: number) {
  const m = mind(c)
  if (!calm()) routine.step(dt, m)
  else routine.act = m.night ? 'sleep' : 'rest'
  const { act, way } = routine
  const { below, above } = extent(c)
  const snap = (v: number) => Math.round(v * sharp) / sharp
  const x = snap(routine.x)
  // Si gira in pochi fotogrammi, schiacciandosi come un foglio che ruota.
  facing = Math.abs(way - facing) < 0.5 ? way : facing + Math.sign(way - facing) * 0.5
  const mirror = facing || 0.25
  const mirrorSurface = layout.pool && levels.water > 0 ? surface(levels.water) : undefined
  const wet = !!mirrorSurface && Math.abs(x - pool.x) < mirrorSurface.rx - 4
  const weak = m.health < 40
  const step = act === 'walk' && !wet ? Math.abs(Math.sin(t * 7)) : 0
  const swell = wet ? Math.sin(t * 1.6) : 0
  const ground = 89
  const y = snap(ground - below - step * 2 + swell)

  if (!wet) {
    const half = Math.min(17, Math.round(below + 2))
    ctx.fillStyle = '#53312544'
    // Sotto la parte del corpo che tocca terra, non sotto il nucleo.
    const foot = Math.round(x + way * footing(c))
    // Ombra a contatto col ventre, sfumata a gradini come il resto della serra.
    for (const [dy, trim] of [
      [0, 4],
      [1, 0],
      [2, 4],
    ])
      ctx.fillRect(foot - half + trim, ground - 1 + dy, (half - trim) * 2, 1)
  }
  const mood =
    act === 'sleep'
      ? 'Dorme'
      : act === 'drink'
        ? 'Beve'
        : act === 'eat'
          ? 'Si nutre'
          : m.water <= 0
            ? 'Assetata'
            : m.food <= 0
              ? 'Affamata'
              : 'Calma'
  // Si china sulla ciotola a piccoli colpi; se è debole tiene il capo basso.
  const dip =
    act === 'eat' || (act === 'drink' && !wet) ? 0.16 + 0.1 * Math.round(Math.sin(t * 5)) : weak ? 0.14 : 0
  ctx.save()
  ctx.setTransform(mirror, 0, 0, 1, x * sharp, y * sharp)
  const busy = act === 'walk' || wet
  drawCreature(
    draw,
    { ...c, angle: dip, mood, biting: act === 'eat' && Math.sin(t * 5) > 0 },
    0,
    0,
    sharp,
    t,
    true,
    busy,
  )
  ctx.restore()

  if (wet) {
    // La parte immersa si vede attraverso l'acqua: la vasca si ridisegna sopra, velata.
    const line = Math.round(y + below * 0.25),
      width = 27
    ctx.save()
    ctx.beginPath()
    ctx.rect(x - width, line, width * 2, 108 - line)
    ctx.clip()
    ctx.globalAlpha = 0.62
    ctx.drawImage(water!.canvas, 0, 0)
    ctx.restore()
    const ring = 11 + Math.round((t * 5) % 9)
    ctx.fillStyle = '#d9fbff'
    ctx.fillRect(x - 9, line, 5, 1)
    ctx.fillRect(x + 3, line, 6, 1)
    ctx.fillStyle = '#d9fbff88'
    for (const side of [-1, 1]) ctx.fillRect(x + side * ring - 2, line + 2, 4, 1)
  }
  const px = Math.round(x)
  const missing = m.water <= 0 ? 'water' : m.food <= 0 ? 'food' : undefined
  const top = Math.round(y - above)
  if (act === 'sleep')
    for (let i = 0; i < 2; i++) {
      const rise = (t * 0.45 + i * 0.5) % 1
      zed(px + 8 + Math.round(rise * 8), top - Math.round(rise * 14), rise)
    }
  else if (missing && act !== 'drink' && act !== 'eat')
    ctx.drawImage(thoughts[missing], px + 3, Math.max(1, top - 13 + Math.round(Math.sin(t * 2))))
  write(
    act === 'wait'
      ? missing === 'food'
        ? 'cerca cibo'
        : 'cerca acqua'
      : wet && act === 'walk'
        ? 'nuota'
        : doing[act],
  )
}
function zed(x: number, y: number, rise: number) {
  ctx.fillStyle = rise > 0.75 ? '#f7fff066' : '#f7fff0'
  ctx.fillRect(x, y, 4, 1)
  ctx.fillRect(x + 2, y + 1, 1, 1)
  ctx.fillRect(x + 1, y + 2, 1, 1)
  ctx.fillRect(x, y + 3, 4, 1)
}
function write(text: string) {
  const label = el('doing')
  if (label.textContent !== text) label.textContent = text
}

// La serra segue l'orologio vero: la stessa luce del mondo, con le lanterne accese quando fa buio.
function light(t: number) {
  const now = new Date()
  const hour = now.getHours() + now.getMinutes() / 60
  const { ground } = skyTint(((hour - 6) / 24) * HZ * DAY)
  const dark = Math.min(1, (255 - (ground >> 16)) / 130)
  ctx.save()
  ctx.globalCompositeOperation = 'multiply'
  ctx.fillStyle = '#' + ground.toString(16).padStart(6, '0')
  ctx.fillRect(0, 0, 324, 108)
  if (dark > 0.25) {
    ctx.globalCompositeOperation = 'lighter'
    ctx.globalAlpha = dark
    for (const { x, y } of lamps) {
      for (const [r, color] of [
        [30, '#0c0702'],
        [25, '#0c0702'],
        [20, '#100903'],
        [15, '#160d04'],
        [10, '#221405'],
        [6, '#4a2f0e'],
      ] as const)
        ellipse(x, y + 2, r, r, color)
      for (const r of [38, 31, 24, 16]) ellipse(x, 86, r, Math.round(r / 3.5), '#150d04')
      ctx.fillStyle = '#ffdf8a'
      ctx.fillRect(x - 1, y - 2, 3, 5)
    }
    ctx.globalCompositeOperation = 'source-over'
    // Lucciole: ognuna ha la sua orbita lenta e il suo ritmo.
    for (let i = 0; i < 12; i++) {
      if (Math.sin(t * (0.9 + (i % 4) * 0.2) + i * 2.4) < 0.1) continue
      const x = Math.round(20 + ((i * 83) % 290) + 9 * Math.sin(t * 0.3 + i)),
        y = Math.round(34 + ((i * 29) % 46) + 5 * Math.sin(t * 0.5 + i * 1.7))
      ctx.fillStyle = '#d8ff7033'
      ctx.fillRect(x - 1, y - 1, 3, 3)
      ctx.fillStyle = '#f4ffb0'
      ctx.fillRect(x, y, 1, 1)
    }
  }
  ctx.restore()
}

// Solo animazione: scorte e salute arrivano già calcolate dal server o dal mondo locale.
function paint(now: number) {
  layout.backdrop ??= paintGreenhouse({ water: layout.pool ? undefined : layout.water, food: layout.food })
  ctx.save()
  ctx.scale(sharp, sharp)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(layout.backdrop, 0, -8)
  contents()
  for (const { supply, thumb } of supplies) {
    thumb.imageSmoothingEnabled = false
    const from = [layout[supply] - 18, 74, 36, 19].map((v) => v * sharp) as [number, number, number, number]
    thumb.drawImage(canvas, ...from, 0, 0, 36, 19)
  }
  const t = reducedMotion.matches ? 0 : now / 1000
  if (guest?.kind === 'egg') {
    const x = 143 + Number(Math.sin(t * 2.2) > 0.94)
    ctx.fillStyle = '#53312560'
    ctx.fillRect(x - 1, 84, 26, 4)
    ctx.drawImage(eggPortrait(guest, progress), x - 6, 50, 36, 40)
  } else if (guest) creature(guest, t, Math.min(0.25, Math.max(0, now - lastFrame) / 1000))
  light(t)
  ctx.restore()
}

function animate(now: number) {
  if (now - lastFrame >= 1000 / 20) {
    paint(now)
    lastFrame = now
  }
  animation = requestAnimationFrame(animate)
}

function start() {
  cancelAnimationFrame(animation)
  if (!dialog.open) return
  resize()
  lastFrame = performance.now()
  paint(lastFrame)
  if (!reducedMotion.matches) animation = requestAnimationFrame(animate)
}
dialog.onclose = () => {
  cancelAnimationFrame(animation)
  ask(false)
}
reducedMotion.addEventListener('change', start)
addEventListener('resize', start)

function details(open: boolean) {
  el('profile').hidden = !open
  el('details').setAttribute('aria-expanded', String(open))
  el('toggle').textContent = open
    ? 'Nascondi dettagli'
    : guest?.kind === 'egg'
      ? 'Scheda uovo'
      : 'Scheda ospite'
}
el('details').onclick = () => details(!!el('profile').hidden)

// Liberarla non si annulla: il primo clic spiega che cosa succede, il secondo conferma.
let asking = false,
  asked = 0
function ask(on: boolean) {
  asking = on
  const button = el('release')
  button.textContent = on ? 'Conferma: libera qui' : 'Rilascia nel mondo'
  button.classList.toggle('action', on)
  el('cancel').hidden = !on
  el('species').hidden = on
  el('sell').hidden = on || !handlers.sell
  note()
  if (!on) return
  asked = performance.now()
  button.scrollIntoView({ block: 'nearest' })
}
function note() {
  if (!guest) return
  const egg = guest.kind === 'egg'
  const body = (guest.source as Captured | undefined)?.creature
  const frail = !egg && !!body && Math.min(body.health, body.energy, body.hydration) < 30
  const where = `Tornerà nel punto del mondo che stai guardando${egg ? '' : ', con l’età che ha adesso'}. `
  el('note').textContent = asking
    ? where +
      (frail
        ? 'È debole: là fuori rischia di morire, conviene prima nutrirla.'
        : 'Per riprenderla servirà di nuovo il retino.')
    : egg
      ? 'La schiusa è sospesa in serra. L’uovo potrà schiudersi nel mondo dopo il rilascio.'
      : 'Vive al ritmo lento della serra: ben nutrita, ha ancora ' +
        about(span(lifeLeft(guest))) +
        ' reali di vita.'
  el('note').classList.toggle('frail', asking && frail)
}

function meter(label: string, value: number, color: string) {
  if (!Number.isFinite(value)) return
  const cell = document.createElement('div')
  const score = document.createElement('b')
  const track = document.createElement('div')
  const fill = document.createElement('div')
  score.textContent = Math.round(value) + '%'
  score.style.color = fill.style.backgroundColor = color
  fill.style.width = Math.min(100, Math.max(0, value)) + '%'
  track.append(fill)
  cell.append(label, score, track)
  el('vitals').append(cell)
}

const needs: Record<Cause, string> = { sete: 'di sete', fame: 'di fame', vecchiaia: 'di vecchiaia' }
function stock(player: Player) {
  const h = player.habitat
  const alive = guest?.kind === 'creature'
  // Anche a serra vuota si preparano le ciotole per chi arriverà.
  el('bowls').hidden = !h || guest?.kind === 'egg'
  let alarm = ''
  const lost = guest ? undefined : h?.lost
  const old = lost?.cause === 'vecchiaia'
  say(
    'lost',
    lost
      ? `La tua ${lost.species} è morta ${needs[lost.cause]}${old ? ', alla fine della sua vita' : ''}.`
      : '',
  )
  el('lost').classList.toggle('old', old)
  const before = levels
  levels = h ? { water: h.water, food: h.food } : { water: 1, food: 1 }
  if (!h) return say('warning', alarm)
  for (const s of supplies) {
    const level = h[s.supply],
      since = h.dry[s.supply]
    s.card.classList.toggle('low', level > 0 && level < 0.3)
    s.card.classList.toggle('dry', level <= 0)
    s.button.classList.toggle('action', level < 0.3)
    const poor = level <= 0.95 && player.credits < rules[s.supply]
    s.button.ariaDisabled = String(level > 0.95 || poor)
    s.button.title = poor ? refusal.credits : ''
    const what = s.supply === 'food' ? 'il cibo' : swims(guest) ? 'la vasca' : 'l’acqua'
    s.button.ariaLabel = `Riempi ${what}: ${rules[s.supply] ? rules[s.supply] + ' crediti' : 'gratis'}`
    s.score.textContent = Math.ceil(level * 100) + '%'
    s.score.style.color = level > 0 ? s.color : '#ff9c94'
    s.fill.style.width = level * 100 + '%'
    s.fill.style.backgroundColor = s.color
    s.name.data = s.supply === 'food' ? 'Cibo ' : swims(guest) ? 'Vasca ' : 'Acqua '
    s.text.textContent = !alive
      ? level > 0
        ? 'Si consuma solo con un ospite'
        : 'Vuota: preparala per il prossimo ospite'
      : level > 0
        ? 'Basta per ' + about(span(level * hours.bowl * 3_600_000))
        : since
          ? 'Vuota da ' + span(Date.now() - since)
          : 'Vuota'
  }
  if (!alive) return say('warning', alarm)
  // Appena riempita una ciotola, l'ospite ci va.
  for (const { supply } of supplies)
    if (dialog.open && levels[supply] > before[supply] + 0.04) routine.call(supply, mind(guest!))
  const end = h.water > 0 && h.food > 0 ? undefined : forecast(player)
  const empty =
    h.water > 0 ? 'Il cibo è finito' : h.food > 0 ? 'L’acqua è finita' : 'Acqua e cibo sono finiti'
  if (end) alarm = `${empty}. Così può vivere ancora ${about(span(end.ms, true))}.`
  say('warning', alarm)
}
// I lettori di schermo annunciano ogni riscrittura: si tocca il testo solo quando cambia.
function say(id: string, text: string) {
  if (el(id).textContent !== text) el(id).textContent = text
  el(id).hidden = !text && id === 'warning'
}

function refresh(player: Player, _tick: number) {
  const previous = guest
  guest = player.terrarium[0]
  el('count').textContent = player.terrarium.length + ' / ' + rules.capacity
  el('credits').textContent = String(player.credits)
  el('empty').hidden = !!guest
  if (previous?.id !== guest?.id || previous?.kind !== guest?.kind) {
    details(false)
    ask(false)
    layout = !swims(guest) ? land : guest!.aquatic! > 0.6 ? pond : bank
    routine = new Routine(layout)
  }
  stock(player)
  canvas.ariaLabel = !guest
    ? 'Serra vuota con ciotole per acqua e cibo'
    : guest.kind === 'egg'
      ? 'Uovo di ' + guest.species + ' nella serra'
      : `${guest.species} nella serra, ${swims(guest) ? 'con la vasca' : 'con la ciotola dell’acqua'} e la ciotola del cibo`
  // Se l'ospite è sparito con il fuoco sulla sua scheda, la tastiera riparte da Chiudi.
  if (!guest && dialog.open && el('guest').contains(document.activeElement)) el('close').focus()
  el('guest').hidden = !guest
  if (!guest) return start()

  const egg = guest.kind === 'egg'
  // Se presenti, leggiamo i dati pubblici della cattura senza accedere allo stato interno.
  const source = guest.source as (Captured & { egg?: Egg }) | undefined
  const shell = source?.egg
  progress = shell
    ? Math.max(0, Math.min(1, (guest.caught - shell.born) / Math.max(1, shell.hatch - shell.born)))
    : 0
  el('vitals').replaceChildren()
  if (egg && shell) meter('Incubazione alla cattura', progress * 100, 'var(--mint)')
  else if (!egg && source?.creature) {
    meter('Salute', source.creature.health, 'var(--mint)')
    meter('Energia', source.creature.energy, '#bde779')
    meter('Idratazione', source.creature.hydration, '#86dcff')
  }
  el('stage').textContent = '#' + guest.id + ' · ' + (egg ? 'Uovo' : guest.stage)
  if (egg) write('')
  el('name').textContent = guest.species
  const tags: string[] = []
  if (guest.longevity > 1.3) tags.push('Longeva')
  else if (guest.longevity < 0.8) tags.push('Breve')
  if (guest.hybrid) tags.push('Ibrido')
  if (guest.spines) tags.push('Spinosa')
  if (guest.venom) tags.push('Velenosa')
  if (guest.aquatic !== undefined)
    tags.push(guest.aquatic < 0.4 ? 'Terrestre' : guest.aquatic > 0.6 ? 'Acquatica' : 'Anfibia')
  el('tags').replaceChildren(
    ...tags.map((text) => {
      const span = document.createElement('span')
      span.textContent = text
      return span
    }),
  )
  el('when').textContent = 'Giorno ' + (1 + Math.floor(guest.caught / (HZ * DAY)))
  el('ageRow').hidden = egg
  el('age').textContent = duration(guest.age)
  el('gen').textContent = String(guest.generation)
  el('cells').textContent = String(guest.genome.length || guest.cells.length || '—')
  el('parents').textContent = guest.parent
    ? '#' + guest.parent + (guest.father ? ' × #' + guest.father : '')
    : 'Fondatore'
  note()
  start()
}

el('close').onclick = () => dialog.close()
el('release').onclick = () => {
  if (!guest) return
  if (!asking) return ask(true)
  // Un doppio clic non basta: la conferma va letta.
  if (performance.now() - asked < 600) return
  ask(false)
  handlers.release(guest)
}
el('release').onkeydown = (e) => e.repeat && e.preventDefault()
el('cancel').onclick = () => {
  ask(false)
  el('release').focus()
}
el('sell').onclick = () => handlers.sell?.()
el('species').onclick = () => guest && handlers.species(guest.species)
dialog.onkeydown = (e) => {
  e.stopPropagation()
  if (e.key.toLowerCase() === 't' && !e.repeat) dialog.close()
}

let quiet = 0
export const terrarium = {
  get visible() {
    return dialog.open
  },
  /** Nel mondo condiviso l'ospite si può portare al mercato; altrove il pulsante non c'è. */
  onSell(sell: () => void) {
    handlers.sell = sell
    el('sell').hidden = false
  },
  on(release: (c: Captive) => void, species: (name: string) => void, refill: (supply: Supply) => void) {
    handlers.refill = refill
    handlers.release = release
    handlers.species = species
  },
  open() {
    if (!dialog.open) {
      details(false)
      dialog.showModal()
      dialog.scrollTop = 0
      start()
    }
  },
  close() {
    dialog.close()
  },
  /** Un messaggio dentro il pannello, che altrimenti coprirebbe gli avvisi del gioco. */
  message(text: string) {
    say('message', text)
    clearTimeout(quiet)
    quiet = window.setTimeout(() => say('message', ''), 5000)
  },
  update: refresh,
}
