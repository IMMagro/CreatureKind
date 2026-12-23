import { ecology as E } from './config.ts'

/** Invecchiamento graduale (leggi 16). L'usura parte da 0 e cresce ogni istante: 1 è quella a cui metà di una stirpe è
 * già morta di vecchiaia, non un limite. Il gene della longevità dice quanto un corpo la ripara, e ripararla costa
 * (longevityCost). Chi non ha cibo o acqua non ripara: spende meno e invecchia prima. */
const A = E.ageing

/** Longevità che il corpo ottiene davvero, con la quota `fed` (0–1) della riparazione che può permettersi. */
export function upkept(longevity: number, fed: number) {
  return E.longevityMin + Math.max(0, longevity - E.longevityMin) * fed
}

/** Probabilità di morire di vecchiaia in una frazione `share` di vita: cresce in modo esponenziale con l'usura, come nei
 * viventi (legge di Gompertz). È scelta perché, a usura regolare, la metà muoia prima di 1 e la metà dopo. */
export function hazard(wear: number, share: number) {
  return 1 - Math.exp(-A.steep * Math.LN2 * Math.exp(A.steep * (wear - 1)) * share)
}

/** Vita che resta in media, in frazioni di vita. Non arriva mai a zero: anche chi è molto vecchio può durare ancora. */
export function remaining(wear: number) {
  return Math.log1p(Math.exp(A.steep * (1 - wear))) / A.steep
}
/** Il contrario di remaining: l'usura di chi ha davanti la frazione di vita `left`. */
export function wornBy(left: number) {
  return Math.min(A.oldest, Math.max(0, 1 - Math.log(Math.expm1(A.steep * Math.max(1e-6, left))) / A.steep))
}

/** Quanto l'usura indebolisce un adulto: poco a metà vita, poi sempre di più. */
export function decline(wear: number) {
  return 1 - (1 - E.elderVigor) * Math.min(1, wear) ** A.late
}
