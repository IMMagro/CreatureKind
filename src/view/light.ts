import { light } from '../engine/config.ts'

/** Tinte del momento: suolo, piante e, nel ripiego canvas, il velo unico sopra il terreno. */
export function skyTint(tick: number) {
  const sun = light(tick)
  const ground =
    (Math.round(104 + 151 * sun) << 16) + (Math.round(126 + 129 * sun) << 8) + Math.round(174 + 81 * sun)
  return { ground, plants: 0xffffff, veil: 0x071637, veilAlpha: 0.54 * (1 - sun) }
}
