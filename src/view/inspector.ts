import type { Creature } from '../engine/simulation.ts'
import type { Snapshot } from '../protocol.ts'
import { art, cellNames, drawPortrait } from './cells.ts'
import { HZ } from '../engine/config.ts'

const get = (id: string) => document.getElementById(id)!
const write = (id: string, value: string | number) => {
  const el = get(id)
  if (el.textContent !== String(value)) el.textContent = String(value)
}
const percent = (value: number) => Math.round(value) + '%'

const duration = (s: number) => Math.floor(s / 60) + ' min ' + Math.floor(s % 60) + ' s'
let lastBody = ''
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
    get('hybrid').hidden = !c.hybrid
    const trait = c.longevity > 1.3 ? 'longeva' : c.longevity < 0.8 ? 'breve' : 'media'
    write('longevity', c.longevity.toFixed(2).replace('.', ',') + '× · ' + trait)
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
  write('age', duration(c.age) + ' · ' + c.stage.toLowerCase())
  const elapsed = Math.min(100, Math.floor((100 * c.age) / Math.max(1, c.maxAge)))
  const bar = get('ageBar')
  if (bar.style.width !== percent(elapsed)) {
    bar.style.width = percent(elapsed)
    bar.parentElement!.setAttribute('aria-valuenow', String(elapsed))
  }
  bar.parentElement!.title = 'Vita massima ' + duration(c.maxAge)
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
  write('reserve', Math.round(c.reserve))
  drawPortrait(get('portrait') as HTMLCanvasElement, c, s.tick / HZ)

  get('mood').classList.toggle('fleeing', c.mood === 'In fuga')
  get('perception').hidden = get('mind').hidden = get('brain').hidden = !s.activity
  if (s.activity) {
    mind(s.activity)
    activity(s.activity)
  }
}
