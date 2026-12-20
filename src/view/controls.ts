import { W, H, type Point } from '../engine/terrain.ts'
import type { Scene } from './scene.ts'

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
    fingers.delete(e.pointerId)
    if (!drag) click(e.clientX, e.clientY)
    canvas.style.cursor = canvas.dataset.tool === 'observe' ? 'grab' : 'var(--net)'
  }
  canvas.onpointercancel = (e) => {
    fingers.delete(e.pointerId)
    drag = true
  }
  canvas.onpointerleave = () => (scene.hover = scene.hoverEgg = 0)
  canvas.onwheel = (e) => {
    e.preventDefault()
    cam.zoom(-Math.sign(e.deltaY), e.clientX, e.clientY)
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
