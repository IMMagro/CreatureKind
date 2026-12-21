import { Terrain } from './engine/terrain.ts'
import { Simulation } from './engine/simulation.ts'
import { DAY, HZ } from './engine/config.ts'
import { ZONE_COLS, ZONE_ROWS } from './engine/climate.ts'
import { createCatalog, updateCatalog, discover } from './catalog.ts'
import { readWorld, writeWorld } from './storage.ts'
import type { Command, Speed, Snapshot, Entry, View } from './protocol.ts'
import type { Creature, Egg } from './engine/simulation.ts'
import { createPlayer, keep, refusal, rules, type Captive, type Kind } from './player.ts'
import { family, prune, record, type Lineage } from './lineage.ts'

let sim: Simulation
let speed: Speed = 1,
  debt = 0,
  last = 0,
  sent = -1,
  seed = 0,
  focus = 0
let catalog = createCatalog(),
  journal: Entry[] = []
let known = new Set<string>()
let player = createPlayer(),
  lineage: Lineage = new Map(),
  wallet = true
let view: View | undefined, revision: number | undefined
let changed = true,
  logged = true,
  blocked = false,
  saving = false,
  pending = false,
  manualPending = false
let previous = { births: 0, bites: 0, hatches: 0, eggs: 0, eggsEaten: 0, hybrids: 0, speciations: 0 }

function note(text: string) {
  journal.unshift({ tick: sim.tick, text })
  journal.length = Math.min(80, journal.length)
  logged = true
}
function census(first = false) {
  const { tick, creatures, births, bites, hatches, eggs, eggsEaten, hybrids, speciations } = sim
  const names = new Set(creatures.map((c) => c.species))
  updateCatalog(catalog, creatures, tick)
  record(lineage, creatures, tick)
  if (tick % (60 * HZ) === 0)
    prune(lineage, [...player.terrarium.map((c) => c.id), ...eggs.flatMap((e) => [e.parent, e.father])])
  changed = true
  if (first) {
    if (!journal.length)
      note(`Ho contato ${creatures.length} creature di ${names.size} specie lungo le rive.`)
  } else {
    if (tick % (HZ * DAY) === 0)
      note(`All’alba ho contato ${creatures.length} creature e ${names.size} specie vive.`)
    if (!previous.bites && bites) note('Primo morso osservato. Le prede si disperdono.')
    if (!previous.eggs && eggs.length && !hatches) note('Ho trovato le prime uova.')
    if (!previous.hatches && hatches) note('Si è schiuso il primo uovo.')
    if (!previous.births && births) note('Ho visto nascere la seconda generazione.')
    if (!previous.eggsEaten && eggsEaten)
      note('Primo uovo mangiato. Un predatore di un’altra specie ha lasciato solo frammenti di guscio.')
    if (!previous.hybrids && hybrids) note('Primo ibrido. Due specie affini hanno avuto un piccolo insieme.')
    if (!previous.speciations && speciations)
      note('Prima specie confermata. Una varietà si è stabilizzata ed è diventata una specie a sé.')
    if (Math.floor(births / 500) > Math.floor(previous.births / 500)) note(`Ho registrato ${births} nascite.`)
    for (const name of names) if (!known.has(name)) note('È comparsa la specie ' + name + '.')
    for (const name of known) if (!names.has(name)) note('Non vedo più esemplari di ' + name + '.')
  }
  known = names
  previous = { births, bites, hatches, eggs: eggs.length, eggsEaten, hybrids, speciations }
}
function send(extra: Partial<Snapshot> = {}) {
  const { tick, creatures, food, remains, eggs, signals, climate, births, deaths, bites, hatches } = sim
  const { eggsEaten, hybrids, speciations } = sim
  const frame: Snapshot = {
    tick,
    creatures,
    food,
    remains,
    eggs,
    signals,
    climate,
    births,
    deaths,
    bites,
    hatches,
    eggsEaten,
    hybrids,
    speciations,
    storms: sim.weather.storms,
    ...extra,
  }
  if (focus) frame.activity = sim.activity(focus)
  if (tick % HZ === 0 || sent < 0)
    frame.climateZones = { cols: ZONE_COLS, rows: ZONE_ROWS, zones: sim.weather.zones }
  if (changed) frame.catalog = catalog
  if (logged) frame.journal = journal
  if (wallet) frame.player = player
  changed = logged = wallet = false
  postMessage(frame)
  sent = tick
}

// Accorpa richieste consecutive senza accavallare le transazioni IndexedDB.
async function save(manual = false) {
  if (blocked) {
    postMessage({ saved: 0, manual, error: 'Archivio locale non disponibile.' })
    return
  }
  if (saving) {
    pending = true
    manualPending ||= manual
    return
  }
  saving = true
  try {
    const time = Date.now()
    const data = structuredClone({
      version: 1 as const,
      time,
      seed,
      speed,
      view,
      catalog,
      journal,
      player,
      lineage: [...lineage.values()],
      world: sim.exportState(),
    })
    await writeWorld(data, revision)
    revision = time
    postMessage({ saved: time, manual })
  } catch (e) {
    postMessage({ saved: 0, manual, error: e instanceof Error ? e.message : 'Salvataggio non riuscito.' })
  } finally {
    saving = false
    if (pending) {
      const notify = manualPending
      pending = manualPending = false
      void save(notify)
    }
  }
}
function step() {
  sim.step()
  if (sim.tick % HZ === 0) census()
}
function update() {
  const time = performance.now()
  debt += (Math.min(250, time - last) * speed * HZ) / 1000
  last = time
  while (debt >= 1) {
    step()
    debt--
  }
  if (sent !== sim.tick) send()
}
async function start(id: number, fresh: boolean) {
  seed = id
  const map = new Terrain(seed)
  let loaded
  try {
    loaded = await readWorld(seed)
  } catch {
    blocked = true
  }
  revision = loaded?.time
  if (fresh) loaded = undefined
  if (loaded && loaded.version === 1) {
    sim = Simulation.restore(map, loaded.world)
    journal = loaded.journal
    catalog = loaded.catalog
    speed = loaded.speed
    view = loaded.view
    player = loaded.player ?? createPlayer()
    lineage = new Map((loaded.lineage ?? []).map((a) => [a.id, a]))
  } else sim = new Simulation(map)
  // Un mondo appena creato, o salvato prima del clima, ha zone senza fertilità finché non
  // passa il primo secondo: in pausa si vedrebbe tutto arido. La calcoliamo subito dal terreno.
  const fertility = (sim as unknown as { zoneFertility?: (i: number) => number }).zoneFertility
  if (fertility) sim.weather.zones.forEach((zone, i) => (zone.fertility = fertility.call(sim, i)))
  census(true)
  // Il tempo offline avanza a velocità naturale, al massimo di un giorno.
  const recovered =
    loaded && speed ? Math.max(0, Math.min(DAY, Math.floor((Date.now() - loaded.time) / 1000))) : 0
  if (recovered > 2) postMessage({ loading: 'Recupero di ' + recovered + ' secondi…' })
  for (let i = 0; i < recovered * HZ; i++) step()
  if (recovered > 2) note(`Durante l’assenza sono trascorsi ${recovered} secondi simulati.`)
  send({ resume: { loaded: !!loaded, speed, view, recovered } })
  last = performance.now()
  setInterval(update, 1000 / HZ)
  void save()
}
// Il retino toglie dal mondo una creatura o un uovo e lo mette nel terrario.
// Costo, ricarica e limite del giorno si controllano qui, non nell'interfaccia.
type Net = {
  capture?: (id: number) => unknown
  captureEgg?: (id: number) => unknown
  release?: (captive: object, x: number, y: number) => unknown
}
function net(kind: Kind, id: number) {
  const answer = (reason: NonNullable<Snapshot['caught']>['reason']) =>
    send({ caught: { ok: false, kind, id, reason } })
  const target: Creature | Egg | undefined =
    kind === 'egg' ? sim.eggs.find((e) => e.id === id) : sim.creatures.find((c) => c.id === id)
  if (!target) return answer('gone')
  const population = sim.creatures.reduce((n, c) => n + Number(c.species === target.species), 0)
  const now = Date.now()
  const reason = refusal(player, kind, population, now)
  if (reason) return answer(reason)
  const engine = sim as unknown as Net
  // Copia dei dati pubblici prima che il motore tolga l'individuo dal mondo.
  const seen = structuredClone(target) as Partial<Creature> & Egg
  const taken = (kind === 'egg' ? engine.captureEgg?.(id) : engine.capture?.(id)) as
    | { creature?: Partial<Creature>; internal?: unknown }
    | undefined
  if (!taken) return answer('unsupported')
  const body = { ...seen, ...taken.creature }
  const captive: Captive = {
    kind,
    id,
    species: seen.species,
    color: seen.color,
    genome: body.genome ?? [],
    cells: kind === 'egg' ? (body.genome ?? []) : (body.cells ?? []),
    growth: kind === 'egg' ? 1 : (body.growth ?? 1),
    age: kind === 'egg' ? 0 : (body.age ?? 0),
    maxAge: body.maxAge ?? 0,
    longevity: body.longevity ?? 1,
    generation: body.generation ?? 0,
    parent: seen.parent,
    father: seen.father,
    stage: kind === 'egg' ? 'Uovo' : (body.stage ?? 'Adulta'),
    vigor: body.vigor ?? 1,
    hybrid: (body as { hybrid?: boolean }).hybrid,
    aquatic: (body as { aquatic?: number }).aquatic,
    source: taken,
    caught: sim.tick,
    x: seen.x,
    y: seen.y,
  }
  keep(player, captive, population, now)
  const node = lineage.get(id)
  if (node) node.caught = true
  note(
    kind === 'egg'
      ? 'Ho raccolto col retino un uovo di ' + captive.species + '.'
      : 'Ho catturato col retino un esemplare di ' + captive.species + '.',
  )
  census()
  wallet = true
  send({ caught: { ok: true, kind, id, captive } })
  void save()
}
function release(id: number, x: number, y: number) {
  const index = player.terrarium.findIndex((c) => c.id === id)
  const captive = player.terrarium[index]
  if (!captive) return
  const ok =
    !!captive.source &&
    !!(sim as unknown as Net).release?.({ at: captive.caught, ...(captive.source as object), kind: captive.kind }, x, y)
  if (ok) {
    player.terrarium.splice(index, 1)
    const node = lineage.get(id)
    if (node) delete node.caught
    note(
      captive.kind === 'egg'
        ? 'Ho rimesso nel mondo un uovo di ' + captive.species + '.'
        : 'Ho liberato nel mondo un esemplare di ' + captive.species + '.',
    )
    census()
    wallet = true
  }
  send({ released: { ok, id, species: captive.species, kind: captive.kind } })
  if (ok) void save()
}
self.onmessage = ({ data }: MessageEvent<Command>) => {
  if ('start' in data) {
    void start(data.start, data.fresh).catch((err) => {
      postMessage({ loading: 'Impossibile recuperare il mondo. Il salvataggio è rimasto intatto.' })
      console.error(err)
    })
  } else if (!sim) return
  else if ('save' in data) {
    view = data.save
    void save(data.manual)
  } else if ('speed' in data) {
    update()
    speed = data.speed
    void save()
  } else if ('focus' in data) {
    focus = data.focus
    if (focus) send()
  } else if ('study' in data) {
    if (!catalog.species.get(data.study)?.population) census()
    if (discover(catalog, data.study, sim.tick, data.observer)) {
      note('Ho catalogato ' + data.study + '.')
      player.credits += rules.discovery
      changed = wallet = true
    }
    send({ studied: data.study })
    void save()
  } else if ('tree' in data) send({ tree: { root: data.tree, nodes: family(lineage, data.tree, 3) } })
  else if ('net' in data) net(data.net, data.id)
  else release(data.release, data.x, data.y)
}
