import type { Creature } from '../engine/simulation.ts'
import type { Point, Terrain } from '../engine/terrain.ts'
import type { Snapshot } from '../protocol.ts'
import type { Draw } from './cells.ts'

type Camera = { screen(p: Point): Point; z: number; scale: number }

/** Scie, increspature e polvere lasciate da chi si muove. */
export class Traces {
  accept(_s: Snapshot, _prev: ReadonlyMap<number, Creature>, _map: Terrain) {}
  draw(_draw: Draw, _cam: Camera, _tick: number, _w: number, _h: number) {}
}

export function drawShadow(
  _draw: Draw,
  _c: Creature,
  _x: number,
  _y: number,
  _z: number,
  _seconds: number,
  _tile: number,
  _canvas: boolean,
) {}

export function drawDroppings(
  _draw: Draw,
  _droppings: NonNullable<Snapshot['droppings']>,
  _cam: Camera,
  _w: number,
  _h: number,
) {}

export function drawRemains(
  draw: Draw,
  remains: Snapshot['remains'],
  cam: Camera,
  w: number,
  h: number,
) {
  const { z } = cam
  for (const r of remains) {
    const { x, y } = cam.screen(r)
    if (x < -30 || y < -30 || x > w + 30 || y > h + 30) continue
    if (!r.initial || !r.energy) continue
    const fade = r.energy / r.initial
    for (let i = 0; i < 6; i++) {
      const angle = i * 2.4 + r.x
      const radius = (i + 2) * (2 - fade) * z
      draw(
        'pixel',
        x + Math.round(Math.cos(angle) * radius),
        y + Math.round(Math.sin(angle) * radius),
        2 * z,
        i % 2 ? 0xa95958 : 0xffae78,
        fade,
      )
    }
  }
}
