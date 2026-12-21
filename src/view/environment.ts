import { paint } from './icons.ts'

export { drawEnvironment, zoneAt, type Plant, type Environment, type Zone } from './weather.ts'

const tones = {
  k: '#14283a',
  d: '#195548',
  e: '#12836b',
  g: '#4bc56b',
  l: '#bffc77',
  w: '#f5ffff',
  c: '#b3f4ff',
  i: '#7bd6fc',
  b: '#4c91ba',
  h: '#ffef99',
  y: '#fdb64e',
  o: '#c77647',
  s: '#6b483b',
  a: '#af7452',
  t: '#db9a62',
}

const patterns = {
  plant_seed: `
   kk
 kkhyk
khyook
 koosk
  kkk`,
  plant_sprout: `
      kkk
     klggk
 kkk klgek
klggkgek
 kggegk
  kkegk
    kgk
   ksosk
  kkkkkkk`,
  plant_bush: `
       kkk
    kkklglk
   klggggekkk
  klgggehgllgk
 kegggehyoggek
klghyggogegggk
kglyogegglghek
kegggllgeghyok
 kegdgggegoek
  kkeddgeddk
    kksosk
   kksooskk
  kkkkkkkkkk`,

}

export const environmentArt: Record<string, HTMLCanvasElement> = Object.fromEntries(
  Object.entries(patterns).map(([name, pattern]) => [name, paint(pattern, tones)]),
)
