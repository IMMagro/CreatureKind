import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import '@fontsource/jersey-10/latin-400.css'
import './preview.css'
import { DAY, HZ, light, UNITS_PER_MM } from '../engine/config.ts'
import { Simulation } from '../engine/simulation.ts'
import { Terrain } from '../engine/terrain.ts'
import { Ground, sea } from './ground.ts'
import { Life } from './life.ts'

const $ = (id: string) => document.getElementById(id)!
const FAR = 1500

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas: $('world') as HTMLCanvasElement, antialias: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15

  const map = new Terrain(42)
  // Un mondo nuovo con le leggi più recenti, più un gruppo di creature già evolute: così si vedono subito corpi diversi.
  const sim = new Simulation(map, 'primordial')
  const guests = new Simulation(map, 'mature')
  for (const a of [...guests.creatures].filter((_, i) => i % 3 === 0)) {
    const taken = guests.capture(a.id)
    if (taken) sim.release(taken, a.x, a.y)
  }
  // Un secondo di vita: ognuno prende la sua quota.
  for (let i = 0; i < HZ; i++) sim.step()
  const scene = new THREE.Scene()
  const fog = new THREE.Fog(0xbfe6ee, 500, FAR)
  scene.fog = fog
  const camera = new THREE.PerspectiveCamera(48, 1, 1, 4000)
  const controls = new OrbitControls(camera, renderer.domElement)
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.08, minDistance: 40, maxDistance: 1100, screenSpacePanning: false })

  const dome = new THREE.HemisphereLight(0xdff4ff, 0x3a5a48, 1.5)
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 420, bottom: -420, near: 50, far: 1800 })
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 1.5
  const ground = new Ground(map),
    water = sea(),
    life = new Life(map)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.018, 8, 64).rotateX(Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffe36b, transparent: true, opacity: 0.75, depthTest: false }),
  )
  ring.visible = false
  scene.add(dome, sun, sun.target, ground.group, water, life.group, ring)

  // Si parte da una creatura nell'acqua bassa vicino alla riva, dove si vedono insieme sponda e fondale.
  const first =
    sim.creatures
      .filter((a) => map.at(a.x, a.y) === 1 && map.height(a.x, a.y) > -45)
      .sort((a, b) => b.cells.length - a.cells.length)[0] ?? sim.creatures[0]
  let selected = first.id,
    following = false
  controls.target.set(first.x, 0, first.y)
  camera.position.set(first.x + 170, 150, first.y + 260)

  let paused = false,
    clock = 0,
    seconds = 0,
    planted = -1
  const last = new THREE.Vector3(Infinity)
  const size = () => {
    renderer.setPixelRatio(0.3)
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
  }
  addEventListener('resize', size)
  size()

  /** Porta la telecamera a un angolo e a una distanza dati, restando sul punto guardato. */
  let goal: { tilt: number; distance: number; height: number } | undefined
  const view = (tilt: number, distance: number, height = 0) => (goal = { tilt, distance, height })
  controls.addEventListener('start', () => (goal = undefined))
  $('top').onclick = () => view(0.05, 520)
  $('side').onclick = () => view(1.32, 300, 20)
  $('under').onclick = () => {
    // Sott'acqua serve profondità: si va dalla creatura più vicina che nuota dove l'acqua è alta.
    const here = controls.target
    const place = [...sim.creatures]
      .filter((a) => (a.z ?? 0) < -28 && map.height(a.x, a.y) < -60)
      .sort((a, b) => Math.hypot(a.x - here.x, a.y - here.z) - Math.hypot(b.x - here.x, b.y - here.z))[0]
    if (!place) return
    pick(place.id)
    following = true
    show()
    // Si guarda dal lato in cui l'acqua resta profonda, altrimenti la telecamera finisce contro la riva.
    let turn = 0,
      deepest = Infinity
    for (let a = 0; a < 6.28; a += 0.26) {
      const depth = Math.max(...[60, 110].map((d) => map.height(place.x + Math.sin(a) * d, place.y + Math.cos(a) * d)))
      if (depth < deepest) [deepest, turn] = [depth, a]
    }
    const depth = place.z ?? -50
    controls.target.set(place.x, depth, place.y)
    camera.position.set(place.x + Math.sin(turn) * 105, Math.min(-14, depth + 8), place.y + Math.cos(turn) * 105)
    goal = undefined
  }
  const show = () => {
    $('follow').setAttribute('aria-pressed', String(following))
    $('pause').setAttribute('aria-pressed', String(paused))
  }
  $('follow').onclick = () => {
    following = !following
    show()
  }
  $('pause').onclick = () => {
    paused = !paused
    show()
  }
  const pick = (id: number) => {
    selected = id
  }
  const ray = new THREE.Raycaster()
  let down = { x: 0, y: 0 }
  const canvas = renderer.domElement
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }))
  canvas.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return
    ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2), camera)
    // Un corpo è piccolo da lontano: conta la distanza del raggio dal suo centro, con un minimo di tolleranza.
    let best = Infinity,
      hit = 0
    for (const b of life.placed.values()) {
      const away = ray.ray.distanceToPoint(b.at),
        depth = b.at.distanceTo(camera.position)
      if (away < Math.max(b.size, depth * 0.025) && depth < best) [best, hit] = [depth, b.id]
    }
    if (hit) {
      pick(hit)
      following = true
      show()
    }
  })
  const keys = new Set<string>()
  addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()))
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()))
  addEventListener('blur', () => keys.clear())

  const night = { sky: new THREE.Color(0x16244a), sea: new THREE.Color(0x0a2038) },
    noon = { sky: new THREE.Color(0xbfe6ee), sea: new THREE.Color(0x2b8c9c) },
    sky = new THREE.Color()
  const forward = new THREE.Vector3(),
    move = new THREE.Vector3(),
    offset = new THREE.Vector3(),
    polar = new THREE.Spherical()

  const step = 1 / HZ
  let then = performance.now()
  function frame(now: number) {
    const dt = Math.min(0.1, (now - then) / 1000)
    then = now
    seconds += dt
    if (!paused) {
      clock += dt
      // Al massimo due passi per fotogramma: su un computer lento il mondo rallenta, non si blocca.
      for (let n = 0; clock >= step; n++) {
        if (n === 2) {
          clock = 0
          break
        }
        life.remember(sim)
        sim.step()
        clock -= step
      }
    }
    // Spostarsi con i tasti, nel verso in cui si guarda.
    const go = (a: string, b: string) => +(keys.has(a) || keys.has(b))
    const ahead = go('w', 'arrowup') - go('s', 'arrowdown'),
      side = go('d', 'arrowright') - go('a', 'arrowleft')
    if (ahead || side) {
      following = false
      show()
      camera.getWorldDirection(forward).setY(0).normalize()
      move.set(-forward.z, 0, forward.x).multiplyScalar(side).addScaledVector(forward, ahead)
      move.multiplyScalar(dt * Math.max(90, camera.position.distanceTo(controls.target)))
      controls.target.add(move)
      camera.position.add(move)
    }
    life.draw(sim, controls.target, FAR, paused ? 1 : clock / step, seconds)
    const target = life.placed.get(selected)
    if (following && target) {
      move.copy(target.at).sub(controls.target).multiplyScalar(1 - Math.exp(-5 * dt))
      controls.target.add(move)
      camera.position.add(move)
    }
    if (goal) {
      const t = 1 - Math.exp(-4 * dt)
      if (!following) {
        const rise = (goal.height - controls.target.y) * t
        controls.target.y += rise
        camera.position.y += rise
      }
      polar.setFromVector3(offset.copy(camera.position).sub(controls.target))
      polar.phi += (goal.tilt - polar.phi) * t
      polar.radius += (goal.distance - polar.radius) * t
      camera.position.copy(controls.target).add(offset.setFromSpherical(polar))
      if (Math.abs(polar.phi - goal.tilt) < 0.01 && Math.abs(polar.radius - goal.distance) < 2) goal = undefined
    }
    controls.update()
    // La telecamera non entra nel suolo.
    const floor = map.height(camera.position.x, camera.position.z) + 10
    if (camera.position.y < floor) camera.position.y = floor

    const lit = light(sim.tick),
      wet = camera.position.y < 0
    const bright = 0.16 + 0.84 * lit
    sky.copy(wet ? night.sea : night.sky).lerp(wet ? noon.sea : noon.sky, lit)
    fog.color.copy(sky)
    fog.near = wet ? 60 : 500
    fog.far = wet ? 620 : FAR
    scene.background = sky
    dome.intensity = 0.55 + 1.0 * lit
    sun.intensity = 2.7 * bright
    sun.color.set(0x9fb7ff).lerp(new THREE.Color(0xfff1d6), lit)
    sun.target.position.copy(controls.target)
    sun.position.copy(controls.target).add(offset.set(-380, 720, 300))
    ground.follow(controls.target, FAR)
    water.position.set(controls.target.x, 0, controls.target.z)
    const u = (water.material as THREE.ShaderMaterial).uniforms
    u.time.value = seconds
    u.day.value = lit
    u.sky.value.copy(night.sky).lerp(noon.sky, lit)
    u.sun.value.copy(offset).normalize()
    const second = Math.floor(sim.tick / HZ)
    if (second !== planted || last.distanceTo(controls.target) > 60) {
      planted = second
      last.copy(controls.target)
      life.plant(sim, controls.target, FAR)
    }
    ring.visible = !!target
    if (target) {
      ring.position.copy(target.at)
      ring.scale.setScalar(target.size * 1.35 + 3)
      $('name').textContent = target.creature.species
      $('mood').textContent = target.creature.mood
      $('cells').textContent = `${target.creature.cells.length} cellule, energia ${Math.round(target.creature.energy)}%`
      const z = target.creature.z ?? 0
      $('depth').textContent = z < 0 ? `a ${(-z / UNITS_PER_MM).toFixed(1).replace('.', ',')} mm di profondità` : 'a terra'
    } else if (!sim.creatures.some((a) => a.id === selected)) selected = life.placed.keys().next().value ?? 0
    const hour = ((sim.tick / (HZ * DAY)) * 24 + 6) % 24
    $('hour').textContent = `${String(Math.floor(hour)).padStart(2, '0')}:00`
    $('count').textContent = `${sim.creatures.length} creature`
    renderer.render(scene, camera)
    requestAnimationFrame(frame)
  }
  life.remember(sim)
  show()
  $('loading').remove()
  requestAnimationFrame(frame)
  // Per le foto di controllo.
  Object.assign(globalThis, { preview: { sim, controls, camera, view, renderer } })
}
setTimeout(() => {
  try {
    start()
  } catch (error) {
    console.error(error)
    $('loading').textContent = 'Questo dispositivo non riesce a mostrare il 3D.'
  }
}, 30)
