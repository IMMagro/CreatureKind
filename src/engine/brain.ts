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

// Una riga per neurone: 22 sensi, bias, autoricorrenza e connessioni
// verso le uscite. Aggiungere nuove azioni in coda conserva le altre.
const actions = ['turn', 'speed', 'eat', 'divide', 'bite', 'signal'] as const
const stride = 24 + actions.length
function gaussian(random: () => number) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
}
export class Brain {
  senses = new Float32Array(23)
  genome: Float32Array
  memory: Float32Array
  outputs = new Float32Array(actions.length)
  turn = 0
  speed = 0
  eat = false
  divide = false
  constructor(count: number, random: () => number, parent?: Brain, mate?: Brain, hunter = false) {
    this.senses[22] = 1
    this.memory = new Float32Array(Math.min(E.maxNeurons, E.neuronsPerCell * (1 + count)))
    const g = (this.genome = new Float32Array(this.memory.length * stride))
    if (!parent) {
      // Istinti dei fondatori. Due unità simmetriche saturano quando
      // l'idratazione è alta, attenuando lo stimolo delle rive.
      E.founderNetwork.forEach((row, n) => {
        if (n >= this.memory.length) return
        for (const [index, value] of Object.entries(hunter && n === 6 ? E.pursuit : row))
          g[n * stride + Number(index)] = value
      })
    }
    for (let j = 0; j < g.length; j++) {
      if (parent && j < parent.genome.length) {
        const source = mate && j < mate.genome.length && random() < 0.5 ? mate : parent
        g[j] = source.genome[j] + (random() < E.weightMutation ? gaussian(random) * E.weightSigma : 0)
      } else g[j] += gaussian(random) * E.initialSigma
    }
  }
  decide() {
    const out = this.outputs,
      g = this.genome
    out.fill(0)
    for (let n = 0; n < this.memory.length; n++) {
      const offset = n * stride
      let sum = g[offset + 23] * this.memory[n]
      for (let i = 0; i < 23; i++) sum += this.senses[i] * g[offset + i]
      const h = (this.memory[n] = Math.tanh(sum))
      for (let k = 0; k < out.length; k++) out[k] += h * g[offset + 24 + k]
    }
    for (let k = 0; k < out.length; k++) out[k] = Math.tanh(out[k])
    this.turn = out[0]
    this.speed = (out[1] + 1) / 2
    this.eat = out[2] > 0
    this.divide = out[3] > 0
  }
}
