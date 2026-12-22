import { blend } from './gel.ts'
import { bites, plantArt, variants, type Flora } from './flora.ts'
import { paint } from './icons.ts'
import { HZ, ecology } from '../engine/config.ts'
import type { Point, Terrain } from '../engine/terrain.ts'
import type { Draw } from './cells.ts'

export { drawEnvironment, drawSky, zoneAt, type Plant, type Environment, type Zone } from './weather.ts'

// d radice scura, b g foglia, l h luce, s ombra trasparente sul terreno. Le punte
// chiare sono riservate al cibo: la vegetazione di sfondo resta più spenta.
const colors = [
  { d: '#0f4c5c', s: '#0d4a5e85', b: '#14705f', g: '#35a065', l: '#8ad36a', h: '#d6f58c' },
  { d: '#5d5430', s: '#7a4f3c80', b: '#5f7434', g: '#83a03f', l: '#b4cb57', h: '#ebf08c' },
  { d: '#173f38', s: '#14383c85', b: '#21653f', g: '#3f9a48', l: '#92d350', h: '#dcf57f' },
]
const forms = [
  // Alghe: nastri che si aprono verso la luce.
  [
    '  h    h/ hl   lg/ lg  hlg/  gb lgb h/  bggbglh/h dgbbgl/lgbdbgb/ sbddbds/  sssss',
    '   h/  lg  h/  gl lh/h bglg/lg bgb h/ gbdgblg/  bdbbg/ ssddds/   sss',
    ' h     h/ lh  hg/  gl lg h/h bgbglg/lg dbgb/ gbbdbd/  sddds/   sss',
  ],
  // Rosette carnose della sabbia.
  [
    '    h/ h lg h/ lg gl gl/  glbgbl/hl gbgb lh/ glbgbblg/  bbddbb/ ssddddss/   ssss',
    '   h  h/ h l lg/ lgbglb h/  bglbglg/hlgbgbgb/ gbbdbbd/  sdddds/   ssss',
    '    hh/ h lgl h/ glbgblg/h bglgb h/lgbbgbbgl/ bbdddbb/ ssddddss/   ssss',
  ],
  // Cespi teneri del prato, foglia larga.
  [
    '   lh h/  lhglhl/ hlglbglh/lhgblhgbl/glbglgbgg/ bgbbgbbd/ sbddbdds/  ssssss',
    '    lh/ h lglh h/lhgblglhl/glbglgbgl/ bglbgbbg/ dbgbbdbd/  sddddss/   ssss',
    '  hl  h/ hglhlhl/ lgbglglh/hgblgbgbl/lgbbglbgd/ dbbdbbds/  ssddsss/   ssss',
  ],
]
const young = [
  // Seme schiuso e germoglio, uguali nella forma in ogni bioma.
  '  h/ hl/ ds',
  ' h  h/ lghg/  gbl/  bd/ sdds',
]

export const environmentArt: Record<string, HTMLCanvasElement> = {}
export const vegetation = forms.map((variants, biome) =>
  [...young, ...variants].map((rows, i) => {
    const key = 'plant_' + biome + '_' + i
    environmentArt[key] = paint(rows.replaceAll('/', '\n'), colors[biome])
    return key
  }),
)
for (const [i, stage] of ['seed', 'sprout', 'bush'].entries())
  environmentArt['plant_' + stage] = environmentArt[vegetation[2][i]]

// Da lontano un punto per pianta, due tinte per bioma: chiare su acqua e prato, verdi sulla sabbia.
const specks = [
  [0x9be38a, 0x7fd58c],
  [0x7c9a38, 0x8fa844],
  [0xc3ec66, 0xa9da58],
]
function dim(color: number, tint: number) {
  let out = 0
  for (const s of [16, 8, 0]) out |= Math.round((((color >> s) & 255) * ((tint >> s) & 255)) / 255) << s
  return out
}

type Camera = { screen(p: Point): Point; z: number }

// Le piante crescono: seme, germoglio, cespuglio. Da lontano restano puntini.
export function drawPlants(
  draw: Draw,
  food: readonly (Point & { born?: number; lineage?: number; grazed?: number })[],
  cam: Camera,
  map: Terrain,
  tick: number,
  w: number,
  h: number,
  tint: number,
  flora?: ReadonlyMap<number, Flora>,
) {
  const { z } = cam
  const sprout = ecology.sproutSeconds * HZ,
    bush = ecology.bushSeconds * HZ
  const near = z >= 1.6
  const dots = near ? [] : specks.map((pair) => pair.map((c) => dim(c, tint)))
  for (const a of food) {
    const { x, y } = cam.screen(a)
    if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue
    const biome = Math.max(0, map.at(a.x, a.y) - 1)
    // Dimensione e varietà dipendono dal punto, così la pianta non lampeggia.
    const hash = (Math.imul(Math.floor(a.x), 73856093) ^ Math.imul(Math.floor(a.y), 19349663)) >>> 0
    // Con la tabella delle stirpi l'aspetto nasce dai loro tratti; senza, restano i disegni per bioma.
    const traits = a.lineage === undefined ? undefined : flora?.get(a.lineage)
    if (!near) {
      const dot = traits ? dim(blend(traits.color, 0xf6ff9a, 0.25), tint) : dots[biome][hash & 1]
      draw('pixel', x, y, z < 0.4 ? 1 : 2, dot, 0.92)
      continue
    }
    const age = (a.born === undefined ? bush : tick - a.born) * (traits?.grow ?? 1)
    if (traits && age >= sprout) {
      const unit = Math.max(1, Math.round(z * 0.62))
      const bite = Math.min(bites - 1, Math.floor((a.grazed ?? 0) * bites))
      const picture = plantArt(traits, age < bush ? 1 : 2, hash % variants, bite)
      draw('flora', x, y - 7 * unit, unit, tint, 1, 0, picture)
      continue
    }
    const stage = age < sprout ? 0 : age < bush ? 1 : 2 + (hash % 3)
    const size = Math.max(1, Math.round(z * (hash % 4 === 0 ? 0.88 : 0.58)))
    draw(vegetation[biome][stage], x, y - size, size, tint)
  }
}
