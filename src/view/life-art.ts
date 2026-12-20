import { ecology } from '../engine/config.ts'
import type { Creature, Egg } from '../engine/simulation.ts'

// Sfumature solo per il disegno. La tinta di specie resta invariata nel catalogo.
export function lifeTint(color: number, stage?: string) {
  if (stage !== 'Giovane' && stage !== 'Anziana') return color
  const r = color >> 16,
    g = (color >> 8) & 255,
    b = color & 255
  const neutral = (r + 2 * g + b) / 4
  const channel =
    stage === 'Giovane'
      ? (v: number) => Math.min(255, Math.round(v * 1.08 + 25))
      : (v: number) => Math.round(v * 0.45 + neutral * 0.35 + 34)
  return (channel(r) << 16) | (channel(g) << 8) | channel(b)
}

// Il vigore scende linearmente. Integrare la perdita dall'inizio della
// vecchiaia evita salti o inversioni di fase quando cambia la velocità.
export function animationTime(seconds: number, c: Partial<Creature>) {
  if (c.stage !== 'Anziana' || !c.maxAge) return seconds
  const elapsed = Math.max(0, (c.age ?? 0) - c.maxAge * ecology.elderFrom)
  return seconds - (elapsed * (1 - (c.vigor ?? 1))) / 2
}

type Frame = { tick: number; eggs: Egg[]; eatenEggIds?: number[] }
export function brokenEggs(before: Frame, after: Frame) {
  if (after.tick <= before.tick || !before.eggs.length) return []
  // Quando il server filtra la scena, solo gli eventi espliciti contano.
  if (after.eatenEggIds) return before.eggs.filter((egg) => after.eatenEggIds!.includes(egg.id))
  const remaining = new Set(after.eggs.map((egg) => egg.id))
  return before.eggs.filter((egg) => egg.hatch > after.tick && !remaining.has(egg.id))
}
