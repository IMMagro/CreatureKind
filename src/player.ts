import type { Cell } from './engine/body.ts'
import { createHabitat, type Habitat } from './habitat.ts'
import type { Captured, Creature, Egg } from './engine/simulation.ts'

// Regole del retino, uguali nel mondo condiviso e in quello locale di prova.
export const rules = {
  capacity: 1,
  cooldown: 60,
  daily: 3,
  creature: 10,
  egg: 5,
  // Una specie con così pochi individui è in pericolo: catturarla per salvarla è gratis e non conta nel limite.
  endangered: 5,
  start: 50,
  discovery: 5,
  // Serra: riempire una ciotola, e premio per il primo ingresso di ogni giorno.
  water: 0,
  food: 2,
  visit: 5,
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
  spines?: boolean
  venom?: boolean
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
  // Ciotole e stato della serra; manca nei salvataggi precedenti.
  habitat?: Habitat
}
export type Refusal = '' | 'full' | 'cooldown' | 'limit' | 'credits'

export function createPlayer(): Player {
  return { credits: rules.start, terrarium: [], last: 0, day: '', used: 0, habitat: createHabitat() }
}
export const today = (now: number) => new Date(now).toLocaleDateString('sv')
export function price(kind: Kind, population: number) {
  return population <= rules.endangered ? 0 : rules[kind]
}
export function left(p: Player, now: number) {
  return rules.daily - (p.day === today(now) ? p.used : 0)
}
export function wait(p: Player, now: number) {
  // Una cattura «nel futuro» viene da un orologio poi corretto: non deve bloccare il retino fino a quel giorno.
  return p.last > now ? 0 : Math.max(0, p.last + rules.cooldown * 1000 - now)
}
export function refusal(p: Player, kind: Kind, population: number, now: number): Refusal {
  if (p.terrarium.length >= rules.capacity) return 'full'
  if (wait(p, now) > 0) return 'cooldown'
  if (population > rules.endangered && left(p, now) <= 0) return 'limit'
  if (p.credits < price(kind, population)) return 'credits'
  return ''
}
export function keep(p: Player, captive: Captive, population: number, now: number) {
  p.credits -= price(captive.kind, population)
  if (p.day !== today(now)) {
    p.day = today(now)
    p.used = 0
  }
  if (population > rules.endangered) p.used++
  p.last = now
  // La serra riparte da adesso con le scorte che aveva.
  p.habitat = { ...(p.habitat ?? createHabitat()), updated: now, back: undefined, lost: undefined }
  p.terrarium.push(captive)
}
/** Scheda dell'ospite: i dati visti prima della cattura più quelli restituiti dal motore. */
export function captive(kind: Kind, seen: Creature | Egg, taken: Captured, tick: number): Captive {
  const body = { ...seen, ...taken.creature } as Creature
  const egg = kind === 'egg'
  return {
    kind,
    id: seen.id,
    species: seen.species,
    color: seen.color,
    genome: body.genome,
    cells: egg ? body.genome : body.cells,
    growth: egg ? 1 : body.growth,
    age: egg ? 0 : body.age,
    maxAge: body.maxAge,
    longevity: body.longevity,
    generation: body.generation,
    parent: seen.parent,
    father: seen.father,
    stage: egg ? 'Uovo' : body.stage,
    vigor: body.vigor,
    hybrid: body.hybrid,
    aquatic: body.aquatic,
    ...(body.spines && { spines: true }),
    ...(body.venom && { venom: true }),
    source: taken,
    caught: tick,
    x: seen.x,
    y: seen.y,
  }
}
export const refusals: Record<Exclude<Refusal, ''>, string> = {
  full: 'Il terrario è pieno: prima rilascia il tuo ospite.',
  cooldown: 'Il retino è in ricarica.',
  limit: 'Hai finito le catture di oggi. Tornano domani.',
  credits: 'Crediti insufficienti per questa cattura.',
}
