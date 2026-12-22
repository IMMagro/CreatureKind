// Uso: node --experimental-strip-types out/misura.ts <seme> <primordial|mature> <minuti> [nohook]
import { writeFileSync } from 'node:fs'
import { Simulation } from '../src/engine/simulation.ts'
import { Terrain, rng, delta, W, H } from '../src/engine/terrain.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { mutate, growthOrder, mechanics, radius } from '../src/engine/body.ts'
const [seedA, start, minA, nohook] = process.argv.slice(2)
const seed = +seedA, minutes = +minA, K = 20
const P: any = Simulation.prototype
const T = new Map<number, any>() // vita di ogni creatura
const lives: any[] = [], bites: any[] = [], trans: any[] = [], snaps: any[] = []
const R = rng(seed ^ 0x5bd1e995)
const st = (c: any) => c[Object.getOwnPropertySymbols(c)[0]]
const m2 = (g: any) => mechanics(g).mass
const prim = start === 'primordial'
let made = 0, eggsEatenBy: Record<string, number> = {}
function shadowChild(g: any[], rate: number) {
  if (R() >= rate) return g
  const cells = [...g]
  if (prim && cells.length < E.simpleUntil) mutate(cells, R, R(), E.simpleAddUntil, E.simpleRemoveUntil, E.primordialDiet)
  else if (prim) mutate(cells, R, R(), E.addUntil, E.removeUntil, E.primordialDiet)
  else mutate(cells, R)
  return growthOrder(cells)
}
if (!nohook) {
  const spawn = P.spawn
  P.spawn = function (pos: any, en: number, parent?: any, mate?: any, f?: any) {
    const id = this.nextId
    spawn.call(this, pos, en, parent, mate, f)
    const c = mate ? this.young.get(id) : this.creatures.at(-1)
    const p = parent && T.get(parent.id), q = mate && T.get(mate.id)
    const g = c.genome, cnt = (k: string) => g.filter((x: any) => x.type === k).length
    T.set(id, {
      id, born: -1, n: g.length, mass: m2(g), gen: c.generation, mode: mate ? 'uovo' : parent ? 'div' : 'fond',
      k: ['motor', 'gut', 'meat', 'mouth', 'armor', 'reserve', 'eye', 'brain', 'repro', 'signal'].map(cnt),
      sp: !!c.spines, mu: c.mutability ?? E.bodyMutation, L: c.longevity, aq: c.aquatic,
      t: 0, dist: 0, burn: 0, rest: 0, cold: 0, en: 0, kids: 0, ate: 0, osm: 0, nb: 0, bitten: 0,
      d: [0, 0, 0, 0], // danni recenti (decadono): morso, spine, veleno, annegamento
      sh: p ? p.sh.map((s: any) => shadowChild(s, c.mutability ?? E.bodyMutation)) : Array(K).fill(g),
    })
    if (!mate) T.get(id).born = this.tick
    if (p) {
      p.kids++
      if (q) q.kids += 0 // ogni genitore riceve il proprio uovo come madre
      trans.push([this.tick, p.n, g.length, +c.mutability || 0, mate ? 1 : 0])
    }
  }
  const adv = P.advance
  P.advance = function (c: any) {
    const l = T.get(c.id), s = st(c)
    if (l.born < 0) l.born = this.tick
    const m0 = this.ledger.metabolized, h0 = c.health, biome = s.biome
    const e0 = c.energy
    const temp = this.weather.at(c.x, c.y).temperature
    const alive = adv.call(this, c)
    const b = this.ledger.metabolized - m0
    l.t++; l.burn += b; l.rest += (s.cost + s.upkeep) / HZ
    if (temp < E.coldBelow) l.cold += (E.coldCost * (E.coldBelow - temp)) / (1 + 0.5 * (s.counts.reserve ?? 0) + 0.05 * c.cells.length) / HZ
    l.dist += Math.hypot(s.vx, s.vy) / HZ; l.en += e0
    const k = 1 - 1 / (60 * HZ)
    for (let i = 0; i < 4; i++) l.d[i] *= k
    if (s.biome === 0) l.d[3] += (E.drownDamage * (this.laws >= 2 ? (1 - c.aquatic) ** E.breathPower : Math.max(0, 0.4 - c.aquatic) / 0.4)) / HZ
    if (!alive) {
      const cause = c.health <= 0 ? Math.max(...l.d) ? ['morso', 'spine', 'veleno', 'annegata'][l.d.indexOf(Math.max(...l.d))] : 'ignota'
        : c.energy <= 0 ? 'fame' : c.hydration <= 0 ? 'sete' : 'vecchiaia'
      lives.push({ ...l, sh: undefined, d: undefined, cause, age: c.age, max: s.life, death: this.tick, cn: c.cells.length })
      T.delete(c.id)
    }
    return alive
  }
  const ail = P.ail
  P.ail = function (c: any) {
    const k = st(c).condition, h = c.health, po = !!(k.gut || k.blood), w = k.wounds.length > 0
    const out = ail.call(this, c), l = T.get(c.id), lost = h - c.health
    if (po && w) { l.d[2] += lost / 2; l.d[l.d[1] > l.d[0] ? 1 : 0] += lost / 2 } else if (po) l.d[2] += lost
    else if (w) l.d[l.d[1] > l.d[0] ? 1 : 0] += lost
    return out
  }
  const bite = P.bite
  P.bite = function (c: any) {
    const near: any[] = []
    for (const o of this.creatures) if (o.species !== c.species && o.health > 0 && Math.hypot(delta(c.x - o.x, W), delta(c.y - o.y, H)) <= 260) near.push([o, o.health, o.energy])
    const h = c.health, b = this.bites
    const nut = c.energy
    bite.call(this, c)
    if (this.bites === b) return
    const hit = near.find(([o, hp, en]) => o.health < hp || o.energy < en)
    if (!hit) return
    const [o, hp, en] = hit
    const a = T.get(c.id), v = T.get(o.id)
    v.d[0] += hp - o.health; v.bitten++; a.d[1] += h - c.health; a.nb++
    bites.push([this.tick, c.cells.length, o.cells.length, +m2(c.genome.slice(0, c.cells.length)).toFixed(2), +m2(o.genome.slice(0, o.cells.length)).toFixed(2), c.genome.length, o.genome.length,
      +(near.reduce((s, [x]) => s + x.cells.length, 0) / near.length).toFixed(2), near.length, +(hp - o.health).toFixed(1), +(en - o.energy).toFixed(1), +c.power.toFixed(1), +o.power.toFixed(1), o.health <= 0 ? 1 : 0, +((hp - o.health) ? hp : 0).toFixed(0)])
  }
  const absorb = P.absorb
  P.absorb = function (c: any, meal: number, eff: number, plant = false) { absorb.call(this, c, meal, eff, plant); T.get(c.id).ate += meal * eff }
  const os = P.osmosis
  P.osmosis = function (c: any) { const e = c.energy + c.reserve; os.call(this, c); T.get(c.id).osm += c.energy + c.reserve - e }
}
const sim: any = new Simulation(new Terrain(seed), start as any)
const t0 = Date.now()
const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.floor(p * a.length))]
function snap() {
  const cs = sim.creatures
  const n = cs.map((c: any) => c.genome.length).sort((a: number, b: number) => a - b)
  const ex = cs.map((c: any) => c.cells.length)
  const r = cs.flatMap((c: any) => c.genome.filter((x: any) => x.type !== 'core').map(radius)).sort((a: number, b: number) => a - b)
  const m = cs.map((c: any) => m2(c.genome)).sort((a: number, b: number) => a - b)
  const av = (a: number[]) => a.reduce((s, x) => s + x, 0) / a.length
  const h = Array(65).fill(0); for (const x of n) h[x]++
  const s: any = { min: sim.tick / HZ / 60, N: cs.length, gen: av(cs.map((c: any) => c.generation)), n: [av(n), q(n, 0.1), q(n, 0.5), q(n, 0.9), n.at(-1)], sg: new Set(cs.map((c: any) => c.species)).size, org: ['gut','meat','mouth','eye','brain','motor','armor','reserve','repro'].map((k) => cs.filter((c: any) => c.genome.some((x: any) => x.type === k)).length / cs.length), cap: h[16] / n.length, h, espresse: av(ex), r: [av(r), r[0], q(r, 0.1), q(r, 0.5), q(r, 0.9), r.at(-1)], m: [av(m), q(m, 0.1), q(m, 0.5), q(m, 0.9), m.at(-1)], mu: av(cs.map((c: any) => c.mutability ?? E.bodyMutation)), nut: sim.nutrients.total(), alghe: sim.food.length, bites: sim.bites }
  if (!nohook) {
    s.lin = {}
    s.sh = Array.from({ length: K }, (_, k) => {
      const g = cs.map((c: any) => T.get(c.id).sh[k])
      return [av(g.map((x: any) => x.length)), g.filter((x: any) => x.length === 16).length / g.length, av(g.flatMap((x: any) => x.filter((y: any) => y.type !== 'core').map(radius))), av(g.map(m2))]
    })
  }
  snaps.push(s)
  console.error(seed, start, s.min, 'reale s', ((Date.now() - t0) / 1000).toFixed(0), 'N', s.N, 'gen', s.gen.toFixed(1), 'n', s.n[0].toFixed(2), s.sh ? 'ombra ' + av(s.sh.map((x: any) => x[0])).toFixed(2) : '')
}
snap()
for (let t = 1; t <= minutes * 60 * HZ && sim.creatures.length; t++) { sim.step(); if (t % (5 * 60 * HZ) === 0) snap() }
const body = sim.creatures.map((c: any) => ({ g: c.genome.map((x: any) => [x.type, +x.x.toFixed(3), +x.y.toFixed(3), +radius(x).toFixed(3)]), aq: +c.aquatic.toFixed(3), L: +c.longevity.toFixed(3), en: c.energy, sp: !!c.spines, tox: c.toxin ?? 0 }))
const sig = [sim.tick, sim.births, sim.deaths, sim.bites, sim.totalEnergy()]
console.log(JSON.stringify(sig), 'morsi registrati', bites.length)
writeFileSync(`out/${start}-${seed}${nohook ? '-nohook' : ''}.json`, JSON.stringify({ seed, start, minutes, sig, snaps, bites, trans, body, eggsEaten: sim.eggsEaten, hatches: sim.hatches, births: sim.births, vivi: [...T.values()].map((l) => ({ ...l, sh: undefined })), lives }, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(4) : v))
