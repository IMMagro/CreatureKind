import { cognition as C, ecology as E } from './config.ts'
import { delta, H, rng, W, wrap, type Point } from './terrain.ts'

export type MemoryKind = keyof typeof C.initial
export type Memory = Point & { kind: MemoryKind; id: number; strength: number }
/** Disgusto (0–1) per le prede di un certo colore, imparato mangiandole. */
export type Taste = { color: number; aversion: number }
export type Personality = { boldness: number; sociability: number; curiosity: number; aggression: number }

// Nessun riferimento alle creature osservate. Anche lo stato di consolidamento
// resta un dato serializzabile, separato dal genoma ereditato.
export class Experience {
  personality: Personality
  memories: Memory[] = []
  private confirmed: boolean[] = []
  // Assente nei salvataggi precedenti al veleno.
  tastes?: Taste[]

  /** `nature`: carattere ereditato (leggi 14), che pesa per E.nature.shared; senza, il carattere è solo individuale. */
  constructor(seed: number, nature?: Personality) {
    const random = rng(seed)
    this.personality = {
      boldness: random(),
      sociability: random(),
      curiosity: random(),
      aggression: random(),
    }
    if (!nature) return
    for (const k of Object.keys(this.personality) as (keyof Personality)[])
      this.personality[k] += (nature[k] - this.personality[k]) * E.nature.shared
  }

  remember(kind: MemoryKind, point: Point, id = 0) {
    const x = wrap(point.x, W)
    const y = wrap(point.y, H)
    let match = -1
    let nearest = C.mergeRadius ** 2
    let weakest = 0
    for (let i = 0; i < this.memories.length; i++) {
      const m = this.memories[i]
      if (m.strength < this.memories[weakest].strength) weakest = i
      if (m.kind !== kind) continue
      if (kind === 'attacker') {
        if (id && m.id === id) match = i
      } else {
        const d2 = delta(m.x - x, W) ** 2 + delta(m.y - y, H) ** 2
        if (d2 <= nearest) {
          match = i
          nearest = d2
        }
      }
    }

    // Gli incontri ripetuti spostano il ricordo in fondo alla coda.
    // A parità di forza si perde per primo quello più vecchio.
    const strength =
      match < 0 ? C.initial[kind] : Math.min(1, this.memories[match].strength + C.reinforcement)
    if (match >= 0 || this.memories.length >= C.capacity) this.remove(match >= 0 ? match : weakest)
    this.memories.push({ kind, x, y, id, strength })
    this.confirmed.push(match >= 0)
  }

  /** Impara da un pasto quanto ha fatto male. `room` è quante prede diverse il cervello può ricordare. */
  taste(color: number, harm: number, room: number) {
    this.tastes ??= []
    let known = this.tastes.find((t) => t.color === color)
    if (harm <= 0) {
      if (known) known.aversion *= C.tasteSafe
    } else if (room > 0) {
      if (!known) {
        if (this.tastes.length >= room) {
          // Un ricordo più forte non lascia il posto a uno più debole.
          const weakest = this.tastes.reduce((a, b) => (b.aversion < a.aversion ? b : a))
          if (weakest.aversion >= Math.min(1, harm / C.tasteScale)) return
          this.tastes.splice(this.tastes.indexOf(weakest), 1)
        }
        this.tastes.push((known = { color, aversion: 0 }))
      }
      known.aversion += (1 - known.aversion) * Math.min(1, harm / C.tasteScale)
    }
    this.tastes = this.tastes.filter((t) => t.aversion >= C.forgetBelow)
  }
  aversion(color: number) {
    return this.tastes?.find((t) => t.color === color)?.aversion ?? 0
  }

  private remove(i: number) {
    this.memories.splice(i, 1)
    this.confirmed.splice(i, 1)
  }

  // Solo una nuova esperienza conferma un ricordo. Richiamarlo a ogni
  // decisione non basta per mantenerlo se la risorsa è scomparsa.
  sleep() {
    for (const t of this.tastes ?? []) t.aversion *= C.tasteRetention
    for (let i = this.memories.length - 1; i >= 0; i--) {
      const m = this.memories[i]
      m.strength = this.confirmed[i] ? Math.min(1, m.strength + C.consolidation) : m.strength * C.retention
      this.confirmed[i] = false
      if (m.strength < C.forgetBelow) this.remove(i)
    }
  }

  recognizes(id: number) {
    if (id <= 0) return 0
    for (const m of this.memories) if (m.kind === 'attacker' && m.id === id) return m.strength
    return 0
  }

  recall(p: Point, angle: number, inputs: Float32Array) {
    inputs.fill(0, 33, 39)
    if (!this.memories.length) return
    const sin = Math.sin(angle),
      cos = Math.cos(angle)
    for (const m of this.memories) {
      const x = delta(m.x - p.x, W),
        y = delta(m.y - p.y, H)
      const distance = Math.sqrt(x * x + y * y)
      const proximity = (1 - distance / C.recallRadius) * m.strength
      const index = m.kind === 'food' ? 33 : m.kind === 'water' ? 35 : 37
      if (proximity <= inputs[index + 1]) continue
      inputs[index] = distance ? ((cos * y - sin * x) / distance) * proximity : 0
      inputs[index + 1] = proximity
    }
  }
}
