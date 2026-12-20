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
