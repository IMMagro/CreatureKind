import { ecology as E } from './config.ts'
import { adjacent, cartesian, sq, type Cell } from './body.ts'

/** Trasporto interno (leggi 17): quanto cibo arriva a ogni cellula, da 0 a 1. Parte dal nucleo e dagli organi che
 * digeriscono e passa da una cellula alla vicina: le prime sono sempre servite, poi ne arriva sempre meno. Un corpo
 * piccolo non se ne accorge; in uno grande conta dove stanno gli stomaci. Si calcola solo quando il corpo cresce. */
export function transport(body: readonly Cell[]) {
  const cells = cartesian(body)
  const far = cells.map((c) => (c.type === 'core' || c.type === 'gut' || c.type === 'meat' ? 0 : Infinity))
  // Cammino più breve attraverso il corpo: i corpi hanno poche cellule, basta ripetere finché nulla cambia.
  for (let changed = true; changed; ) {
    changed = false
    for (let i = 0; i < cells.length; i++)
      for (let j = 0; j < cells.length; j++) {
        if (i === j || far[j] === Infinity || !adjacent(cells[i], cells[j])) continue
        const d = far[j] + Math.sqrt(sq(cells[i], cells[j]))
        if (d < far[i] - 1e-9) {
          far[i] = d
          changed = true
        }
      }
  }
  // Un pezzo staccato dal resto (solo in corpi salvati da versioni vecchie) non riceve meno del minimo.
  return far.map((d) => Math.max(E.transport.least, Math.exp(-Math.max(0, d - E.transport.free) / E.transport.reach)))
}
