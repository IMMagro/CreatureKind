import type { Creature, Remains } from './engine/simulation.ts'
import type { Point } from './engine/terrain.ts'
export type Speed = 0 | 1 | 2 | 10
export type Tool = 'observe' | 'feed' | 'touch' | 'seed'
export type Command = { start: number } | { speed: Speed } | { tool: Tool; x: number; y: number }
export type Snapshot = {
  tick: number
  creatures: Creature[]
  food: Point[]
  remains: Remains[]
  births: number
  deaths: number
  action?: { tool: Tool; ok: boolean }
}
