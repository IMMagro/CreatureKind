import { spread, type Nutrients } from './nutrients.ts'

/** Quanto ossigeno tiene l'acqua in equilibrio con l'aria, rispetto ai 16 °C: l'acqua fredda ne scioglie di più.
 * È la formula approssimata 468 / (31,6 + T) mg/l dell'acqua dolce, divisa per il suo valore a 16 °C. */
export function saturation(temperature: number) {
  return 47.6 / (31.6 + Math.max(0, temperature))
}

/** Ossigeno disciolto (leggi 10), sulla stessa griglia dei nutrienti: 1 = acqua satura a 16 °C. Entra dall'aria e dalle
 * piante d'acqua illuminate, esce con il respiro delle creature e dei batteri, e si diffonde fra caselle vicine.
 * Non è energia: non entra nel bilancio del mondo. */
export class Oxygen {
  level: Float64Array
  private wet: Uint8Array

  constructor(field: Nutrients) {
    this.wet = field.wet
    this.level = Float64Array.from(this.wet)
  }
  add(i: number, amount: number) {
    if (this.wet[i]) this.level[i] = Math.min(2, this.level[i] + amount)
  }
  /** Chi respira ne trova sempre meno man mano che finisce: il livello non scende mai sotto zero. */
  use(i: number, amount: number) {
    this.level[i] *= Math.exp(-amount)
  }
  /** Un secondo di scambio con l'aria: `rate` della differenza dalla saturazione. */
  aerate(i: number, target: number, rate: number) {
    if (this.wet[i]) this.level[i] += rate * (target - this.level[i])
  }
  diffuse(rate: number) {
    spread(this.level, this.wet, rate)
  }
}
