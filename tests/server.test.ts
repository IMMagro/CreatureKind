import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { HZ } from '../src/engine/config.ts'
import { Simulation, type Captured } from '../src/engine/simulation.ts'
import { Terrain, W } from '../src/engine/terrain.ts'
import { Decoder, Encoder } from '../src/delta.ts'
import { captive, rules } from '../src/player.ts'
import { freed } from '../src/habitat.ts'
import { WorldHost } from '../server/world.ts'
import { inside, frame } from '../server/view.ts'
import { serve, start } from '../server/main.ts'
import { Births, household, limitsFrom } from '../server/limits.ts'
import { allowed, local, shelve } from '../server/renew.ts'
import { clampView } from '../server/view.ts'
import { Players } from '../server/players.ts'
import { Market } from '../server/market.ts'
import { MAX_VIEW } from '../src/protocol.ts'
import { pack, QUANT, unpack, type Packed } from '../src/wire.ts'
import { DatabaseSync } from 'node:sqlite'

test('L’orologio globale decide il tick e il recupero è a rate', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const host = await WorldHost.open(join(dir, 'w.bin'), 42, 1_000_000)
  assert.equal(host.target(1_000_000 + 1000), HZ)
  assert.equal(host.advance(1_000_000 + 1000), HZ)
  assert.equal(host.advance(1_000_000 + 1000), 0)
  // Dieci secondi indietro: al massimo 'limit' passi per chiamata.
  assert.equal(host.advance(1_000_000 + 11_000, 50), 50)
  assert.equal(host.sim.tick, HZ + 50)
  await rm(dir, { recursive: true })
})

test('Dopo un riavvio il mondo riprende identico e recupera il tempo perso', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  const epoch = 2_000_000
  const a = await WorldHost.open(file, 7, epoch)
  a.advance(epoch + 3000)
  await a.save()
  const b = await WorldHost.open(file, 99, epoch + 3000)
  assert.equal(b.seed, 7)
  assert.equal(b.epoch, epoch)
  assert.deepEqual(structuredClone(b.sim.exportState()), structuredClone(a.sim.exportState()))
  // Il server è rimasto spento 2 secondi: entrambi arrivano allo stesso tick e allo stesso stato.
  a.advance(epoch + 5000)
  b.advance(epoch + 5000)
  assert.equal(b.sim.tick, 5 * HZ)
  assert.deepEqual(structuredClone(b.sim.exportState()), structuredClone(a.sim.exportState()))
  await rm(dir, { recursive: true })
})

test('La vista include ciò che sta oltre la cucitura del mondo', async () => {
  const r = { x: W - 100, y: 0, w: 200, h: 200 }
  assert.ok(inside({ x: 50, y: 100 }, r))
  assert.ok(!inside({ x: 400, y: 100 }, r))
  assert.ok(inside({ x: 400, y: 100 }, r, 400))
  const host = await WorldHost.open(join(tmpdir(), 'ck-none', 'w.bin'), 42)
  const all = frame(host.sim, { x: 0, y: 0, w: W, h: 3600 })
  assert.equal(all.creatures.length, host.sim.creatures.length)
  const small = { x: 0, y: 0, w: 400, h: 400 }
  const part = frame(host.sim, small, 0)
  assert.ok(part.creatures.length < all.creatures.length)
  // La creatura scelta resta visibile anche fuori dalla vista.
  const ids = (list: { id: number }[]) => list.map((c) => c.id)
  const far = host.sim.creatures.find((c) => !ids(part.creatures).includes(c.id))!
  assert.ok(ids(frame(host.sim, small, 0, far.id).creatures).includes(far.id))
})

test('Le differenze ricostruiscono gli elenchi e tacciono quando nulla cambia', () => {
  const encoder = new Encoder(),
    decoder = new Decoder()
  const show = (creatures: object[]) => {
    const changes = encoder.encode({ creatures })
    decoder.apply(JSON.parse(JSON.stringify(changes)))
    return changes
  }
  const a = { id: 1, x: 10.123, genome: [{ x: 0 }], stage: 'Giovane', father: 3 as number | undefined }
  show([a, { id: 2, x: 5 }])
  assert.deepEqual(decoder.list('creatures'), [
    { ...a, x: 10.1 },
    { id: 2, x: 5 },
  ])
  assert.deepEqual(show([a, { id: 2, x: 5 }]), {})
  // Solo il campo cambiato; un campo sparito si toglie; chi manca si cancella.
  const { creatures } = show([{ ...a, x: 11, father: undefined }])
  assert.deepEqual(creatures, { set: [['1', { x: 11, father: null }]], del: ['2'] })
  assert.deepEqual(decoder.list('creatures'), [{ id: 1, x: 11, genome: [{ x: 0 }], stage: 'Giovane' }])
})

test('Un giocatore collegato riceve solo ciò che vede e la visione d’insieme', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const socket = new WebSocket(`ws://localhost:${server.port}/world`)
  const messages: Record<string, any>[] = []
  socket.on('message', (raw) => messages.push(JSON.parse(String(raw))))
  await new Promise((resolve) => socket.on('open', resolve))
  const c = server.host.sim.creatures[0]
  socket.send(JSON.stringify({ view: { x: c.x - 300, y: c.y - 200, w: 600, h: 400 } }))
  const until = Date.now() + 3000
  while (!messages.some((m) => m.frame) && Date.now() < until) await new Promise((r) => setTimeout(r, 50))
  assert.equal(messages.find((m) => m.hello)!.hello.seed, 42)
  for (const kind of ['overview', 'zones', 'catalog', 'journal'])
    assert.ok(
      messages.some((m) => m[kind]),
      kind,
    )
  const world = new Decoder()
  world.apply(messages.find((m) => m.frame)!.frame.lists)
  const seen = world.list<Packed>('creatures')
  assert.ok(seen.length > 0 && seen.length < server.host.sim.creatures.length)
  // Il corpo a riposo arriva senza ciò che serve solo alla fisica.
  const body = seen.find((x) => x.id === c.id)!.genome
  assert.equal(body.length, c.genome.length)
  body.forEach((g, i) => {
    assert.equal(g.type, c.genome[i].type)
    assert.ok(Math.abs(g.x - c.genome[i].x) <= 5e-4 && g.elasticity === undefined)
  })
  // La scheda scorre sensi e memoria: devono arrivare come elenchi, non come oggetti.
  socket.send(JSON.stringify({ focus: c.id }))
  const limit = Date.now() + 3000
  while (!messages.some((m) => m.frame?.activity) && Date.now() < limit)
    await new Promise((r) => setTimeout(r, 50))
  const { activity } = messages.find((m) => m.frame?.activity)!.frame
  for (const key of ['senses', 'memory', 'outputs'])
    assert.ok(Array.isArray(activity[key]) && activity[key].length, key)
  socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

// Un giocatore finto: invia messaggi e aspetta la prima risposta che soddisfa una condizione.
async function player(port: number, headers = {}) {
  const socket = new WebSocket(`ws://localhost:${port}/world`, { headers })
  const inbox: Record<string, any>[] = []
  socket.on('message', (raw) => inbox.push(JSON.parse(String(raw))))
  await new Promise((resolve) => socket.on('open', resolve))
  const wait = async (match: (m: Record<string, any>) => boolean) => {
    const until = Date.now() + 3000
    while (Date.now() < until) {
      const i = inbox.findIndex(match)
      if (i >= 0) return inbox.splice(i, 1)[0]
      await new Promise((r) => setTimeout(r, 20))
    }
    throw new Error('Nessuna risposta')
  }
  const ask = (data: unknown, match: (m: Record<string, any>) => boolean) => {
    socket.send(JSON.stringify(data))
    return wait(match)
  }
  return { socket, ask, wait }
}
const result = (action: string) => (m: Record<string, any>) => m.result?.action === action

// All'inizio ogni stirpe ha pochi individui ed è «in pericolo»: catturarla è gratis.
// Per provare i prezzi serve una specie comune.
function common(sim: Simulation) {
  for (const c of sim.creatures) c.species = sim.creatures[0].species
  assert.ok(sim.creatures.length > rules.endangered)
}

test('Naturalisti, enciclopedia comune, retino con limiti e rilascio', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const sim = server.host.sim
  common(sim)
  const anna = await player(server.port)
  // Senza nome non si entra; poi il token riapre lo stesso account.
  assert.equal((await anna.ask({ capture: 1 }, result('login'))).result.ok, false)
  const login = (await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login
  const again = await player(server.port)
  assert.equal(
    (await again.ask({ login: { name: 'Altro', token: login.token } }, (m) => m.login)).login.id,
    login.id,
  )
  assert.equal((await again.ask({ login: { name: 'Anna' } }, result('login'))).result.ok, false)
  // Studia una creatura vicina: prima scoperta. Una lontana non si può studiare.
  const c = sim.creatures[0]
  const far = sim.creatures.find((x) => Math.hypot(x.x - c.x, x.y - c.y) > 1500)!
  anna.socket.send(JSON.stringify({ view: { x: c.x - 100, y: c.y - 100, w: 200, h: 200 } }))
  assert.equal((await anna.ask({ study: far.id }, result('study'))).result.ok, false)
  const study = (await anna.ask({ study: c.id }, result('study'))).result
  assert.ok(study.ok && study.reason.includes('Prima scoperta'))
  const book = (await anna.wait((m) => m.encyclopedia?.length)).encyclopedia
  assert.equal(book[0].name, c.species)
  assert.equal(book[0].discoverer, 'Anna')
  assert.equal(server.host.chronicle.catalog.species.get(c.species)?.discoverer, 'Anna')
  assert.equal(server.players.state(login.id).credits, rules.start + rules.discovery)
  // Cattura: si paga, entra nel terrario (uno solo nel terrario base), poi il retino si ricarica.
  const caught = await anna.ask({ capture: c.id }, result('capture'))
  assert.ok(caught.result.ok)
  assert.ok(!sim.creatures.includes(c))
  const { player: purse } = await anna.wait((m) => m.player?.terrarium.length === 1)
  const box = purse.terrarium
  assert.equal(purse.credits, rules.start + rules.discovery - rules.creature)
  assert.equal(purse.used, 1)
  // Il cervello della creatura non esce dal server.
  assert.equal(box[0].source.internal, undefined)
  const other = sim.creatures.find((x) => Math.hypot(x.x - c.x, x.y - c.y) < 300)
  if (other) assert.equal((await anna.ask({ capture: other.id }, result('capture'))).result.ok, false)
  // Rilascio dove si sta guardando: torna nel mondo e il terrario si svuota.
  assert.equal(
    (await anna.ask({ release: box[0].id, x: String(c.x), y: c.y }, result('release'))).result.ok,
    false,
  )
  const back = await anna.ask({ release: box[0].id, x: c.x, y: c.y }, result('release'))
  assert.ok(back.result.ok)
  await anna.wait((m) => m.player?.terrarium.length === 0)
  // Il mondo non si ferma ad aspettare la risposta: nel frattempo può aver fatto qualche passo.
  const free = sim.creatures.find((x) => x.id === c.id)!
  assert.equal(free.species, c.species)
  assert.ok(Math.hypot(free.x - c.x, free.y - c.y) < 100)
  anna.socket.close()
  again.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Dopo un arresto brusco nessuna creatura è doppia né perduta', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  let server = await start(0, file, 42)
  const caughtUp = async () => {
    const until = Date.now() + 5000
    while (server.host.behind() && Date.now() < until) await new Promise((r) => setTimeout(r, 20))
  }
  const anna = await player(server.port)
  const { token, id: account } = (await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login
  const c = server.host.sim.creatures[0]
  const view = { x: c.x - 100, y: c.y - 100, w: 200, h: 200 }
  anna.socket.send(JSON.stringify({ view }))
  assert.ok((await anna.ask({ capture: c.id }, result('capture'))).result.ok)
  // Si spegne senza salvare: su disco c'è ancora il mondo di prima della cattura.
  await server.crash()
  assert.ok((await WorldHost.open(file, 42)).sim.creatures.some((x) => x.id === c.id))
  server = await start(0, file, 42)
  await caughtUp()
  assert.ok(!server.host.sim.creatures.some((x) => x.id === c.id))
  assert.equal(server.players.state(account).terrarium[0].id, c.id)
  // Lo stesso per il rilascio: torna nel mondo una volta sola e lascia il terrario.
  await server.host.save()
  const again = await player(server.port)
  await again.ask({ login: { token } }, (m) => m.login)
  again.socket.send(JSON.stringify({ view }))
  assert.ok((await again.ask({ release: c.id, x: c.x, y: c.y }, result('release'))).result.ok)
  await server.crash()
  server = await start(0, file, 42)
  await caughtUp()
  assert.equal(server.host.sim.creatures.filter((x) => x.id === c.id).length, 1)
  assert.equal(server.players.state(account).terrarium.length, 0)
  const { journal } = server.host.chronicle
  assert.equal(journal.filter((e) => e.text.includes('Anna ha liberato')).length, 1)
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Un uovo raccolto dal server riprende l’attesa dove era e costa meno di una creatura', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const { sim } = server.host
  // Nei mondi primordiali il primo uovo arriva quando capita: ne prendiamo uno da un mondo già evoluto.
  // Il mondo del server corre avanti e poi aspetta l'orologio globale: resta fermo durante la prova.
  const nursery = new Simulation(new Terrain(42))
  let laid
  while (!(laid = nursery.eggs.find((e) => nursery.tick - e.born > 40)) && nursery.tick < HZ * 600)
    nursery.step()
  while (sim.tick < HZ * 120) sim.step()
  common(sim)
  const before = new Set(sim.eggs.map((e) => e.id))
  // Di una specie comune, altrimenti la cattura sarebbe gratuita.
  const taken = nursery.captureEgg(laid!.id)!
  taken.egg.species = taken.creature.species = sim.creatures[0].species
  assert.ok(sim.release({ kind: 'egg', ...taken }, sim.creatures[0].x, sim.creatures[0].y))
  const egg = sim.eggs.find((e) => !before.has(e.id))!
  const remaining = egg.hatch - sim.tick
  const anna = await player(server.port)
  await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)
  anna.socket.send(JSON.stringify({ view: { x: egg.x - 100, y: egg.y - 100, w: 200, h: 200 } }))
  const { captive } = (await anna.ask({ captureEgg: egg.id }, result('captureEgg'))).result
  assert.equal(captive.source.egg.id, egg.id)
  const { player: purse } = await anna.wait((m) => m.player?.terrarium.length === 1)
  assert.equal(purse.credits, rules.start - rules.egg)
  assert.ok((await anna.ask({ release: egg.id, x: egg.x, y: egg.y }, result('release'))).result.ok)
  assert.equal(sim.eggs.find((e) => e.id === egg.id)!.hatch - sim.tick, remaining)
  anna.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('La genealogia archiviata resta quando il registro in memoria la dimentica', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const { lineage } = server.host.chronicle
  const old = { ...lineage.values().next().value!, id: 900001, parent: 0, father: 0, died: 5 }
  lineage.set(old.id, old)
  server.archive.store(lineage)
  lineage.delete(old.id)
  assert.deepEqual({ ...server.archive.get(old.id) }, old)
  assert.equal(server.archive.get(900002), undefined)
  await server.stop()
  await rm(dir, { recursive: true })
})

test('La serra sul server: riempire le ciotole, morte in assenza e genealogia dopo un arresto brusco', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  let server = await start(0, file, 42)
  common(server.host.sim)
  const anna = await player(server.port)
  const { token, id } = (await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login
  const c = server.host.sim.creatures[0]
  anna.socket.send(JSON.stringify({ view: { x: c.x - 100, y: c.y - 100, w: 200, h: 200 } }))
  assert.ok((await anna.ask({ capture: c.id }, result('capture'))).result.ok)
  assert.equal((await anna.ask({ refill: 'water' }, result('refill'))).result.ok, false)
  // Come se fossero passati quattro giorni: si sposta indietro l'orologio della serra.
  const back = (days: number) => {
    const { habitat } = server.players.state(id)
    habitat!.updated -= days * 24 * 3_600_000
    server.players.db.prepare('update players set habitat = ? where id = ?').run(JSON.stringify(habitat), id)
  }
  back(4)
  assert.ok((await anna.ask({ refill: 'food' }, result('refill'))).result.ok)
  const { player: purse } = await anna.wait(
    (m) => m.player?.habitat?.food === 1 && m.player.habitat.water === 0,
  )
  assert.equal(purse.credits, rules.start - rules.creature - rules.food)
  back(9)
  const { player: empty } = await anna.ask({ login: { token } }, (m) => m.player?.habitat?.lost)
  assert.equal(empty.terrarium.length, 0)
  assert.equal(empty.habitat.lost.id, c.id)
  await server.crash()
  server = await start(0, file, 42)
  const until = Date.now() + 5000
  while (server.host.behind() && Date.now() < until) await new Promise((r) => setTimeout(r, 20))
  const node = server.host.chronicle.lineage.get(c.id)!
  assert.ok(node.died !== undefined && !node.caught)
  assert.equal(server.host.chronicle.journal.filter((e) => e.text.includes('Nella serra di Anna')).length, 1)
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Liberata allo stremo e morta prima del censimento, risulta morta e non ancora catturata', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const host = await WorldHost.open(join(dir, 'w.bin'), 42)
  const { sim, chronicle } = host
  const { id, x, y } = sim.creatures[0]
  const taken = host.perform({ take: id, kind: 'creature', text: '' }) as Captured
  assert.ok(chronicle.lineage.get(id)!.caught)
  taken.creature.health = 0
  assert.ok(host.perform({ put: { ...taken, kind: 'creature' }, x, y, text: '' }))
  do sim.step()
  while (sim.tick % HZ)
  assert.ok(!sim.creatures.some((c) => c.id === id))
  chronicle.census()
  const node = chronicle.lineage.get(id)!
  assert.ok(node.died !== undefined && !node.caught)
  await rm(dir, { recursive: true })
})

test('Solo chi ospita il mondo può farlo ripartire', () => {
  assert.ok(local('127.0.0.1', 'http://localhost:5173'))
  assert.ok(local('::1', undefined))
  assert.ok(!local('192.168.1.20', 'http://localhost:5173'))
  assert.ok(!local('127.0.0.1', 'https://esempio.it'))
  assert.ok(!local('127.0.0.1', 'null'))
  assert.ok(!local(undefined, undefined))
})

test('L’archivio tiene i nomi dei file anche senza cartella, e se fallisce rimette tutto a posto', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const here = process.cwd()
  try {
    process.chdir(dir)
    await writeFile('w.bin', 'mondo')
    await writeFile('w.db', 'giocatori')
    assert.deepEqual((await readdir(await shelve('w.bin', 'w.db'))).sort(), ['w.bin', 'w.db'])
    await writeFile('w.bin', 'mondo')
    // Una cartella con lo stesso nome già occupata impedisce di spostare il secondo file.
    await writeFile('w.db', 'giocatori')
    const now = new Date(5)
    await mkdir(join('archivio', now.toISOString().replace(/[:.]/g, '-'), 'w.db', 'x'), { recursive: true })
    await assert.rejects(shelve('w.bin', 'w.db', now))
    assert.ok((await readdir('.')).includes('w.bin'))
  } finally {
    process.chdir(here)
    await rm(dir, { recursive: true })
  }
})

test('Il mondo nuovo archivia il precedente e riparte da pochi fondatori', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await serve(0, join(dir, 'w.bin'), 42, { token: 'chiave-di-prova' })
  const first = server.current
  const anna = await player(first.port)
  // Anche dal computer del server, senza la chiave giusta il mondo non riparte.
  const refused = (await anna.ask({ renew: true }, result('renew'))).result
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'token')
  assert.equal((await anna.ask({ renew: true, token: 'sbagliata' }, result('renew'))).result.code, 'token')
  assert.equal(server.current, first)
  assert.ok((await anna.ask({ renew: true, token: 'chiave-di-prova' }, result('renew'))).result.ok)
  // Un secondo clic non crea un altro mondo.
  anna.socket.send(JSON.stringify({ renew: true, token: 'chiave-di-prova' }))
  const until = Date.now() + 15_000
  while (server.current === first && Date.now() < until) await new Promise((r) => setTimeout(r, 50))
  assert.notEqual(server.current, first)
  assert.notEqual(server.current.host.seed, 42)
  assert.equal(server.current.port, first.port)
  assert.ok(server.current.host.sim.creatures.length <= 20)
  const kept = await readdir(join(dir, 'archivio'))
  assert.equal(kept.length, 1)
  const old = await WorldHost.open(join(dir, 'archivio', kept[0], 'w.bin'), 1)
  assert.equal(old.seed, 42)
  const files = await readdir(join(dir, 'archivio', kept[0]))
  assert.ok(files.includes('w.db') && files.includes('w.bin.bak'))
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Senza chiave né modalità locale nessuno fa ripartire il mondo', async () => {
  // Dietro un proxy senza X-Forwarded-For tutti arrivano da 127.0.0.1: l'indirizzo da solo non basta.
  assert.equal(allowed({}, undefined, true), 'disabled')
  assert.equal(allowed({}, 'qualsiasi', true), 'disabled')
  assert.equal(allowed({ locale: true }, undefined, true), 'ok')
  assert.equal(allowed({ locale: true }, undefined, false), 'local')
  assert.equal(allowed({ token: 'k' }, 'k', false), 'ok')
  assert.equal(allowed({ token: 'k' }, 'kk', true), 'token')
  assert.equal(allowed({ token: 'k' }, 7, true), 'token')
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await serve(0, join(dir, 'w.bin'), 42)
  const first = server.current
  const anna = await player(first.port)
  const answer = (await anna.ask({ renew: true, token: '' }, result('renew'))).result
  assert.equal(answer.ok, false)
  assert.equal(answer.code, 'disabled')
  await new Promise((r) => setTimeout(r, 200))
  assert.equal(server.current, first)
  anna.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('La vista ha un limite: una vista enorme non rende tutto raggiungibile', async () => {
  assert.equal(clampView({ x: 0, y: 0, w: NaN, h: 10 }), undefined)
  assert.equal(clampView({ x: 0, y: 0, w: -5, h: 10 }), undefined)
  assert.equal(clampView({ x: '0', y: 0, w: 5, h: 10 }), undefined)
  assert.equal(clampView(null), undefined)
  // Il centro resta, il lato si accorcia, l'angolo torna dentro il mondo.
  assert.deepEqual(clampView({ x: -1e9 / 2 + 100, y: -1e9 / 2 + 200, w: 1e9, h: 1e9 }), {
    x: 100 - MAX_VIEW.w / 2 + W,
    y: 200 - MAX_VIEW.h / 2 + 3600,
    w: MAX_VIEW.w,
    h: MAX_VIEW.h,
  })
  assert.deepEqual(clampView({ x: W + 10, y: 5, w: 300, h: 200 }), { x: 10, y: 5, w: 300, h: 200 })
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const sim = server.host.sim
  const anna = await player(server.port)
  await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)
  const c = sim.creatures[0]
  // Vista gigantesca centrata sulla creatura: diventa MAX_VIEW intorno a lei.
  anna.socket.send(JSON.stringify({ view: { x: c.x - 5e8, y: c.y - 5e8, w: 1e9, h: 1e9 } }))
  const near = { x: c.x - MAX_VIEW.w / 2, y: c.y - MAX_VIEW.h / 2, w: MAX_VIEW.w, h: MAX_VIEW.h }
  const far = sim.creatures.find((x) => !inside(x, near, 400))
  assert.ok(far, 'serve una creatura lontana')
  const refused = (await anna.ask({ capture: far.id }, result('capture'))).result
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'gone')
  assert.equal((await anna.ask({ study: far.id }, result('study'))).result.ok, false)
  assert.ok((await anna.ask({ study: c.id }, result('study'))).result.ok)
  anna.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Un fotogramma pesa poco e il browser ricostruisce il corpo deformato', () => {
  const sim = new Simulation(new Terrain(42))
  for (let i = 0; i < 300; i++) sim.step()
  const view = { x: 2000, y: 1100, w: 2400, h: 1350 }
  const encoder = new Encoder(),
    decoder = new Decoder()
  let size = 0,
    n = 0
  for (let f = 0; f < 12; f++) {
    sim.step()
    sim.step()
    const lists = frame(sim, view)
    const text = JSON.stringify(encoder.encode(lists))
    decoder.apply(JSON.parse(text))
    n = lists.creatures.length
    if (f) size = Math.max(size, text.length)
    // Ogni cellula del corpo ricostruito sta entro il passo di quantizzazione dal corpo vero.
    for (const p of decoder.list<Packed>('creatures')) {
      const real = sim.creatures.find((c) => c.id === p.id)!
      const body = unpack(p)
      assert.equal(body.cells.length, real.cells.length)
      body.cells.forEach((cell, i) => {
        const truth = real.cells[i]
        assert.equal(cell.type, truth.type)
        assert.equal(cell.bonds, truth.bonds)
        assert.ok(Math.abs(cell.x - truth.x) <= 0.5 / QUANT + 1e-3, `x ${cell.x} ${truth.x}`)
        assert.ok(Math.abs(cell.y - truth.y) <= 0.5 / QUANT + 1e-3, `y ${cell.y} ${truth.y}`)
      })
    }
  }
  assert.ok(n > 50, 'servono molte creature nella vista: ' + n)
  // Prima ~1,3 KB per creatura a ogni fotogramma; ora restano posizione, angolo, scostamenti e poco altro.
  assert.ok(size < n * 200, `${size} byte per ${n} creature`)
})

test('Un collegamento che manda troppi messaggi perde quelli in più', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const anna = await player(server.port)
  for (let i = 0; i < 200; i++) anna.socket.send(JSON.stringify({ study: 1 }))
  let answers = 0
  try {
    for (;;) {
      await anna.wait(result('login'))
      answers++
    }
  } catch {}
  assert.ok(answers >= 20 && answers < 100, String(answers))
  anna.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Nel database i token dei giocatori sono solo impronte, anche quelli dei database vecchi', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'p.db')
  // Un database di prima: token in chiaro.
  const old = new DatabaseSync(file)
  old.exec(`create table players (id integer primary key, name text unique not null, token text not null,
    created integer not null, last_capture integer not null default 0, day text not null default '',
    captures_today integer not null default 0, credits integer not null default 20, habitat text)`)
  old.prepare('insert into players (name, token, created) values (?, ?, ?)').run('Bruno', 'vecchio-token', 1)
  old.close()
  const players = new Players(file)
  const stored = () =>
    (players.db.prepare('select token from players where name = ?').get('Bruno') as any).token
  assert.notEqual(stored(), 'vecchio-token')
  const back = players.login('', 'vecchio-token')
  assert.ok(!('error' in back) && back.name === 'Bruno' && back.token === 'vecchio-token')
  const fresh = players.login('Carla')
  assert.ok(!('error' in fresh))
  const row = players.db.prepare('select token from players where name = ?').get('Carla') as any
  assert.notEqual(row.token, fresh.token)
  assert.equal((players.login('', fresh.token) as { id: number }).id, fresh.id)
  players.db.close()
  // Riaprire non rifà l'impronta dell'impronta.
  const again = new Players(file)
  assert.equal((again.login('', 'vecchio-token') as { name: string }).name, 'Bruno')
  again.db.close()
  await rm(dir, { recursive: true })
})

test('Il corpo preparato una volta per tick è uguale per tutti i giocatori e si rifà al tick dopo', () => {
  const sim = new Simulation(new Terrain(11), 'mature')
  const view = { x: 0, y: 0, w: W, h: W }
  const shown = () => ({ creatures: frame(sim, view).creatures })
  const first = shown().creatures,
    second = shown().creatures
  assert.ok(first.length && first.every((c, i) => c === second[i]))
  const encoders = [new Encoder(), new Encoder()],
    decoders = [new Decoder(), new Decoder()]
  for (let n = 0; n < 20; n++) {
    sim.step()
    encoders.forEach((e, i) => decoders[i].apply(JSON.parse(JSON.stringify(e.encode(shown())))))
    const [a, b] = decoders.map((d) => d.list<Packed>('creatures'))
    assert.deepEqual(a, b)
    const now = new Map(sim.creatures.map((c) => [c.id, c]))
    // Il viaggio in JSON trasforma −0 in 0.
    for (const p of a) assert.deepEqual(p.pose, JSON.parse(JSON.stringify(pack(now.get(p.id)!).pose)))
  }
})

test('Chi tiene aperto un collegamento non blocca lo spegnimento né il salvataggio', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  for (const end of ['stop', 'crash'] as const) {
    const server = await start(0, file, 42)
    const idle = connect(server.port, '127.0.0.1')
    const half = connect(server.port, '127.0.0.1')
    for (const s of [idle, half]) s.on('error', () => {})
    half.write('GET / HTTP/1.1\r\nHost: x\r\n')
    const deaf = await player(server.port)
    deaf.socket.on('error', () => {})
    deaf.socket.pause()
    await new Promise((r) => setTimeout(r, 300))
    const began = Date.now()
    const over = server[end]()
    const { tick } = server.host.sim
    const done = await Promise.race([over.then(() => true), new Promise((r) => setTimeout(r, 6000))])
    for (const s of [idle, half]) s.destroy()
    deaf.socket.terminate()
    assert.ok(done, end + ' non finisce')
    assert.ok(Date.now() - began < 4000)
    assert.equal(server.host.sim.tick, tick)
    const saved = (await WorldHost.open(file, 1)).sim.tick
    if (end === 'stop') assert.equal(saved, tick)
    else assert.ok(saved < tick)
    // Chiudere di nuovo non fa nulla: dopo un arresto brusco non si salva.
    await server.stop()
    assert.equal((await WorldHost.open(file, 1)).sim.tick, saved)
  }
  await rm(dir, { recursive: true })
})

test('Un altro programma che legge o blocca il database non ferma il server', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const other = new DatabaseSync(join(dir, 'w.db'))
  other.exec('begin')
  other.prepare('select * from players').all()
  // Chi legge non disturba: si può scrivere.
  const anna = await player(server.port)
  assert.ok((await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login.id)
  other.exec('commit')
  // Chi scrive blocca, ma la potatura del registro non perde antenati.
  const { chronicle } = server.host
  const old = { ...chronicle.lineage.values().next().value!, id: 900001, parent: 0, father: 0, died: 5 }
  chronicle.lineage.set(old.id, old)
  other.exec('begin immediate')
  chronicle.archive!()
  chronicle.lineage.delete(old.id)
  // La cattura si rifiuta prima di toccare il mondo.
  const c = server.host.sim.creatures[0]
  anna.socket.send(JSON.stringify({ view: { x: c.x - 100, y: c.y - 100, w: 200, h: 200 } }))
  assert.equal((await anna.ask({ capture: c.id }, result('capture'))).result.code, 'busy')
  assert.ok(server.host.sim.creatures.includes(c))
  assert.equal(server.archive.get(old.id)?.died, 5)
  other.exec('commit')
  chronicle.archive!()
  const count = other.prepare('select count(*) as n from ancestors where id = ?')
  assert.equal((count.get(old.id) as { n: number }).n, 1)
  other.close()
  anna.socket.close()
  await server.stop()
  assert.deepEqual(
    (await readdir(dir)).filter((f) => /-(wal|shm)$/.test(f)),
    [],
  )
  await rm(dir, { recursive: true })
})

test('L’archivio porta con sé anche ciò che è rimasto nel registro WAL', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.db')
  const players = new Players(file)
  const reader = new DatabaseSync(file)
  reader.exec('begin')
  reader.prepare('select * from players').all()
  players.login('Anna')
  players.db.close()
  assert.ok((await readdir(dir)).includes('w.db-wal'))
  const folder = await shelve(join(dir, 'w.bin'), file)
  assert.deepEqual(await readdir(dir), ['archivio'])
  reader.close()
  const kept = new Players(join(folder, 'w.db'))
  assert.ok(kept.db.prepare('select 1 from players where name = ?').get('Anna'))
  kept.db.close()
  // Al suo posto nasce un database vuoto.
  const fresh = new Players(file)
  assert.equal(fresh.db.prepare('select 1 from players').get(), undefined)
  fresh.db.close()
  await rm(dir, { recursive: true })
})

test('Dalla copia precedente del mondo le mosse riportano allo stesso stato, mercato compreso', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  const T = Date.UTC(2026, 0, 10, 12)
  const players = new Players(join(dir, 'w.db'))
  const market = new Market(players)
  const [anna, bruno] = ['Anna', 'Bruno'].map((name) => (players.login(name) as { id: number }).id)
  const host = await WorldHost.open(file, 42, T)
  const { sim } = host
  const persist = async () => players.forget(T, await host.save())
  const at = (seconds: number) => host.advance(T + seconds * 1000)
  const catches = (player: number, now: number) => {
    const target = sim.creatures[0]
    const seen = structuredClone(target)
    const move = { take: target.id, kind: 'creature' as const, text: 'presa' }
    const guest = captive('creature', seen, host.perform(move) as Captured, sim.tick)
    host.applied = players.keep(player, guest, 1, T, move, now)
    return guest
  }
  await persist()
  at(2)
  await persist()
  // Da qui in poi le mosse mancano alla copia: cattura, vendita, rilascio di chi ha comprato, morte in serra.
  const first = catches(anna, T + 2000)
  at(3)
  assert.equal(market.perform(anna, { do: 'sell', guest: first.id, mode: 'fixed', price: 20 }, T + 3000), '')
  const [{ id }] = market.board(bruno).listings
  assert.equal(market.perform(bruno, { do: 'buy', id }, T + 3000), '')
  await persist()
  at(4)
  const bought = players.state(bruno).terrarium[0]
  const put = { put: freed(bought), x: first.x, y: first.y, text: 'liberata' }
  assert.ok(host.perform(put))
  host.applied = players.take(bruno, first.id, T, sim.tick, put)
  at(5)
  const second = catches(anna, T + 90_000)
  const { buried } = players.tend(anna, T, sim.tick, T + 30 * 24 * 3_600_000)
  assert.ok(buried)
  host.perform(buried.move)
  host.applied = buried.id
  at(7)
  const { warn } = console
  let warnings = 0
  console.warn = () => void warnings++
  try {
    for (const damage of ['troncato', 'mancante']) {
      if (damage === 'mancante') await rm(file)
      else await writeFile(file, (await readFile(file)).subarray(0, 5000))
      const again = await WorldHost.open(file, 1)
      assert.equal(again.sim.tick, 2 * HZ)
      again.pending = players.moves(T, again.applied)
      assert.equal(again.pending.length, 4)
      again.advance(T + 7000)
      assert.equal(again.applied, host.applied)
      assert.deepEqual(structuredClone(again.sim.exportState()), structuredClone(sim.exportState()))
      assert.equal(again.sim.creatures.filter((c) => c.id === first.id).length, 1)
      assert.ok(!again.sim.creatures.some((c) => c.id === second.id))
      assert.deepEqual(again.chronicle.journal, host.chronicle.journal)
      assert.deepEqual(again.chronicle.lineage, host.chronicle.lineage)
      // Salvare adesso non deve toccare la copia buona, né dimenticare le mosse che le servono.
      assert.equal(await again.save(), 0)
    }
    assert.equal(warnings, 2)
    // Senza nemmeno la copia un mondo illeggibile non si sostituisce con uno nuovo.
    await rm(file + '.bak')
    await writeFile(file, '')
    await assert.rejects(WorldHost.open(file, 1))
  } finally {
    console.warn = warn
  }
  players.db.close()
  await rm(dir, { recursive: true })
})

test('Chi non legge o non risponde viene scollegato, e i collegamenti hanno un tetto', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const open = (custom: object) => start(0, join(dir, 'w.bin'), 42, undefined, undefined, undefined, custom)
  const players = async (port: number) => (await (await fetch(`http://localhost:${port}/`)).json()).players
  const until = async (port: number, n: number) => {
    const limit = Date.now() + 8000
    while ((await players(port)) !== n && Date.now() < limit) await new Promise((r) => setTimeout(r, 50))
    assert.equal(await players(port), n)
  }
  // Coda piccola e nessun controllo periodico: a chiudere è la coda.
  let server = await open({ queue: 200_000, heartbeat: 600_000 })
  const reader = await player(server.port)
  const deaf = await player(server.port)
  deaf.socket.on('error', () => {})
  const { token } = (await deaf.ask({ login: { name: 'Sorda' } }, (m) => m.login)).login
  // Un diario smisurato rende grosso ogni invio: bastano pochi messaggi per riempire la coda.
  server.host.chronicle.note('x'.repeat(2_000_000))
  deaf.socket.pause()
  const spam = setInterval(() => deaf.socket.send(JSON.stringify({ login: { token } })), 50)
  const noise = setInterval(() => server.host.chronicle.note('x'.repeat(2_000_000)), 400)
  await until(server.port, 1)
  clearInterval(spam)
  clearInterval(noise)
  assert.equal(reader.socket.readyState, WebSocket.OPEN)
  deaf.socket.terminate()
  reader.socket.close()
  await server.stop()
  // Tetto di due: il terzo è respinto. Chi non risponde ai controlli libera il posto.
  server = await open({ clients: 2, heartbeat: 300 })
  const one = await player(server.port)
  const still = await player(server.port)
  still.socket.on('error', () => {})
  const third = new WebSocket(`ws://localhost:${server.port}/world`)
  const refused = await new Promise<Error>((resolve) => third.on('error', resolve))
  assert.match(refused.message, /503/)
  still.socket.pause()
  await until(server.port, 1)
  await new Promise((r) => setTimeout(r, 700))
  assert.equal(one.socket.readyState, WebSocket.OPEN)
  still.socket.terminate()
  one.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Un naturalista nuovo per collegamento, e pochi all’ora dallo stesso indirizzo', async () => {
  assert.equal(household('::ffff:192.168.1.20'), '192.168.1.20')
  assert.equal(household('2001:db8:1:2:aaaa::1'), household('2001:db8:1:2:3:4:5:6'))
  assert.notEqual(household('2001:db8:1:2::1'), household('2001:db8:1:3::1'))
  assert.equal(household('2001:db8::1'), '2001:db8:0:0')
  assert.equal(household('::1'), '0:0:0:0')
  const births = new Births(2)
  births.add('casa', 0)
  births.add('casa', 1000)
  assert.ok(births.full('casa', 3_599_999) && !births.full('altra', 3_599_999))
  assert.ok(!births.full('casa', 3_600_000))
  assert.deepEqual(limitsFrom({ CK_ACCOUNT_ORA: '50' }), { accounts: 50 })
  for (const wrong of [undefined, '', '0', '-1', 'x', '1.5'])
    assert.deepEqual(limitsFrom({ CK_ACCOUNT_ORA: wrong }), {})

  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42, undefined, undefined, undefined, { accounts: 2 })
  const refused = async (p: Awaited<ReturnType<typeof player>>, name: string, why: RegExp) =>
    assert.match((await p.ask({ login: { name } }, (m) => m.notice)).notice, why)
  const anna = await player(server.port)
  const { token } = (await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login
  await refused(anna, 'Anna 2', /già creato/)
  // Rientrare non conta, e un'intestazione inventata non cambia l'indirizzo.
  assert.equal((await anna.ask({ login: { token } }, (m) => m.login)).login.name, 'Anna')
  const bruno = await player(server.port)
  assert.match((await bruno.ask({ login: { name: 'Anna' } }, result('login'))).result.reason, /già preso/)
  assert.ok((await bruno.ask({ login: { name: 'Bruno' } }, (m) => m.login)).login.id)
  const carla = await player(server.port, { 'x-forwarded-for': '203.0.113.9' })
  await refused(carla, 'Carla', /Troppi/)
  assert.equal((await carla.ask({ login: { token } }, (m) => m.login)).login.name, 'Anna')
  assert.equal((server.players.db.prepare('select count(*) as n from players').get() as { n: number }).n, 2)
  for (const p of [anna, bruno, carla]) p.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Il recupero a tratti brevi fa almeno un passo per volta e dà lo stesso mondo', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const T = 3_000_000
  const hosts = await Promise.all(['a', 'b'].map((n) => WorldHost.open(join(dir, n), 42, T)))
  const [whole, sliced] = hosts
  const { id } = whole.sim.creatures[0]
  for (const h of hosts)
    h.pending = [{ id: 1, tick: 70, move: { take: id, kind: 'creature', text: 'presa' } }]
  assert.equal(whole.advance(T + 6000), 6 * HZ)
  assert.equal(sliced.advance(T + 6000, undefined, 0), 1)
  let calls = 1
  while (sliced.advance(T + 6000, undefined, 5)) calls++
  assert.ok(calls > 1)
  assert.equal(sliced.applied, 1)
  assert.deepEqual(structuredClone(sliced.sim.exportState()), structuredClone(whole.sim.exportState()))
  assert.deepEqual(sliced.chronicle.lineage, whole.chronicle.lineage)
  await rm(dir, { recursive: true })
})

test('Mentre recupera il tempo perso il server continua a rispondere', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const file = join(dir, 'w.bin')
  await (await WorldHost.open(file, 42, Date.now() - 20 * 60_000)).save()
  const server = await start(0, file, 42)
  const { host } = server
  // Passi lenti, come in un mondo affollato.
  const step = host.sim.step.bind(host.sim)
  host.sim.step = () => {
    for (const began = performance.now(); performance.now() - began < 2; );
    return step()
  }
  const slices: number[] = []
  const advance = host.advance.bind(host)
  host.advance = (...args) => {
    const began = performance.now()
    const steps = advance(...args)
    slices.push(performance.now() - began)
    return steps
  }
  await new Promise((r) => setTimeout(r, 1500))
  slices.sort((a, b) => a - b)
  // Largo rispetto ai 25 ms previsti: la macchina delle prove può essere occupata.
  assert.ok(host.behind() && slices.length > 3, String(slices.length))
  assert.ok(slices[slices.length >> 1] < 200, String(slices[slices.length >> 1]))
  await server.stop()
  await rm(dir, { recursive: true })
})

test('Se l’orologio va avanti e indietro il premio di visita si riceve una volta per giorno', () => {
  const players = new Players(':memory:')
  const { id } = players.login('Anna') as { id: number }
  const DAY = 24 * 3_600_000
  const T = new Date(2026, 5, 10, 12).getTime()
  const credits = [0, 1, 0, 1, 0, 2, 1, 2].map((day) => {
    players.tend(id, 1, 1, T + day * DAY, { visit: true })
    return players.state(id).credits - rules.start
  })
  const { visit } = rules
  assert.deepEqual(credits, [0, visit, visit, visit, visit, 2 * visit, 2 * visit, 2 * visit])
  players.db.close()
})

test('La tabella della flora arriva col primo fotogramma, quando cambia e a chi si collega dopo', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const sim = server.host.sim
  assert.ok(sim.laws >= 4 && sim.floraRows.length > 0)
  // Il mondo si ferma: la tabella cambia solo quando lo decide la prova.
  server.host.advance = () => 0
  const p = sim.food[0]
  const view = { view: { x: p.x - 300, y: p.y - 200, w: 600, h: 400 } }
  const anna = await player(server.port)
  const world = new Decoder()
  type Row = (typeof sim.floraRows)[number]
  // Come il browser (src/remote.ts): la tabella arriva a differenze fra gli elenchi del fotogramma.
  const receive = (m: Record<string, any>) => {
    world.apply(m.frame.lists)
    return m.frame.lists.flora ? world.list<Row>('flora') : undefined
  }
  const rows = receive(await anna.ask(view, (m) => !!m.frame))!
  assert.deepEqual(rows, JSON.parse(JSON.stringify(sim.floraRows)))
  for (const r of rows) {
    assert.deepEqual(Object.keys(r).sort(), [
      'aquatic',
      'color',
      'fruit',
      'grow',
      'id',
      'size',
      'spread',
      'thorns',
      'toxin',
    ])
    assert.deepEqual(Object.keys(r.spread).sort(), ['animal', 'water', 'wind'])
  }
  // Le piante inquadrate arrivano con la loro stirpe, che è nella tabella; i tratti restano sul server.
  const plants = world.list<{ lineage: number; grazed?: number; gene?: unknown }>('food')
  const ids = new Set(rows.map((r) => r.id))
  assert.ok(plants.length > 0 && plants.every((f) => ids.has(f.lineage) && f.gene === undefined))
  // Una pianta brucata manda solo la parte brucata, con due decimali; la tabella, se non cambia, non si ritrasmette.
  const shown = sim.food.find((f) => inside(f, view.view, 200))!
  shown.grazed = 0.4567
  assert.equal(receive(await anna.wait((m) => !!m.frame?.lists.food)), undefined)
  assert.ok(world.list<{ grazed?: number }>('food').some((f) => f.grazed === 0.46))
  delete shown.grazed
  // Quando la tabella cambia arriva di nuovo; chi si collega dopo la riceve intera col suo primo fotogramma.
  const gone = sim.floraRows[0].id
  sim.floraRows = sim.floraRows.slice(1)
  sim.floraRevision++
  const changed = receive(await anna.wait((m) => !!m.frame?.lists.flora))!
  assert.deepEqual(
    changed.map((r) => r.id),
    sim.floraRows.map((r) => r.id),
  )
  assert.ok(!changed.some((r) => r.id === gone))
  const bruno = await player(server.port)
  const late = new Decoder()
  late.apply((await bruno.ask(view, (m) => !!m.frame)).frame.lists)
  assert.deepEqual(
    late.list<Row>('flora').map((r) => r.id),
    sim.floraRows.map((r) => r.id),
  )
  anna.socket.close()
  bruno.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})
