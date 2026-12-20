import { Terrain } from './engine/terrain.ts'
import { Simulation } from './engine/simulation.ts'
import { HZ } from './engine/config.ts'
import type { Command, Speed, Snapshot } from './protocol.ts'

let sim: Simulation
let speed: Speed = 1,
  debt = 0,
  last = 0,
  sent = -1
function send(action?: Snapshot['action']) {
  const { tick, creatures, food, remains, births, deaths } = sim
  const frame: Snapshot = { tick, creatures, food, remains, births, deaths, action }
  postMessage(frame)
  sent = tick
}

// Il ritardo del thread modifica quanti passi eseguire, mai la fisica del passo.
function update() {
  const time = performance.now()
  debt += (Math.min(250, time - last) * speed * HZ) / 1000
  last = time
  while (debt >= 1) {
    sim.step()
    debt--
  }
  if (sent !== sim.tick) send()
}
self.onmessage = ({ data }: MessageEvent<Command>) => {
  if ('start' in data) {
    sim = new Simulation(new Terrain(data.start))
    last = performance.now()
    send()
    setInterval(update, 1000 / HZ)
  } else if ('speed' in data) {
    update()
    speed = data.speed
  } else {
    const { x, y, tool } = data
    const ok = tool === 'seed' ? sim.seedAt(x, y) : tool === 'touch' ? sim.touch(x, y) : sim.feed(x, y)
    send({ tool, ok })
  }
}
