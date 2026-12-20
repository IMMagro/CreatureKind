import './terrarium.css'
import { DAY, HZ } from '../engine/config.ts'
import { rules, type Captive, type Player } from '../player.ts'
import { art, canvasDraw, drawCreature } from './cells.ts'
import { icon } from './icons.ts'
import { duration } from './inspector.ts'

const dialog = document.createElement('dialog')
dialog.className = 'panel terrarium'
dialog.setAttribute('aria-labelledby', 'tr-title')
dialog.innerHTML = `
 <div class="tr-top">
   ${icon('terrarium')}<h2 id="tr-title">Terrario</h2>
   <span id="tr-slots"></span>
   <span class="tr-purse" title="Crediti">${icon('coin')}<b id="tr-credits"></b></span>
   <button id="tr-close" aria-label="Chiudi terrario">${icon('close')}</button>
 </div>
 <div class="tr-body">
   <div class="tr-tank"><canvas id="tr-canvas" width="208" height="128"></canvas></div>
   <div class="tr-info">
     <div id="tr-empty">
       <h3>Il terrario è vuoto</h3>
       <p>Scegli il retino (tasto <kbd>R</kbd>) e clicca una creatura o un uovo nel mondo: finirà qui.</p>
       <p>Le specie con pochi esemplari si catturano gratis: il retino serve anche a salvarle.</p>
     </div>
     <div id="tr-guest" hidden>
       <div id="tr-kind"></div>
       <h3 id="tr-name"></h3>
       <div class="tags" id="tr-tags"></div>
       <div class="pair">Cattura <b id="tr-when"></b></div>
       <div class="pair" id="tr-ageRow">Età alla cattura <b id="tr-age"></b></div>
       <div class="pair">Generazione <b id="tr-gen"></b></div>
       <div class="pair">Cellule <b id="tr-cells"></b></div>
       <div class="pair">Genitori <b id="tr-parents"></b></div>
       <p class="hint" id="tr-note"></p>
       <div class="tr-buttons">
         <button class="action" id="tr-release">Rilascia nel mondo</button>
         <button id="tr-species">Scheda della specie</button>
       </div>
     </div>
   </div>
 </div>
 <p class="tr-foot">Terrario base: un solo ospite. Terrari più grandi e a bioma arriveranno insieme ai crediti.</p>`
document.body.append(dialog)

const el = <T extends HTMLElement = HTMLElement>(id: string) => dialog.querySelector<T>('#tr-' + id)!
const canvas = el<HTMLCanvasElement>('canvas')
const ctx = canvas.getContext('2d')!
const draw = canvasDraw(ctx)
let guest: Captive | undefined,
  shown = '',
  running = false
const handlers = { release: (_: Captive) => {}, species: (_: string) => {} }

// Fondale disegnato una volta: vetro, sabbia, pozza, piante e sassi.
const backdrop = document.createElement('canvas')
backdrop.width = canvas.width
backdrop.height = canvas.height
{
  const b = backdrop.getContext('2d')!
  const { width: w, height: h } = backdrop
  const rect = (color: string, x: number, y: number, rw: number, rh: number) => {
    b.fillStyle = color
    b.fillRect(x, y, rw, rh)
  }
  rect('#12303a', 0, 0, w, h)
  for (let y = 0; y < 70; y += 2) rect(y % 4 ? '#153744' : '#173c49', 0, y, w, 2)
  // Fondo di sabbia con una riva irregolare.
  for (let x = 0; x < w; x += 2) {
    const top = 74 + Math.round(3 * Math.sin(x * 0.11) + 2 * Math.sin(x * 0.37))
    rect('#c9a868', x, top, 2, h - top)
    rect('#e3c98a', x, top, 2, 2)
    rect('#a98850', x, top + 26 + ((x * 7) % 5), 2, 2)
  }
  // Pozza d'acqua a sinistra.
  for (let y = 0; y < 22; y += 2) {
    const half = Math.round(34 * Math.sqrt(1 - ((y - 11) / 11) ** 2))
    rect(y < 4 ? '#7fe3e8' : y < 14 ? '#3fb7cf' : '#2b8fb8', 52 - half, 90 + y, 2 * half, 2)
  }
  rect('#d9fbff', 40, 94, 8, 2)
  rect('#d9fbff', 58, 98, 4, 2)
  // Sassi e piante.
  for (const [x, y] of [
    [150, 100],
    [176, 86],
    [118, 112],
  ]) {
    rect('#0c1320', x - 1, y - 1, 12, 8)
    rect('#8d97a3', x, y, 10, 6)
    rect('#c3ccd4', x + 1, y, 6, 2)
  }
  b.imageSmoothingEnabled = false
  for (const [x, y, s] of [
    [22, 62, 3],
    [168, 58, 4],
    [190, 66, 3],
    [96, 66, 2],
  ])
    b.drawImage(art.algae, x, y, 4 * s, 4 * s)
  // Riflessi del vetro e cornice.
  b.globalAlpha = 0.16
  rect('#ffffff', 10, 6, 4, 60)
  rect('#ffffff', 18, 6, 2, 34)
  b.globalAlpha = 1
  rect('#0c1320', 0, 0, w, 2)
  rect('#0c1320', 0, h - 2, w, 2)
  rect('#0c1320', 0, 0, 2, h)
  rect('#0c1320', w - 2, 0, 2, h)
  rect('#5f7688', 2, 2, w - 4, 2)
  rect('#5f7688', 2, h - 4, w - 4, 2)
  rect('#5f7688', 2, 2, 2, h - 4)
  rect('#5f7688', w - 4, 2, 2, h - 4)
}

function paint(now: number) {
  if (!dialog.open) {
    running = false
    return
  }
  const t = now / 1000
  ctx.imageSmoothingEnabled = false
  ctx.globalAlpha = 1
  ctx.drawImage(backdrop, 0, 0)
  if (guest?.kind === 'egg') {
    const wobble = Math.sin(t * 2.2) > 0.94 ? 1 : 0
    ctx.globalAlpha = 0.4
    ctx.fillStyle = '#0c1320'
    ctx.fillRect(122, 97, 20, 4)
    ctx.globalAlpha = 1
    ctx.drawImage(art.egg, 120 + wobble, 70, 24, 30)
    ctx.fillStyle = '#' + guest.color.toString(16).padStart(6, '0')
    ctx.fillRect(127 + wobble, 88, 6, 6)
    ctx.fillRect(135 + wobble, 79, 3, 3)
  } else if (guest) {
    // L'ospite passeggia piano avanti e indietro sulla sabbia.
    const swing = Math.sin(t * 0.22)
    const x = 118 + Math.round(swing * 46),
      y = 84 + Math.round(Math.sin(t * 0.31) * 6)
    const forward = Math.cos(t * 0.22) >= 0
    drawCreature(draw, { ...guest, angle: forward ? 0 : Math.PI, mood: 'Calma' }, x, y, 2, t, true)
    ctx.globalAlpha = 1
  }
  requestAnimationFrame(paint)
}

function refresh(player: Player, tick: number) {
  guest = player.terrarium[0]
  el('slots').textContent = player.terrarium.length + ' / ' + rules.capacity + ' ospiti'
  el('credits').textContent = String(player.credits)
  el('empty').hidden = !!guest
  el('guest').hidden = !guest
  if (!guest) {
    shown = ''
    return
  }
  const key = guest.kind + guest.id
  if (key === shown) return
  shown = key
  const egg = guest.kind === 'egg'
  el('kind').textContent = (egg ? 'Uovo' : 'Creatura') + ' #' + guest.id
  el('kind').style.color = '#' + guest.color.toString(16).padStart(6, '0')
  el('name').textContent = guest.species
  const tags: string[] = egg ? ['Uovo'] : [guest.stage]
  if (guest.longevity > 1.3) tags.push('Longeva')
  else if (guest.longevity < 0.8) tags.push('Breve')
  if (guest.hybrid) tags.push('Ibrido')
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
  el('cells').textContent = guest.cells.length ? String(guest.genome.length || guest.cells.length) : '—'
  el('parents').textContent = guest.parent
    ? '#' + guest.parent + (guest.father ? ' × #' + guest.father : '')
    : 'Fondatore'
  el('note').textContent = egg
    ? 'Il terrario non è ancora simulato: l’uovo resta in attesa e si schiuderà quando arriverà la vita in terrario.'
    : 'Il terrario non è ancora simulato: l’ospite riposa com’era al momento della cattura e non invecchia.'
  void tick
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
  on(release: (c: Captive) => void, species: (name: string) => void) {
    handlers.release = release
    handlers.species = species
  },
  open() {
    if (!dialog.open) dialog.showModal()
    if (!running) {
      running = true
      requestAnimationFrame(paint)
    }
  },
  close() {
    dialog.close()
  },
  update: refresh,
}
