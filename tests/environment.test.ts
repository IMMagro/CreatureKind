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

function sprites(zone: Zone, tile: number, time = 3) {
  const env: Environment = {
    cols: 32,
    rows: 18,
    zones: Array(32 * 18).fill(zone),
    plants: [
      { x: 20, y: 24, stage: 'seed' },
      { x: 50, y: 100, stage: 'sprout' },
      { x: 90, y: 98, stage: 'bush' },
      { x: 2000, y: 1800, stage: 'bush' },
    ],
  }
  const commands: [string, number, number][] = []
  const draw = (k: string, x: number, y: number) => void commands.push([k, x, y])
  const cam = { z: 2.5, scale: 1, screen: (p: { x: number; y: number }) => p }
  drawEnvironment(draw, env, cam, { at: () => tile } as unknown as Terrain, time, 320, 240)
  drawSky(draw, env, cam, time, 320, 240)
  return commands
}

test('Ghiaccio in acqua bassa, crepe sulla terra e piante visibili dentro la camera', () => {
  const ice = (key: string) => key === 'floe' || key === 'iceShard'
  for (const tile of [0, 1, 2, 3]) {
    const keys = sprites(winter, tile).map(([k]) => k)
    assert.equal(keys.some(ice), tile === 1)
    assert.equal(keys.includes('drySoil'), tile >= 2)
    assert.deepEqual(
      keys.filter((k) => k.startsWith('plant_')),
      ['plant_seed', 'plant_sprout', 'plant_bush'],
    )
  }
})

test('Le precipitazioni seguono il tempo simulato e si fermano in pausa', () => {
  const rain = { ...winter, temperature: 8, precipitation: 'rain' as const, ice: false, fertility: 0.7 }
  const frame = sprites(rain, 3)
  assert.deepEqual(frame, sprites(rain, 3))
  assert.notDeepEqual(frame, sprites(rain, 3, 3.2))
  assert.ok(frame.some(([k]) => k.startsWith('rainDrop')))
  assert.ok(frame.every(([k]) => k !== 'drySoil'))
  assert.ok(sprites(winter, 1).some(([k]) => k.startsWith('snow')))
  assert.equal(sprites({ ...rain, precipitation: 'none' }, 3).length, 3)
})
