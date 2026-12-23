import { biteReflex, ecology as E, cognition as C } from './config.ts'
import { sector, type Grid, type Point } from './grid.ts'
import { delta, H, rng, W, type Terrain } from './terrain.ts'

// Cinque settori relativi al corpo: davanti (±18°), di lato (18°–54°) e
// lontano di lato o dietro (oltre 54°). Ogni occhio vede una mezza
// circonferenza attorno alla propria direzione; un oggetto entra nel settore
// della sua direzione rispetto al corpo, qualunque occhio lo veda. L'acqua si
// campiona con un raggio per settore, nella prima direzione che un occhio copre.
const candidates = [-2, -1, 0, 1, 2].map((i) =>
  i === 0
    ? [0]
    : Math.abs(i) === 1
      ? [(i * Math.PI) / 5]
      : [0.4, 0.7, 0.9].map((f) => Math.sign(i) * f * Math.PI),
)
function covers(eyes: readonly number[], bearing: number) {
  for (const e of eyes) {
    const d = Math.abs(((bearing - e + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
    if (d < E.eyeField + 1e-9) return true
  }
  return false
}
/** Direzioni (relative al corpo) dei raggi d'acqua, una per settore, o undefined se nessun occhio la copre. */
export function rayAngles(eyes: readonly number[] = [0]) {
  return candidates.map((list) => list.find((a) => covers(eyes, a)))
}

// La forza dipende dalla morfologia attuale e dalle risorse residue.
export type Visible = Point & {
  id?: number
  species?: string
  power?: number
  armed?: boolean
  color?: number
}
export function strength(size: number, jaws: number, shells: number, health: number, energy: number) {
  return (
    (size + E.jawPower * jaws + E.shellPower * shells) *
    (1 - E.strengthWeight * (1 - health / 100) - E.energyWeight * (1 - energy / 100))
  )
}
export function look(
  p: Visible,
  angle: number,
  range: number,
  map: Terrain,
  food: Grid<Point> | Grid<Point>[],
  others: Grid<Visible>,
  inputs: Float32Array,
  recognize?: (id: number) => number,
  eyes: readonly number[] = [0],
  // Disgusto imparato: una preda che ha fatto male attira meno.
  aversion?: (color: number) => number,
  // Dalle leggi 4 il disgusto vale anche per il cibo che ha un colore (piante, carcasse, uova).
  tasteFood = false,
  // Dalle leggi 6 nessuna regola sceglie chi è preda e chi è minaccia: conta quanto è grande l'altro rispetto a sé.
  size?: (animal: Visible) => number,
  // Dalle leggi 15 un animale si riconosce solo entro questa parte della portata.
  sharp = 1,
  // Dalle leggi 16 la distanza è in tre dimensioni: quanto più in alto (o in basso, se negativo) sta un bersaglio.
  above?: (target: Visible, animal: boolean) => number,
  carnivore = false,
) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  inputs.fill(0, 0, 15)
  inputs.fill(0, 23, 33)
  inputs[39] = 0
  // Cibo e minaccia più evidenti: verso l'alto (+) o verso il basso (−).
  let lure = 0,
    dread = 0
  let threat: Visible | undefined,
    nearest = range * range,
    alarm = 0
  const own = size?.(p) ?? 0
  const area = sector(p),
    range2 = range * range,
    animal2 = range2 * sharp * sharp
  for (let channel = 0; channel <= 5; channel += 5) {
    for (const bucket of channel
      ? others.nearby[area]
      : Array.isArray(food)
        ? food.flatMap((g) => g.nearby[area])
        : food.nearby[area]) {
      for (const target of bucket) {
        const x = delta(target.x - p.x, W),
          y = delta(target.y - p.y, H)
        const flat = x * x + y * y,
          most = channel ? animal2 : range2
        if (flat > most || target === p) continue
        const z = above ? above(target, channel > 0) : 0
        const d2 = flat + z * z
        if (d2 > most) continue
        const tilt = z ? z / Math.sqrt(d2) : 0
        // Le proprie uova non sono cibo.
        if (!channel && p.species && (target as Visible).species === p.species) continue
        const forward = cos * x + sin * y
        const lateral = cos * y - sin * x
        const bearing = Math.atan2(lateral, forward)
        if (!covers(eyes, bearing)) continue
        const side = Math.abs(bearing)
        const index = side < 0.1 * Math.PI ? 0 : side < 0.3 * Math.PI ? 1 : 2
        let base = channel,
          appeal = 1
        if (!channel && tasteFood && aversion && (target as Visible).color !== undefined)
          appeal = 1 - aversion((target as Visible).color!)
        if (channel) {
          const animal: Visible = target
          if (animal.id && recognize) inputs[39] = Math.max(inputs[39], recognize(animal.id))
          if (animal.species !== p.species && size) {
            const other = size(animal),
              share = other / (own + other)
            // Più è piccolo più attira; se ha una bocca, più è grande più allarma. Un pari grado fa entrambe le cose.
            const near = 1 - Math.sqrt(d2) / range,
              at = 2 + (lateral < 0 ? -index : index)
            const taste = aversion && animal.color !== undefined ? 1 - aversion(animal.color) : 1
            const prize = taste * Math.min(1, 2 * (1 - share)) * near
            inputs[23 + at] = Math.max(inputs[23 + at], prize)
            // Solo chi mangia carne segue una preda in verticale.
            if (carnivore && prize > lure) {
              lure = prize
              inputs[45] = tilt * near
            }
            if (!animal.armed) continue
            const danger = Math.min(1, 2 * share) * near
            inputs[28 + at] = Math.max(inputs[28 + at], danger)
            if (danger > alarm) {
              alarm = danger
              if (above && danger > dread) {
                dread = danger
                inputs[46] = tilt * near
              }
              threat = animal
            }
            continue
          }
          if (animal.species !== p.species) {
            if ((animal.power ?? 0) < (p.power ?? 0)) {
              base = 23
              if (aversion && animal.color !== undefined) appeal = 1 - aversion(animal.color)
            } else if (animal.armed && (animal.power ?? 0) > (p.power ?? 0)) {
              base = 28
              if (d2 < nearest) {
                nearest = d2
                threat = animal
              }
            } else continue
          }
        }
        const i = base + 2 + (lateral < 0 ? -index : index)
        const near = appeal * (1 - Math.sqrt(d2) / range)
        inputs[i] = Math.max(inputs[i], near)
        if (above && !channel && near > lure) {
          lure = near
          inputs[45] = tilt * near
        }
      }
    }
  }
  const angles = rayAngles(eyes)
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i]
    if (a === undefined) continue
    const dx = (Math.cos(angle + a) * range) / 7
    const dy = (Math.sin(angle + a) * range) / 7
    for (let j = 1; j <= 7; j++) {
      if (map.at(p.x + dx * j, p.y + dy * j) === 1) {
        inputs[10 + i] = 1 - (j - 1) / 7
        break
      }
    }
  }
  return threat
}

// Una riga per neurone: 22 sensi, bias, autoricorrenza e connessioni
// verso le uscite, poi 10 segnali visivi, 7 di memoria, 2 della pelle 2 del fiuto e 3 della quota per compatibilità,
// e per ultima la connessione verso il salire e scendere (leggi 16).
const actions = ['turn', 'speed', 'eat', 'divide', 'bite', 'signal'] as const
/** Le uscite che possono aver causato un evento: solo queste imparano da ciò che ne segue (reward). */
export const causes = {
  moving: [0, 1],
  eating: [0, 1, 2],
  biting: [0, 1, 2, 4],
} as const
const legacyStride = 24 + actions.length
const SENSES = 47
const stride = legacyStride + SENSES - 23 + 1
const CLIMB = stride - 1
// Connessioni di prima delle leggi 16.
const FLAT = stride - 4
// Righe dei salvataggi precedenti, per numero di sensi: 23 (senza vista né memoria), 40 (senza pelle), 42 (senza
// fiuto) e 44 (senza quota).
const strides: Record<number, number> = { 23: legacyStride, 40: legacyStride + 17, 42: legacyStride + 19, 44: legacyStride + 21 }
export function gaussian(random: () => number) {
  return Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random())
}
export class Brain {
  senses = new Float32Array(SENSES)
  genome: Float32Array
  memory: Float32Array
  outputs = new Float32Array(actions.length)
  // Plasticità delle sinapsi nascoste → azioni. Mai copiata nei gameti.
  plastic: Float32Array
  learned = 0
  // Il morso deciso dal cervello (biteReflex): assente nei cervelli salvati quando decideva una soglia fissa.
  appetite = true
  turn = 0
  speed = 0
  // Salire (+) o scendere (−), da −1 a 1: assente nei cervelli salvati prima delle leggi 16.
  climb = 0
  eat = false
  divide = false
  constructor(
    count: number,
    random: () => number,
    parent?: Brain,
    mate?: Brain,
    hunter = false,
    mutation: number = E.weightMutation,
  ) {
    this.senses[22] = 1
    this.memory = new Float32Array(Math.min(E.maxNeurons, E.neuronsPerCell * (1 + count)))
    this.plastic = new Float32Array(this.memory.length * actions.length)
    const g = (this.genome = new Float32Array(this.memory.length * stride))
    if (!parent) {
      // Istinti dei fondatori. Due unità simmetriche saturano quando
      // l'idratazione è alta, attenuando lo stimolo delle rive.
      E.founderNetwork.forEach((row, n) => {
        if (n >= this.memory.length) return
        for (const [index, value] of Object.entries(n === 6 ? (hunter ? E.pursuit : E.evade) : row))
          g[n * stride + Number(index)] = value
      })
    }
    const vary = (j: number, random: () => number) => {
      if (parent && j < parent.genome.length) {
        const source = mate && j < mate.genome.length && random() < 0.5 ? mate : parent
        g[j] = source.genome[j] + (random() < mutation ? gaussian(random) * E.weightSigma : 0)
      } else g[j] += gaussian(random) * E.initialSigma
    }
    for (let j = 0; j < g.length; j++) if (j % stride < FLAT) vary(j, random)
    // Le connessioni della quota hanno numeri casuali propri, ricavati dai pesi appena nati: così i mondi di prima
    // delle leggi 16 restano identici.
    const deep = rng(new Uint32Array(g.buffer, 0, FLAT).reduce((n, v) => Math.imul(n ^ v, 0x01000193), 0x811c9dc5))
    for (let j = 0; j < g.length; j++) if (j % stride >= FLAT) vary(j, deep)
  }
  static restore(brain: Brain) {
    Object.setPrototypeOf(brain, Brain.prototype)
    brain.plastic ??= new Float32Array(brain.memory.length * actions.length)
    brain.learned ??= 0
    brain.climb ??= 0
    const old = strides[brain.senses.length]
    if (old) {
      // I sensi nuovi stanno in fondo alla riga: le connessioni vecchie restano dove erano, le nuove valgono 0.
      const g = new Float32Array(brain.memory.length * stride)
      for (let n = 0; n < brain.memory.length; n++)
        g.set(brain.genome.subarray(n * old, (n + 1) * old), n * stride)
      const senses = new Float32Array(SENSES)
      senses.set(brain.senses)
      brain.senses = senses
      brain.genome = g
    }
    if (!brain.appetite) {
      // Prima il morso lo frenava una soglia di energia e l'istinto spingeva sempre a mordere: si aggiunge ai
      // pesi ereditati lo scarto fra il nuovo istinto e il vecchio (0,57 sul neurone tonico, nulla sulla
      // sazietà), così le differenze evolute restano.
      const g = brain.genome
      g[2 * stride + 28] += biteReflex.satiety
      g[3 * stride + 28] += biteReflex.drive - 0.57
      brain.appetite = true
    }
  }
  reward(value: number, cause: readonly number[]) {
    this.learned++
    for (let n = 0; n < this.memory.length; n++)
      for (const k of cause) {
        const index = n * actions.length + k
        const change = C.learningRate * value * this.memory[n] * this.outputs[k]
        this.plastic[index] = Math.max(
          -C.learningLimit,
          Math.min(C.learningLimit, this.plastic[index] + change),
        )
      }
  }
  decide(canFlee = true) {
    const out = this.outputs,
      g = this.genome
    out.fill(0)
    let climb = 0
    for (let n = 0; n < this.memory.length; n++) {
      const offset = n * stride
      let sum = g[offset + 23] * this.memory[n]
      for (let i = 0; i < 23; i++) sum += this.senses[i] * g[offset + i]
      // La scheda mostra la minaccia anche quando la fuga è impraticabile.
      for (let i = 23; i < SENSES; i++) {
        if (!canFlee && i >= 28 && i < 33) continue
        sum += this.senses[i] * g[offset + i + 7]
      }
      const h = (this.memory[n] = Math.tanh(sum))
      climb += h * g[offset + CLIMB]
      for (let k = 0; k < out.length; k++)
        out[k] += h * (g[offset + 24 + k] + this.plastic[n * actions.length + k])
    }
    for (let k = 0; k < out.length; k++) out[k] = Math.tanh(out[k])
    this.climb = Math.tanh(climb)
    this.turn = out[0]
    this.speed = (out[1] + 1) / 2
    this.eat = out[2] > 0
    this.divide = out[3] > 0
  }
}
