import type { Cell } from './engine/body.ts'

// Regole provvisorie del retino, in attesa dei crediti veri e degli account.
export const rules = {
  capacity: 1,
  cooldown: 30,
  daily: 3,
  creature: 10,
  egg: 5,
  // Una specie con così pochi individui è in pericolo: catturarla per salvarla è gratis.
  endangered: 5,
  start: 50,
  discovery: 5,
}
export type Kind = 'creature' | 'egg'
export type Captive = {
  kind: Kind
  id: number
  species: string
  color: number
  genome: Cell[]
  cells: Cell[]
  growth: number
  age: number
  maxAge: number
  longevity: number
  generation: number
  parent: number
  father: number
  stage: string
  vigor: number
  hybrid?: boolean
  aquatic?: number
  // Ciò che il motore ha restituito alla cattura: opaco, serve a rimetterla nel mondo.
  source?: unknown
  // Tick del mondo e posizione al momento della cattura.
  caught: number
  x: number
  y: number
}
export type Player = {
  credits: number
  terrarium: Captive[]
  // Ultima cattura (ms) e catture fatte nel giorno di calendario `day`.
  last: number
  day: string
  used: number
}
export type Refusal = '' | 'full' | 'cooldown' | 'limit' | 'credits'

export function createPlayer(): Player {
  return { credits: rules.start, terrarium: [], last: 0, day: '', used: 0 }
}
export const today = (now: number) => new Date(now).toLocaleDateString('sv')
export function price(kind: Kind, population: number) {
  return population <= rules.endangered ? 0 : rules[kind]
}
export function left(p: Player, now: number) {
  return rules.daily - (p.day === today(now) ? p.used : 0)
}
export function wait(p: Player, now: number) {
  return Math.max(0, p.last + rules.cooldown * 1000 - now)
}
export function refusal(p: Player, kind: Kind, population: number, now: number): Refusal {
  if (p.terrarium.length >= rules.capacity) return 'full'
  if (wait(p, now) > 0) return 'cooldown'
  if (left(p, now) <= 0) return 'limit'
  if (p.credits < price(kind, population)) return 'credits'
  return ''
}
export function keep(p: Player, captive: Captive, population: number, now: number) {
  p.credits -= price(captive.kind, population)
  if (p.day !== today(now)) {
    p.day = today(now)
    p.used = 0
  }
  p.used++
  p.last = now
  p.terrarium.push(captive)
}
export const refusals: Record<Exclude<Refusal, ''>, string> = {
  full: 'Il terrario è pieno: prima rilascia il tuo ospite.',
  cooldown: 'Il retino è in ricarica.',
  limit: 'Hai finito le catture di oggi. Tornano domani.',
  credits: 'Crediti insufficienti per questa cattura.',
}
