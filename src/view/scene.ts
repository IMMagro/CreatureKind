import { drawViewport } from './viewport.ts'
import { anatomy } from '../engine/body.ts'
import { rayAngles } from '../engine/brain.ts'
import { Application, Rectangle, RendererType, Sprite, Texture } from 'pixi.js'
import { H, W, TILE, wrap, delta, type Point, type Terrain } from '../engine/terrain.ts'
import { light, HZ, ecology } from '../engine/config.ts'
import type { Creature, Egg } from '../engine/simulation.ts'
import type { Snapshot } from '../protocol.ts'
import { netArt } from './icons.ts'
import type { Captive } from '../player.ts'
import { weatherArt } from './clouds.ts'
import { bands } from './bands.ts'
import { paintTerrain } from './terrain.ts'
import { art, disc, drawCreature, type Draw } from './cells.ts'
import { adaptationArt } from './adaptations.ts'
import {
  environmentArt,
  drawPlants,
  drawEnvironment,
  drawSky,
  zoneAt,
  type Environment,
} from './environment.ts'
import { farTerrain } from './terrain.ts'
import { Water } from './water.ts'
import { skyTint } from './light.ts'
import { Traces, drawShadow, drawRemains, drawDroppings } from './traces.ts'
import { pruneFlora, type Flora } from './flora.ts'
import { calm } from './motion.ts'

// Un'unica texture condivisa: l'intensità influisce sulla seconda onda,
// senza assegnare ai richiami significati convenzionali.
function waveTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 120
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  for (let i = 0; i < 360; i++) {
    if (i % 18 >= 12) continue
    const theta = (i * Math.PI) / 180
    ctx.fillRect(Math.round(59 + 58 * Math.cos(theta)), Math.round(59 + 58 * Math.sin(theta)), 2, 2)
  }
  return canvas
}

// Leggere innerWidth interroga il documento: con migliaia di proiezioni per fotogramma costa più del conto.
const page = { w: innerWidth, h: innerHeight }
window.addEventListener('resize', () => {
  page.w = innerWidth
  page.h = innerHeight
})

export class Camera {
  x = W / 2
  y = H / 2
  z = innerWidth < 1100 ? 2 : 3
  follow = false
  selected = 0
  // Il rettangolo più grande che si può inquadrare (nel mondo condiviso il limite è del server).
  span = { w: W, h: H }
  get scale() {
    return this.z / TILE
  }
  center(p: Point) {
    this.x = wrap(p.x, W)
    this.y = wrap(p.y, H)
  }
  world(x: number, y: number) {
    return {
      x: wrap(this.x + (x - innerWidth / 2) / this.scale, W),
      y: wrap(this.y + (y - innerHeight / 2) / this.scale, H),
    }
  }
  screen(p: Point) {
    return {
      x: page.w / 2 + delta(p.x - this.x, W) * this.scale,
      y: page.h / 2 + delta(p.y - this.y, H) * this.scale,
    }
  }
  zoom(direction: number, x = innerWidth / 2, y = innerHeight / 2) {
    const steps = [0.125, 0.25, 0.5, 1, 2, 3, 4, 5, 6, 8, 10]
    const before = this.world(x, y)
    const levels = direction > 0 ? steps : steps.reverse()
    this.z = levels.find((s) => (s - this.z) * direction > 0) ?? this.z
    this.limit()
    const after = this.world(x, y)
    if (!this.follow) this.center({ x: this.x + before.x - after.x, y: this.y + before.y - after.y })
  }
  limit() {
    this.z = Math.max(this.z, (innerWidth * TILE) / this.span.w, (innerHeight * TILE) / this.span.h)
  }
  // Preferire un tratto di costa abitato che mostri tutti i biomi.
  start(map: Terrain, animals: readonly Point[]) {
    let best = Infinity
    for (let i = 0; i < map.shore.length; i += 29) {
      const p = map.shore[i]
      const counts = [0, 0, 0, 0]
      let n = 0,
        center = 0
      for (let x = -6; x <= 6; x++) for (let y = -4; y <= 4; y++) counts[map.at(p.x + x * 78, p.y + y * 69)]++
      for (const c of animals) {
        const dx = Math.abs(delta(c.x - p.x, W)),
          dy = Math.abs(delta(c.y - p.y, H))
        if (dx < 485 && dy < 260) n++
        if (dx < 170 && dy < 140) center++
      }
      const score =
        Math.abs(n - 15) * 3 +
        Math.abs(center - 3) * 3 +
        counts.reduce((s, v, j) => s + Math.abs(v - [19, 21, 15, 62][j]), 0)
      if (score < best) {
        best = score
        this.center(p)
      }
    }
  }
}

export class Scene {
  rays = false
  app = new Application()
  cam = new Camera()
  hover = 0
  textures: Record<string, Texture> = { pixel: Texture.WHITE }
  // Nubi e ombre a fasce, senza i margini vuoti (solo WebGL).
  private sliced = new Map<string, Texture[]>()
  private pool: Sprite[] = []
  private used = 0
  private gels = new Map<HTMLCanvasElement, Texture>()
  private visibleGels = new Set<HTMLCanvasElement>()
  private mapBase = document.createElement('canvas')
  private lastMini = 0
  private prev = new Map<number, Creature>()
  private arrival = 0
  private current?: Snapshot
  private hits: { x: number; y: number; id: number }[] = []
  private marker = document.querySelector<HTMLElement>('#marker')!
  private mini = document.querySelector<HTMLCanvasElement>('#mini')!
  private flashes: {
    x: number
    y: number
    color: number
    time: number
    kind?: 'shell' | 'net'
    guest?: Captive
    to?: Point
  }[] = []
  private eggHits: { x: number; y: number; id: number }[] = []
  private prevEggs = new Map<number, Egg>()
  // Uova tolte dal retino: spariscono senza frammenti.
  taken = new Set<number>()
  egg = 0
  hoverEgg = 0
  // Raggio di presa in pixel: il retino prende il bersaglio più vicino entro il cerchio di mira.
  reach = 0
  private water: Point[] = []
  private map?: Terrain
  private env?: Environment
  private surface?: Water
  private traces = new Traces()
  private flora?: Map<number, Flora>
  private sampleStart = 0
  private sampleFrames = 0
  private samples = 3

  async init(map: Terrain) {
    await this.app.init({
      canvas: document.querySelector<HTMLCanvasElement>('#world')!,
      width: innerWidth,
      height: innerHeight,
      background: 0x192a34,
      antialias: false,
      autoStart: false,
      failIfMajorPerformanceCaveat: true,
      preference: ['webgl', 'canvas'],
    })
    this.app.stage.eventMode = 'none'
    this.map = map
    const terrain = paintTerrain(map)
    for (let i = 0; i < map.shore.length; i += 3) {
      const { x, y } = map.shore[i]
      const p = { x: wrap(x + 140 * Math.cos(i), W), y: wrap(y + 140 * Math.sin(i), H) }
      if (map.at(p.x, p.y) < 2) this.water.push(p)
    }
    // I disegni di tratti, piante e meteo sono già caricati: si accendono quando il motore espone i dati.
    // I fotogrammi delle appendici e i tessuti condividono la stessa sorgente
    // sulla GPU. In Canvas manteniamo i ritagli separati per la tinta dei pixel.
    const sprites = { ...art, ...adaptationArt, disc }
    const software = this.app.renderer.type === RendererType.CANVAS
    if (!software) {
      const tiles = Object.entries(sprites)
      const sheet = document.createElement('canvas')
      const stride = 2 + Math.max(...tiles.map(([, image]) => Math.max(image.width, image.height)))
      sheet.width = stride * 16
      sheet.height = stride * Math.ceil(tiles.length / 16)
      const ctx = sheet.getContext('2d')!
      const atlas = Texture.from(sheet)
      atlas.source.scaleMode = 'nearest'
      tiles.forEach(([key, image], i) => {
        const x = (i % 16) * stride + 1,
          y = Math.floor(i / 16) * stride + 1
        ctx.drawImage(image, x, y)
        this.textures[key] = new Texture({
          source: atlas.source,
          frame: new Rectangle(x, y, image.width, image.height),
        })
      })
      atlas.source.update()
    }
    for (const [key, canvas] of Object.entries({
      ...(software ? sprites : {}),
      netArt,
      ...environmentArt,
      ...weatherArt,
      terrain,
      terrainFar: farTerrain(terrain),
      wave: waveTexture(),
    })) {
      const tex = Texture.from(canvas)
      tex.source.scaleMode = 'nearest'
      this.textures[key] = tex
      if (!software && /^(cloud|shade)/.test(key)) this.sliced.set(key, bands(canvas, tex.source))
    }
    // Con WebGL uno shader anima l'acqua sopra lo stesso disegno; altrimenti restano gli sprite.
    if (!software) this.surface = Water.create(this.app, map, this.textures.terrain, this.textures.terrainFar)
    const b = this.mapBase
    b.width = this.mini.width
    b.height = this.mini.height
    const ctx = b.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(terrain, 0, 0, b.width, b.height)
    window.addEventListener('resize', () => {
      this.app.renderer.resize(innerWidth, innerHeight)
      this.cam.limit()
    })
  }
  accept(s: Snapshot, map: Terrain) {
    if (!this.current) this.cam.start(map, s.dots ?? s.creatures)
    this.prev.clear()
    if (this.current) for (const c of this.current.creatures) this.prev.set(c.id, c)
    this.arrival = performance.now()
    this.current = s
    if (s.climateZones) this.env = { ...s.climateZones, plants: [] }
    // La tabella delle stirpi vegetali arriva solo quando cambia.
    const { flora } = s as { flora?: Flora[] }
    if (flora) {
      this.flora = new Map(flora.map((f) => [f.id, f]))
      pruneFlora(this.flora)
    }
    const gone = new Set(this.prev.keys())
    // Entrare o uscire dall'inquadratura non è nascere o morire.
    const left = new Set(s.left)
    for (const c of s.creatures) {
      // Da vicino nascite, schiuse e morti le disegna Traces: qui restano il lampo da lontano e i rilasci.
      const near = this.cam.z >= 2 && c.age < 1
      if (!gone.delete(c.id) && this.prev.size && !near && (!s.left || c.age < 1)) this.flash(c, 0xecff82)
    }
    for (const id of gone)
      if (!this.taken.delete(id) && !left.has(id) && this.cam.z < 2) this.flash(this.prev.get(id)!, 0xffab79)
    // Un uovo che sparisce prima della schiusa è stato mangiato: il guscio va in frantumi.
    const eggs = new Map<number, Egg>()
    for (const egg of s.eggs) eggs.set(egg.id, egg)
    for (const [id, egg] of this.prevEggs)
      if (!eggs.has(id) && !this.taken.delete(id) && !left.has(id) && s.tick < egg.hatch)
        this.flash(egg, egg.color, 'shell')
    this.prevEggs = eggs
    this.traces.accept(s, this.prev, map)
  }
  flash(p: Point, color: number, kind?: 'shell' | 'net') {
    this.flashes.push({ x: p.x, y: p.y, color, time: performance.now(), kind })
  }
  captureEffect(guest: Captive) {
    const rect = document.getElementById('tank')!.getBoundingClientRect()
    const to = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
    this.flashes.push({
      x: guest.x,
      y: guest.y,
      color: guest.color,
      time: performance.now(),
      kind: 'net',
      guest,
      to,
    })
  }
  nearest(x: number, y: number) {
    let best = this.reach ** 2
    let target: { x: number; y: number; id: number } | undefined
    for (const list of [this.hits, this.eggHits]) {
      for (const p of list) {
        const d = (x - p.x) ** 2 + (y - p.y) ** 2
        if (d <= best) {
          target = p
          best = d
        }
      }
    }
    return target
  }
  hitEgg(x: number, y: number) {
    let d = (this.reach || Math.max(10, this.cam.z * 6)) ** 2,
      id = 0
    for (const p of this.eggHits) {
      const dist = (x - p.x) ** 2 + (y - p.y) ** 2
      if (dist < d) {
        d = dist
        id = p.id
      }
    }
    return id
  }
  hit(x: number, y: number) {
    let d = Math.max(11, this.cam.z * 10, this.reach) ** 2,
      id = 0
    for (const p of this.hits) {
      const dist = (x - p.x) ** 2 + (y - p.y) ** 2
      if (dist < d) {
        d = dist
        id = p.id
      }
    }
    return id
  }
  // Il pool evita migliaia di allocazioni per fotogramma alla scala panoramica.
  private draw: Draw = (key, x, y, scale, color = 0xffffff, alpha = 1, rotation = 0, surface) => {
    const slices = surface || !this.sliced.size ? undefined : this.sliced.get(key)
    if (slices) for (const slice of slices) this.put(slice, x, y, scale, color, alpha, rotation)
    else if (surface) this.put(this.gel(surface), x, y, scale, color, alpha, rotation)
    else {
      const texture = this.textures[key]
      this.put(texture, x, y, key === 'pixel' ? scale / texture.width : scale, color, alpha, rotation)
    }
  }
  private gel(surface: HTMLCanvasElement) {
    let texture = this.gels.get(surface)
    if (!texture) {
      texture = Texture.from(surface, true)
      texture.source.scaleMode = 'nearest'
      this.gels.set(surface, texture)
    }
    this.visibleGels.add(surface)
    return texture
  }
  private put(
    texture: Texture,
    x: number,
    y: number,
    scale: number,
    color: number,
    alpha: number,
    rotation: number,
  ) {
    if (this.used === this.pool.length) {
      const s = this.app.stage.addChild(new Sprite())
      s.anchor.set(0.5)
      this.pool.push(s)
    }
    const s = this.pool[this.used++]
    s.visible = true
    s.rotation = rotation
    s.texture = texture
    s.x = Math.round(x)
    s.y = Math.round(y)
    s.tint = color
    s.alpha = alpha
    s.scale.set(scale)
  }
  render(now: number, paused: boolean) {
    if (!this.current) return
    const { creatures, food, tick } = this.current,
      cam = this.cam,
      z = cam.z
    // Con rendering software si può ridurre il buffer mantenendo un numero
    // intero di campioni per pixel del terreno. L'interfaccia resta nativa.
    if (this.samples > 1 && z >= 2 && !document.hidden) {
      if (!this.sampleStart) this.sampleStart = now
      this.sampleFrames++
      const elapsed = now - this.sampleStart
      if (elapsed >= 1800) {
        if (elapsed < 2500 && (this.sampleFrames * 1000) / elapsed < 55) this.samples--
        this.sampleStart = now
        this.sampleFrames = 0
      }
    }
    const resolution =
      this.samples < 3 && z >= 2 ? Math.min(1, Math.max(this.samples, Math.floor(z / 3)) / z) : 1
    if (this.app.renderer.resolution !== resolution)
      this.app.renderer.resize(innerWidth, innerHeight, resolution)
    const time = tick / HZ,
      sun = light(tick)
    const t = paused
      ? 1
      : Math.max(0, Math.min(1, ((now - this.arrival) * HZ) / 1000 / (this.current.span ?? 1)))
    const lerp = (c: Creature) => {
      const old = this.prev.get(c.id) ?? c
      return { x: old.x + t * delta(c.x - old.x, W), y: old.y + t * delta(c.y - old.y, H) }
    }
    const target = creatures.find((c) => c.id === cam.selected)
    if (target && cam.follow) {
      const p = lerp(target)
      if (innerWidth <= 680) p.y += (innerHeight * 0.21) / cam.scale
      cam.center(p)
    }
    const w = innerWidth,
      h = innerHeight
    this.visibleGels.clear()
    this.used = 0
    const canvas = this.app.renderer.type === RendererType.CANVAS
    // Il renderer software non deve duplicare la texture per ogni tonalità del cielo.
    const sky = skyTint(tick)
    const tint = canvas ? 0xffffff : sky.ground
    const plantTint = canvas ? 0xffffff : sky.plants
    const tw = W * cam.scale,
      th = H * cam.scale
    const live = !!this.surface?.render(cam, w, h, calm() ? 0 : time, tint, sun, this.env)
    const far = z < 1
    for (let i = -1; !live && i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const left = w / 2 - cam.x * cam.scale + tw * i,
          top = h / 2 - cam.y * cam.scale + th * j
        if (left > w || top > h || left + tw < 0 || top + th < 0) continue
        this.draw(far ? 'terrainFar' : 'terrain', left + tw / 2, top + th / 2, far ? 2 * z : z, tint)
      }
    if (canvas && sky.veilAlpha > 0) this.draw('pixel', w / 2, h / 2, Math.max(w, h), sky.veil, sky.veilAlpha)
    if (z >= 2 && !live)
      for (const p of this.water) {
        const wave = Math.sin(p.x + time * 2.6)
        if (wave < 0.75) continue
        const { x, y } = cam.screen(p)
        if (x < 0 || y < 0 || x > w || y > h) continue
        for (let i = -1; i <= 1; i++) this.draw('pixel', x + i * z, y, z, 0xa7fbff, (wave - 0.75) * 2)
      }
    if (this.current.climate) {
      const { x, y } = cam.screen(this.current.climate)
      const radius = ecology.climateRadius * cam.scale
      // Scie di polline che risalgono nel vento sopra la zona fertile.
      for (let i = 0; i < 40; i++) {
        const phase = (time * 0.19 + i * 0.618) % 1
        const sx = x + (Math.cos(2.4 * i) * 0.74 + 0.14 * Math.sin(i + time)) * radius
        const sy = y + (0.5 - phase) * radius * (1.3 + 0.38 * Math.sin(i))
        const alpha = Math.sin(phase * Math.PI) * 0.82
        this.draw('pixel', sx, sy, Math.max(1, z * 1.35), 0xfffca2, alpha)
        if (z >= 2 && i % 3 === 0) this.draw('pixel', sx - z, sy + z, z, 0xafff87, alpha * 0.67)
      }
    }
    if (z >= 1)
      for (const signal of this.current.signals) {
        const { x, y } = cam.screen(signal)
        const radius = ecology.signalRange * cam.scale
        if (x < -radius || y < -radius || x > w + radius || y > h + radius) continue
        const age = Math.min(1, (tick - signal.born) / (HZ * ecology.signalLife))
        const scale = (radius * age) / 58
        this.draw('wave', x, y, scale, signal.color, 0.72 * (1 - age))
        if (Math.abs(signal.strength) > 0.45)
          this.draw('wave', x, y, scale * 0.76, 0x91f6ff, 0.46 * (1 - age))
      }
    if (this.env && this.map)
      drawEnvironment(this.draw, this.env, cam, this.map, time, w, h, this.current.storms, live)
    this.traces.draw(this.draw, cam, tick, w, h)
    drawDroppings(this.draw, this.current.droppings ?? [], cam, w, h, plantTint)
    drawRemains(this.draw, this.current.remains, cam, w, h, plantTint)
    if (this.map) drawPlants(this.draw, food, cam, this.map, tick, w, h, plantTint, this.flora)
    this.eggHits.length = 0
    this.marker.hidden = true
    for (const egg of this.current.eggs) {
      const { x, y } = cam.screen(egg)
      if (x < -6 * z || y < -6 * z || x > w + 6 * z || y > h + 6 * z) continue
      const progress = Math.min(1, (tick - egg.born) / (egg.hatch - egg.born))
      const shake = progress > 0.8 ? Math.round(Math.sin(time * 16 + egg.id)) * z * 0.55 : 0
      const size = Math.max(0.55, z)
      this.draw('far', x, y + size * 3, size * 1.2, 0x0e1420, 0.48)
      // Il guscio si incrina a metà dell'attesa e si spacca poco prima della schiusa.
      this.draw(progress > 0.8 ? 'shell' : progress > 0.5 ? 'crack' : 'egg', x + shake, y, size)
      this.draw('pixel', x + shake - size, y + size, size * 2, egg.color)
      this.draw('pixel', x + shake - size, y - 2 * size, size, egg.color)
      this.eggHits.push({ x, y, id: egg.id })
      const chosen = egg.id === (this.egg || this.hoverEgg)
      // Cinque tacche sotto l'uovo: si accendono con l'avanzare della schiusa.
      if (z >= 3 || chosen)
        for (let i = 0; i < 5; i++) {
          const lit = progress * 5 >= i + 1
          const blink = Math.floor(progress * 5) === i && Math.sin(time * 6) > 0
          this.draw('pixel', x + (i - 2) * 2 * z, y + 8 * z, 2 * z, 0x0c1320)
          this.draw('pixel', x + (i - 2) * 2 * z, y + 8 * z, z, blink ? 0xffe994 : lit ? 0x76edbd : 0x405465)
        }
      if (chosen) {
        this.marker.hidden = false
        this.marker.style.width = Math.max(22, z * 20) + 'px'
        this.marker.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`
      }
    }
    // Stessi raggi e stessa portata del cervello: uno per settore coperto da un occhio.
    if (this.rays && target) {
      // Raggi dalla forma a riposo: la deformazione non fa tremare la vista.
      const body = anatomy(target.genome.slice(0, target.cells.length))
      const length = body.range * cam.scale
      const { x, y } = cam.screen(lerp(target))
      for (const a of rayAngles(body.eyes)) {
        if (a === undefined) continue
        const angle = target.angle + a
        for (let r = length; r > 0; r -= Math.max(4, z * 2)) {
          this.draw(
            'pixel',
            x + Math.cos(angle) * r,
            y + Math.sin(angle) * r,
            Math.max(2, z),
            0xf0ffb3,
            r === length ? 1 : 0.65,
          )
        }
      }
    }
    // Prima tutte le ombre, poi i corpi: nessuna ombra cade sopra un'altra creatura.
    if (this.map && z >= 1.6)
      for (const c of creatures) {
        const { x, y } = cam.screen(lerp(c))
        const margin = z * 40
        if (x < -margin || y < -margin || x > w + margin || y > h + margin) continue
        drawShadow(this.draw, c, x, y, z, time, this.map.at(c.x, c.y), canvas)
      }
    this.hits.length = 0
    for (const c of creatures) {
      const { x, y } = cam.screen(lerp(c))
      const margin = z < 1.6 ? 16 * z : z * (17 + 10 * c.cells.length)
      if (x < -margin || y < -margin || x > w + margin || y > h + margin) continue
      if (z >= 1.6 && (x < 0 || y < 0 || x > w || y > h)) {
        const extent =
          z * c.growth * (17 + 6 * c.cells.reduce((r, p) => Math.max(r, Math.hypot(p.x, p.y)), 0))
        if (x < -extent || y < -extent || x > w + extent || y > h + extent) continue
      }
      this.hits.push({ x, y, id: c.id })
      const old = this.prev.get(c.id)
      const moving = !!old && (old.x !== c.x || old.y !== c.y)
      drawCreature(this.draw, c, x, y, z, time, false, moving)
      if (!this.egg && c.id === (cam.selected || this.hover)) {
        this.marker.hidden = false
        const span = c.cells.reduce((max, p) => Math.max(max, Math.hypot(6 * p.x, 6 * p.y)), 6)
        this.marker.style.width = Math.max(22, z * (2 * span + 15) * c.growth) + 'px'
        this.marker.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`
      }
    }
    // Nubi e precipitazioni passano sopra le creature.
    if (this.env) drawSky(this.draw, this.env, cam, time, w, h, this.current.storms)
    this.flashes = this.flashes.filter((f) => now - f.time < (f.kind ? 800 : 550))
    for (const f of this.flashes) {
      const { x, y } = cam.screen(f)
      if (f.kind === 'net' && f.guest && f.to) {
        const u = (now - f.time) / 800
        const close = Math.min(1, u * 3)
        const travel = Math.max(0, (u - 0.33) / 0.67) ** 2
        const cx = x + (f.to.x - x) * travel
        const cy = y + (f.to.y - y) * travel - Math.sin(Math.PI * travel) * 100
        const size = 1 - travel * 0.78
        if (u < 0.58) {
          for (let i = 0; i < 16; i++) {
            const a = (i * Math.PI) / 8 + u
            const r = 64 - 34 * close
            this.draw(
              'pixel',
              x + Math.cos(a) * r,
              y + Math.sin(a) * r,
              4,
              i % 2 ? 0xffffff : 0x76edbd,
              Math.min(1, (0.58 - u) * 5),
            )
          }
        }
        if (f.guest.kind === 'egg') this.draw('egg', cx, cy, 4 * size)
        else drawCreature(this.draw, f.guest, cx, cy, 2 * size, time, true)
        this.draw('netArt', cx - 18 * size + 72 * (1 - close), cy + 6 * size + 60 * (1 - close), 6 * size)
        continue
      }
      if (f.kind === 'shell') {
        // Frammenti di guscio che schizzano via e ricadono, più qualche goccia del colore della specie.
        const u = (now - f.time) / 800
        for (let i = 0; i < 12; i++) {
          const angle = i * 2.4 + f.x
          const reach = (9 + (i % 4) * 6) * z * (1 - (1 - u) ** 2)
          this.draw(
            i % 3 === 0 ? 'shard' : 'pixel',
            x + Math.cos(angle) * reach,
            y + Math.sin(angle) * reach * 0.8 + (16 * u * u - 12 * u) * z,
            (i % 3 ? 2 : 1) * z,
            i % 3 === 0 ? 0xffffff : i % 4 === 3 ? f.color : i % 2 ? 0xfffce5 : 0xbee9ec,
            Math.min(1, 2 * (1 - u)),
          )
        }
        continue
      }
      const u = (now - f.time) / 550
      for (let i = 0; i < 9; i++)
        this.draw(
          'pixel',
          x + Math.cos(i * 7) * u * 24 * z,
          y + Math.sin(i * 7) * u * 24 * z,
          z * 1.6,
          f.color,
          1 - u,
        )
    }
    for (let i = this.used; i < this.pool.length && this.pool[i].visible; i++) {
      this.pool[i].visible = false
      this.pool[i].texture = Texture.WHITE
    }
    this.app.render()
    // Evita che le texture delle stirpi scomparse restino sulla GPU.
    if (this.gels.size > 512)
      for (const [surface, texture] of this.gels) {
        if (this.visibleGels.has(surface)) continue
        this.gels.delete(surface)
        texture.destroy(true)
        if (this.gels.size <= 384) break
      }
    if (now - this.lastMini > 80) {
      this.minimap(this.current.dots ?? creatures)
      this.lastMini = now
    }
  }
  // Zona climatica al centro della vista, per la barra in alto.
  zone() {
    return this.env && zoneAt(this.env, this.cam)
  }
  private minimap(creatures: readonly (Point & { color: number })[]) {
    const ctx = this.mini.getContext('2d')!,
      { width: w, height: h } = this.mini,
      cam = this.cam
    ctx.drawImage(this.mapBase, 0, 0)
    ctx.fillStyle = '#06192f5c'
    ctx.fillRect(0, 0, w, h)
    for (const c of creatures) {
      ctx.fillStyle = '#' + c.color.toString(16).padStart(6, '0')
      ctx.fillRect(Math.floor((c.x * w) / W), Math.floor((c.y * h) / H), 1.5, 1.5)
    }
    const width = ((innerWidth / cam.scale) * w) / W,
      height = ((innerHeight / cam.scale) * h) / H
    ctx.lineWidth = 2
    ctx.strokeStyle = '#fffde6'
    drawViewport(ctx, (cam.x / W) * w, (cam.y / H) * h, width, height, w, h)
  }
}
