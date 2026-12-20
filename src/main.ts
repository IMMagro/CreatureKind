import '@fontsource/jersey-10/latin.css'
import '@fontsource-variable/nunito-sans'
import './style.css'
import { Terrain } from './engine/terrain.ts'
import { DAY, HZ, light, ecology } from './engine/config.ts'
import type { Creature } from './engine/simulation.ts'
import type { Command, Snapshot, Speed, Tool } from './protocol.ts'
import { Scene } from './view/scene.ts'
import { art, cellNames, disc, drawCreature } from './view/cells.ts'
import { icons, icon } from './view/icons.ts'
import { navigation } from './view/controls.ts'
import { Ambience } from './view/audio.ts'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const all = (s: string) => document.querySelectorAll<HTMLElement>(s)
const write = (s: string, value: string | number) => {
  const el = $(s)
  if (el.textContent !== String(value)) el.textContent = String(value)
}
all('[data-icon]').forEach((i) => (i.innerHTML = icon(i.dataset.icon!)))
const favicon = document.createElement('link')
favicon.rel = 'icon'
favicon.href = icons.logo
document.head.append(favicon)

const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
const send = (command: Command) => worker.postMessage(command)
const audio = new Ambience()
const scene = new Scene(),
  cam = scene.cam
const seedParam = new URLSearchParams(location.search).get('seed')
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]
const seed = seedParam === null ? randomSeed() : Number(seedParam) >>> 0
const home = { x: 0, y: 0 }
let frame: Snapshot,
  speed: Speed = 1,
  lastSpeed: Speed = 1,
  tool: Tool = 'observe'
let panel = '',
  messageTimer = 0
let day = 0,
  previous = new Set<string>(),
  lastJournalBirths = 0
const cooldown = ecology.cooldownSeconds
const until: Record<Tool, number> = { observe: 0, feed: 0, touch: 0, seed: 0 }
let actionPoint = { x: 0, y: 0 }
function toast(text: string) {
  write('output', text)
  $('output').hidden = false
  clearTimeout(messageTimer)
  messageTimer = window.setTimeout(() => ($('output').hidden = true), 2000)
}
function show(next = '') {
  panel = next
  $('aside').hidden = !next
  $('aside').scrollTop = 0
  all('section').forEach((el) => (el.hidden = el.id !== next))
  if (next !== 'inspect') {
    cam.selected = 0
    cam.follow = false
    scene.rays = false
  }
}
function selectTool(t: Tool) {
  tool = t
  show()
  $('#world').dataset.tool = t
  all('[data-tool]').forEach((el) => {
    el.classList.toggle('active', el.dataset.tool === t)
    el.setAttribute('aria-pressed', String(el.dataset.tool === t))
  })
}
function click(x: number, y: number) {
  if (tool === 'observe') {
    const id = scene.hit(x, y)
    if (!id) {
      show()
      return
    }
    const c = frame.creatures.find((c) => c.id === id)
    if (!c) return
    cam.selected = id
    cam.follow = false
    show('inspect')
    inspect(c, true)
    audio.ping()
  } else {
    if (until[tool] > performance.now()) return toast('Strumento in ricarica')
    show()
    actionPoint = cam.world(x, y)
    send({ tool, ...actionPoint })
  }
}
function inspect(c: Creature, initial = false) {
  if (initial) {
    $('#sight').hidden = !c.cells.some((c) => c.type === 'eye')
    $('#sight').classList.toggle('on', scene.rays)
    write('#number', '#' + c.id)
    write('#latin', c.species)
    write('#gen', c.generation)
    write('#parent', c.parent ? '#' + c.parent : 'Fondatore')
    $('#cells').innerHTML = Array.from(
      new Set(c.cells.map((c) => c.type)),
      (k) =>
        `<span><img alt="" src="${art[k].toDataURL()}">${cellNames[k]} ×${c.cells.filter((v) => v.type === k).length}</span>`,
    ).join('')
  }
  write('#age', Math.floor(c.age) + ' s')
  write('#mood', c.mood)
  for (const [name, value] of [
    ['energy', c.energy],
    ['water', c.hydration],
  ] as const) {
    write('#' + name, Math.round(value) + '%')
    $('#' + name + 'Bar').style.width = value + '%'
  }
  const ctx = $<HTMLCanvasElement>('#portrait').getContext('2d')!
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, 160, 128)
  drawCreature(
    (key, x, y, scale, color = 0xffffff, alpha = 1) => {
      ctx.globalAlpha = alpha
      ctx.fillStyle = '#' + color.toString(16).padStart(6, '0')
      if (key === 'pixel') ctx.fillRect(x - scale / 2, y - scale / 2, scale, scale)
      else if (key === 'disc') {
        ctx.beginPath()
        ctx.arc(x, y, (disc.width * scale) / 2, 0, 2 * Math.PI)
        ctx.fill()
      } else {
        const w = art[key].width * scale,
          h = art[key].height * scale
        ctx.drawImage(art[key], x - w / 2, y - h / 2, w, h)
      }
    },
    { ...c, angle: 0 },
    80,
    64,
    4,
    frame.tick / HZ,
  )
}
function setSpeed(next: Speed) {
  speed = next
  if (speed) lastSpeed = speed
  send({ speed })
  const pause = $('#pause')
  pause.innerHTML = icon(speed ? 'pause' : 'play')
  pause.title = speed ? 'Pausa (Spazio)' : 'Riprendi (Spazio)'
  pause.setAttribute('aria-label', speed ? 'Pausa' : 'Riprendi')
  pause.classList.toggle('active', !speed)
  all('[data-speed]').forEach((el) => el.classList.toggle('active', Number(el.dataset.speed) === speed))
}
function note(text: string) {
  const el = document.createElement('p')
  const date = document.createElement('b')
  date.textContent = 'Giorno ' + day + ' · ' + Math.floor((frame.tick / HZ) % DAY) + ' s'
  el.append(date, text)
  $('#entries').prepend(el)
  if ($('#entries').childElementCount > 80) $('#entries').lastElementChild?.remove()
}
function update(s: Snapshot) {
  const first = !frame
  frame = s
  scene.accept(s, map)
  if (first) {
    home.x = cam.x
    home.y = cam.y
    $('#loading').hidden = true
  }
  const today = Math.floor(s.tick / (HZ * DAY)) + 1
  const species = new Set(s.creatures.map((c) => c.species))
  if (day !== today) {
    day = today
    write('#day', day)
    note(
      first
        ? `Ho contato ${s.creatures.length} creature di ${species.size} specie lungo le rive.`
        : `All'alba restano ${s.creatures.length} creature. Le specie vive sono ${species.size}.`,
    )
  }
  if (!first) {
    for (const name of species) if (!previous.has(name)) note('È comparsa una nuova specie, ' + name + '.')
    for (const name of previous)
      if (!species.has(name)) note('È scomparsa l’ultima creatura della specie ' + name + '.')
  }
  if (s.births > lastJournalBirths) {
    if (!lastJournalBirths) note('Prima divisione osservata sulle rive.')
    if (Math.floor(s.births / 500) > Math.floor(lastJournalBirths / 500))
      note('Ho registrato ' + s.births + ' nascite.')
    lastJournalBirths = s.births
    const baby = s.creatures.findLast((c) => c.age < 0.5 && c.parent)
    if (baby) {
      const p = cam.screen(baby)
      audio.ping(Math.max(0, 1 - Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2) / 600))
    }
  }
  previous = species
  const night = light(s.tick) < 0.32
  if (night !== !!$('#dayIcon').querySelector('.moon')) $('#dayIcon').innerHTML = icon(night ? 'moon' : 'sun')
  write('#population', s.creatures.length)
  write('#species', species.size)
  write('#births', s.births)
  write('#deaths', s.deaths)
  if (cam.selected) {
    const c = s.creatures.find((c) => c.id === cam.selected)
    if (c) inspect(c)
    else {
      show()
      toast('La creatura ha concluso il suo ciclo di vita.')
    }
  }
  if (s.action) {
    const { ok, tool: t } = s.action
    if (ok) {
      scene.flash(actionPoint, 0xa3ffbb)
      until[t] = performance.now() + cooldown[t] * 1000
      audio.ping()
      if (t === 'seed') note('Ho introdotto una creatura nel mondo.')
    } else
      toast(t === 'touch' ? 'Nessuna creatura nelle vicinanze' : 'Risorse insufficienti. Riprova tra poco.')
  }
  audio.update(s.tick, s.creatures.length)
}

function follow() {
  if (cam.selected) cam.follow = !cam.follow
}
$('#follow').onclick = follow
$('#sight').onclick = () => {
  scene.rays = !scene.rays
  $('#sight').classList.toggle('on', scene.rays)
}
$('#pause').onclick = () => setSpeed(speed ? 0 : lastSpeed)
$('#close').onclick = () => show()
all('[data-panel]').forEach(
  (el) => (el.onclick = () => show(panel === el.dataset.panel ? '' : el.dataset.panel)),
)
all('[data-tool]').forEach((el) => (el.onclick = () => selectTool(el.dataset.tool as Tool)))
all('[data-speed]').forEach((el) => (el.onclick = () => setSpeed(Number(el.dataset.speed) as Speed)))
const number = (s: string) => $<HTMLInputElement>(s).valueAsNumber
all('input[type=range]').forEach((el) => (el.oninput = () => audio.set(number('#music'), number('#sounds'))))
$<HTMLInputElement>('#seed').value = String(seed)
function restart(seed: number) {
  const url = new URL(location.href)
  url.searchParams.set('seed', String(seed))
  location.assign(url)
}
$('form').onsubmit = (e) => {
  e.preventDefault()
  restart(number('#seed'))
}
$('#new').onclick = () => restart(randomSeed())
window.onkeydown = (e) => {
  if (!frame) return
  if (e.key === 'Escape') {
    selectTool('observe')
    return
  }
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.altKey || e.metaKey) return
  const key = e.key.toLowerCase()
  if (key === ' ') {
    e.preventDefault()
    if (!e.repeat) $('#pause').click()
  }
  if (key === 'f') follow()
  if (['1', '2', '3'].includes(key)) setSpeed(([1, 2, 10] as const)[Number(key) - 1])
  if (key === 'd') $('[data-panel=journal]').click()
  if (key === '?') $('[data-panel=help]').click()
  if (key === '+' || key === '-') cam.zoom(key === '+' ? 1 : -1)
}

const tools = Array.from(all('[data-tool]'))
function loop(now: number) {
  scene.render(now, !speed)
  if (panel === 'inspect') write('#follow', cam.follow ? 'Smetti di seguire' : 'Segui')
  for (const el of tools) {
    const t = el.dataset.tool as Tool
    if (!until[t]) continue
    const left = Math.max(0, until[t] - now)
    el.style.setProperty('--cool', left / (10 * cooldown[t]) + '%')
    if (!left) until[t] = 0
  }
  requestAnimationFrame(loop)
}
function error() {
  write('#loading', 'Impossibile avviare il mondo. Ricarica la pagina.')
  $('#loading').hidden = false
}
worker.onerror = error
selectTool('observe')
navigation(scene, click, home)
const map = new Terrain(seed)
scene
  .init(map)
  .then(() => {
    worker.onmessage = ({ data }: MessageEvent<Snapshot>) => update(data)
    send({ start: seed })
    requestAnimationFrame(loop)
  })
  .catch((e) => {
    error()
    console.error(e)
  })
