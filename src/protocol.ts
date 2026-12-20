import type { Creature, Remains, Egg, Signal, Simulation } from './engine/simulation.ts'
import type { Catalog } from './catalog.ts'
import type { Point } from './engine/terrain.ts'
export type Speed = 0 | 1 | 2 | 10
export type Tool = 'observe' | 'feed' | 'touch' | 'seed' | 'climate'
export type View = Point & { z: number }
export type Entry = { tick: number; text: string }
export type Command =
  | { start: number; fresh: boolean }
  | { speed: Speed }
  | { tool: Tool; x: number; y: number }
  | { focus: number }
  | { study: string; observer: string }
  | { save: View; manual: boolean }
export type Snapshot = {
  tick: number
  creatures: Creature[]
  food: Point[]
  remains: Remains[]
  eggs: Egg[]
  signals: Signal[]
  climate: Point | null
  births: number
  deaths: number
  bites: number
  hatches: number
  eggsEaten: number
  hybrids: number
  speciations: number
  lifetimes: number
  eatenEggIds?: number[]
  activity?: ReturnType<Simulation['activity']>
  action?: { tool: Tool; ok: boolean }
  catalog?: Catalog
  journal?: Entry[]
  studied?: string
  resume?: { speed: Speed; view?: View; recovered: number; loaded: boolean }
}
export type Reply = Snapshot | { saved: number; manual: boolean; error?: string } | { loading: string }
