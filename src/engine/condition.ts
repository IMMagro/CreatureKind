import { ecology as E, HZ } from './config.ts'
import type { Cell } from './body.ts'
import type { Infection, Strain } from './parasites.ts'

/**
 * Stati di salute di un corpo, tutti graduali e con una causa fisica. Qui ci sono solo i conti: chi li subisce e
 * dove finisce l'energia lo decide simulation.ts.
 * - Veleno: ciò che si mangia resta prima nell'intestino, passa a poco a poco nel sangue e viene smaltito.
 *   Conta la concentrazione (dose per cellula): poco veleno indebolisce, molto uccide.
 * - Ferite: ognuna sta sulla cellula colpita, sanguina finché non coagula e si chiude man mano che si guarisce.
 * - Fame e sete: sotto una certa scorta i muscoli rendono sempre meno.
 */
export type Wound = {
  // Cellula colpita (indice in `cells`, che crescendo non cambia ordine).
  cell: number
  // Tessuto ancora da riparare, in punti di salute.
  size: number
  // Quanto sanguina: 1 appena aperta, 0 coagulata.
  open: number
}
export type Condition = {
  // Veleno nell'intestino, non ancora assorbito, e veleno nel sangue.
  gut: number
  blood: number
  wounds: Wound[]
  // Parassita in corso e ceppi già vinti (leggi 11, parasites.ts). Assenti se non si è mai ammalata.
  infection?: Infection
  immunity?: Strain[]
}
export const healthy = (): Condition => ({ gut: 0, blood: 0, wounds: [] })

/** Concentrazione del veleno nel sangue: 1 è un'intossicazione grave, oltre si rischia la morte. */
export function toxicity(k: Condition, cells: number) {
  return k.blood / (E.toxinTolerance * cells)
}

/** Un passo di assorbimento e smaltimento. `resistance` è il gene del veleno di chi l'ha mangiato.
 * Restituisce il danno alla salute e l'energia spesa per smaltire. */
export function metabolize(k: Condition, cells: number, resistance: number) {
  if (!k.gut && !k.blood) return { damage: 0, energy: 0 }
  const absorbed = k.gut * Math.min(1, E.toxinAbsorb / HZ)
  k.gut -= absorbed
  k.blood += absorbed
  const cleared = k.blood * Math.min(1, (E.toxinClear * (1 + resistance)) / HZ)
  k.blood -= cleared
  const level = toxicity(k, cells)
  // Sotto questa quantità non ha più alcun effetto.
  if (k.gut + k.blood < 0.05) k.gut = k.blood = 0
  return { damage: (E.toxinHarm * level * level) / HZ, energy: cleared * E.toxinClearCost }
}

/** Apre una ferita, o allarga quella che c'è già sulla stessa cellula. */
export function injure(k: Condition, cell: number, size: number) {
  if (size <= 0) return
  const same = k.wounds.find((w) => w.cell === cell)
  if (same) {
    // Il tessuto già coagulato non riprende a sanguinare: conta solo quello nuovo.
    same.open = (same.size * same.open + size) / (same.size + size)
    same.size += size
  } else k.wounds.push({ cell, size, open: 1 })
}

/** Un passo di sanguinamento: restituisce la salute persa. Chi è disidratato coagula più piano. */
export function bleed(k: Condition, hydration: number) {
  let lost = 0
  for (const w of k.wounds) {
    lost += (E.bleedRate * w.size * w.open) / HZ
    w.open = Math.max(0, w.open - (E.clotRate * (0.3 + 0.7 * supply(hydration, E.thirstWeak))) / HZ)
  }
  return lost
}

/** Il tessuto riparato chiude le ferite, tutte in proporzione. */
export function mend(k: Condition, amount: number) {
  const total = k.wounds.reduce((s, w) => s + w.size, 0)
  if (!total) return
  const left = Math.max(0, 1 - amount / total)
  for (const w of k.wounds) w.size *= left
  k.wounds = k.wounds.filter((w) => w.size > 0.5)
}

/** Da 0 (scorta finita) a 1 (da `enough` in su), senza scalini. */
export function supply(value: number, enough: number) {
  const t = Math.max(0, Math.min(1, value / enough))
  return t * (2 - t)
}

/** Quota della forza dei muscoli che resta a questo corpo, da 0 a 1: scorte, veleno e motori feriti. */
export function fitness(k: Condition, cells: readonly Cell[], energy: number, hydration: number) {
  const fed = E.weakest + (1 - E.weakest) * supply(energy, E.hungerWeak)
  const wet = E.weakest + (1 - E.weakest) * supply(hydration, E.thirstWeak)
  const level = toxicity(k, cells.length)
  const lucid = 1 / (1 + E.toxinWeakness * level)
  const well = k.infection ? 1 / (1 + E.parasite.weakness * k.infection.load) : 1
  return fed * wet * lucid * well * limp(k, cells)
}

/** Zoppia: un motore ferito spinge meno, quindi conta quale cellula è stata colpita. */
function limp(k: Condition, cells: readonly Cell[]) {
  if (!k.wounds.length) return 1
  let motors = 0
  for (const c of cells) if (c.type === 'motor') motors++
  if (!motors) return 1
  let lost = 0
  for (const w of k.wounds)
    if (cells[w.cell]?.type === 'motor') lost += Math.min(1, w.size / E.crippling) * E.limp
  return 1 - lost / motors
}

/** Salute che si può ricostruire in un passo: servono cibo, acqua, un sangue pulito e ferite che non sanguinano. */
export function healing(k: Condition, cells: number, energy: number, hydration: number) {
  let open = 0,
    size = 0
  for (const w of k.wounds) {
    open += w.size * w.open
    size += w.size
  }
  const closed = size ? 1 - open / size : 1
  return (
    ((E.healRate / HZ) * closed * supply(energy, E.hungerWeak) * supply(hydration, E.thirstWeak)) /
    (1 + E.toxinWeakness * toxicity(k, cells))
  )
}
/** Energia per ricostruire `amount` punti di salute: tessuto nuovo, più il lavoro per costruirlo. */
export function healCost(amount: number, cells: number) {
  return (amount / 100) * E.cellEnergy * cells * E.healOverhead
}

/** Le ferite come le vede chi osserva: pochi decimali, così un corpo che guarisce non si ritrasmette sempre. */
export function visibleWounds(k: Condition): Wound[] | undefined {
  if (!k.wounds.length) return
  return k.wounds.map(({ cell, size, open }) => ({ cell, size: Math.ceil(size), open: Math.ceil(open * 5) / 5 }))
}
