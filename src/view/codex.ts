import './codex.css'
import { DAY, HZ } from '../engine/config.ts'
import { createCatalog, standing, type Entry, type Catalog, type Standing } from '../catalog.ts'
import { drawPortrait } from './cells.ts'
import { icon } from './icons.ts'
import { bodyLength, millimetres } from './ruler.ts'

const dialog = document.createElement('dialog')
dialog.className = 'panel codex'
dialog.setAttribute('aria-labelledby', 'cx-title')
dialog.innerHTML = `
 <div class="cx-top">
   ${icon('dna')}<h2 id="cx-title">Enciclopedia</h2>
   <span id="cx-progress"></span>
   <button id="cx-close" aria-label="Chiudi enciclopedia">${icon('close')}</button>
 </div>
 <div class="cx-body">
   <div class="cx-index">
     <div class="cx-filters">
       <input id="cx-search" type="search" placeholder="Cerca specie" aria-label="Cerca specie">
       <select id="cx-filter" aria-label="Filtra specie">
         <option value="all">Tutte</option>
         <option value="alive">Vive</option>
         <option value="risk">A rischio</option>
         <option value="gone">Estinte</option>
         <option value="known">Catalogate</option>
         <option value="new">Da studiare</option>
       </select>
     </div>
     <div id="cx-list"></div>
     <p id="cx-empty" hidden>Nessuna specie trovata.</p>
   </div>
   <article id="cx-entry">
    <button id="cx-back">‹ Elenco delle specie</button>
    <div class="cx-intro">
      <canvas width="200" height="160" id="cx-photo"></canvas>
      <div>
        <div id="cx-status"></div>
        <h3 id="cx-name"></h3>
        <p id="cx-info"></p>
        <p id="cx-standing"></p>
        <p id="cx-credit"></p>
      </div>
    </div>
    <div class="cx-data">
      <span>Individui<b id="cx-count"></b></span>
      <span>Picco<b id="cx-peak"></b></span>
      <span>Comparsa<b id="cx-first"></b></span>
    </div>
    <h4>Popolazione nel tempo</h4>
    <svg id="cx-plot" role="img" aria-label="Numero di individui nel tempo" viewBox="0 0 400 86" preserveAspectRatio="none">
      <path d="M0 5H400M0 43H400M0 81H400" stroke="#354658" stroke-dasharray="3 4"/>
      <path id="cx-fill" fill="currentColor" opacity=".14"/>
      <path id="cx-line" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="2.5"/>
      <circle r="3" id="cx-dot" fill="currentColor"/>
    </svg>
    <div class="cx-axis"><span id="cx-start"></span><span id="cx-end"></span></div>
    <h4>Albero evolutivo</h4>
    <div id="cx-tree"></div>
   </article>
 </div>`
document.body.append(dialog)

function el<T extends Element = HTMLElement>(id: string) {
  return dialog.querySelector<T>('#cx-' + id)!
}
const search = el<HTMLInputElement>('search'),
  filter = el<HTMLSelectElement>('filter')
const list = el('list'),
  rows = new Map<string, HTMLButtonElement>()
let catalog = createCatalog(),
  selected = '',
  worldStart: Entry | undefined,
  treeKey = ''
const day = (t: number) => 'Giorno ' + (Math.floor(t / (HZ * DAY)) + 1)
const date = (t: number) => day(t) + ' · ' + Math.floor((t / HZ) % DAY) + ' s'
const hex = (c: number) => '#' + c.toString(16).padStart(6, '0')
function diet(e: Entry) {
  const gut = e.cells.some((c) => c.type === 'gut')
  const meat = e.cells.some((c) => c.type === 'meat')
  return gut ? (meat ? 'Onnivora' : 'Erbivora') : meat ? 'Carnivora' : 'Senza cellule digestive'
}

const outlook: Record<Standing, string> = {
  emergente: 'Emergente: non ha mai superato 10 individui insieme.',
  stabile: 'Stabile: ha almeno un quarto degli individui del suo picco.',
  'in declino': 'In declino: ne resta meno di un quarto rispetto al picco.',
  critica: 'Critica: era numerosa e ne restano 5 o meno. Catturarla per salvarla è gratis.',
  'solo uova': 'Critica: in natura restano solo uova.',
  'estinta in natura': 'Estinta in natura: sopravvive solo nei terrari.',
  estinta: 'Estinta per sempre.',
}
const atRisk = new Set<Standing>(['in declino', 'critica', 'solo uova', 'estinta in natura'])

function select(name: string) {
  selected = name
  dialog.classList.add('cx-reading')
  refresh()
  el('entry').scrollTop = 0
}
function rowFor(e: Entry) {
  let row = rows.get(e.name)
  if (!row) {
    row = document.createElement('button')
    row.innerHTML = '<canvas width="104" height="82"></canvas><em></em><span></span>'
    row.querySelector('em')!.textContent = e.name
    row.onclick = () => select(e.name)
    rows.set(e.name, row)
    list.append(row)
  }
  const known = String(!!e.discoverer)
  if (row.dataset.known !== known) {
    drawPortrait(row.querySelector('canvas')!, e, 0, !e.discoverer)
    row.dataset.known = known
    row.title = e.discoverer ? 'Catalogata' : 'Da studiare'
  }
  const active = String(selected === e.name)
  if (row.getAttribute('aria-pressed') !== active) row.setAttribute('aria-pressed', active)
  const amount = row.querySelector('span')!
  const state = standing(e)
  const count = e.population
    ? String(e.population)
    : state === 'solo uova'
      ? 'Solo uova'
      : state === 'estinta in natura'
        ? 'Nei terrari'
        : 'Estinta'
  if (amount.textContent !== count) amount.textContent = count
  return row
}

function chart(e: Entry) {
  const end = e.extinct ?? catalog.tick
  const span = Math.max(1, end - e.first)
  const points = e.history.slice()
  if (points.at(-1)?.[0] !== end) points.push([end, e.population])
  const coords = points.map(([tick, n]) => [
    4 + (392 * (tick - e.first)) / span,
    81 - (76 * n) / Math.max(1, e.peak),
  ])
  const last = coords.at(-1)!
  const path = 'M' + coords.map((p) => p.join(' ')).join(' L')
  el('plot').style.color = e.discoverer ? hex(e.color) : 'var(--muted)'
  el('line').setAttribute('d', path)
  el('fill').setAttribute('d', path + ' L' + last[0] + ' 81 L4 81 Z')
  el('dot').setAttribute('cx', String(last[0]))
  el('dot').setAttribute('cy', String(last[1]))
  el('start').textContent = date(e.first)
  el('end').textContent =
    e.extinct === undefined ? date(end) : (e.captive ? 'Estinta in natura · ' : 'Estinta · ') + date(end)
}

// Ogni nodo apre la sua scheda. La linea degli antenati si estende verso
// l'alto, i discendenti diretti sono i rami esplorabili sotto la specie.
function tree(e: Entry) {
  const key = JSON.stringify([e.name, catalog.species.size])
  if (key === treeKey) return
  treeKey = key
  const root = el('tree')
  root.replaceChildren()
  function node(name: string, relation: string) {
    const button = document.createElement('button')
    const label = document.createElement('small'),
      latin = document.createElement('em')
    label.textContent = relation
    latin.textContent = name
    button.append(label, latin)
    button.disabled = name === e.name
    button.onclick = () => select(name)
    root.append(button)
  }
  const ancestors = new Set<string>()
  let origin = e.origin
  while (origin && catalog.species.has(origin) && !ancestors.has(origin) && origin !== e.name) {
    ancestors.add(origin)
    origin = catalog.species.get(origin)!.origin
  }
  for (const a of [...ancestors].reverse()) node(a, a === e.origin ? 'Madre' : 'Antenata')
  node(e.name, e.origin ? 'Selezionata' : 'Fondatrice')
  for (const d of catalog.species.values()) if (d.origin === e.name) node(d.name, '↳ Figlia')
}
function detail(e: Entry) {
  el('name').textContent = e.name
  el('status').textContent = e.discoverer ? 'Catalogata' : 'Da studiare'
  el('status').style.color = e.discoverer ? hex(e.color) : 'var(--muted)'
  drawPortrait(el<HTMLCanvasElement>('photo'), e, 0, !e.discoverer)
  el('info').textContent = e.discoverer
    ? diet(e) + ' · ' + e.cells.length + ' cellule · ' + millimetres(bodyLength(e.cells)) + ' da adulta'
    : e.extinct === undefined
      ? 'Seleziona un individuo nel mondo e premi Cataloga.'
      : 'La specie è scomparsa dalla natura prima dello studio.'
  const state = standing(e)
  el('standing').textContent = outlook[state]
  el('standing').classList.toggle('risk', atRisk.has(state))
  el('credit').textContent = e.discoverer ? 'Scoperta da ' + e.discoverer + ' · ' + day(e.discovered!) : ''
  el('count').textContent = String(e.population)
  el('peak').textContent = String(e.peak)
  el('first').textContent = day(e.first)
  chart(e)
  tree(e)
}
function refresh() {
  let first = '',
    known = 0
  const term = search.value.trim().toLowerCase()
  for (const e of catalog.species.values()) {
    if (e.discoverer) known++
    const row = rowFor(e)
    const hidden =
      !e.name.toLowerCase().includes(term) ||
      (filter.value === 'alive' && !e.population) ||
      (filter.value === 'risk' && !atRisk.has(standing(e))) ||
      (filter.value === 'gone' && e.extinct === undefined) ||
      (filter.value === 'known' && !e.discoverer) ||
      (filter.value === 'new' && !!e.discoverer)
    if (row.hidden !== hidden) row.hidden = hidden
    if (!row.hidden && !first) first = e.name
  }
  el('progress').textContent = known + ' / ' + catalog.species.size + ' catalogate'
  el('empty').hidden = !!first
  if (selected && rows.get(selected)?.hidden) selected = ''
  if (!selected && first) {
    selected = first
    rows.get(first)!.setAttribute('aria-pressed', 'true')
  }
  const current = catalog.species.get(selected)
  el('entry').hidden = !current
  if (current) detail(current)
}
function applyFilter() {
  selected = ''
  refresh()
  list.scrollTop = 0
  el('entry').scrollTop = 0
}
search.oninput = filter.onchange = applyFilter
el('back').onclick = () => dialog.classList.remove('cx-reading')
el('close').onclick = () => dialog.close()
dialog.onkeydown = (e) => {
  e.stopPropagation()
  if (e.key.toLowerCase() === 'e' && !e.repeat && e.target !== search && e.target !== filter) dialog.close()
}

export const codex = {
  get visible() {
    return dialog.open
  },
  open(species?: string) {
    if (species) {
      search.value = ''
      filter.value = 'all'
      selected = species
    }
    dialog.classList.toggle('cx-reading', !!species)
    if (!dialog.open) dialog.showModal()
    refresh()
    if (species) {
      el('entry').scrollTop = 0
      rows.get(species)?.scrollIntoView({ block: 'nearest' })
    }
  },
  close() {
    dialog.close()
  },
  update(next: Catalog) {
    const initial = next.species.values().next().value
    if (next.tick < catalog.tick || initial?.name !== worldStart?.name) {
      rows.clear()
      list.replaceChildren()
      treeKey = selected = ''
      search.value = ''
      filter.value = 'all'
    }
    worldStart = initial
    catalog = next
    if (dialog.open) refresh()
  },
}
