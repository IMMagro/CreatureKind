// Laboratorio anatomia: esegue il passo 3 su 10 semi appaiati e scrive lab/risultati.json.
// Uso: node --experimental-strip-types lab/report.ts
import { writeFileSync } from 'node:fs'
import { run, neutral, bench, closeness, P, type Habitat, type Line } from './evolve.ts'
import { rng } from '../src/engine/terrain.ts'

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
const TICKS = 20000
const round = (v: number) => Math.round(v * 100) / 100
const mean = (a: number[]) => {
  const v = a.filter((x) => !Number.isNaN(x))
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN
}

function final(bodies: ReturnType<typeof run>['bodies'], seed: number) {
  const observer = rng(seed ^ 0xc105e)
  const v = bodies.filter((c) => c.some((x) => x.type === 'gut' || x.type === 'meat') && c.some((x) => x.type === 'motor'))
  return {
    benchPercentile: bench(bodies, seed),
    closeness: v.length ? mean(v.map((c) => closeness(c, observer))) : NaN,
    size: mean(bodies.map((c) => c.length)),
    motors: mean(bodies.map((c) => c.filter((x) => x.type === 'motor').length)),
    digestive: mean(bodies.map((c) => c.filter((x) => x.type === 'gut' || x.type === 'meat').length)),
  }
}

type Row = { seed: number; habitat: Habitat; line: string; k: number; population: number; births: number; balance: number } & ReturnType<typeof final>
const rows: Row[] = []
const base = P.k
for (const k of [base, 0.35]) {
  P.k = k
  for (const habitat of ['mosso', 'calmo'] as Habitat[]) {
    // Con trasporto veloce basta l'ambiente mosso: serve solo a vedere se il segnale sparisce.
    if (k !== base && habitat === 'calmo') continue
    for (const seed of SEEDS) {
      for (const line of ['locale', 'globale'] as Line[]) {
        const r = run(seed, habitat, line, TICKS)
        const population = mean(r.census.slice(-10).map((c) => c.population))
        rows.push({ seed, habitat, line, k, population, births: r.births, balance: r.balance, ...final(r.bodies, seed) })
        if (line === 'locale' && k === base) {
          // Controllo senza selezione: stesse nascite e stessa popolazione media della linea locale.
          const n = neutral(seed, r.births, population, [])
          const bodies = n.bodies
          rows.push({ seed, habitat, line: 'senza selezione', k, population, births: r.births, balance: 0, ...final(bodies, seed) })
        }
      }
    }
  }
}
P.k = base
writeFileSync(new URL('./risultati.json', import.meta.url), JSON.stringify({ parametri: P, tick: TICKS, semi: SEEDS, righe: rows }, null, 1))

const groups = new Map<string, Row[]>()
for (const r of rows) {
  const key = `${r.habitat} · ${r.line} · k ${r.k}`
  groups.set(key, [...(groups.get(key) ?? []), r])
}
console.log('| gruppo | popolazione | cellule | motori | digestive | vicinanza | percentile consegna | errore bilancio max |')
console.log('|---|---|---|---|---|---|---|---|')
for (const [key, g] of groups) {
  const f = (k: keyof Row) => round(mean(g.map((r) => r[k] as number)))
  console.log(
    `| ${key} | ${f('population')} | ${f('size')} | ${f('motors')} | ${f('digestive')} | ${f('closeness')} | ${f('benchPercentile')} | ${Math.max(...g.map((r) => Math.abs(r.balance))).toExponential(1)} |`,
  )
}
// Confronti appaiati sul percentile di consegna, seme per seme.
const pick = (h: string, l: string, k: number, s: number) => rows.find((r) => r.habitat === h && r.line === l && r.k === k && r.seed === s)!
for (const [a, b, k] of [
  ['locale', 'globale', base],
  ['locale', 'senza selezione', base],
  ['locale', 'globale', 0.35],
] as const) {
  const d = SEEDS.map((s) => pick('mosso', a, k, s).benchPercentile - pick('mosso', b, k, s).benchPercentile)
  console.log(`mosso, k ${k}: ${a} meglio di ${b} in ${d.filter((x) => x > 0).length}/10 semi, differenza media ${round(mean(d))} punti, per seme: ${d.map(round).join(', ')}`)
}
