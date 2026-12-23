import assert from 'node:assert/strict'
import test from 'node:test'
import { H, W, type Terrain } from '../src/engine/terrain.ts'
import { drawEnvironment, drawSky, zoneAt, type Environment, type Zone } from '../src/view/weather.ts'

const winter: Zone = { temperature: -4, humidity: 0.8, fertility: 0.1, precipitation: 'snow', ice: true }

test('La lettura del clima segue i bordi toroidali e i confini di zona', () => {
  const zones = [winter, ...[2, 3, 4].map((temperature) => ({ ...winter, temperature }))]
  const env = { cols: 2, rows: 2, zones, plants: [] }
  assert.equal(zoneAt(env, { x: W, y: H }), winter)
  assert.equal(zoneAt(env, { x: W / 2, y: 0 }), zones[1])
  assert.equal(zoneAt(env, { x: 0, y: H / 2 }), zones[2])
  assert.equal(zoneAt(env, { x: -1, y: -1 }), zones[3])
})

type Command = [key: string, x: number, y: number, scale: number]
function sprites(zone: Zone, tile: number, time = 3, z = 2, live = false) {
  const env: Environment = {
    cols: 32,
    rows: 18,
    zones: Array(32 * 18).fill(zone),
    plants: [
      { x: 20, y: 24, stage: 'seed' },
      { x: 50, y: 100, stage: 'sprout' },
      { x: 90, y: 98, stage: 'bush' },
      { x: 5000, y: 1800, stage: 'bush' },
    ],
  }
  const commands: Command[] = []
  const draw = (...[k, x, y, scale]: Command) => void commands.push([k, x, y, scale])
  const cam = { z, scale: 1, screen: (p: { x: number; y: number }) => p }
  const storms = [{ x: 700, y: 500, vx: 6, vy: 0, radius: 480, until: 1e6 }]
  drawEnvironment(draw, env, cam, { at: () => tile } as unknown as Terrain, time, 1400, 900, storms, live)
  drawSky(draw, env, cam, time, 1400, 900, storms)
  return commands
}
const rain: Zone = { ...winter, temperature: 8, precipitation: 'rain', ice: false, fertility: 0.7 }
const has = (frame: Command[], name: string) => frame.some(([k]) => k.startsWith(name))

test('Ghiaccio in acqua bassa, crepe sulla sabbia e piante visibili dentro la camera', () => {
  for (const tile of [0, 1, 2, 3]) {
    const frame = sprites(winter, tile)
    assert.equal(has(frame, 'floe') && has(frame, 'iceShard'), tile === 1)
    assert.equal(has(frame, 'drySoil'), tile === 2)
    assert.equal(has(frame, 'fern') || has(frame, 'needle'), tile >= 2)
    assert.deepEqual(
      frame.map(([k]) => k).filter((k) => k.startsWith('plant_')),
      ['plant_seed', 'plant_sprout', 'plant_bush'],
    )
  }
  // Lo shader dell'acqua disegna già il ghiaccio.
  assert.ok(!has(sprites(winter, 1, 3, 2, true), 'floe'))
})

test('Le precipitazioni seguono il tempo simulato e si fermano in pausa', () => {
  const frame = sprites(rain, 3, 1)
  assert.deepEqual(frame, sprites(rain, 3, 1))
  assert.notDeepEqual(frame, sprites(rain, 3, 1.4))
  assert.ok(has(frame, 'bead') && !has(frame, 'ring') && !has(frame, 'flake') && !has(frame, 'drySoil'))
})

test('Anelli sull’acqua, perle a terra, fiocchi solo con la neve, una sola ombra per perturbazione', () => {
  // Un tempo minore del precedente fa ripartire il mondo: ciò che cade è già in corso.
  const water = sprites(rain, 0, 0.5)
  assert.ok(has(water, 'ring') && !has(water, 'bead'))
  const snow = sprites(winter, 3, 0.4)
  assert.ok(has(snow, 'flake') && !has(snow, 'drop') && !has(snow, 'ring'))
  assert.equal(snow.filter(([k]) => k.startsWith('gloom')).length, 1)
  // Quando la pioggia cessa chi è già a terra resta, ma non cade altro.
  sprites(rain, 3, 0.3)
  const dry = sprites({ ...rain, precipitation: 'none' }, 3, 0.35)
  assert.ok(has(dry, 'bead'))
})

test('Poche gocce per schermo, e mai pixel spezzati anche da lontano', () => {
  for (const z of [0.5625, 1, 2, 4]) {
    const frame = sprites(rain, 0, 0.2 + z / 100, z)
    assert.ok(frame.filter(([k]) => /^(drop|crown)/.test(k)).length < 12)
    assert.ok(frame.every(([k, , , scale]) => k.startsWith('plant_') || Number.isInteger(scale)))
  }
})
