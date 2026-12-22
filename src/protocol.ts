import type { Creature, Dropping, Remains, Egg, Signal, Simulation } from './engine/simulation.ts'
import type { Catalog } from './catalog.ts'
import type { Point } from './engine/terrain.ts'
import type { Captive, Kind, Player, Refusal } from './player.ts'
import type { Ancestor } from './lineage.ts'
import type { Supply } from './habitat.ts'
import type { Board, Deal } from './market.ts'
import type { Storm, Zone } from './engine/climate.ts'
/** Il rettangolo più grande che il server accetta come vista di un giocatore, in unità del mondo.
 * Nel mondo condiviso la telecamera non si allontana oltre (vedi Camera.limit in src/view/scene.ts). */
export const MAX_VIEW = { w: 4000, h: 2500 }
export type Speed = 0 | 1 | 2 | 10
export type Tool = 'observe' | 'net'
export type View = Point & { z: number }
export type Entry = { tick: number; text: string }
export type Command =
  | { start: number; fresh: boolean }
  | { speed: Speed }
  | { net: Kind; id: number }
  | { release: number; x: number; y: number }
  | { refill: Supply }
  // Solo nel mondo condiviso: il mercato tra giocatori.
  | { market: Deal }
  | { tree: number }
  | { focus: number }
  // Solo nel mondo condiviso, da chi lo ospita: archivia il mondo e ne fa nascere uno nuovo.
  | { renew: true }
  | { study: string; id: number; observer: string }
  // Rettangolo inquadrato, in unità del mondo: il server invia solo ciò che contiene.
  | { look: { x: number; y: number; w: number; h: number } }
  | { save: View; manual: boolean }
export type Snapshot = {
  tick: number
  creatures: Creature[]
  food: (Point & { born?: number })[]
  // Clima per zone: arriva una volta al secondo, le perturbazioni a ogni fotogramma.
  climateZones?: { cols: number; rows: number; zones: Zone[] }
  storms: Storm[]
  remains: Remains[]
  droppings: Dropping[]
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
  activity?: ReturnType<Simulation['activity']>
  player?: Player
  caught?: {
    ok: boolean
    kind: Kind
    id: number
    reason?: Refusal | 'gone' | 'unsupported' | 'busy' | 'offline'
    captive?: Captive
  }
  released?: { ok: boolean; id: number; species: string; kind: Kind; reason?: string }
  notice?: string
  // Mercato: annunci e movimenti, esito dell'ultima richiesta, movimenti non ancora letti.
  market?: Board
  traded?: { ok: boolean; deal: Deal['do']; reason: string }
  unread?: number
  // Solo dal mondo condiviso, che invia la parte inquadrata: usciti dalla vista ma ancora
  // vivi, tick dal fotogramma precedente, tutte le creature per la minimappa, uova in totale.
  left?: number[]
  span?: number
  dots?: (Point & { color: number })[]
  eggTotal?: number
  tree?: { root: number; nodes: Ancestor[] }
  catalog?: Catalog
  journal?: Entry[]
  studied?: string
  resume?: { speed: Speed; view?: View; recovered: number; loaded: boolean }
}
export type Reply = Snapshot | { saved: number; manual: boolean; error?: string } | { loading: string }
