import { Diary } from './journal.ts'
import { Terrain } from './engine/terrain.ts'
import { Simulation } from './engine/simulation.ts'
import { DAY, HZ } from './engine/config.ts'
import { createCatalog, updateCatalog, discover } from './catalog.ts'
import { readWorld, writeWorld } from './storage.ts'
import type { Command, Speed, Snapshot, Entry, View } from './protocol.ts'

let sim: Simulation
let speed: Speed = 1,
  debt = 0,
  last = 0,
  sent = -1,
  seed = 0,
  focus = 0
let catalog = createCatalog(),
  journal: Entry[] = []
let diary: Diary
let view: View | undefined, revision: number | undefined
let changed = true,
  blocked = false,
  saving = false,
  pending = false,
  manualPending = false
function census() {
  diary.census(sim)
  updateCatalog(catalog, sim.creatures, sim.tick)
  changed = true
}
function send(extra: Partial<Snapshot> = {}) {
  const { tick, creatures, food, remains, eggs, signals, climate, births, deaths, bites, hatches } = sim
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
    eggsEaten: sim.eggsEaten,
    hybrids: sim.hybrids,
    speciations: sim.speciations,
    lifetimes: sim.lifetimes,
    ...extra,
  }
  if (focus) frame.activity = sim.activity(focus)
  if (changed) frame.catalog = catalog
  if (diary.changed) frame.journal = journal
  changed = diary.changed = false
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
  diary.step(sim)
  if (sim.tick % HZ === 0) {
    updateCatalog(catalog, sim.creatures, sim.tick)
    changed = true
  }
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
  } else sim = new Simulation(map)
  diary = new Diary(sim, journal)
  updateCatalog(catalog, sim.creatures, sim.tick)
  // Il tempo offline avanza a velocità naturale, al massimo di un giorno.
  const recovered =
    loaded && speed ? Math.max(0, Math.min(DAY, Math.floor((Date.now() - loaded.time) / 1000))) : 0
  if (recovered > 2) postMessage({ loading: 'Recupero di ' + recovered + ' secondi…' })
  for (let i = 0; i < recovered * HZ; i++) step()
  if (recovered > 2) diary.note(sim.tick, `Durante l’assenza sono trascorsi ${recovered} secondi simulati.`)
  send({ resume: { loaded: !!loaded, speed, view, recovered } })
  last = performance.now()
  setInterval(update, 1000 / HZ)
  void save()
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
      diary.note(sim.tick, 'Ho catalogato ' + data.study + '.')
      changed = true
    }
    send({ studied: data.study })
    void save()
  } else {
    const { x, y, tool } = data
    const ok =
      tool === 'seed'
        ? sim.seedAt(x, y)
        : tool === 'touch'
          ? sim.touch(x, y)
          : tool === 'climate'
            ? sim.climateAt(x, y)
            : sim.feed(x, y)
    if (ok && tool === 'seed') {
      diary.note(sim.tick, 'Ho introdotto una creatura nel mondo.')
      census()
    }
    if (ok && tool === 'climate') diary.note(sim.tick, 'La zona fertile si sposta verso la nuova posizione.')
    send({ action: { tool, ok } })
    if (ok) void save()
  }
}
