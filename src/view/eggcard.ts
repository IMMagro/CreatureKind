import type { Egg } from '../engine/simulation.ts'
import { HZ } from '../engine/config.ts'
import { eggHeight, eggPortrait, eggStage, eggWidth } from './eggs.ts'
import { duration } from './inspector.ts'

const get = (id: string) => document.getElementById(id)!
const write = (id: string, value: string) => {
  const el = get(id)
  if (el.textContent !== value) el.textContent = value
}
let drawn = ''
// Una voce per ogni stadio del disegno.
const states = [
  'Una sola cellula',
  'Due cellule',
  'Quattro cellule',
  'Otto cellule',
  'Un grumo di cellule',
  'Prende forma',
  'Si muove nel guscio',
  'Sta per schiudersi',
]

// Scheda dell'uovo: specie, genitori e attesa della schiusa.
export function inspectEgg(egg: Egg, tick: number) {
  const progress = Math.min(1, Math.max(0, (tick - egg.born) / (egg.hatch - egg.born)))
  const stage = eggStage(progress)
  write('eggNumber', '#' + egg.id)
  write('eggLatin', egg.species)
  write('eggParents', '#' + egg.parent + (egg.father ? ' × #' + egg.father : ''))
  write('eggState', states[stage])
  write('eggLeft', Math.floor(progress * 100) + '% · ' + duration(Math.max(0, (egg.hatch - tick) / HZ)))
  get('eggBar').style.width = (progress * 100).toFixed(1) + '%'
  const key = [egg.id, stage, egg.color].join()
  if (key === drawn) return
  drawn = key
  const canvas = get('eggPortrait') as HTMLCanvasElement
  canvas.width = eggWidth
  canvas.height = eggHeight
  // Due pixel di pagina per ogni pixel del disegno: la griglia resta regolare.
  canvas.style.width = 2 * eggWidth + 'px'
  canvas.getContext('2d')!.drawImage(eggPortrait(egg, progress), 0, 0)
}
