import { ecology as E } from './config.ts'
import { sector, type Grid, type Point } from './grid.ts'
import { delta, H, W, type Terrain } from './terrain.ts'

// Cinque raggi a ventaglio. Un oggetto ha estensione angolare: lo proiettiamo
// sul raggio più vicino. Le intersezioni con l'acqua si campionano sul terreno.
const rays = [-2, -1, 0, 1, 2].map((i) => ({
  x: Math.cos((i * Math.PI) / 5),
  y: Math.sin((i * Math.PI) / 5),
}))

export function look(
  p: Point,
  angle: number,
  range: number,
  map: Terrain,
  food: Grid<Point>,
  others: Grid<Point>,
  inputs: Float32Array,
) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  inputs.fill(0, 0, 15)
  const area = sector(p)
  for (let channel = 0; channel <= 5; channel += 5) {
    for (const bucket of (channel ? others : food).nearby[area]) {
      for (const target of bucket) {
        if (target === p) continue
        const x = delta(target.x - p.x, W),
          y = delta(target.y - p.y, H)
        const forward = cos * x + sin * y
        const d2 = x * x + y * y
        if (d2 > range * range || forward <= 0) continue
        const lateral = cos * y - sin * x
        const index = Math.abs(lateral) < forward * 0.325 ? 0 : Math.abs(lateral) < forward * 1.376 ? 1 : 2
        const i = channel + 2 + (lateral < 0 ? -index : index)
        inputs[i] = Math.max(inputs[i], 1 - Math.sqrt(d2) / range)
      }
    }
  }
  for (let i = 0; i < rays.length; i++) {
    const ray = rays[i]
    const dx = ((cos * ray.x - sin * ray.y) * range) / 7
    const dy = ((sin * ray.x + cos * ray.y) * range) / 7
    for (let j = 1; j <= 7; j++) {
      if (map.at(p.x + dx * j, p.y + dy * j) === 1) {
        inputs[10 + i] = 1 - (j - 1) / 7
        break
      }
    }
  }
}

function strongest(senses: Float32Array, start: number) {
  let best = -1,
    score = 0
  for (let j = start; j < start + 5; j++) {
    if (senses[j] > score) {
      best = j - start
      score = senses[j]
    }
  }
  return best
}

/** Rete sparsa ricorrente. Tre canali visivi da 5, poi energia, sete,
 * salute, velocità e paura. Dolore e segnali restano a zero in fase 1.
 * I pesi iniziali oscillano attorno ai riflessi di nutrizione e idratazione.
 * Ogni cervello aggiuntivo conserva una traccia più lunga dello sterzo. */
export class Brain {
  senses = new Float32Array(22)
  weights: number[]
  memory: Float32Array
  turn = 0
  speed = 0
  eat = false
  divide = false

  constructor(count: number, random: () => number, parent?: Brain) {
    this.memory = new Float32Array(count)
    this.weights = parent
      ? parent.weights.map((w) =>
          random() < E.weightMutation ? Math.max(0.4, Math.min(1.6, w + (random() - 0.5) * 0.3)) : w,
        )
      : Array.from({ length: 10 }, () => 0.8 + 0.4 * random())
  }

  decide(noise: number) {
    const i = this.senses,
      w = this.weights
    const energy = i[15],
      thirst = i[16],
      health = i[17],
      fear = i[19]
    const meal = strongest(i, 0),
      shore = strongest(i, 10)
    const waterDrive = Math.tanh(6 * (thirst * w[0] - 0.36))
    const forage = Math.tanh((1 - energy) * 4 * w[1])
    const target = shore >= 0 && waterDrive > 0 ? shore : meal
    const avoidance = w[2] * (i[5] + i[6] - i[8] - i[9])
    const steering = target >= 0 ? (target - 2) * w[3] * 1.15 : noise * w[4] + avoidance
    let trace = steering
    for (let j = 0; j < this.memory.length; j++) {
      const prev = this.memory[j]
      this.memory[j] = Math.tanh(0.51 * prev * w[5] + trace)
      trace = 0.74 * trace + 0.26 * this.memory[j]
    }
    this.turn = Math.tanh(trace) * (1 - fear)
    this.speed = Math.max(
      0.1,
      Math.tanh(
        0.78 * w[6] + 0.42 * forage + 0.19 * i[18] + fear + 0.06 * health - Math.abs(this.turn) * 0.48,
      ),
    )
    this.eat = (1 - energy) * w[7] > 0.06
    this.divide = energy * 100 >= E.divideAt + (w[8] - 1) * 12 && thirst * w[9] < 0.67
  }
}
