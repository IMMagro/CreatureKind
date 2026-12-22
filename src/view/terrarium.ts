import './terrarium.css'
import { DAY, HZ } from '../engine/config.ts'
import type { Captured, Egg } from '../engine/simulation.ts'
import { forecast, hours, lifeLeft, type Cause, type Supply } from '../habitat.ts'
import { rules, type Captive, type Player } from '../player.ts'
import { art, canvasDraw, drawCreature } from './cells.ts'
import { paintGreenhouse } from './greenhouse.ts'
import { icon } from './icons.ts'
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
   <canvas id="tr-canvas" width="324" height="108" aria-label="Serra con ciotole per acqua e cibo"></canvas>
 </div>
 <p id="tr-warning" role="alert" hidden></p>
 <div id="tr-bowls" hidden></div>
 <div id="tr-empty">
   <h3>La serra è vuota</h3>
   <p id="tr-lost" hidden></p>
   <p class="mouse">Chiudi la serra con <kbd>T</kbd> e scegli il retino con <kbd>R</kbd> per raccogliere un uovo o catturare una creatura.</p>
   <p class="touch">Chiudi la serra, tocca Retino in basso e poi una creatura o un uovo da portare qui.</p>
 </div>
 <div id="tr-guest" hidden>
   <div class="tr-overview">
     <div><h3 id="tr-name"></h3><span id="tr-kind"></span></div>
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
     <button class="action" id="tr-release">Rilascia nel mondo</button>
   </div>
 </div>`
document.body.append(dialog)

const el = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#tr-' + id)!
const canvas = el<HTMLCanvasElement>('canvas')
const ctx = canvas.getContext('2d')!
const draw = canvasDraw(ctx)
let guest: Captive | undefined, backdrop: HTMLCanvasElement | undefined
let animation = 0, lastFrame = 0, progress = 0
let levels = { water: 1, food: 1 }
const handlers = {
  release: (_: Captive) => {},
  species: (_: string) => {},
  refill: (_: Supply) => {},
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
  button.onclick = () => handlers.refill(supply)
  return {
    supply,
    card,
    button,
    // Centro dell'interno della ciotola sulla tela della serra.
    x: water ? 105 : 205,
    color: water ? '#86dcff' : '#bde779',
    thumb: card.querySelector('canvas')!.getContext('2d')!,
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
  for (const { supply, x } of supplies) {
    const level = levels[supply],
      water = supply === 'water'
    if (level > 0.85) continue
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
  return (days === 1 ? '1 giorno' : days + ' giorni') + (rest ? ' e ' + (rest === 1 ? 'un’ora' : rest + ' ore') : '')
}
const about = (text: string) => (text.startsWith('meno') ? text : 'circa ' + text)
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

// Solo animazione: scorte e salute arrivano già calcolate dal server o dal mondo locale.
function paint(now: number) {
  backdrop ??= paintGreenhouse()
  ctx.save()
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(backdrop, 0, -8)
  contents()
  for (const { x, thumb } of supplies) thumb.drawImage(canvas, x - 18, 74, 36, 19, 0, 0, 36, 19)
  const t = reducedMotion.matches ? 0 : now / 1000
  if (guest?.kind === 'egg') {
    const x = 155 + Number(Math.sin(t * 2.2) > 0.94)
    ctx.fillStyle = '#53312560'
    ctx.fillRect(x - 1, 84, 26, 4)
    ctx.drawImage(art[progress > 0.8 ? 'shell' : progress > 0.5 ? 'crack' : 'egg'], x, 56, 24, 30)
    ctx.fillStyle = '#' + guest.color.toString(16).padStart(6, '0')
    ctx.fillRect(x + 9, 71, 6, 6)
    ctx.fillRect(x + 9, 62, 3, 3)
  } else if (guest) {
    const x = 157 + Math.round(14 * Math.sin(t * 0.65))
    const angle = Math.cos(t * 0.65) >= 0 ? 0 : Math.PI
    ctx.fillStyle = '#53312544'
    // Ombra a contatto col ventre, sfumata a gradini come il resto della serra.
    for (const [dy, half] of [[0, 12], [1, 15], [2, 12]]) ctx.fillRect(x - half, 80 + dy, half * 2, 1)
    drawCreature(draw, { ...guest, angle, mood: 'Calma' }, x, 74, 1, t, true)
  }
  ctx.restore()
}

function animate(now: number) {
  if (now - lastFrame >= 1000 / 12) {
    paint(now)
    lastFrame = now
  }
  animation = requestAnimationFrame(animate)
}

function start() {
  cancelAnimationFrame(animation)
  if (!dialog.open) return
  paint(performance.now())
  if (guest && !reducedMotion.matches) animation = requestAnimationFrame(animate)
}
dialog.onclose = () => cancelAnimationFrame(animation)
reducedMotion.addEventListener('change', start)

function details(open: boolean) {
  el('profile').hidden = !open
  el('details').setAttribute('aria-expanded', String(open))
  el('toggle').textContent = open ? 'Nascondi dettagli' : guest?.kind === 'egg' ? 'Scheda uovo' : 'Scheda ospite'
}
el('details').onclick = () => details(!!el('profile').hidden)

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
  const alive = guest?.kind === 'creature' && !!h
  el('bowls').hidden = !alive
  el('warning').hidden = true
  const lost = guest ? undefined : h?.lost
  el('lost').hidden = !lost
  if (lost) el('lost').textContent = `La tua ${lost.species} è morta ${needs[lost.cause]}.`
  levels = h ? { water: h.water, food: h.food } : { water: 1, food: 1 }
  if (!alive) return
  for (const s of supplies) {
    const level = h[s.supply],
      since = h.dry[s.supply]
    s.card.classList.toggle('low', level > 0 && level < 0.3)
    s.card.classList.toggle('dry', level <= 0)
    s.button.classList.toggle('action', level < 0.3)
    s.button.disabled = level > 0.95
    s.score.textContent = Math.ceil(level * 100) + '%'
    s.score.style.color = level > 0 ? s.color : '#ff9c94'
    s.fill.style.width = level * 100 + '%'
    s.fill.style.backgroundColor = s.color
    s.text.textContent = level > 0
      ? 'Basta per ' + about(span(level * hours.bowl * 3_600_000))
      : since ? 'Vuota da ' + span(Date.now() - since) : 'Vuota'
  }
  if (h.water > 0 && h.food > 0) return
  const end = forecast(player)
  if (!end) return
  const [need, without] = h.water > 0 ? ['fame', 'cibo'] : h.food > 0 ? ['sete', 'acqua'] : ['fame e sete', 'acqua e cibo']
  el('warning').textContent = `Ha ${need}. Senza ${without} può vivere ancora ${about(span(end.ms, true))}.`
  el('warning').hidden = false
}

function refresh(player: Player, _tick: number) {
  const previous = guest
  guest = player.terrarium[0]
  el('count').textContent = player.terrarium.length + ' / ' + rules.capacity
  el('credits').textContent = String(player.credits)
  el('empty').hidden = !!guest
  stock(player)
  el('guest').hidden = !guest
  if (previous?.id !== guest?.id || previous?.kind !== guest?.kind) details(false)
  if (!guest) return start()

  const egg = guest.kind === 'egg'
  // Se presenti, leggiamo i dati pubblici della cattura senza accedere allo stato interno.
  const source = guest.source as (Captured & { egg?: Egg }) | undefined
  const shell = source?.egg
  progress = shell ? Math.max(0, Math.min(1, (guest.caught - shell.born) / Math.max(1, shell.hatch - shell.born))) : 0
  el('vitals').replaceChildren()
  if (egg && shell) meter('Incubazione alla cattura', progress * 100, 'var(--mint)')
  else if (!egg && source?.creature) {
    meter('Salute', source.creature.health, 'var(--mint)')
    meter('Energia', source.creature.energy, '#bde779')
    meter('Idratazione', source.creature.hydration, '#86dcff')
  }
  el('kind').textContent = '#' + guest.id + ' · ' + (egg ? 'Uovo' : guest.stage)
  el('name').textContent = guest.species
  const tags: string[] = []
  if (guest.longevity > 1.3) tags.push('Longeva')
  else if (guest.longevity < 0.8) tags.push('Breve')
  if (guest.hybrid) tags.push('Ibrido')
  if (guest.spines) tags.push('Spinosa')
  if (guest.venom) tags.push('Velenosa')
  if (guest.aquatic !== undefined)
    tags.push(guest.aquatic < 0.4 ? 'Terrestre' : guest.aquatic > 0.6 ? 'Acquatica' : 'Anfibia')
  el('tags').replaceChildren(...tags.map((text) => {
    const span = document.createElement('span')
    span.textContent = text
    return span
  }))
  el('when').textContent = 'Giorno ' + (1 + Math.floor(guest.caught / (HZ * DAY)))
  el('ageRow').hidden = egg
  el('age').textContent = duration(guest.age)
  el('gen').textContent = String(guest.generation)
  el('cells').textContent = String(guest.genome.length || guest.cells.length || '—')
  el('parents').textContent = guest.parent
    ? '#' + guest.parent + (guest.father ? ' × #' + guest.father : '')
    : 'Fondatore'
  el('note').textContent = egg
    ? 'La schiusa è sospesa in serra. L’uovo potrà schiudersi nel mondo dopo il rilascio.'
    : 'Vive al ritmo lento della serra: ben nutrita, ha ancora ' + about(span(lifeLeft(guest))) + ' reali di vita.'
  start()
}

el('close').onclick = () => dialog.close()
el('release').onclick = () => guest && handlers.release(guest)
el('species').onclick = () => guest && handlers.species(guest.species)
dialog.onkeydown = (e) => {
  e.stopPropagation()
  if (e.key.toLowerCase() === 't') dialog.close()
}

export const terrarium = {
  get visible() {
    return dialog.open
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
  update: refresh,
}
