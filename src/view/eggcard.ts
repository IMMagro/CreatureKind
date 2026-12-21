import type { Egg } from '../engine/simulation.ts'
import { HZ } from '../engine/config.ts'
import { art } from './cells.ts'
import { duration } from './inspector.ts'

const get = (id: string) => document.getElementById(id)!
const write = (id: string, value: string) => {
  const el = get(id)
  if (el.textContent !== value) el.textContent = value
}
let drawn = ''

// Scheda dell'uovo: specie, genitori e attesa della schiusa.
export function inspectEgg(egg: Egg, tick: number) {
  const progress = Math.min(1, Math.max(0, (tick - egg.born) / (egg.hatch - egg.born)))
  const sprite = progress > 0.8 ? 'shell' : progress > 0.5 ? 'crack' : 'egg'
  write('eggNumber', '#' + egg.id)
  write('eggLatin', egg.species)
  write('eggParents', '#' + egg.parent + (egg.father ? ' × #' + egg.father : ''))
  write('eggState', progress > 0.8 ? 'Sta per schiudersi' : progress > 0.5 ? 'Si incrina' : 'In incubazione')
  write('eggLeft', Math.floor(progress * 100) + '% · ' + duration(Math.max(0, (egg.hatch - tick) / HZ)))
  get('eggBar').style.width = (progress * 100).toFixed(1) + '%'
  const key = egg.id + sprite + egg.color
  if (key === drawn) return
  drawn = key
  const canvas = get('eggPortrait') as HTMLCanvasElement
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  const img = art[sprite]
  ctx.drawImage(img, 4, 3)
  ctx.fillStyle = '#' + egg.color.toString(16).padStart(6, '0')
  ctx.fillRect(7, 9, 2, 2)
  ctx.fillRect(7, 5, 1, 1)
}
