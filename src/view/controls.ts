import { W, H, type Point } from '../engine/terrain.ts'
import type { Scene } from './scene.ts'

/** Trasforma la rotella in livelli di zoom: -1, 0 o 1 per evento. Una tacca di mouse vale un livello,
 * i piccoli spostamenti di un trackpad si sommano finché non ne valgono uno. */
export function wheel() {
  let sum = 0,
    last = -Infinity
  return ({ deltaY, deltaMode, ctrlKey, timeStamp }: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey' | 'timeStamp'>) => {
    if (!deltaY) return 0
    // Righe e pagine in pixel; con Ctrl arriva il pizzico del trackpad, che ha passi molto più piccoli.
    const delta = deltaY * (deltaMode === 1 ? 30 : deltaMode === 2 ? 400 : 1) * (ctrlKey ? 3 : 1)
    const idle = timeStamp - last > 250
    last = timeStamp
    if (idle || delta * sum < 0) sum = 0
    sum += delta
    // Una tacca isolata può valere poco più di 50 pixel, secondo il sistema e l'ingrandimento.
    if (Math.abs(sum) < (idle ? 50 : 80)) return 0
    sum = 0
    return -Math.sign(delta)
  }
}

export function navigation(scene: Scene, click: (x: number, y: number) => void, home: Point) {
  const cam = scene.cam
  const canvas = document.querySelector<HTMLCanvasElement>('#world')!
  const mini = document.querySelector<HTMLCanvasElement>('#mini')!
  const fingers = new Map<number, Point>()
  let origin: Point,
    drag = false,
    span = 0
  const distance = () => {
    const [a, b] = fingers.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  canvas.onpointerdown = (e) => {
    if (e.button) return
    canvas.setPointerCapture(e.pointerId)
    origin = { x: e.clientX, y: e.clientY }
    fingers.set(e.pointerId, origin)
    drag = fingers.size > 1
    if (drag) span = distance()
  }
  canvas.onpointermove = (e) => {
    const x = e.clientX,
      y = e.clientY
    const old = fingers.get(e.pointerId)
    scene.hover = old ? 0 : scene.hit(x, y)
    scene.hoverEgg = old || scene.hover ? 0 : scene.hitEgg(x, y)
    canvas.style.cursor = old
      ? 'grabbing'
      : canvas.dataset.tool !== 'observe'
        ? 'var(--net)'
        : scene.hover || scene.hoverEgg
          ? 'pointer'
          : canvas.dataset.tool === 'observe'
            ? 'grab'
            : 'var(--net)'
    if (!old) return
    fingers.set(e.pointerId, { x, y })
    if (fingers.size > 1) {
      const d = distance()
      if (Math.abs(d - span) > 25) {
        const [a, b] = fingers.values()
        cam.zoom(Math.sign(d - span), (a.x + b.x) / 2, (a.y + b.y) / 2)
        span = d
      }
    } else if (drag || Math.hypot(x - origin.x, y - origin.y) > 4) {
      drag = true
      cam.follow = false
      cam.center({ x: cam.x - (x - old.x) / cam.scale, y: cam.y - (y - old.y) / cam.scale })
    }
  }
  canvas.onpointerup = (e) => {
    if (!fingers.delete(e.pointerId)) return
    if (!drag) click(e.clientX, e.clientY)
    canvas.style.cursor = canvas.dataset.tool === 'observe' ? 'grab' : 'var(--net)'
  }
  canvas.onpointercancel = (e) => {
    fingers.delete(e.pointerId)
    drag = true
  }
  canvas.onpointerleave = () => (scene.hover = scene.hoverEgg = 0)
  const level = wheel()
  canvas.onwheel = (e) => {
    e.preventDefault()
    const way = level(e)
    if (way) cam.zoom(way, e.clientX, e.clientY)
  }
  function jump(e: PointerEvent) {
    const box = mini.getBoundingClientRect()
    cam.follow = false
    cam.center({ x: ((e.clientX - box.x) * W) / box.width, y: ((e.clientY - box.y) * H) / box.height })
  }
  mini.onpointerdown = (e) => {
    mini.setPointerCapture(e.pointerId)
    jump(e)
  }
  mini.onpointermove = (e) => {
    if (mini.hasPointerCapture(e.pointerId)) jump(e)
  }
  document.querySelector<HTMLButtonElement>('#plus')!.onclick = () => cam.zoom(1)
  document.querySelector<HTMLButtonElement>('#minus')!.onclick = () => cam.zoom(-1)
  document.querySelector<HTMLButtonElement>('#focus')!.onclick = () => {
    cam.z = innerWidth < 1100 ? 2 : 3
    if (cam.selected) cam.follow = true
    else cam.center(home)
  }
}
