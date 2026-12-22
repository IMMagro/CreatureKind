import assert from 'node:assert/strict'
import test from 'node:test'
import { DAY, HZ, ecology, light } from '../src/engine/config.ts'
import { skyTint } from '../src/view/light.ts'

const day = HZ * DAY
const rgb = (color: number) => [color >> 16, (color >> 8) & 255, color & 255]
// A metà estate la stagione non colora nulla.
const at = (hour: number) => (9 + (hour - 6) / 24) * day

test('La luce segue il sole: giorno neutro, notte blu leggibile, alba rosata, tramonto ambra', () => {
  assert.equal(skyTint(at(12)).ground, 0xffffff)
  assert.equal(skyTint(at(12)).veilAlpha, 0)
  const [nr, ng, nb] = rgb(skyTint(at(0)).ground)
  assert.ok(nr > 104 && nb > ng && ng > nr)
  const dawn = rgb(skyTint(at(5.6)).ground)
  assert.ok(dawn[0] > dawn[2] && dawn[2] > dawn[1])
  const dusk = rgb(skyTint(at(18.3)).ground)
  assert.ok(dusk[0] > dusk[1] && dusk[1] > dusk[2])
})

test('Le tinte cambiano senza scatti, anche a mezzanotte e fra gli anni', () => {
  const year = day * ecology.seasonDays * 4
  for (let tick = 0; tick < year + day; tick += 10) {
    const now = skyTint(tick)
    const next = skyTint(tick + 10)
    for (const key of ['ground', 'plants'] as const) {
      const a = rgb(now[key])
      const b = rgb(next[key])
      assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 9))
    }
    // Le piante non sono mai più luminose del suolo, e di notte il suolo è più scuro che di giorno.
    assert.ok(rgb(now.plants).every((v, i) => v <= rgb(now.ground)[i]))
    if (light(tick) === 0) assert.ok(rgb(now.ground)[0] < 150)
  }
})
