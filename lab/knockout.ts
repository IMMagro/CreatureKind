// Laboratorio anatomia: ripetibilità e prova del contatto tolto sui corpi evoluti in acqua mossa.
// Uso: node --experimental-strip-types lab/knockout.ts
import { run } from './evolve.ts'
import { deliver, K } from './permute.ts'
import { contacts, edgeName } from './transport.ts'
import { rng } from '../src/engine/terrain.ts'

const a = run(3, 'mosso', 'locale', 4000),
  b = run(3, 'mosso', 'locale', 4000)
console.log('stesso seme, stesso risultato:', JSON.stringify(a.census) === JSON.stringify(b.census))

const mean = (x: number[]) => x.reduce((s, v) => s + v, 0) / x.length
for (const line of ['locale', 'globale'] as const) {
  const busiest: number[] = [],
    randomCut: number[] = []
  for (let seed = 1; seed <= 10; seed++) {
    const random = rng(seed ^ 0xc07)
    for (const cells of run(seed, 'mosso', line, 20000).bodies.slice(0, 30)) {
      const base = deliver(cells, 1)
      const edges = contacts(cells, K)
      if (!edges.length || !cells.some((c) => c.type === 'motor')) continue
      const without = (i: number) => deliver(cells, 1, contacts(cells, K, new Set([edgeName(edges[i].a, edges[i].b)]))).eaten
      busiest.push(base.eaten - without(base.used.indexOf(Math.max(...base.used))))
      randomCut.push(base.eaten - without(Math.floor(random() * edges.length)))
    }
  }
  console.log(line, 'perdita togliendo il contatto più usato', mean(busiest).toFixed(2), 'un contatto a caso', mean(randomCut).toFixed(2), 'corpi', busiest.length)
}
