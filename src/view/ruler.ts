import { BODY_SCALE, cartesian, radius, type Cell } from '../engine/body.ts'
import { UNITS_PER_MM } from '../engine/config.ts'

const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50]
/** La misura tonda più lunga che sta in `room` pixel, a `scale` pixel per unità del mondo. */
export function ruler(scale: number, room: number) {
  const px = (mm: number) => mm * UNITS_PER_MM * scale
  const mm = steps.findLast((s) => px(s) <= room) ?? steps[0]
  return { mm, width: px(mm) }
}
export const millimetres = (mm: number) => mm.toLocaleString('it-IT', { maximumFractionDigits: 1 }) + ' mm'

/** Lunghezza di un corpo in millimetri: la distanza massima fra due punti della membrana (1,45 raggi). */
export function bodyLength(body: readonly Cell[], growth = 1) {
  // Le specie dei cataloghi vecchi hanno ancora posizioni esagonali.
  const cells = cartesian(body)
  let longest = 0
  for (const a of cells)
    for (const b of cells)
      longest = Math.max(longest, Math.hypot(a.x - b.x, a.y - b.y) + 1.45 * (radius(a) + radius(b)))
  return (longest * BODY_SCALE * growth) / UNITS_PER_MM
}

/** Aggiorna il righello accanto alla minimappa. Tocca la pagina solo quando cambia lo zoom. */
let drawn = 0
export function drawRuler(scale: number) {
  if (scale === drawn) return
  drawn = scale
  const { mm, width } = ruler(scale, 110)
  const box = document.getElementById('ruler')!
  box.querySelector('i')!.style.width = width + 'px'
  box.querySelector('span')!.textContent = millimetres(mm)
}
