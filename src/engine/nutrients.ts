import { COLS, ROWS, TILE, W, H, wrap, type Terrain } from './terrain.ts'

/** Nutrienti disciolti nell'acqua, su una griglia grossolana di 40 unità per casella
 * (la stessa del terreno). Ogni casella che contiene acqua tiene una quantità di energia
 * disciolta; le caselle tutte asciutte restano a zero. Il campo si sposta solo per
 * diffusione fra caselle bagnate vicine e perde ogni secondo una piccola frazione.
 * Tutte le operazioni conservano l'energia: ciò che entra o esce passa dai contatori
 * di `flows`, così il bilancio del mondo si può sempre chiudere. */
export const NUTRIENT = 40
export const NUTRIENT_COLS = W / NUTRIENT,
  NUTRIENT_ROWS = H / NUTRIENT

/** Flussi cumulativi del campo, in unità di energia. */
export type NutrientFlows = {
  // Entrate: essudati delle alghe (fonte esterna, luce), carcasse decomposte, escrementi.
  exuded: number
  dissolved: number
  excreted: number
  // Uscite: assorbito dalle creature (passa nei loro corpi) e degradato dai batteri (calore).
  absorbed: number
  leached: number
  // Uscita dalle leggi 4: preso dalle piante d'acqua che nascono (passa nella pianta).
  uptake: number
}
export const noFlows = (): NutrientFlows => ({
  exuded: 0,
  dissolved: 0,
  excreted: 0,
  absorbed: 0,
  leached: 0,
  uptake: 0,
})

/** Un passo di diffusione: ogni coppia di caselle bagnate vicine si scambia `rate` della differenza (rate ≤ 0,25 perché
 * lo schema resti stabile). Il flusso di una coppia è uguale e opposto, quindi il totale non cambia. Il mondo è un toro
 * come il terreno. */
export function spread(a: Float64Array, wet: Uint8Array, value: number) {
  const rate = Math.min(0.25, value),
    old = Float64Array.from(a)
  for (let y = 0; y < NUTRIENT_ROWS; y++)
    for (let x = 0; x < NUTRIENT_COLS; x++) {
      const i = y * NUTRIENT_COLS + x
      if (!wet[i]) continue
      const right = y * NUTRIENT_COLS + ((x + 1) % NUTRIENT_COLS),
        down = ((y + 1) % NUTRIENT_ROWS) * NUTRIENT_COLS + x
      for (const j of [right, down]) {
        if (!wet[j]) continue
        const flux = rate * (old[i] - old[j])
        a[i] -= flux
        a[j] += flux
      }
    }
}

export class Nutrients {
  // Float64: diffusione e assorbimento ripetuti per ore non devono creare né perdere energia per arrotondamento.
  amount = new Float64Array(NUTRIENT_COLS * NUTRIENT_ROWS)
  // 1 dove la casella contiene acqua (anche bassa): solo lì esiste il campo.
  wet = new Uint8Array(NUTRIENT_COLS * NUTRIENT_ROWS)
  flows = noFlows()

  constructor(map: Terrain) {
    const step = NUTRIENT / TILE
    for (let y = 0; y < NUTRIENT_ROWS; y++)
      for (let x = 0; x < NUTRIENT_COLS; x++) {
        let water = false
        for (let dy = 0; dy < step && !water; dy += 2)
          for (let dx = 0; dx < step && !water; dx += 2)
            water = map.tiles[wrap(y * step + dy, ROWS) * COLS + wrap(x * step + dx, COLS)] <= 1
        this.wet[y * NUTRIENT_COLS + x] = water ? 1 : 0
      }
  }

  index(x: number, y: number) {
    return Math.floor(wrap(y, H) / NUTRIENT) * NUTRIENT_COLS + Math.floor(wrap(x, W) / NUTRIENT)
  }
  at(x: number, y: number) {
    return this.amount[this.index(x, y)]
  }
  /** Concentrazione nel punto esatto, interpolata fra i centri delle caselle bagnate vicine: senza salti da una casella
   * all'altra. undefined se intorno non c'è acqua. */
  sample(x: number, y: number) {
    const u = x / NUTRIENT - 0.5,
      v = y / NUTRIENT - 0.5
    const i = Math.floor(u),
      j = Math.floor(v)
    let sum = 0,
      weight = 0
    for (let k = 0; k < 4; k++) {
      const right = k & 1,
        down = k >> 1
      const cell = wrap(j + down, NUTRIENT_ROWS) * NUTRIENT_COLS + wrap(i + right, NUTRIENT_COLS)
      if (!this.wet[cell]) continue
      const share = (right ? u - i : 1 - u + i) * (down ? v - j : 1 - v + j)
      sum += share * this.amount[cell]
      weight += share
    }
    return weight > 0 ? sum / weight : undefined
  }
  /** Versa `amount` nell'acqua in (x, y) e restituisce quanto si è disciolto: 0 sulla terra asciutta. */
  add(x: number, y: number, amount: number) {
    const i = this.index(x, y)
    if (!this.wet[i] || !(amount > 0)) return 0
    this.amount[i] += amount
    return amount
  }
  /** Toglie fino ad `amount` dalla casella i e restituisce quanto ha tolto. */
  take(i: number, amount: number) {
    const taken = Math.min(this.amount[i], Math.max(0, amount))
    this.amount[i] -= taken
    this.flows.absorbed += taken
    return taken
  }
  /** Come `take`, ma per le piante d'acqua che nascono: il flusso è `uptake`. */
  draw(i: number, amount: number) {
    const taken = Math.min(this.amount[i], Math.max(0, amount))
    this.amount[i] -= taken
    this.flows.uptake += taken
    return taken
  }
  total() {
    let sum = 0
    for (let i = 0; i < this.amount.length; i++) sum += this.amount[i]
    return sum
  }
  /** Riempie ogni casella bagnata con la stessa quantità. */
  fill(value: number) {
    for (let i = 0; i < this.amount.length; i++) this.amount[i] = this.wet[i] ? value : 0
  }

  /** Un secondo di diffusione (vedi spread). */
  diffuse(rate: number) {
    spread(this.amount, this.wet, rate)
  }
  /** Un secondo di degradazione: i batteri consumano `rate` del disciolto, che diventa calore. */
  decay(rate: number) {
    let lost = 0
    for (let i = 0; i < this.amount.length; i++) {
      const d = this.amount[i] * rate
      this.amount[i] -= d
      lost += d
    }
    this.flows.leached += lost
    return lost
  }
}
