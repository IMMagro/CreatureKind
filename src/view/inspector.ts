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
let lastBody = '',
  lastTick = -1

// Ciascun quadratino è un valore effettivo della rete, anche a simulazione ferma.
function activity(a: NonNullable<Snapshot['activity']>) {
  const ctx = (get('brain') as HTMLCanvasElement).getContext('2d')!
  ctx.clearRect(0, 0, 270, 90)
  const labels = ['Sterzo', 'Moto', 'Pasto', 'Divisione', 'Morso', 'Segnale']
  ctx.font = 'bold 11px sans-serif'
  for (const [index, layer] of [a.senses, a.memory, a.outputs].entries()) {
    const x0 = [4, 87, 174][index]
    layer.forEach((value, i) => {
      const x = x0 + (index === 2 ? 0 : (i % 4) * 16),
        y = 4 + (index === 2 ? i : Math.floor(i / 4)) * 14
      ctx.fillStyle = '#31455b'
      ctx.fillRect(x, y, 12, 10)
      ctx.fillStyle = value < 0 ? '#ff8a86' : index === 1 ? '#bc92fb' : '#7af1ca'
      ctx.globalAlpha = Math.min(1, Math.abs(value))
      ctx.fillRect(x, y, 12, 10)
      ctx.globalAlpha = 1
      if (index === 2) {
        ctx.fillStyle = '#dfeced'
        ctx.fillText(labels[i], x + 17, y + 9)
      }
    })
  }
}

export function inspect(c: Creature, s: Snapshot, known: boolean, following: boolean, rays: boolean) {
  const key = c.id + '-' + c.cells.length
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
  write('age', Math.floor(c.age) + ' s')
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
  if (s.activity) {
    activity(s.activity)
    lastTick = s.tick
  } else if (lastTick !== s.tick)
    (get('brain') as HTMLCanvasElement).getContext('2d')!.clearRect(0, 0, 270, 90)
}
