import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { WebSocketServer, type WebSocket } from 'ws'
import { HZ } from '../src/engine/config.ts'
import { WorldHost } from './world.ts'
import { frame, overview, type Rect } from './view.ts'

/** Server del mondo condiviso. Uso:
 *   node --experimental-strip-types server/main.ts [porta] [file] [seme]
 * Il client si collega a ws://host:porta/world e invia { view: {x,y,w,h} } e { focus: id }.
 * Riceve { frame } dieci volte al secondo, { overview } ogni 2 s e { environment } ogni 5 s. */
export async function start(port = 8787, file = 'data/world.bin', seed = 42) {
  const host = await WorldHost.open(file, seed)
  type Client = { socket: WebSocket; view?: Rect; focus: number }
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
        const message = JSON.parse(String(raw))
        if (message.view) client.view = message.view
        if (typeof message.focus === 'number') client.focus = message.focus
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
  }
  return { host, http, stop, port: (http.address() as { port: number }).port }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [port, file, seed] = process.argv.slice(2)
  const server = await start(Number(port ?? 8787), file ?? 'data/world.bin', Number(seed ?? 42))
  console.log(`Mondo condiviso su ws://localhost:${server.port}/world (tick ${server.host.sim.tick})`)
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => void server.stop().then(() => process.exit(0)))
}
