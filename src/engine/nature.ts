import { ecology as E } from './config.ts'
import type { Personality } from './experience.ts'

/** Indole ereditata (leggi 14): i quattro tratti del carattere e quattro abitudini, tutti fra 0 e 1. Il carattere che si
 * vede è per metà questa e per metà sviluppo individuale (Experience); le abitudini si esprimono con habits(). */
export type Nature = Personality & {
  /** Sete a cui si ferma a bere: 0 aspetta di essere quasi secca, 1 beve appena può. */
  thirst: number
  /** Stanchezza che sopporta prima di dormire. */
  wake: number
  /** Per quanto scappa dopo un morso: a 0 non ha il riflesso e decide solo il cervello. */
  fright: number
  /** Energia che pretende prima di accoppiarsi. */
  patience: number
  /** Occhi e attività (leggi 15): 0 tutto per il giorno, 1 tutto per la notte. */
  night: number
  /** Nuoto (leggi 16): quota a cui torna quando niente la chiama, da 0 (superficie) a 1 (fondo). */
  depth: number
  /** Quanto sale o scende verso il cibo che vede, lontano da una minaccia, verso l'aria quando soffoca. */
  lure: number
  dread: number
  gasp: number
}
const N = E.nature
export const traits = ['boldness', 'sociability', 'curiosity', 'aggression'] as const
const habitNames = ['thirst', 'wake', 'fright', 'patience', 'night', 'depth', 'lure', 'dread', 'gasp'] as const
const between = ([low, high]: readonly [number, number], v: number) => low + (high - low) * v

/** Le soglie che corrispondono a un'indole. */
export function habits(n: Nature) {
  return {
    drinkBelow: between(N.drink, n.thirst),
    sleepAt: between(N.sleep, n.wake),
    fearSeconds: E.fearSeconds * between(N.fear, n.fright),
    mateReserve: between(N.mate, n.patience),
  }
}
/** Un carattere già formato con le abitudini di prima delle leggi 14, per fondatori e ospiti di mondi più vecchi. */
export function customary(p: Personality): Nature {
  return { ...p, ...N.founder }
}
/** Indole di chi nasce: ogni tratto viene da un genitore a caso e varia un poco. `noise` ha media 0 e scarto 1. */
export function inheritNature(mother: Nature, father: Nature | undefined, random: () => number, noise: () => number) {
  const child = { ...mother }
  // Un'indole delle leggi 14 non ha ancora tutti i tratti.
  const of = (n: Nature, k: keyof Nature) => n[k] ?? (N.founder as Partial<Nature>)[k]!
  for (const k of [...traits, ...habitNames])
    child[k] = Math.min(1, Math.max(0, of(father && random() < 0.5 ? father : mother, k) + noise() * N.sigma))
  return child
}
