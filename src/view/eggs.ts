import type { Egg } from '../engine/simulation.ts'
import type { Draw } from './cells.ts'

/** Un uovo nel mondo. `progress` va da 0 (deposto) a 1 (schiusa); `sky` è la tinta dell'ora. */
export function drawEgg(
  draw: Draw,
  egg: Egg,
  progress: number,
  x: number,
  y: number,
  z: number,
  time: number,
  _sky = 0xffffff,
) {
  const shake = progress > 0.8 ? Math.round(Math.sin(time * 16 + egg.id)) * z * 0.55 : 0
  const size = Math.max(0.55, z)
  draw('far', x, y + size * 3, size * 1.2, 0x0e1420, 0.48)
  // Il guscio si incrina a metà dell'attesa e si spacca poco prima della schiusa.
  draw(progress > 0.8 ? 'shell' : progress > 0.5 ? 'crack' : 'egg', x + shake, y, size)
  draw('pixel', x + shake - size, y + size, size * 2, egg.color)
  draw('pixel', x + shake - size, y - 2 * size, size, egg.color)
}
