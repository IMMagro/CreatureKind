import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BODY_SCALE, radius, type Cell } from '../engine/body.ts'
import { ecology as E, HZ } from '../engine/config.ts'
import { forms } from '../engine/flora.ts'
import type { Creature, Simulation } from '../engine/simulation.ts'
import { delta, H, W, type Terrain } from '../engine/terrain.ts'

const organs: Record<string, number> = {
  core: 0xfff0c8,
  eye: 0xf4fbff,
  motor: 0xffcf46,
  gut: 0x85e34e,
  brain: 0xbb78f2,
  reserve: 0xffa552,
  meat: 0xff625a,
  signal: 0x50e3ff,
  armor: 0x8fa3b5,
  repro: 0xff9fd6,
  mouth: 0xd9434c,
}
const TOP = 7000
const up = new THREE.Vector3(0, 1, 0)
const m = new THREE.Matrix4(),
  p = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  s = new THREE.Vector3(),
  dir = new THREE.Vector3(),
  c = new THREE.Color(),
  hue = new THREE.Color()

class Batch {
  mesh: THREE.InstancedMesh
  n = 0
  owner: number[] = []
  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, top: number, shadow = true) {
    this.mesh = new THREE.InstancedMesh(geometry, material, top)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = shadow
    this.mesh.setColorAt(0, c)
  }
  start() {
    this.n = 0
  }
  add(id = 0) {
    if (this.n >= this.mesh.instanceMatrix.count) return
    this.owner[this.n] = id
    this.mesh.setMatrixAt(this.n, m.compose(p, q, s))
    this.mesh.setColorAt(this.n++, c)
  }
  end() {
    this.mesh.count = this.n
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor!.needsUpdate = true
    this.mesh.boundingSphere = null
  }
}

/** Quanto sporge ogni cellula sopra o sotto il piano del corpo. Per ora è solo di scena: il motore è ancora piatto. */
const lift = (cell: Cell, i: number) => (i ? radius(cell) * 0.75 * Math.sin(i * 2.4) : 0)

export type Placed = { id: number; at: THREE.Vector3; size: number; creature: Creature }

export class Life {
  group = new THREE.Group()
  placed = new Map<number, Placed>()
  readonly cells: Batch
  private skins: Batch
  private pupils: Batch
  private tails: Batch
  private spikes: Batch
  private plants: Batch[]
  private before = new Map<number, { x: number; y: number; angle: number; z?: number }>()
  private map: Terrain

  constructor(map: Terrain) {
    this.map = map
    const ball = new THREE.IcosahedronGeometry(1, 3)
    this.cells = new Batch(ball, new THREE.MeshStandardMaterial({ roughness: 0.38 }), TOP)
    this.skins = new Batch(
      ball,
      new THREE.MeshStandardMaterial({ roughness: 0.15, transparent: true, opacity: 0.34, depthWrite: false }),
      TOP,
      false,
    )
    this.skins.mesh.renderOrder = 1
    this.pupils = new Batch(ball, new THREE.MeshStandardMaterial({ roughness: 0.1 }), 2000, false)
    // Coda e spine puntano verso +Y e nascono alla base.
    this.tails = new Batch(new THREE.ConeGeometry(0.42, 2.2, 7).translate(0, 1.1, 0), new THREE.MeshStandardMaterial({ roughness: 0.5 }), 3000)
    this.spikes = new Batch(new THREE.ConeGeometry(0.2, 0.8, 6).translate(0, 0.4, 0), new THREE.MeshStandardMaterial({ roughness: 0.4 }), 3000)
    this.plants = [leaf(), bush(), bloom(), pads()].map(
      (g) => new Batch(g, new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide, vertexColors: true }), 3500),
    )
    for (const b of [this.cells, this.skins, this.pupils, this.tails, this.spikes, ...this.plants]) this.group.add(b.mesh)
  }

  /** Da chiamare prima di ogni passo del motore: da qui si interpola. */
  remember(sim: Simulation) {
    this.before.clear()
    for (const a of sim.creatures) this.before.set(a.id, { x: a.x, y: a.y, angle: a.angle, z: a.z })
  }

  /** Chi nuota sta alla quota del motore, chi è a terra poggia sul suolo. */
  private altitude(a: Creature, before: number | undefined, blend: number, x: number, y: number, size: number) {
    const floor = this.map.height(x, y) + size * 0.6
    if (a.z === undefined) return floor
    return Math.max(floor, (before ?? a.z) + (a.z - (before ?? a.z)) * blend)
  }

  draw(sim: Simulation, focus: THREE.Vector3, far: number, blend: number, time: number) {
    const batches = [this.cells, this.skins, this.pupils, this.tails, this.spikes]
    for (const b of batches) b.start()
    this.placed.clear()
    for (const a of sim.creatures) {
      const old = this.before.get(a.id) ?? a
      const x = old.x + delta(a.x - old.x, W) * blend,
        y = old.y + delta(a.y - old.y, H) * blend,
        angle = old.angle + Math.atan2(Math.sin(a.angle - old.angle), Math.cos(a.angle - old.angle)) * blend
      const dx = delta(x - focus.x, W),
        dy = delta(y - focus.z, H)
      if (dx * dx + dy * dy > far * far) continue
      const unit = BODY_SCALE * a.growth
      let reach = 0.5
      for (const cell of a.cells) reach = Math.max(reach, Math.hypot(cell.x, cell.y) + radius(cell))
      const size = reach * unit,
        z = this.altitude(a, old.z, blend, x, y, unit)
      const at = new THREE.Vector3(focus.x + dx, z, focus.z + dy)
      this.placed.set(a.id, { id: a.id, at, size, creature: a })
      const cos = Math.cos(angle),
        sin = Math.sin(angle)
      hue.set(a.color)
      const asleep = a.mood === 'Dorme'
      // Il centro del corpo serve a sapere da che parte è fuori.
      let mx = 0,
        my = 0
      for (const cell of a.cells) {
        mx += cell.x / a.cells.length
        my += cell.y / a.cells.length
      }
      a.cells.forEach((cell, i) => {
        const r = radius(cell),
          h = lift(cell, i)
        const px = at.x + (cos * cell.x - sin * cell.y) * unit,
          py = at.y + h * unit,
          pz = at.z + (sin * cell.x + cos * cell.y) * unit
        const beat = 1 + 0.04 * Math.sin(time * 3 + a.id + i)
        q.identity()
        p.set(px, py, pz)
        c.set(organs[cell.type] ?? 0xffffff)
        s.setScalar(unit * r * (cell.type === 'eye' ? 0.92 : 0.84) * beat)
        this.cells.add(a.id)
        c.copy(hue)
        s.setScalar(unit * r * 1.38 * beat)
        this.skins.add(a.id)
        const ox = cell.x - mx,
          oy = cell.y - my,
          far2 = Math.hypot(ox, oy) || 1
        dir.set((cos * ox - sin * oy) / far2, h * 0.5, (sin * ox + cos * oy) / far2).normalize()
        if (cell.type === 'eye') {
          p.addScaledVector(dir, unit * r * 0.66)
          c.set(asleep ? 0x7d8aa8 : 0x141a31)
          s.setScalar(unit * r * 0.52)
          this.pupils.add(a.id)
        } else if (cell.type === 'motor') {
          const wag = Math.sin(time * (asleep ? 1 : 9) + a.id + i) * (asleep ? 0.1 : 0.5)
          dir.applyAxisAngle(up, wag)
          q.setFromUnitVectors(up, dir)
          c.copy(hue).lerp(new THREE.Color(organs.motor), 0.45)
          s.setScalar(unit * r * 1.5)
          this.tails.add(a.id)
        } else if (cell.type === 'mouth' || (a.spines && i)) {
          const teeth = cell.type === 'mouth'
          const start = p.clone()
          for (const side of [-1, 1]) {
            const d = dir.clone().applyAxisAngle(up, side * 0.42)
            p.copy(start).addScaledVector(d, unit * r * 0.95)
            q.setFromUnitVectors(up, teeth ? dir : d)
            c.set(teeth ? 0xfff6dc : 0xdfe7ee)
            s.setScalar(unit * r * (a.biting && teeth ? 1.5 : 1))
            this.spikes.add(a.id)
          }
        }
      })
    }
    for (const b of batches) b.end()
  }

  /** Le piante stanno ferme: si ridispongono una volta al secondo o quando ci si sposta. */
  plant(sim: Simulation, focus: THREE.Vector3, far: number) {
    for (const b of this.plants) b.start()
    for (const f of sim.food) {
      const dx = delta(f.x - focus.x, W),
        dy = delta(f.y - focus.z, H)
      if (dx * dx + dy * dy > far * far) continue
      const h = this.map.height(f.x, f.y),
        n = Math.abs(Math.sin(f.x * 12.9898 + f.y * 78.233) * 43758.5453) % 1,
        g = f.gene ?? forms[2].gene
      const wet = h < 0,
        floats = wet && g.size < E.depth.afloat && g.aquatic >= 0.5
      // Forma dai tratti: foglioline a galla, arbusto se grande, rosetta se velenosa o spinosa, se no un ciuffo.
      const kind = floats ? 3 : wet ? 0 : g.size > 0.45 ? 1 : g.toxin + g.thorns > 0.5 ? 2 : 0
      const age = f.born === undefined ? 1 : Math.min(1, 0.35 + ((sim.tick - f.born) / HZ) * (g.grow / E.bushSeconds))
      const whole = f.growing ? 1 : 1 - 0.6 * (f.grazed ?? 0)
      p.set(focus.x + dx, floats ? -1 : h, focus.z + dy)
      q.setFromAxisAngle(up, n * 6.28)
      s.setScalar((8 + 16 * g.size) * (0.85 + 0.3 * ((n * 7) % 1)) * age * whole)
      // Le piante d'acqua arrivano dove il motore dice che si possono mangiare.
      if (wet && !floats) s.y = (Math.min(-h, E.depth.plant[0] + E.depth.plant[1] * g.size) / 1.9) * age * whole
      c.set(f.color ?? forms[2].color)
      this.plants[kind].add()
    }
    for (const b of this.plants) b.end()
  }
}

const shade = (g: THREE.BufferGeometry, low: number, high: number) => {
  const flat = g.index ? g.toNonIndexed() : g
  flat.computeVertexNormals()
  flat.computeBoundingBox()
  const { min, max } = flat.boundingBox!
  const at = flat.getAttribute('position'),
    tone = new Float32Array(at.count * 3)
  for (let i = 0; i < at.count; i++) tone.fill(low + ((high - low) * (at.getY(i) - min.y)) / (max.y - min.y || 1), i * 3, i * 3 + 3)
  flat.setAttribute('color', new THREE.BufferAttribute(tone, 3))
  flat.deleteAttribute('uv')
  return flat
}
/** Ciuffo di foglie piegate. */
function leaf() {
  const blades = Array.from({ length: 6 }, (_, i) => {
    const g = new THREE.ConeGeometry(0.16, 1.9, 4, 3).translate(0, 0.95, 0)
    const at = g.getAttribute('position')
    for (let k = 0; k < at.count; k++) at.setX(k, at.getX(k) + 0.2 * at.getY(k) ** 2)
    return shade(g.rotateY((i * Math.PI) / 3 + (i % 2) * 0.3), 0.45, 1.15)
  })
  return mergeGeometries(blades)
}
/** Arbusto: chioma tonda su un fusto corto. */
function bush() {
  return mergeGeometries([
    shade(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 6).translate(0, 0.45, 0), 0.3, 0.45),
    ...[
      [0, 1.35, 0, 0.72],
      [0.5, 1.05, 0.2, 0.5],
      [-0.42, 1.1, 0.3, 0.48],
      [0.02, 1.02, -0.5, 0.5],
    ].map(([x, y, z, r]) => shade(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z), 0.65, 1.15)),
  ])
}
/** Pianta a rosetta con un fiore. */
function bloom() {
  return mergeGeometries([
    ...Array.from({ length: 5 }, (_, i) =>
      shade(new THREE.SphereGeometry(0.5, 6, 4).scale(1, 0.22, 0.45).translate(0.5, 0.2, 0).rotateY((i * 2 * Math.PI) / 5), 0.5, 0.85),
    ),
    shade(new THREE.CylinderGeometry(0.05, 0.07, 1.2, 5).translate(0, 0.6, 0), 0.5, 0.8),
    shade(new THREE.IcosahedronGeometry(0.3, 1).translate(0, 1.3, 0), 1.3, 1.7),
  ])
}
/** Foglioline che galleggiano. */
function pads() {
  return mergeGeometries(
    Array.from({ length: 6 }, (_, i) =>
      shade(new THREE.CylinderGeometry(0.34, 0.3, 0.12, 8).translate(0.75 * Math.sqrt(i / 6) * Math.cos(i * 2.4), 0, 0.75 * Math.sqrt(i / 6) * Math.sin(i * 2.4)), 0.8, 1.1),
    ),
  )
}
