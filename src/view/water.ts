import type { Application, Texture } from 'pixi.js'
import type { Terrain } from '../engine/terrain.ts'
import type { Environment } from './environment.ts'

type Camera = { x: number; y: number; z: number; scale: number }

/** Terreno e acqua animata in un solo passaggio. `render` è falso se serve il ripiego a sprite. */
export class Water {
  static create(_app: Application, _map: Terrain, _near: Texture, _far: Texture): Water | undefined {
    return undefined
  }
  render(
    _cam: Camera,
    _w: number,
    _h: number,
    _seconds: number,
    _tint: number,
    _sun: number,
    _env?: Environment,
  ): boolean {
    return false
  }
}
