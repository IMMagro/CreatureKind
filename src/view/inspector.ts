import type { Creature } from '../engine/simulation.ts'
import type { Snapshot } from '../protocol.ts'
import { art, cellNames, drawPortrait } from './cells.ts'
import { Signs } from './condition.ts'
import { bodyLength, millimetres } from './ruler.ts'
import { HZ, ecology } from '../engine/config.ts'

const get = (id: string) => document.getElementById(id)!
const write = (id: string, value: string | number) => {
  const el = get(id)
  if (el.textContent !== String(value)) el.textContent = String(value)
}
const percent = (value: number) => Math.round(value) + '%'
// I confini degli stadi sulla barra della vita seguono quelli del motore.
const lifeTrack = get('life')
lifeTrack.style.setProperty('--young', ecology.youthUntil * 100 + '%')
lifeTrack.style.setProperty('--elder', ecology.elderFrom * 100 + '%')

let lastBody = '',
  lastTags = ''
// "3 min 20 s": i secondi da soli bastano solo nel primo minuto di vita.
export function duration(seconds: number) {
  const s = Math.floor(seconds)
  return s < 60 ? s + ' s' : Math.floor(s / 60) + ' min ' + (s % 60) + ' s'
}
// Tratti della creatura: longevità, ambiente, incrocio tra specie e seme trasportato.
function tags(c: Creature) {
  const list: [string, string, string][] = []
  if (c.longevity > 1.3)
    list.push(['long', 'Longeva', 'Gene della longevità alto: vive più a lungo, ma consuma di più'])
  else if (c.longevity < 0.8)
    list.push(['short', 'Breve', 'Gene della longevità basso: vita corta e metabolismo leggero'])
  // Dalle leggi 10 dove può vivere lo decide il respiro, non gli arti.
  const breath = c.gills !== undefined && c.lungs !== undefined
  const aquatic = breath ? 0.5 + (c.gills! - c.lungs!) / 2 : c.aquatic
  const organs = breath ? `. Branchie ${Math.round(c.gills! * 100)}%, polmoni ${Math.round(c.lungs! * 100)}%` : ''
  if (aquatic !== undefined)
    list.push(
      aquatic > 0.6
        ? ['water', 'Acquatica', 'Vive in acqua: sulla terra si secca in fretta' + organs]
        : aquatic < 0.4
          ? ['land', 'Terrestre', 'Vive sulla terra: in acqua profonda le manca il respiro' + organs]
          : ['both', 'Anfibia', 'Se la cava sia in acqua sia sulla terra' + organs],
    )
  if (c.nature?.night !== undefined && c.nature.night > 0.6)
    list.push(['night', 'Notturna', 'Vede meglio al buio che in piena luce e dorme più volentieri di giorno'])
  if (c.hybrid)
    list.push(['hybrid', 'Ibrido', 'Figlia di due specie affini: meno fertile'])
  if (c.spines)
    list.push(['spines', 'Spinosa', 'Chi la morde si ferisce e le fa meno male'])
  if (c.mutability !== undefined && (c.mutability < 0.25 || c.mutability > 0.55))
    list.push(c.mutability < 0.4
      ? ['stable', 'Stabile', 'I suoi figli mutano di rado']
      : ['mutable', 'Mutevole', 'I suoi figli mutano spesso'])
  if (c.venom)
    list.push(['venom', 'Velenosa', 'Chi ne mangia la carne si ammala e, se ha un cervello, impara a evitarla'])
  const key = list.map((t) => t[0]).join()
  if (key === lastTags) return
  lastTags = key
  fill(get('tags'), list)
}
function fill(box: HTMLElement, list: readonly (readonly [string, string, string])[]) {
  box.hidden = !list.length
  box.replaceChildren(
    ...list.map(([kind, text, title]) => {
      const el = document.createElement('span')
      el.dataset.kind = kind
      el.textContent = text
      el.title = title
      return el
    }),
  )
}
// Stati di salute: compaiono solo quando contano, sotto i pulsanti: così non li spostano mentre si preme.
const signs = new Signs()
let lastSigns = ''
function states(c: Creature, seconds: number) {
  const list = signs.read(c, seconds)
  const key = list.map((s) => s.kind).join()
  if (key === lastSigns) return
  lastSigns = key
  fill(get('states'), list.map((s) => [s.kind, s.text, s.title] as const))
}
const actionLabels = ['Sterzo', 'Moto', 'Pasto', 'Divisione', 'Morso', 'Segnale']
const rows = [
  ['Cibo', 0, 5, '#a5ea77'],
  ['Simili', 5, 5, '#8ee9dc'],
  ['Acqua', 10, 5, '#67d6fb'],
  ['Prede', 23, 5, '#92f3bc'],
  ['Predatori', 28, 5, '#ff887d'],
  ['Stato e bias', 15, 8, '#ffce79'],
  ['Ricordi', 33, 7, '#c29df8'],
] as const
const names = { food: 'Cibo', water: 'Acqua', danger: 'Pericolo', attacker: 'Aggressore' }
type Activity = NonNullable<Snapshot['activity']> & {
  personality?: Record<'boldness' | 'sociability' | 'curiosity' | 'aggression', number>
  learned?: number
  memories?: { kind: keyof typeof names; x: number; y: number; id: number; strength: number }[]
}

// Ciascun quadratino è un valore effettivo della rete, anche a simulazione ferma.
function activity(a: Activity) {
  const ctx = (get('brain') as HTMLCanvasElement).getContext('2d')!
  ctx.setTransform(2, 0, 0, 2, 0, 0)
  ctx.clearRect(0, 0, 270, 219)
  ctx.font = 'bold 12px sans-serif'
  const dot = (x: number, y: number, v: number, color: string, w = 12) => {
    ctx.fillStyle = '#31455b'
    ctx.fillRect(x, y, w, 10)
    ctx.fillStyle = v < 0 ? '#ff8a86' : color
    ctx.globalAlpha = Math.min(1, Math.abs(v))
    ctx.fillRect(x, y, w, 10)
    ctx.globalAlpha = 1
  }
  for (const [row, [label, start, n, color]] of rows.entries()) {
    const y = 8 + row * 16
    ctx.fillStyle = color
    ctx.fillText(label, 8, y + 9)
    for (let i = 0; i < n; i++) dot(93 + i * 21, y, a.senses[start + i] ?? 0, color, 17)
  }
  ctx.fillStyle = '#dfeced'
  ctx.fillText('Neuroni', 8, 137)
  ctx.fillText('Azioni', 124, 137)
  a.memory.forEach((v, i) => dot(8 + (i % 6) * 16, 147 + Math.floor(i / 6) * 17, v, '#c29df8'))
  a.outputs.forEach((v, i) => {
    const x = 124 + (i % 2) * 71,
      y = 147 + Math.floor(i / 2) * 21
    dot(x, y, v, '#7af1ca', 10)
    ctx.fillStyle = '#dfeced'
    ctx.font = 'bold 11px sans-serif'
    ctx.fillText(actionLabels[i], x + 13, y + 9)
  })
}

function mind(a: Activity) {
  if (!a.personality || !a.memories) {
    get('mind').hidden = get('perception').hidden = true
    return
  }
  for (const k of ['boldness', 'sociability', 'curiosity', 'aggression'] as const)
    write(k, percent(a.personality[k] * 100))
  write('learned', a.learned ?? 0)
  for (const [key, start] of [
    ['prey', 23],
    ['risk', 28],
  ] as const) {
    let signal = 0
    for (let i = start; i < start + 5; i++) signal = Math.max(signal, a.senses[i])
    get(key + 'Seen').classList.toggle('alert', signal > 0)
    write(key + 'Range', signal > 0 ? 'Visibili' : '—')
  }
  const box = get('memories')
  if (!a.memories.length) {
    write('memories', 'Nessun ricordo attivo')
    return
  }
  if (!box.childElementCount) box.textContent = ''
  while (box.childElementCount > a.memories.length) box.lastElementChild!.remove()
  a.memories.forEach((m, i) => {
    let row = box.children[i] as HTMLElement | undefined
    if (!row) {
      row = document.createElement('div')
      row.innerHTML = '<b></b><span></span><strong></strong>'
      row.title = 'Luogo ricordato (x, y) e intensità del ricordo'
      box.append(row)
    }
    if (row.dataset.kind !== m.kind) row.dataset.kind = m.kind
    const values = [
      names[m.kind] + (m.id ? ' #' + m.id : ''),
      Math.floor(m.x) + ' · ' + Math.floor(m.y),
      percent(m.strength * 100),
    ]
    values.forEach((text, j) => {
      if (row.children[j].textContent !== text) row.children[j].textContent = text
    })
  })
}

export function inspect(c: Creature, s: Snapshot, known: boolean, following: boolean, rays: boolean) {
  const key = c.id + '-' + c.cells.length + '-' + c.species
  if (key !== lastBody) {
    lastBody = key
    const types = new Set(c.cells.map((c) => c.type))
    get('sight').hidden = !types.has('eye')

    write('number', '#' + c.id)
    write('latin', c.species)
    write('gen', c.generation)
    write('parent', c.parent ? '#' + c.parent + (c.father ? ' × #' + c.father : '') : 'Fondatore')
    write(
      'diet',
      types.has('gut')
        ? types.has('meat')
          ? 'Onnivora'
          : 'Erbivora'
        : types.has('meat')
          ? 'Carnivora'
          : 'Senza digestione',
    )
    get('size').title = 'Lunghezza del corpo. Da adulta: ' + millimetres(bodyLength(c.genome))
    write('cellCount', c.cells.length + ' / ' + c.genome.length)
    get('cells').innerHTML = Array.from(
      types,
      (k) =>
        `<span><img alt="" src="${art[k].toDataURL()}">${cellNames[k]} ×${c.cells.filter((v) => v.type === k).length}</span>`,
    ).join('')
  }
  get('sight').classList.toggle('on', rays)
  write('study', known ? 'Scheda' : 'Cataloga')
  write('follow', following ? 'Lascia' : 'Segui')
  write('age', duration(c.age))
  write('stage', c.stage)
  const life = Math.max(0, Math.min(1, c.age / c.maxAge))
  const bar = get('lifeBar')
  bar.style.width = (life * 100).toFixed(1) + '%'
  if (bar.dataset.stage !== c.stage) {
    bar.dataset.stage = c.stage
    lifeTrack.dataset.stage = c.stage
  }
  const description = c.stage + ' · ' + percent(life * 100) + ' della vita attesa (' + duration(c.maxAge) + ')'
  if (lifeTrack.title !== description) {
    lifeTrack.title = description
    lifeTrack.setAttribute('aria-label', description)
  }
  tags(c)
  states(c, s.tick / HZ)
  write('strength', percent(c.fitness * 100))
  write('mood', c.mood)
  for (const [id, value] of [
    ['energy', c.energy],
    ['health', c.health],
    ['water', c.hydration],
  ] as const) {
    write(id, percent(value))
    get(id + 'Bar').style.width = percent(value)
  }
  for (const v of ['fear', 'pain', 'fatigue'] as const) write(v, percent(c[v]))
  write('growth', percent(c.growth * 100))
  // Le cellule vive ondeggiano: si misura la posa di riposo, così il numero non trema.
  write('size', millimetres(bodyLength(c.genome.slice(0, c.cells.length), c.growth)))
  write('reserve', Math.round(c.reserve))
  drawPortrait(get('portrait') as HTMLCanvasElement, c, s.tick / HZ)

  get('mood').classList.toggle('fleeing', c.mood === 'In fuga')
  get('perception').hidden = get('mind').hidden = get('brain').hidden = !s.activity
  if (s.activity) {
    mind(s.activity)
    activity(s.activity)
  }
}
