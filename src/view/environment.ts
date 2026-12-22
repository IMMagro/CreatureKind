import { paint } from './icons.ts'
import { HZ, ecology } from '../engine/config.ts'
import type { Point, Terrain } from '../engine/terrain.ts'
import type { Draw } from './cells.ts'

export { drawEnvironment, drawSky, zoneAt, type Plant, type Environment, type Zone } from './weather.ts'

const colors = [
  { d: '#135966', s: '#165958a6', b: '#19776d', g: '#489e68', l: '#85c666', h: '#b7dc77' },
  { d: '#735a38', s: '#9264407d', b: '#706a38', g: '#889741', l: '#adbf5c', h: '#d5d975' },
  { d: '#20523b', s: '#1a463997', b: '#2d6941', g: '#4d9546', l: '#82bb51', h: '#aed669' },
]
const forms = [
  [
    '  ll  h/ hgg lgl/lgbb gg/ bgdgblgh/  dgbgbg/   ddds',
    '    h/ l lg  l/ lgdb lg/  bg lgg/ hgbggb/  bddds',
    ' h   l/ lgllg h/  gbgggl/ lgbbgg/  dbbds/   sss',
  ],
  [
    '    h/ h  lg l/ gl gbgl/  bgdg/  ddbbs',
    '   h    l/ l g  hlg/  gb lgg/ hgbggbgl/  bdbbbs',
    '      h/ l h lg/ glgbg gh/  bdbggg/  ddbbs',
  ],
  [
    '   lh/ lgggl h/ lbgblgl/hlgbgggb/ ggbbbd/  ddds',
    '    lh/ l lggl/hlggb  l/ ggbblgg/  bggbd/  dddds',
    '  l  h/ hgglb l/ lgblggh/ gbgblbg/  dbbbd/   ssss',
  ],
]

// Le tinte seguono acqua, sabbia e prato. Niente contorno scuro da icona.
export const environmentArt: Record<string, HTMLCanvasElement> = {}
export const vegetation = forms.map((variants, biome) => {
  const keys = [' h/lb/ s', '   hl/hg gb/ bgd/  ds', ...variants].map((rows, i) => {
    const key = 'plant_' + biome + '_' + i
    environmentArt[key] = paint(rows.replaceAll('/', '\n'), colors[biome])
    return key
  })
  return keys
})
for (const [i, stage] of ['seed', 'sprout', 'bush'].entries())
  environmentArt['plant_' + stage] = environmentArt[vegetation[2][i]]

type Camera = { screen(p: Point): Point; z: number }

// Le piante crescono: seme, germoglio, cespuglio. Da lontano restano puntini.
export function drawPlants(
  draw: Draw,
  food: readonly (Point & { born?: number })[],
  cam: Camera,
  map: Terrain,
  tick: number,
  w: number,
  h: number,
  tint: number,
) {
  const { z } = cam
  const sprout = ecology.sproutSeconds * HZ,
    bush = ecology.bushSeconds * HZ
  for (const a of food) {
    const { x, y } = cam.screen(a)
    if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue
    const age = a.born === undefined ? bush : tick - a.born
    if (z < 1.6) {
      draw('pixel', x, y, z < 0.8 ? 1 : 2, 0x9aca59, 0.76)
      continue
    }
    const biome = Math.max(0, map.at(a.x, a.y) - 1)
    // Dimensione e varietà dipendono dal punto, così la pianta non lampeggia.
    const hash = (Math.imul(Math.floor(a.x), 73856093) ^ Math.imul(Math.floor(a.y), 19349663)) >>> 0
    const stage = age < sprout ? 0 : age < bush ? 1 : 2 + (hash % 3)
    const size = Math.max(1, Math.round(z * (hash % 4 === 0 ? 0.88 : 0.58)))
    draw(vegetation[biome][stage], x, y - size, size, tint)
  }
}
