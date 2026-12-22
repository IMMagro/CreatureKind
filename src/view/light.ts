import { season } from '../engine/climate.ts'
import { DAY, HZ, ecology } from '../engine/config.ts'

type RGB = readonly [number, number, number]

// Luce per ora dell'orologio (il tick 0 sono le 6:00), alta e bassa quando lo è light(tick).
// Il blu non scende mai troppo: moltiplicando, un ambra puro farebbe diventare fango l'acqua.
const stages: readonly (readonly [number, RGB])[] = [
  [0, [116, 142, 208]],
  [2.4, [118, 142, 207]],
  [4.2, [168, 154, 208]],
  [5.6, [232, 180, 197]],
  [6.6, [255, 216, 208]],
  [8, [255, 255, 255]],
  [16, [255, 255, 255]],
  [17.2, [255, 238, 216]],
  [18.3, [250, 214, 200]],
  [19.6, [218, 164, 182]],
  [21, [146, 140, 194]],
  [22.5, [116, 142, 208]],
  [24, [116, 142, 208]],
]
const autumn: RGB = [255, 243, 222]
const winter: RGB = [232, 243, 255]
// Colore medio del terreno: il velo del ripiego canvas dà lì lo stesso risultato della moltiplicazione.
const meadow: RGB = [58, 104, 96]

const pack = (c: readonly number[]) => c.reduce((n, v) => (n << 8) + Math.round(v), 0)
const blend = (a: RGB, b: RGB, t: number) => a.map((v, i) => v + (b[i] - v) * t) as unknown as RGB
const white: RGB = [255, 255, 255]

/** Tinte del momento: suolo, piante, brina e ghiaccio, nubi e, nel ripiego canvas, il velo unico sopra il terreno. */
export function skyTint(tick: number) {
  const hour = ((((tick / (HZ * DAY)) * 24 + 6) % 24) + 24) % 24
  const next = stages.findIndex(([at]) => at > hour)
  const [from, a] = stages[next - 1]
  const [to, b] = stages[next]
  const t = (hour - from) / (to - from)
  const sky = blend(a, b, t * t * (3 - 2 * t))
  // La stessa onda della stagione, spostata a metà autunno e a metà inverno.
  const quarter = HZ * DAY * ecology.seasonDays
  const drift = (tint: RGB, middle: number) =>
    blend(white, tint, Math.max(0, 1.6 * season(tick - (middle - 1) * quarter) - 0.6))
  const warm = drift(autumn, 2.5)
  const cold = drift(winter, 3.5)
  const ground = sky.map((v, i) => (v * warm[i] * cold[i]) / 65025) as unknown as RGB
  const alpha = 1 - Math.min(...ground) / 255
  const veil = meadow.map((v, i) => (alpha ? (v * (ground[i] / 255 - 1 + alpha)) / alpha : 0))
  return {
    ground: pack(ground),
    // Le piante hanno colori più accesi del prato: al buio si scuriscono quanto lui, e un filo di più nel verde,
    // altrimenti sembrano accese.
    plants: pack(ground.map((v, i) => v * (1 - [0.3, 0.22, 0.16][i] * alpha))),
    // A gradini: il ripiego canvas conserva una copia di ogni sprite per ogni tinta.
    surface: pack(blend(white, ground, 0.72).map((v) => Math.min(255, Math.round(v / 17) * 17))),
    clouds: pack(blend(white, ground, 0.8).map((v) => Math.min(255, Math.round(v / 17) * 17))),
    veil: pack(veil),
    veilAlpha: alpha,
  }
}
