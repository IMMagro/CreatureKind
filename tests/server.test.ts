import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { HZ } from '../src/engine/config.ts'
import { W } from '../src/engine/terrain.ts'
import { WorldHost } from '../server/world.ts'
import { inside, frame } from '../server/view.ts'
import { start } from '../server/main.ts'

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
  const part = frame(host.sim, { x: 0, y: 0, w: 400, h: 400 }, 0)
  assert.ok(part.creatures.length < all.creatures.length)
})

test('Un giocatore collegato riceve solo ciò che vede e la visione d’insieme', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const socket = new WebSocket(`ws://localhost:${server.port}/world`)
  const messages: Record<string, unknown>[] = []
  socket.on('message', (raw) => messages.push(JSON.parse(String(raw))))
  await new Promise((resolve) => socket.on('open', resolve))
  const c = server.host.sim.creatures[0]
  socket.send(JSON.stringify({ view: { x: c.x - 300, y: c.y - 200, w: 600, h: 400 } }))
  const until = Date.now() + 3000
  while (!messages.some((m) => m.frame) && Date.now() < until) await new Promise((r) => setTimeout(r, 50))
  const hello = messages.find((m) => m.hello) as { hello: { seed: number } }
  const view = messages.find((m) => m.frame) as { frame: { creatures: { id: number }[]; population: number } }
  assert.equal(hello.hello.seed, 42)
  assert.ok(messages.some((m) => m.overview) && messages.some((m) => m.environment))
  assert.ok(view.frame.creatures.length > 0 && view.frame.creatures.length < view.frame.population)
  socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})

// Un giocatore finto: invia messaggi e aspetta la prima risposta che soddisfa una condizione.
async function player(port: number) {
  const socket = new WebSocket(`ws://localhost:${port}/world`)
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

test('Naturalisti, enciclopedia comune, retino con limiti e rilascio', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ck-'))
  const server = await start(0, join(dir, 'w.bin'), 42)
  const sim = server.host.sim
  const anna = await player(server.port)
  const result = (action: string) => (m: Record<string, any>) => m.result?.action === action
  // Senza nome non si entra; poi il token riapre lo stesso account.
  assert.equal((await anna.ask({ capture: 1 }, result('login'))).result.ok, false)
  const login = (await anna.ask({ login: { name: 'Anna' } }, (m) => m.login)).login
  const again = await player(server.port)
  assert.equal((await again.ask({ login: { name: 'Altro', token: login.token } }, (m) => m.login)).login.id, login.id)
  assert.equal((await again.ask({ login: { name: 'Anna' } }, result('login'))).result.ok, false)
  // Studia una creatura vicina: prima scoperta. Una lontana non si può studiare.
  const c = sim.creatures[0]
  const far = sim.creatures.find((x) => Math.hypot(x.x - c.x, x.y - c.y) > 1500)!
  anna.socket.send(JSON.stringify({ view: { x: c.x - 100, y: c.y - 100, w: 200, h: 200 } }))
  assert.equal((await anna.ask({ study: far.id }, result('study'))).result.ok, false)
  const study = (await anna.ask({ study: c.id }, result('study'))).result
  assert.ok(study.ok && study.reason.includes('Prima scoperta'))
  const book = (await anna.wait((m) => m.encyclopedia)).encyclopedia
  assert.equal(book[0].name, c.species)
  assert.equal(book[0].discoverer, 'Anna')
  // Cattura: entra nel terrario (uno solo nel terrario base), poi il retino si ricarica.
  const caught = await anna.ask({ capture: c.id }, result('capture'))
  assert.ok(caught.result.ok)
  assert.ok(!sim.creatures.includes(c))
  const box = (await anna.wait((m) => m.terrarium)).terrarium
  assert.equal(box.length, 1)
  const other = sim.creatures.find((x) => Math.hypot(x.x - c.x, x.y - c.y) < 300)
  if (other) assert.equal((await anna.ask({ capture: other.id }, result('capture'))).result.ok, false)
  // Rilascio dove si sta guardando: torna nel mondo e il terrario si svuota.
  const back = await anna.ask({ release: box[0].id, x: c.x, y: c.y }, result('release'))
  assert.ok(back.result.ok)
  assert.equal((await anna.wait((m) => m.terrarium)).terrarium.length, 0)
  assert.ok(sim.creatures.some((x) => x.species === c.species && x.x === c.x && x.y === c.y))
  anna.socket.close()
  again.socket.close()
  await server.stop()
  await rm(dir, { recursive: true })
})
