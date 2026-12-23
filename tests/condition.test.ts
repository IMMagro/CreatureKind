import test from 'node:test'
import assert from 'node:assert/strict'
import { BODY_SCALE } from '../src/engine/body.ts'
import { ecology as E, HZ } from '../src/engine/config.ts'
import { Simulation, type Captured, type Creature } from '../src/engine/simulation.ts'
import { delta, H, Terrain, W } from '../src/engine/terrain.ts'
import { healthy, injure, type Condition } from '../src/engine/condition.ts'
import { Decoder, Encoder } from '../src/delta.ts'
import { pack, unpack, type Packed } from '../src/wire.ts'
import { freed, live } from '../src/habitat.ts'
import { captive, createPlayer, keep } from '../src/player.ts'

const map = new Terrain(42)
const mature = new Simulation(map).exportState()
type Saved = (typeof mature)['creatures'][number]
// Le prove con una o due creature copiano solo quelle, non tutto il mondo.
const empty = (laws: number) => ({
  ...structuredClone({ ...mature, creatures: [], animalOrder: [], food: [], foodOrder: [] }),
  creatures: [] as Saved[],
  animalOrder: [] as number[],
  primordial: laws >= 2,
  laws,
})
const pick = (wanted: (c: Saved) => unknown) => structuredClone(mature.creatures.find(wanted)!)

const SMALL = 5,
  LARGE = 10
type Setup = {
  size?: number
  laws?: number
  animal?: Partial<Creature>
  internal?: Partial<Saved['internal']>
  condition?: Partial<Condition>
}
// Una creatura sola sul prato, senza cibo attorno e troppo giovane per dividersi.
function solo({ size = LARGE, laws = 2, animal = {}, internal = {}, condition = {} }: Setup = {}) {
  const data = empty(laws)
  const one = pick((c) => c.animal.cells.length === size && c.internal.counts.gut)
  const defaults = { id: 3, x: 500, y: 500, angle: 0, energy: 100, hydration: 100, aquatic: 0.12 }
  Object.assign(one.animal, defaults, animal)
  Object.assign(one.internal, { matureAt: 1e9 }, internal, { condition: { ...healthy(), ...condition } })
  data.creatures = [one]
  data.animalOrder = [one.animal.id]
  const sim = Simulation.restore(map, data)
  return { sim, c: sim.creatures[0] }
}
// Addormentata non si muove: la spesa di energia non dipende da ciò che decide il cervello.
const asleep = { animal: { fatigue: 100 }, internal: { sleeping: true } }
const inside = (sim: Simulation, id = 3) =>
  sim.exportState().creatures.find((c) => c.animal.id === id)!.internal.condition
const cellOf = (c: Creature, type: string) => c.cells.findIndex((cell) => cell.type === type)
const wound = (cell: number, size = 20) => ({ wounds: [{ cell, size, open: 1 }] })
/** Avanza tenendo ferme le scorte indicate: così si osserva una causa sola alla volta. */
function run(sim: Simulation, seconds: number, hold: Partial<Creature> = {}, watch?: () => void) {
  const c = sim.creatures[0]
  for (let i = 0; i < seconds * HZ && sim.creatures.length; i++) {
    Object.assign(c, hold)
    sim.step()
    watch?.()
  }
}
const fed = { energy: 100, hydration: 100 }
// Sazia e addormentata: sul prato, dove non può annegare vagando nelle prove lunghe.
const resting = { ...fed, fatigue: 100 }

/** Un cacciatore a 40 unità dalla preda, nella direzione `from`; la preda è girata di `angle`. */
function hunt(from: number, angle: number, x = 500, laws = 2, prey: Partial<Creature> = {}) {
  const data = empty(laws)
  const hunter = pick((c) => c.internal.counts.meat && c.internal.counts.mouth)
  const target = pick((c) => c.animal.cells.length === SMALL && c.internal.counts.gut)
  const common = { hydration: 100, aquatic: 0.12 }
  const hx = (x + 40 * Math.cos(from) + W) % W,
    hy = 500 + 40 * Math.sin(from)
  Object.assign(hunter.animal, common, { id: 3, x: hx, y: hy, energy: 60, angle: from + Math.PI })
  Object.assign(target.animal, common, { id: 4, x, y: 500, energy: 70, angle, ...prey })
  data.creatures = [hunter, target]
  data.animalOrder = [3, 4]
  const sim = Simulation.restore(map, data)
  return { sim, hunter: sim.creatures[0], prey: sim.creatures[1] }
}
function untilBite(sim: Simulation) {
  for (let i = 0; i < 2 * HZ && !sim.bites; i++) sim.step()
  assert.equal(sim.bites, 1)
}

test('una dose piccola indebolisce ma non uccide, poi passa e la forza torna', () => {
  const { sim, c } = solo({ ...asleep, size: SMALL, condition: { gut: 6 } })
  let weakest = 1,
    worst = 100,
    peak = 0
  run(sim, 120, resting, () => {
    weakest = Math.min(weakest, c.fitness)
    worst = Math.min(worst, c.health)
    peak = Math.max(peak, c.toxicity ?? 0)
  })
  assert.ok(peak > 0.1 && peak < 0.6, `picco ${peak}`)
  assert.ok(weakest < 0.85, `forza minima ${weakest}`)
  assert.ok(worst > 85, `salute minima ${worst}`)
  run(sim, 60, resting)
  assert.equal(sim.creatures.length, 1)
  assert.equal(c.toxicity, undefined)
  assert.equal(c.fitness, 1)
  assert.equal(c.health, 100)
  assert.deepEqual(inside(sim), healthy())
})

test('il veleno agisce in ritardo: prima si assorbe, poi fa effetto', () => {
  const { sim, c } = solo({ ...asleep, condition: { gut: 30 } })
  run(sim, 1, resting)
  assert.ok(c.health > 99 && c.fitness > 0.7)
  const early = { health: c.health, toxicity: c.toxicity! }
  run(sim, 9, resting)
  assert.ok(c.toxicity! > 3 * early.toxicity)
  assert.ok(c.health < early.health - 5)
  assert.ok(c.fitness < 0.6)
})

test('la stessa dose forte uccide un corpo piccolo ma non uno grande', () => {
  const small = solo({ ...asleep, size: SMALL, condition: { gut: 30 } }),
    large = solo({ ...asleep, size: LARGE, condition: { gut: 30 } })
  for (const { sim } of [small, large]) run(sim, 180, resting)
  assert.equal(small.sim.deaths, 1)
  assert.ok(small.c.toxicity! > 1 && small.c.health === 0 && !small.c.choking)
  assert.equal(large.sim.deaths, 0)
  assert.equal(large.c.health, 100)
})

test('chi ha il gene del veleno smaltisce meglio la stessa dose', () => {
  const outcome = (toxin?: number) => {
    const { sim, c } = solo({ ...asleep, animal: { fatigue: 100, ...(toxin && { toxin }) }, condition: { gut: 30 } })
    let worst = 100,
      peak = 0
    run(sim, 60, resting, () => {
      worst = Math.min(worst, c.health)
      peak = Math.max(peak, c.toxicity ?? 0)
    })
    return { worst, peak }
  }
  const plain = outcome(),
    resistant = outcome(1)
  assert.ok(resistant.peak < plain.peak)
  assert.ok(resistant.worst > plain.worst + 5, JSON.stringify({ plain, resistant }))
})

test('chi è intossicato mangia più di rado', () => {
  const meals = (gut: number) => {
    const { sim, c } = solo({ condition: { gut } })
    let eaten = 0
    for (let i = 0; i < 120 * HZ; i++) {
      Object.assign(c, { energy: 50, hydration: 100, health: 100 })
      if (i % (2 * HZ) === 0) sim.feed(c.x, c.y)
      sim.step()
      // Nessun'altra cosa fa salire l'energia tutta in un passo.
      if (c.energy > 51) eaten++
    }
    return eaten
  }
  const well = meals(0),
    ill = meals(80)
  assert.ok(well > 0 && ill < well, `${ill} contro ${well}`)
})

test('la ferita sta sulla cellula più vicina a chi morde, anche se il corpo è girato', () => {
  const hit = new Set<number>()
  for (const x of [500, 5])
    for (const angle of [0, Math.PI / 2, Math.PI, 4]) {
      const { sim, hunter, prey } = hunt(Math.PI, angle, x)
      untilBite(sim)
      assert.equal(prey.wounds?.length, 1)
      // Posizione di ogni cellula nel mondo, a cavallo del bordo compreso.
      const far = prey.cells.map((cell) => {
        const u = cell.x * BODY_SCALE * prey.growth,
          v = cell.y * BODY_SCALE * prey.growth
        const px = prey.x + u * Math.cos(prey.angle) - v * Math.sin(prey.angle),
          py = prey.y + u * Math.sin(prey.angle) + v * Math.cos(prey.angle)
        return Math.hypot(delta(px - hunter.x, W), delta(py - hunter.y, H))
      })
      const { cell } = prey.wounds![0]
      // Nel passo del morso i corpi si sono mossi di pochissimo.
      assert.ok(far[cell] < Math.min(...far) + 1.5, `angolo ${angle}: cellula ${cell}, ${far}`)
      if (x === 500) hit.add(cell)
    }
  assert.ok(hit.size >= 3, `cellule colpite: ${[...hit]}`)
})

test('un morso fa danno subito e il resto lo fa il sangue', () => {
  const { sim, prey, hunter } = hunt(Math.PI, 0)
  untilBite(sim)
  const shock = 100 - prey.health
  const { size } = inside(sim, 4).wounds[0]
  assert.ok(shock > 0 && shock < size)
  sim.capture(hunter.id)
  const after = prey.health
  for (let i = 0; i < 5 * HZ; i++) sim.step()
  assert.ok(prey.health < after)
})

test('chi morde da debole ferisce meno', () => {
  const strong = hunt(Math.PI, 0),
    weak = hunt(Math.PI, 0)
  for (const { sim, hunter } of [strong, weak]) {
    // Digiuna da tempo: la nausea allunga solo la digestione dell'ultimo pasto.
    sim.tick = 100 * HZ
    if (hunter === weak.hunter) inside(sim).blood = 60
    untilBite(sim)
  }
  assert.ok(weak.prey.health > strong.prey.health + 1)
})

test('il sangue coagula, più piano in chi è disidratato', () => {
  const clot = (hydration: number) => {
    const { sim, c } = solo({ ...asleep, condition: wound(0, 20) })
    let seconds = 0
    while (c.wounds?.[0].open !== 0 && seconds < 200) {
      run(sim, 1, { ...resting, hydration })
      seconds++
      if (!c.wounds) break
    }
    return seconds
  }
  const wet = clot(100),
    dry = clot(8)
  assert.ok(wet < 60, String(wet))
  assert.ok(dry > wet * 1.2, `${dry} contro ${wet}`)
})

test('sanguinare toglie salute e acqua, e finito il sangue la ferita si chiude', () => {
  const hurt = solo({ ...asleep, condition: wound(0, 30) }),
    whole = solo(asleep)
  for (const { sim } of [hurt, whole]) run(sim, 10)
  assert.ok(hurt.c.health < 100)
  assert.ok(hurt.c.hydration < whole.c.hydration - 0.5)
  run(hurt.sim, 170, resting)
  assert.equal(hurt.c.health, 100)
  assert.equal(hurt.c.wounds, undefined)
})

test('un motore ferito toglie forza e velocità, un’altra cellula no', () => {
  const { c } = solo()
  const motor = solo({ condition: wound(cellOf(c, 'motor')) }),
    gut = solo({ condition: wound(cellOf(c, 'gut')) })
  const path = ({ sim, c }: typeof motor) => {
    let length = 0
    let { x, y } = c
    run(sim, 5, { ...fed, health: 100 }, () => {
      length += Math.hypot(delta(c.x - x, W), delta(c.y - y, H))
      ;({ x, y } = c)
    })
    return length
  }
  const limping = path(motor),
    sound = path(gut)
  assert.equal(gut.c.fitness, 1)
  assert.ok(motor.c.fitness < 0.6, String(motor.c.fitness))
  assert.ok(sound > 5 && limping < sound * 0.9, `${limping} contro ${sound}`)
})

test('guarire richiede energia e acqua', () => {
  const gained = (hold: Partial<Creature>) => {
    const { sim, c } = solo({ ...asleep, animal: { fatigue: 100, health: 50 } })
    run(sim, 10, hold)
    return c.health - 50
  }
  const well = gained(fed),
    starved = gained({ energy: 2, hydration: 100 }),
    parched = gained({ energy: 100, hydration: 2 })
  assert.ok(well > 3)
  assert.ok(starved > 0 && starved < well / 4, String(starved))
  assert.ok(parched > 0 && parched < well / 4, String(parched))
})

test('l’energia della guarigione e dello smaltimento esce dal corpo e finisce nel registro', () => {
  const spend = (setup: Setup) => {
    const { sim, c } = solo({ ...asleep, ...setup, animal: { fatigue: 100, ...setup.animal } })
    const start = c.health
    run(sim, 10)
    return { lost: 100 - c.energy, burned: sim.ledger.metabolized, healed: c.health - start }
  }
  const rest = spend({}),
    mending = spend({ animal: { health: 50 } }),
    ill = spend({ condition: { gut: 20 }, animal: { health: 100 } })
  for (const { lost, burned } of [rest, mending, ill]) assert.ok(Math.abs(lost - burned) < 1e-9)
  // Ricostruire salute costa il tessuto corrispondente, con il lavoro per costruirlo.
  const tissue = (mending.healed / 100) * E.cellEnergy * LARGE
  assert.ok(mending.healed > 3)
  assert.ok(mending.burned - rest.burned >= tissue)
  assert.ok(Math.abs(mending.burned - rest.burned - tissue * E.healOverhead) < 1e-6)
  assert.ok(ill.burned > rest.burned)
})

/** Un mondo popolato in cui una creatura su due è ferita e una su tre avvelenata. */
function hospital(laws: 2 | 3) {
  const data = structuredClone(mature)
  data.primordial = true
  data.laws = laws
  data.creatures.forEach(({ animal, internal }, i) => {
    internal.condition = {
      gut: i % 3 ? 0 : 15,
      blood: i % 3 ? 0 : 5,
      wounds: i % 2 ? [] : [{ cell: i % animal.cells.length, size: 15, open: 1 }],
    }
    if (i % 2 === 0) animal.health = 60
    if (i % 5 === 0) Object.assign(animal, { toxin: 0.7, venom: true })
  })
  return Simulation.restore(map, data)
}

for (const laws of [2, 3] as const)
  test(`con malati e feriti il bilancio dell’energia chiude (leggi ${laws})`, () => {
    const sim = hospital(laws)
    const balance = () => sim.totalEnergy() - sim.sources() + sim.sinks()
    const start = balance()
    for (let second = 1; second <= 20; second++) {
      for (let i = 0; i < HZ; i++) sim.step()
      const residual = Math.abs(balance() - start) / sim.totalEnergy()
      assert.ok(residual < 1e-6, `secondo ${second}: scarto relativo ${residual}`)
    }
    assert.ok(sim.creatures.some((c) => c.toxicity) && sim.creatures.some((c) => c.wounds))
    assert.ok(sim.bites > 0 && sim.deaths > 0)
  })

test('fame e sete tolgono forza a poco a poco, senza scalini', () => {
  const strength = (hold: Partial<Creature>) => {
    const { sim, c } = solo()
    run(sim, 1 / HZ, hold)
    return c.fitness
  }
  for (const need of ['energy', 'hydration'] as const) {
    const curve = Array.from({ length: 50 }, (_, i) => strength({ ...fed, [need]: 50 - i }))
    assert.equal(curve[0], 1)
    assert.ok(curve.at(-1)! < 0.6 && curve.at(-1)! > 0.4)
    for (let i = 1; i < curve.length; i++) {
      assert.ok(curve[i] <= curve[i - 1])
      assert.ok(curve[i - 1] - curve[i] < 0.06, `${need} ${50 - i}: salto ${curve[i - 1] - curve[i]}`)
    }
  }
})

test('salvare e riaprire a metà malattia continua identico', () => {
  const sim = hospital(3)
  for (let i = 0; i < 5 * HZ; i++) sim.step()
  assert.ok(sim.creatures.some((c) => c.toxicity && c.wounds))
  const copy = Simulation.restore(map, structuredClone(sim.exportState()))
  assert.deepEqual(copy.exportState(), sim.exportState())
  for (let i = 0; i < 10 * HZ; i++) {
    sim.step()
    copy.step()
  }
  assert.deepEqual(copy.exportState(), sim.exportState())
})

test('un salvataggio senza stati di salute si riapre con tutti sani', () => {
  const current = structuredClone(mature)
  current.primordial = true
  current.laws = 2
  const old = structuredClone(current)
  for (const { animal, internal } of [...old.creatures, ...old.young]) {
    delete (animal as Partial<Creature>).fitness
    delete (internal as Partial<typeof internal>).condition
  }
  const sim = Simulation.restore(map, old),
    twin = Simulation.restore(map, current)
  assert.ok(sim.creatures.every((c) => c.fitness === 1 && !c.wounds && !c.toxicity))
  for (let i = 0; i < 10 * HZ; i++) {
    sim.step()
    twin.step()
  }
  assert.ok(sim.bites > 0)
  assert.deepEqual(sim.exportState(), twin.exportState())
})

test('nei mondi con le leggi 1 il danno è immediato, la forza piena e guarire è gratis', () => {
  const { sim, prey } = hunt(Math.PI, 0, 500, 1)
  const graded = hunt(Math.PI, 0)
  untilBite(sim)
  untilBite(graded.sim)
  assert.ok(!prey.wounds)
  assert.ok(prey.health < graded.prey.health)
  const { sim: calm, c } = solo({ ...asleep, laws: 1, animal: { fatigue: 100, health: 50 } })
  const { sim: rest, c: whole } = solo({ ...asleep, laws: 1 })
  run(calm, 10)
  run(rest, 10)
  // Il passo di guarigione è fisso e non costa nulla.
  assert.ok(Math.abs(c.health - 50 - 10 * E.healRate) < 1e-9)
  assert.equal(c.energy, whole.energy)
  // Nemmeno quasi senza scorte cambia qualcosa, e un mondo intero non mostra malattie.
  const world = new Simulation(map)
  for (const one of world.creatures) Object.assign(one, { energy: 12, hydration: 15, health: 50 })
  for (let i = 0; i < 5 * HZ; i++) world.step()
  assert.equal(world.laws, 1)
  assert.ok(world.creatures.length > 0)
  assert.ok(world.creatures.every((a) => a.fitness === 1 && !a.wounds && !a.toxicity))
})

test('ferite e veleno arrivano al browser e spariscono quando passano', () => {
  const { sim, c } = solo({ ...asleep, size: SMALL, condition: { gut: 5, ...wound(2, 12) } })
  const encoder = new Encoder(),
    decoder = new Decoder()
  const send = () => {
    // Il viaggio vero passa per JSON.
    decoder.apply(JSON.parse(JSON.stringify(encoder.encode({ creatures: sim.creatures.map(pack) }))))
    return unpack(decoder.list<Packed>('creatures')[0])
  }
  assert.ok(!('wounds' in send()))
  run(sim, 5, resting)
  const ill = send()
  assert.deepEqual(ill.wounds, c.wounds)
  assert.equal(ill.wounds![0].cell, 2)
  assert.equal(ill.toxicity, c.toxicity)
  assert.ok(ill.toxicity! > 0 && ill.fitness < 1)
  assert.ok(!('condition' in ill))
  let frames = 0,
    sent = 0
  while ((c.wounds || c.toxicity || c.fitness < 1) && frames < 200 * HZ) {
    run(sim, 1 / HZ, resting)
    frames++
    const { creatures } = encoder.encode({ creatures: sim.creatures.map(pack) })
    if (creatures?.set.some(([, fields]) => 'wounds' in fields)) sent++
    if (creatures) decoder.apply({ creatures })
  }
  const well = unpack(decoder.list<Packed>('creatures')[0])
  assert.ok(!('wounds' in well) && !('toxicity' in well))
  assert.equal(well.fitness, 1)
  // Una ferita che guarisce si ritrasmette solo quando cambia in modo visibile.
  assert.ok(sent > 1 && sent < 40, `${sent} invii in ${frames} fotogrammi`)
})

const HOUR = 3_600_000
const NOON = new Date(2026, 11, 20, 12).getTime()
/** Una creatura malata e ferita presa col retino e messa in serra. */
function rescued() {
  const { sim, c } = solo({ animal: { health: 60 }, condition: { gut: 10, ...wound(1, 20) } })
  run(sim, 2, fed)
  assert.ok(c.toxicity && c.wounds)
  const p = createPlayer()
  const seen = structuredClone(c)
  keep(p, captive('creature', seen, sim.capture(c.id)!, sim.tick), false, NOON)
  const guest = p.terrarium[0]
  return { sim, p, guest, source: guest.source as Captured & { internal: { condition: Condition } } }
}

test('in serra, curata, guarisce e torna sana nel mondo', () => {
  const { sim, p, guest, source } = rescued()
  assert.equal(live(p, NOON + HOUR), undefined)
  // Dopo un'ora non è ancora guarita.
  assert.ok(source.creature.health > 0 && source.creature.wounds)
  p.habitat!.water = p.habitat!.food = 1
  assert.equal(live(p, NOON + 40 * HOUR), undefined)
  const { creature, internal } = source
  assert.equal(creature.health, 100)
  assert.ok(!('wounds' in creature) && !('toxicity' in creature))
  assert.equal(creature.fitness, 1)
  assert.deepEqual(internal.condition, healthy())
  assert.ok(sim.release(freed(guest) as Captured, 500, 500))
  const back = sim.creatures[0]
  run(sim, 5, fed)
  assert.equal(back.health, 100)
  assert.equal(back.fitness, 1)
  assert.ok(!back.wounds && !back.toxicity)
})

test('liberata prima di guarire porta con sé ferite e veleno', () => {
  const { sim, p, guest, source } = rescued()
  live(p, NOON + HOUR)
  const { blood, wounds } = source.internal.condition
  assert.ok(blood > 0 && wounds.length === 1)
  assert.ok(sim.release(freed(guest) as Captured, 500, 500))
  assert.deepEqual(inside(sim).wounds, wounds)
  run(sim, 1)
  assert.ok(sim.creatures[0].wounds && sim.creatures[0].toxicity)
})

test('in serra senza acqua né cibo le ferite non guariscono', () => {
  const { p, source } = rescued()
  Object.assign(p.habitat!, { water: 0, food: 0 })
  Object.assign(source.creature, { energy: 0, hydration: 0 })
  assert.equal(live(p, NOON + 5 * HOUR), undefined)
  assert.ok(source.creature.health < 60)
  assert.ok(source.creature.wounds && source.internal.condition.wounds.length)
})

test('un ospite catturato prima degli stati graduali torna nel mondo senza errori', () => {
  const { sim, c } = solo()
  const old = sim.capture(c.id)! as unknown as {
    creature: Record<string, unknown>
    internal: Record<string, unknown>
  }
  delete old.creature.fitness
  delete old.internal.condition
  old.creature.sick = true
  old.internal.poison = 6
  assert.ok(sim.release(old as unknown as Parameters<Simulation['release']>[0], 500, 500))
  run(sim, 5)
  assert.ok(sim.creatures[0].toxicity! > 0)
  assert.ok(!('sick' in sim.creatures[0]))
})

test('un graffio su una ferita già chiusa non la riapre tutta', () => {
  const k = { ...healthy(), wounds: [{ cell: 1, size: 24, open: 0 }] }
  injure(k, 1, 1)
  assert.equal(k.wounds[0].size, 25)
  assert.ok(k.wounds[0].open <= 0.05)
})
