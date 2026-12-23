import { TERRARIUM_PACE, WORLD_PACE } from './engine/config.ts'
import { healthy, type Condition } from './engine/condition.ts'
import { stage, vigor, type Captured, type Creature, type Egg } from './engine/simulation.ts'
import { rules, today, type Captive, type Player } from './player.ts'

/** La serra vive con il tempo reale, separata dal mondo: niente simulazione, solo scorte che
 * calano e un ospite che ne dipende. Lo stato si aggiorna quando serve, anche dopo giorni. */
export type Supply = 'water' | 'food'
export type Cause = 'sete' | 'fame' | 'vecchiaia'
export type Habitat = {
  // Livello delle ciotole, da 0 a 1, e da quando sono vuote (ms).
  water: number
  food: number
  dry: Partial<Record<Supply, number>>
  // Istante (ms) fino a cui è calcolato lo stato.
  updated: number
  // Di quanto (ms) l'orologio è tornato indietro: se poi si corregge, quel salto non è un'assenza.
  back?: number
  // Ultimo giorno in cui è stato dato il premio di visita.
  visited: string
  // Ultimo ospite morto in serra, finché non ne arriva un altro.
  lost?: { id: number; species: string; cause: Cause; at: number }
}

const MINUTE = 60_000,
  HOUR = 60 * MINUTE
/** Durata in ore reali di ogni processo, da pieno a vuoto o viceversa. */
export const hours = {
  bowl: 72, // una ciotola piena
  wane: 24, // idratazione o energia, a ciotola vuota
  drink: 6, // tornare idratata
  eat: 12, // tornare sazia
  faint: 48, // salute, quando idratazione o energia sono a zero
  heal: 48,
  detox: 6, // il veleno scende a circa un terzo
}
// Un secondo di vita nel mondo dura così tanti secondi in serra.
const SLOW = TERRARIUM_PACE / WORLD_PACE
const share = (h: number) => MINUTE / (h * HOUR)

export function createHabitat(now = 0): Habitat {
  return { water: 1, food: 1, dry: {}, updated: now, visited: '' }
}
const body = (guest: Captive) => (guest.source as Captured).creature

function recovered(guest: Captive) {
  const { creature, internal } = guest.source as { creature: Creature; internal?: { condition?: Condition } }
  delete creature.wounds
  delete creature.toxicity
  delete creature.choking
  delete creature.illness
  creature.fitness = 1
  if (internal?.condition) internal.condition = healthy()
}

/** Un minuto di serra. Restituisce la causa se l'ospite muore. */
function minute(h: Habitat, guest: Captive): Cause | undefined {
  const c = body(guest)
  for (const supply of ['water', 'food'] as const) {
    const need = supply === 'water' ? 'hydration' : 'energy'
    const refresh = supply === 'water' ? hours.drink : hours.eat
    if (h[supply] > 0) {
      h[supply] = Math.max(0, h[supply] - share(hours.bowl))
      if (h[supply] < 1e-9) {
        h[supply] = 0
        h.dry[supply] = h.updated
      }
      if (c[need] < 100) c[need] = Math.min(100, c[need] + 100 * share(refresh))
    } else c[need] = Math.max(0, c[need] - 100 * share(hours.wane))
  }
  const starving = c.hydration <= 0 || c.energy <= 0
  c.health = starving
    ? c.health - 100 * share(hours.faint)
    : Math.min(100, Math.max(0, c.health) + 100 * share(hours.heal))
  // Al riparo e nutrita smaltisce il veleno in qualche ora; le ferite si chiudono quando torna in salute.
  const k = (guest.source as { internal?: { condition?: Condition } }).internal?.condition
  delete c.choking
  if (!starving) {
    const left = 1 - share(hours.detox)
    if (k) {
      k.gut *= left
      k.blood *= left
    }
    if (c.toxicity) c.toxicity = c.toxicity * left > 0.02 ? c.toxicity * left : undefined
    if (c.health >= 100) recovered(guest)
  }
  c.age += MINUTE / 1000 / SLOW
  if (c.health <= 0) return c.hydration <= 0 ? 'sete' : 'fame'
  if (c.age >= c.maxAge) return 'vecchiaia'
}

/** Porta la serra fino a `now`. Se l'ospite è morto lo toglie e lo restituisce. */
export function live(p: Player, now: number): (Captive & { cause: Cause }) | undefined {
  const h = (p.habitat ??= createHabitat(now))
  const guest = p.terrarium[0]
  // Senza ospite o con un uovo sospeso non succede nulla.
  if (!guest || guest.kind === 'egg' || !guest.source) {
    h.updated = now
    delete h.back
    return
  }
  // Orologio tornato indietro: si riparte da lì, ma il ritorno all'ora giusta non si conta come tempo passato.
  if (now < h.updated) {
    h.back = (h.back ?? 0) + h.updated - now
    h.updated = now
    return
  }
  if (h.back && now - h.updated >= h.back) {
    h.updated += h.back
    delete h.back
  }
  while (now - h.updated >= MINUTE) {
    h.updated += MINUTE
    const cause = minute(h, guest)
    if (cause) {
      p.terrarium.shift()
      h.lost = { id: guest.id, species: guest.species, cause, at: h.updated }
      h.updated = now
      return { ...guest, cause }
    }
  }
  const c = body(guest)
  const fraction = c.age / c.maxAge
  guest.age = c.age
  guest.stage = c.stage = stage(fraction)
  guest.vigor = c.vigor = vigor(fraction)
}

/** Riempie una ciotola. Restituisce il motivo se non si può. */
export function refill(p: Player, supply: Supply): '' | 'full' | 'credits' {
  const h = p.habitat!
  if (h[supply] > 0.95) return 'full'
  if (p.credits < rules[supply]) return 'credits'
  p.credits -= rules[supply]
  h[supply] = 1
  delete h.dry[supply]
  return ''
}

/** Premio per il primo ingresso di ogni giorno successivo al primo. */
export function visit(p: Player, now: number) {
  const h = (p.habitat ??= createHabitat(now))
  const day = today(now)
  // Le date «aaaa-mm-gg» si confrontano come testo. Se l'orologio torna indietro il giorno non si ripaga.
  if (day <= h.visited) return false
  const first = !h.visited
  h.visited = day
  if (first) return false
  p.credits += rules.visit
  return true
}

/** Quanto resta da vivere (ms) se nessuno riempie le ciotole. */
export function forecast(p: Player): { cause: Cause; ms: number } | undefined {
  const guest = p.terrarium[0]
  if (!guest?.source || guest.kind === 'egg' || !p.habitat) return
  const h = { ...p.habitat, dry: {} }
  const copy = { ...guest, source: { creature: { ...body(guest) } } } as Captive
  // Oltre le scorte e le riserve nessuno sopravvive: il ciclo finisce sempre.
  for (let ms = MINUTE; ; ms += MINUTE) {
    const cause = minute(h, copy)
    if (cause) return { cause, ms }
  }
}
/** Quanto resta da vivere (ms) prima della vecchiaia, con le ciotole sempre piene. */
export function lifeLeft(guest: Captive) {
  const c = body(guest)
  return Math.max(0, c.maxAge - c.age) * SLOW * 1000
}

/** L'ospite pronto per tornare nel mondo, con un minimo di forze per non morire all'arrivo. */
export function freed(guest: Captive) {
  const source = guest.source as Captured & { egg?: Egg; at?: number }
  const creature = { ...source.creature }
  creature.hydration = Math.max(5, creature.hydration)
  creature.energy = Math.max(5, creature.energy)
  return { at: guest.caught, ...source, creature, kind: guest.kind }
}
export const refusal: Record<'full' | 'credits', string> = {
  full: 'La ciotola è già piena.',
  credits: 'Crediti insufficienti per il cibo.',
}
