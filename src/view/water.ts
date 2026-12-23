import {
  BufferImageSource,
  Geometry,
  GlProgram,
  Mesh,
  RenderTexture,
  Shader,
  Sprite,
  State,
  type Application,
  type Texture,
  type WebGLRenderer,
} from 'pixi.js'
import { COLS, H, ROWS, W, rng, wrap, type Terrain } from '../engine/terrain.ts'
import type { Environment } from './environment.ts'
import { pondOf } from './terrain-pond.ts'
import { PATTERN, WaterClock, waterPattern } from './water-field.ts'
import { fragment, vertex } from './water-shader.ts'

type Camera = { x: number; y: number; z: number; scale: number }

/** Bordo in più, in pixel dello schermo, calcolato attorno alla vista mentre la telecamera si muove. */
const MARGIN = 96
/** Dopo quanti fotogrammi fermi si torna a calcolare solo ciò che si vede. */
const REST = 30

/** Scatti al secondo dell'acqua: pochi, come un'animazione disegnata a mano. */
const STEPS = 7

const plain = (
  resource: Uint8Array<ArrayBuffer>,
  width: number,
  height: number,
  format: 'rg8unorm' | 'r8unorm',
) =>
  new BufferImageSource({
    resource,
    width,
    height,
    format,
    scaleMode: 'nearest',
    alphaMode: 'no-premultiply-alpha',
  })

/**
 * Terreno e acqua animata in un solo passaggio, a un punto per pixel di terreno: lo sprite `view` lo
 * ingrandisce. Si ricalcola solo a ogni scatto dell'acqua o al variare della luce; se la vista scorre, il disegno
 * già fatto si sposta con lei finché il bordo in più (`MARGIN`) copre lo schermo. `render` è falso
 * se serve il ripiego a sprite.
 */
export class Water {
  private clock = new WaterClock()
  private ice?: BufferImageSource
  private zones?: Environment['zones']
  private iced = 0
  private frost = 0
  private mesh: Mesh<Geometry, Shader>
  private near: Texture
  private far: Texture
  private renderer: WebGLRenderer
  private target = RenderTexture.create({ width: 1, height: 1, scaleMode: 'nearest', dynamic: true })
  private view = new Sprite(this.target)
  private last = ''
  // Dove stava l'origine del mondo sullo schermo nell'ultimo calcolo e dove fu messo il disegno.
  private drawn = { left: 0, top: 0, x: 0, y: 0 }
  private before = { left: 0, top: 0 }
  private still = REST

  static create(app: Application, map: Terrain, near: Texture, far: Texture): Water | undefined {
    try {
      const renderer = app.renderer as WebGLRenderer
      if (renderer.context.webGLVersion < 2) return undefined
      const water = new Water(renderer, map, near, far)
      // Compilare subito dice se lo shader funziona, prima di rinunciare agli sprite.
      const { gl } = renderer
      renderer.shader.bind(water.mesh.shader!, true)
      const program = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram | null
      const ready = !!program && gl.getProgramParameter(program, gl.LINK_STATUS)
      renderer.shader.resetState()
      if (!ready) return undefined
      app.stage.addChildAt(water.view, 0)
      // Dopo una perdita di contesto il disegno intermedio va rifatto.
      app.canvas.addEventListener('webglcontextrestored', () => (water.last = ''))
      return water
    } catch (error) {
      console.warn('Acqua animata non disponibile', error)
      return undefined
    }
  }

  private constructor(renderer: WebGLRenderer, map: Terrain, near: Texture, far: Texture) {
    this.renderer = renderer
    this.near = near
    this.far = far
    const { size, cols, rows } = PATTERN
    const { mask, plants } = pondOf(map.tiles)
    const state = State.for2d()
    state.blend = false
    this.mesh = new Mesh({
      geometry: new Geometry({
        attributes: {
          aPosition: { buffer: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), format: 'float32x2' },
        },
        indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
      }),
      shader: new Shader({
        glProgram: GlProgram.from({ vertex, fragment, name: 'acqua' }),
        resources: {
          uTerrain: near.source,
          uMask: plain(mask, COLS, ROWS, 'rg8unorm'),
          uPond: plain(plants, COLS, ROWS, 'r8unorm'),
          uPattern: plain(waterPattern(rng(map.seed ^ 0x3a7e)), size * cols, size * rows, 'rg8unorm'),
          uIce: plain(new Uint8Array(4), 4, 1, 'r8unorm'),
          water: {
            uSize: { value: new Float32Array(2), type: 'vec2<f32>' },
            uOrigin: { value: new Float32Array(2), type: 'vec2<f32>' },
            uCells: { value: new Float32Array([4, 1]), type: 'vec2<f32>' },
            uTint: { value: new Float32Array(3), type: 'vec3<f32>' },
            uZoom: { value: 1, type: 'f32' },
            uFar: { value: 0, type: 'f32' },
            uStep: { value: 0, type: 'f32' },
            uSun: { value: 1, type: 'f32' },
            uIced: { value: 0, type: 'f32' },
          },
        },
      }),
      state,
    })
  }

  render(
    cam: Camera,
    w: number,
    h: number,
    seconds: number,
    tint: number,
    sun: number,
    env?: Environment,
  ): boolean {
    if (this.renderer.context.isLost) return true
    this.freeze(env)
    // Stesso arrotondamento dello sprite centrato: lo sfondo non si sposta rispetto a prima.
    const { z } = cam
    const tw = W * cam.scale,
      th = H * cam.scale
    const left = wrap(Math.round(w / 2 - cam.x * cam.scale + tw / 2) - tw / 2, tw) - tw
    const top = wrap(Math.round(h / 2 - cam.y * cam.scale + th / 2) - th / 2, th) - th
    // Pixel dello schermo per punto calcolato: mai più fitto dello schermo.
    const far = z < 1
    const dot = far ? Math.max(1, 2 * z) : z
    const exact = !far || z >= 0.5
    const { before, drawn } = this
    this.still = left === before.left && top === before.top ? this.still + 1 : 0
    before.left = left
    before.top = top
    const step = Math.floor(this.clock.advance(seconds, performance.now()) * STEPS)
    const key = [z, w, h, step, tint, sun.toFixed(2), this.frost].join()
    if (key === this.last) {
      const dx = left - drawn.left,
        dy = top - drawn.top
      const x = drawn.x + dx,
        y = drawn.y + dy
      const covers = x <= 0 && y <= 0 && x + this.target.width * dot >= w && y + this.target.height * dot >= h
      // Senza corrispondenza esatta fra punti e terreno vale solo uno spostamento di pixel interi.
      if (covers && (exact || (Number.isInteger(dx) && Number.isInteger(dy)))) {
        this.view.position.set(x, y)
        return true
      }
    }
    this.last = key
    const margin = this.still < REST ? Math.ceil(MARGIN / dot) : 0
    const col = (exact ? Math.floor(-left / dot) : 0) - margin,
      row = (exact ? Math.floor(-top / dot) : 0) - margin
    const width = Math.ceil(w / dot) + 1 + 2 * margin,
      height = Math.ceil(h / dot) + 1 + 2 * margin
    drawn.left = left
    drawn.top = top
    drawn.x = exact ? left + col * dot : -margin
    drawn.y = exact ? top + row * dot : -margin
    this.view.position.set(drawn.x, drawn.y)
    if (this.target.width !== width || this.target.height !== height) this.target.resize(width, height)
    this.view.scale.set(dot)
    const { resources } = this.mesh.shader!
    const source = (far ? this.far : this.near).source
    if (resources.uTerrain !== source) resources.uTerrain = source
    const u = resources.water.uniforms
    const originX = exact ? -col : left + margin,
      originY = exact ? -row : top + margin
    // Lo shader vuole coordinate positive: se il bordo passa la cucitura si parte da un mondo più indietro.
    u.uOrigin[0] = originX > 0 ? originX - tw / dot : originX
    u.uOrigin[1] = originY > 0 ? originY - th / dot : originY
    u.uSize[0] = width
    u.uSize[1] = height
    u.uZoom = z / dot
    u.uFar = far ? 1 : 0
    u.uStep = step
    u.uSun = sun
    u.uTint[0] = (tint >> 16) / 255
    u.uTint[1] = ((tint >> 8) & 255) / 255
    u.uTint[2] = (tint & 255) / 255
    u.uIced = this.iced
    this.mesh.scale.set(width, height)
    this.renderer.render({ container: this.mesh, target: this.target })
    return true
  }

  // Le zone cambiano con gli snapshot: la griglia si ricarica solo quando ne arriva una nuova.
  private freeze(env?: Environment) {
    if (!env || env.zones === this.zones) return
    this.zones = env.zones
    const { resources } = this.mesh.shader!
    if (this.ice?.width !== env.cols || this.ice.height !== env.rows) {
      this.ice?.destroy()
      this.ice = plain(new Uint8Array(env.cols * env.rows), env.cols, env.rows, 'r8unorm')
      resources.uIce = this.ice
      resources.water.uniforms.uCells.set([env.cols, env.rows])
    }
    const data = this.ice!.resource as Uint8Array
    let changed = false
    this.iced = 0
    env.zones.forEach((zone, i) => {
      const v = zone.ice ? 255 : 0
      if (v) this.iced = 1
      if (data[i] !== v) changed = true
      data[i] = v
    })
    if (!changed) return
    this.ice!.update()
    this.frost++
  }
}
