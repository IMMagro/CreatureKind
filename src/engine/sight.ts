import { ecology as E } from './config.ts'

/** Leggi 15: vedere dipende dalla luce. `sky` è la luce del cielo (0–1), `night` il gene di occhi e attività (0 da
 * giorno, 1 da notte): lo stesso occhio non può essere il migliore di giorno e di notte. */
const V = E.seeing
const between = ([low, high]: readonly [number, number], v: number) => low + (high - low) * v

/** Quota della portata degli occhi (0–1) con questa luce; `deep` nell'acqua profonda, dove ne arriva meno. Dalle
 * leggi 16 `deep` è la parte di luce che arriva alla quota di chi guarda. */
export function clarity(sky: number, night: number, deep: boolean | number) {
  const lit = sky * (typeof deep === 'number' ? deep : deep ? V.deep : 1)
  return lit * between(V.day, night) + (1 - lit) * between(V.night, night)
}
/** Parte della portata entro cui si riconosce un animale: sentire la luce basta per cibo e acqua, non per una forma. */
export function sharpness(eyes: number) {
  return V.sharp[Math.min(eyes, V.sharp.length) - 1] ?? 0
}
/** Stanchezza in meno che basta per dormire nelle ore sbagliate per i propri occhi. */
export function drowsiness(sky: number, night: number) {
  return V.rest * ((1 - sky) * (1 - night) + sky * night)
}
