import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, type WebSocket } from 'ws'
import { HZ } from '../src/engine/config.ts'
import { WorldHost } from './world.ts'
import { frame, overview, inside, type Rect } from './view.ts'
import { Players, rules, type Player } from './players.ts'
import type { Captured } from '../src/engine/simulation.ts'

/** Server del mondo condiviso. Uso:
 *   node --experimental-strip-types server/main.ts [porta] [file] [seme]
 * Il client si collega a ws://host:porta/world e invia { view: {x,y,w,h} } e { focus: id }.
 * Riceve { frame } dieci volte al secondo, { overview } ogni 2 s e { environment } ogni 5 s. */
export async function start(
  port = 8787,
  file = 'data/world.bin',
  seed = 42,
  database = file.replace(/\.bin$/, '') + '.db',
) {
  const host = await WorldHost.open(file, seed)
  const players = new Players(database)
  type Client = { socket: WebSocket; view?: Rect; focus: number; player?: Player }
  const clients = new Set<Client>()
  const http = createServer((req, res) => {
    // Stato pubblico del mondo, utile per controllare che giri.
    res.setHeader('content-type', 'application/json')
    res.end(
      JSON.stringify({
        tick: host.sim.tick,
        behind: host.target() - host.sim.tick,
        creatures: host.sim.creatures.length,
        players: clients.size,
      }),
    )
  })
  const sim = () => host.sim
  // Quante creature libere ha ogni specie, e quante sono nei terrari.
  const wild = () => {
    const counts = new Map<string, number>()
    for (const c of sim().creatures) counts.set(c.species, (counts.get(c.species) ?? 0) + 1)
    return counts
  }
  const encyclopedia = () => {
    const free = wild(),
      kept = players.captive()
    return players.encyclopedia().map((e) => {
      const n = free.get(e.name) ?? 0,
        captive = kept.get(e.name) ?? 0
      const status = n
        ? n < rules.endangeredBelow
          ? 'in pericolo'
          : 'presente'
        : captive
          ? 'estinta in natura'
          : 'estinta'
      return { ...e, cells: JSON.parse(e.cells), wild: n, captive, status }
    })
  }
  const terrarium = (player: Player) =>
    players.terrarium(player.id).map((k) => ({
      id: k.id,
      kind: k.kind,
      species: k.species,
      captured: k.captured,
      creature: (k.data as Captured).creature,
    }))
  const reply = (c: Client, action: string, ok: boolean, reason = '') => send(c, { result: { action, ok, reason } })
  // Ciò su cui un giocatore agisce deve essere dentro la sua vista.
  const visible = (c: Client, p: { x: number; y: number } | undefined) => !!p && !!c.view && inside(p, c.view, 200)

  function handle(c: Client, m: Record<string, any>) {
    if (m.view) c.view = m.view
    if (typeof m.focus === 'number') c.focus = m.focus
    if (m.login) {
      const result = players.login(String(m.login.name ?? ''), m.login.token)
      if ('error' in result) return reply(c, 'login', false, result.error)
      c.player = result
      send(c, { login: result, terrarium: terrarium(result), encyclopedia: encyclopedia() })
      return
    }
    if (!('study' in m || 'capture' in m || 'captureEgg' in m || 'release' in m)) return
    if (!c.player) return reply(c, 'login', false, 'Prima entra con il tuo nome da naturalista.')
    const player = c.player
    if ('study' in m) {
      const target = sim().creatures.find((x) => x.id === m.study)
      if (!visible(c, target)) return reply(c, 'study', false, 'Avvicinati con la lente.')
      const first = players.discover(player.id, target!.species, sim().tick, target!.color, target!.genome)
      reply(c, 'study', true, first ? 'Prima scoperta: la specie porta il tuo nome come scopritore.' : '')
      if (first) for (const other of clients) send(other, { encyclopedia: encyclopedia() })
      return
    }
    if ('capture' in m || 'captureEgg' in m) {
      const egg = 'captureEgg' in m
      const id = egg ? m.captureEgg : m.capture
      const target = egg ? sim().eggs.find((e) => e.id === id) : sim().creatures.find((x) => x.id === id)
      const action = egg ? 'captureEgg' : 'capture'
      if (!visible(c, target)) return reply(c, action, false, 'È troppo lontana per il retino.')
      const endangered = (wild().get(target!.species) ?? 0) < rules.endangeredBelow
      const refusal = players.canCapture(player.id, endangered)
      if (refusal) return reply(c, action, false, refusal)
      const caught = egg ? sim().captureEgg(id) : sim().capture(id)
      if (!caught) return reply(c, action, false, 'Scappata.')
      players.keep(player.id, egg ? 'egg' : 'creature', target!.species, caught, endangered)
      reply(c, action, true, endangered ? 'Specie in pericolo: la cattura non conta nel limite di oggi.' : '')
      send(c, { terrarium: terrarium(player) })
      return
    }
    const { release: id, x, y } = m
    if (!visible(c, { x, y })) return reply(c, 'release', false, 'Puoi liberarla solo dove stai guardando.')
    const kept = players.terrarium(player.id).find((k) => k.id === id)
    if (!kept) return reply(c, 'release', false, 'Non è nel tuo terrario.')
    const data = { ...(kept.data as Captured), kind: kept.kind }
    if (!sim().release(data, x, y)) return reply(c, 'release', false, 'Il mondo non ha spazio adesso.')
    players.take(player.id, id)
    reply(c, 'release', true)
    send(c, { terrarium: terrarium(player) })
  }

  const wss = new WebSocketServer({ server: http, path: '/world' })
  const send = (c: Client, data: unknown) => c.socket.readyState === 1 && c.socket.send(JSON.stringify(data))
  wss.on('connection', (socket) => {
    const client: Client = { socket, focus: 0 }
    clients.add(client)
    send(client, { hello: { tick: host.sim.tick, seed: host.seed, epoch: host.epoch, hz: HZ } })
    send(client, { overview: overview(host.sim) })
    send(client, { environment: host.sim.environment() })
    socket.on('message', (raw) => {
      try {
        handle(client, JSON.parse(String(raw)))
      } catch {
        // Messaggi malformati: si ignorano.
      }
    })
    socket.on('close', () => clients.delete(client))
  })

  const timers = [
    setInterval(() => host.advance(), 1000 / HZ),
    setInterval(() => {
      for (const c of clients) {
        if (!c.view) continue
        const data = frame(host.sim, c.view)
        send(c, { frame: c.focus ? { ...data, activity: host.sim.activity(c.focus) } : data })
      }
    }, 100),
    setInterval(() => {
      const data = overview(host.sim)
      for (const c of clients) send(c, { overview: data })
    }, 2000),
    setInterval(() => {
      const data = host.sim.environment()
      for (const c of clients) send(c, { environment: data })
    }, 5000),
    setInterval(() => void host.save(), 30_000),
  ]
  await new Promise<void>((resolve) => http.listen(port, resolve))
  const stop = async () => {
    for (const t of timers) clearInterval(t)
    for (const c of clients) c.socket.close()
    wss.close()
    await new Promise((resolve) => http.close(resolve))
    await host.save()
    players.db.close()
  }
  return { host, players, http, stop, port: (http.address() as { port: number }).port }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [port, file, seed] = process.argv.slice(2)
  const server = await start(Number(port ?? 8787), file ?? 'data/world.bin', Number(seed ?? 42))
  console.log(`Mondo condiviso su ws://localhost:${server.port}/world (tick ${server.host.sim.tick})`)
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => void server.stop().then(() => process.exit(0)))
}
