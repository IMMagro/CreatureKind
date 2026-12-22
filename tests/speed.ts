// Velocità del motore: npm run speed -- [cartella] [seme] [mature|primordial] [tick]
// Stampa i millisecondi per tick e un'impronta dello stato finale. Con la cartella di un'altra copia del
// progetto si confrontano due versioni: un'ottimizzazione deve lasciare l'impronta uguale.
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const [root = '.', seed = '42', kind = 'mature', ticks = '3000'] = process.argv.slice(2)
const load = (file: string) => import(pathToFileURL(resolve(root, file)).href)
const { Terrain } = (await load('src/engine/terrain.ts')) as typeof import('../src/engine/terrain.ts')
const { Simulation } = (await load(
  'src/engine/simulation.ts',
)) as typeof import('../src/engine/simulation.ts')

const sim = new Simulation(new Terrain(Number(seed)), kind as 'mature' | 'primordial')
const count = Number(ticks)
const start = performance.now()
for (let i = 0; i < count; i++) sim.step()
const each = (performance.now() - start) / count

// Campi in ordine alfabetico: conta il contenuto, non l'ordine in cui è stato scritto.
const sorted = (_: string, v: unknown) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  if (ArrayBuffer.isView(v)) return Array.from(v as Float32Array)
  if (v instanceof Map) return [...v]
  return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
}
const print = createHash('sha1').update(JSON.stringify(sim.exportState(), sorted)).digest('hex').slice(0, 12)
console.log(`${each.toFixed(2)} ms/tick · ${sim.creatures.length} creature · impronta ${print}`)
