import { Terrain } from './engine/terrain.ts'
import { Simulation } from './engine/simulation.ts'
import { DAY, HZ } from './engine/config.ts'
import { ZONE_COLS, ZONE_ROWS } from './engine/climate.ts'
import { discover, housed, rescue } from './catalog.ts'
import { Chronicle } from './chronicle.ts'
import { Packer } from './bodies.ts'
import { readWorld, writeWorld } from './storage.ts'
import type { Command, Speed, Snapshot, View } from './protocol.ts'
import type { Creature, Egg } from './engine/simulation.ts'
import { captive as describe, createPlayer, keep, refusal, rules, type Captive, type Kind } from './player.ts'
import { family } from './lineage.ts'
import { freed, live, refill, refusal as denied, visit, type Supply } from './habitat.ts'
import { plant } from './wire.ts'

let sim: Simulation
let speed: Speed = 1,
  debt = 0,
  last = 0,
  sent = -1,
  // Versione della tabella della flora già inviata.
  floraSent = -1,
  seed = 0,
  focus = 0
let chronicle: Chronicle
const bodies = new Packer()
let player = createPlayer(),
  wallet = true
let view: View | undefined, revision: number | undefined
let blocked = false,
  saving = false,
  pending = false,
  manualPending = false

function send(extra: Partial<Snapshot> = {}) {
  const {
    tick,
    creatures,
    food,
    remains,
    droppings,
    eggs,
    signals,
    climate,
    births,
    deaths,
    bites,
    hatches,
  } = sim
  const { eggsEaten, hybrids, speciations } = sim
  const frame: Snapshot = {
    tick,
    creatures,
    food: food.map(plant),
    remains,
    droppings,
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
  if (sent < 0 || floraSent !== sim.floraRevision) {
    frame.flora = sim.floraRows
    floraSent = sim.floraRevision
  }
  if (tick % HZ === 0 || sent < 0)
    frame.climateZones = { cols: ZONE_COLS, rows: ZONE_ROWS, zones: sim.weather.zones }
  if (chronicle.changed) {
    const kept = new Map<string, number>()
    for (const c of player.terrarium) kept.set(c.species, (kept.get(c.species) ?? 0) + 1)
    housed(chronicle.catalog, kept)
    frame.catalog = chronicle.catalog
  }
  if (chronicle.logged) frame.journal = chronicle.journal
  if (wallet) frame.player = player
  chronicle.changed = chronicle.logged = wallet = false
  const parcel = bodies.pack(frame)
  postMessage(parcel, { transfer: [parcel.pose.buffer, parcel.links.buffer] })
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
      catalog: chronicle.catalog,
      journal: chronicle.journal,
      player,
      lineage: [...chronicle.lineage.values()],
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
  if (sim.tick % HZ === 0) chronicle.census()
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
  floraSent = -1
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
    speed = loaded.speed
    view = loaded.view
    player = loaded.player ?? createPlayer()
  } else sim = new Simulation(map, 'primordial')
  chronicle = new Chronicle(sim, {
    catalog: loaded?.catalog,
    journal: loaded?.journal,
    lineage: new Map((loaded?.lineage ?? []).map((a) => [a.id, a])),
  })
  // Un uovo in serra non è nel registro: i suoi genitori si proteggono a parte.
  chronicle.keep = () => player.terrarium.flatMap((c) => [c.id, c.parent, c.father])
  // Un mondo appena creato, o salvato prima del clima, ha zone senza fertilità finché non
  // passa il primo secondo: in pausa si vedrebbe tutto arido. La calcoliamo subito dal terreno.
  const fertility = (sim as unknown as { zoneFertility?: (i: number) => number }).zoneFertility
  if (fertility) sim.weather.zones.forEach((zone, i) => (zone.fertility = fertility.call(sim, i)))
  chronicle.census()
  // Il tempo offline avanza a velocità naturale, al massimo di un giorno.
  const recovered =
    loaded && speed ? Math.max(0, Math.min(DAY, Math.floor((Date.now() - loaded.time) / 1000))) : 0
  if (recovered > 2) postMessage({ loading: 'Recupero di ' + recovered + ' secondi…' })
  for (let i = 0; i < recovered * HZ; i++) step()
  if (recovered > 2) chronicle.note(`Durante l’assenza sono trascorsi ${recovered} secondi simulati.`)
  send({ ...tend(), resume: { loaded: !!loaded, speed, view, recovered } })
  last = performance.now()
  setInterval(update, 1000 / HZ)
  setInterval(() => send(tend()), 60_000)
  void save()
}
// La serra segue il tempo reale anche quando il mondo è in pausa o la pagina era chiusa.
function tend(supply?: Supply) {
  const now = Date.now()
  const news: Partial<Snapshot> = {}
  if (visit(player, now)) news.notice = `Bentornato: ${rules.visit} crediti per la visita di oggi.`
  const dead = live(player, now)
  if (dead) {
    const node = chronicle.lineage.get(dead.id)
    if (node) {
      delete node.caught
      node.died = sim.tick
    }
    chronicle.note(`Nella serra è morta di ${dead.cause} una ${dead.species}.`)
  }
  if (supply && !dead) {
    const refused = refill(player, supply)
    if (refused) news.notice = denied[refused]
  }
  wallet = true
  return news
}
// Il retino toglie dal mondo una creatura o un uovo e lo mette nel terrario.
// Costo, ricarica e limite del giorno si controllano qui, non nell'interfaccia.
function net(kind: Kind, id: number) {
  const answer = (reason: NonNullable<Snapshot['caught']>['reason']) =>
    send({ caught: { ok: false, kind, id, reason } })
  const target: Creature | Egg | undefined =
    kind === 'egg' ? sim.eggs.find((e) => e.id === id) : sim.creatures.find((c) => c.id === id)
  if (!target) return answer('gone')
  const population = sim.creatures.reduce((n, c) => n + Number(c.species === target.species), 0)
  const entry = chronicle.catalog.species.get(target.species)
  const free = !!entry && rescue({ ...entry, population })
  const now = Date.now()
  const reason = refusal(player, kind, free, now)
  if (reason) return answer(reason)
  // Copia dei dati pubblici prima che il motore tolga l'individuo dal mondo.
  const seen = structuredClone(target)
  const taken = kind === 'egg' ? sim.captureEgg(id) : sim.capture(id)
  if (!taken) return answer('unsupported')
  const captive: Captive = describe(kind, seen, taken, sim.tick)
  keep(player, captive, free, now)
  const node = chronicle.lineage.get(id)
  if (node) node.caught = true
  chronicle.note(
    kind === 'egg'
      ? 'Ho raccolto col retino un uovo di ' + captive.species + '.'
      : 'Ho catturato col retino un esemplare di ' + captive.species + '.',
  )
  chronicle.census()
  wallet = true
  send({ caught: { ok: true, kind, id, captive } })
  void save()
}
function release(id: number, x: number, y: number) {
  tend()
  const index = player.terrarium.findIndex((c) => c.id === id)
  const captive = player.terrarium[index]
  if (!captive) return send()
  const ok = !!captive.source && sim.release(freed(captive), x, y)
  if (ok) {
    player.terrarium.splice(index, 1)
    const node = chronicle.lineage.get(id)
    if (node) delete node.caught
    chronicle.note(
      captive.kind === 'egg'
        ? 'Ho rimesso nel mondo un uovo di ' + captive.species + '.'
        : 'Ho liberato nel mondo un esemplare di ' + captive.species + '.',
    )
    chronicle.census()
    wallet = true
  }
  send({ released: { ok, id, species: captive.species, kind: captive.kind } })
  if (ok) void save()
}
self.onmessage = ({ data }: MessageEvent<Command>) => {
  if ('start' in data) {
    void start(data.start, data.fresh).catch((err) => {
      postMessage({
        loading: 'Impossibile recuperare il mondo. Il salvataggio è rimasto intatto.',
        failed: true,
      })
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
    if (!chronicle.catalog.species.get(data.study)?.population) chronicle.census()
    if (discover(chronicle.catalog, data.study, sim.tick, data.observer)) {
      chronicle.note('Ho catalogato ' + data.study + '.')
      player.credits += rules.discovery
      chronicle.changed = wallet = true
    }
    send({ studied: data.study })
    void save()
  } else if ('tree' in data)
    send({ tree: { root: data.tree, nodes: family(chronicle.lineage, data.tree, 3) } })
  else if ('net' in data) net(data.net, data.id)
  else if ('refill' in data) {
    send(tend(data.refill))
    void save()
  } else if ('release' in data) release(data.release, data.x, data.y)
}
