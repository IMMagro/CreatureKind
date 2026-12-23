import { ecology as E } from './config.ts'
import { supply, type Condition } from './condition.ts'

/** Parassiti (leggi 11). Difese dell'ospite e ceppo del parassita sono la stessa coppia di numeri fra 0 e 1, ognuno su un
 * cerchio (0 e 1 coincidono). Un ceppo attacca bene solo chi gli somiglia: chi porta difese comuni è il bersaglio
 * comodo, chi ne porta di rare è al sicuro finché resta raro. I figli di due genitori prendono un numero da ciascuno. */
export type Strain = readonly [number, number]
export type Infection = {
  strain: Strain
  // Quanti parassiti porta, da 0 a 1 (il corpo ne è pieno).
  load: number
  // Risposta delle difese: cresce finché il parassita c'è, più piano in chi ha poca energia.
  response: number
}

const turn = (v: number) => v - Math.floor(v)
const gap = (a: number, b: number) => {
  const d = Math.abs(turn(a) - turn(b))
  return Math.min(d, 1 - d)
}
/** Quanto un ceppo sa attaccare certe difese: 1 se combaciano, quasi 0 se sono lontane. */
export function match(a: Strain, b: Strain) {
  return Math.exp(-(gap(a[0], b[0]) ** 2 + gap(a[1], b[1]) ** 2) / (2 * E.parasite.width ** 2))
}
/** Ceppo o difese appena variati: `noise` dà un numero casuale di media 0 e scarto 1. */
export function drift(s: Strain, sigma: number, noise: () => number): Strain {
  return [turn(s[0] + noise() * sigma), turn(s[1] + noise() * sigma)]
}
/** Difese di un figlio: una copia della madre, oppure un numero da ciascun genitore scelto a caso. */
export function recombine(mother: Strain, father: Strain | undefined, swap: boolean): Strain {
  return !father ? mother : swap ? [father[0], mother[1]] : [mother[0], father[1]]
}
/** Probabilità relativa (0–1) che il ceppo attecchisca: quanto combacia, meno ciò che le difese ricordano. */
export function susceptibility(k: Condition, guard: Strain, strain: Strain) {
  if (k.infection) return 0
  let known = 0
  for (const s of k.immunity ?? []) known = Math.max(known, match(s, strain))
  return match(guard, strain) * (1 - known)
}
export function infect(k: Condition, strain: Strain) {
  k.infection = { strain, load: E.parasite.dose, response: 0 }
}
/** Un secondo di malattia. Restituisce la salute persa. Guarita, ricorda gli ultimi ceppi incontrati. */
export function fester(k: Condition, guard: Strain, energy: number, rhythm: number) {
  const P = E.parasite,
    i = k.infection
  if (!i) return 0
  const growth = P.grow * match(guard, i.strain) * (1 - i.load) - P.clear * i.response
  i.load = Math.min(1, i.load * Math.exp(growth * rhythm))
  i.response = Math.min(1, i.response + P.learn * i.load * supply(energy, E.hungerWeak) * rhythm)
  if (i.load < P.gone) {
    k.immunity = [...(k.immunity ?? []), i.strain].slice(-P.memory)
    k.infection = undefined
  }
  return P.harm * i.load ** 2 * rhythm
}
