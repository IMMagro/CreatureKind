import type { Ware } from '../market.ts'
import { drawPortrait } from './cells.ts'
import { eggPortrait } from './eggs.ts'
import * as props from './market-props.ts'
import { foreground, hills, sky, street, village, type Hour } from './market-scenery.ts'
import { calm } from './motion.ts'

/** La via del mercato: una bancarella per annuncio, la bacheca e il posto del giocatore. Qui si disegna
 * soltanto; pulsanti, testi e scorrimento sono in market.ts. Le misure sono in pixel d'arte. */
export type Stand = {
  key: string
  kind: 'board' | 'empty' | 'stall'
  x: number
  w: number
  h: number
  // Solo per le bancarelle con qualcuno dietro il banco.
  seller?: string
  ware?: Ware
}
type Prop = { name: string; x: number; back: boolean }

const PITCH = 142
const STALL = { w: 116, h: 136 }
// Tinte dei tendoni: ogni venditore ha sempre la sua.
const AWNINGS = [0xd9534b, 0x3f7fd6, 0xdcae3a, 0x8a56d6, 0xdc5596, 0x4c9e4a, 0xe07b3c]
const hash = (s: string) => {
  let h = 7
  for (const c of s) h = (h * 31 + c.codePointAt(0)!) >>> 0
  return h
}

export function hourNow(now = new Date()): Hour {
  const h = now.getHours() + now.getMinutes() / 60
  return h >= 7 && h < 17.5 ? 'day' : h >= 17.5 && h < 20.5 ? 'dusk' : 'night'
}

/** Mette in fila bacheca, posto del giocatore e annunci. Restituisce anche la lunghezza della via. */
export function arrange(
  own: { seller: string; ware: Ware } | undefined,
  listings: { id: number; seller: string; ware: Ware }[],
) {
  const stands: Stand[] = [{ key: 'board', kind: 'board', x: 18, w: 72, h: 78 }]
  stands.push({ key: 'own', kind: own ? 'stall' : 'empty', x: 112, ...STALL, ...own })
  let x = 112 + PITCH + 12
  for (const { id, seller, ware } of listings) {
    stands.push({ key: String(id), kind: 'stall', x, ...STALL, seller, ware })
    x += PITCH
  }
  return { stands, width: x + 70 }
}

export class MarketScene {
  hour: Hour = 'day'
  /** Pixel dello schermo per pixel d'arte, e misure della vista in pixel d'arte. */
  zoom = 3
  w = 0
  h = 0
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private stands: Stand[] = []
  private things: Prop[] = []
  private cache = new Map<string, HTMLCanvasElement>()
  private items: Record<string, HTMLCanvasElement> = {}
  private painted = ''

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
  }
  /** Linea della terra e punto d'appoggio delle bancarelle. */
  get ground() {
    return this.h - 104
  }
  get base() {
    return this.ground + 40
  }

  resize(width: number, height: number) {
    this.zoom = Math.max(2, Math.round(height / 290))
    this.w = Math.ceil(width / this.zoom) + 1
    this.h = Math.ceil(height / this.zoom)
    this.canvas.width = this.w
    this.canvas.height = this.h
    this.canvas.style.width = this.w * this.zoom + 'px'
    this.canvas.style.height = this.h * this.zoom + 'px'
  }
  set(stands: Stand[], width: number) {
    this.stands = stands
    // Banchi e creature di chi non c'è più non servono: gli annunci cambiano di continuo.
    const used = new Set(stands.flatMap((s) => ['stall' + s.seller, 'body' + s.ware?.id]))
    for (const key of this.cache.keys())
      if (/^(stall|body)/.test(key) && !used.has(key)) this.cache.delete(key)
    // Gli oggetti di scena riempiono gli spazi tra le bancarelle, sempre negli stessi posti.
    this.things = [{ name: 'signpost', x: 240, back: true }]
    const between = ['lamp', 'pots', 'lamp', 'barrel']
    const front = ['cat', 'crate', 'sacks', 'pots', 'crate']
    stands.slice(2).forEach((s, i) => {
      this.things.push({ name: between[i % 4], x: s.x + s.w + 13, back: true })
      if (i % 2 === 0) this.things.push({ name: front[(i / 2) % 5], x: s.x + s.w + 10, back: false })
    })
    // Oltre l'ultima bancarella la via continua, così anche un mercato vuoto è un bel posto.
    const end = ['well', 'bench', 'cart', 'lamp', 'pots', 'bench', 'lamp', 'cart']
    let x = stands.length > 2 ? width - 20 : 300
    for (let i = 0; i < 16; i++) {
      this.things.push({ name: end[i % end.length], x, back: true })
      x += 74
    }
  }

  private once(key: string, make: () => HTMLCanvasElement) {
    let c = this.cache.get(key)
    if (!c) this.cache.set(key, (c = make()))
    return c
  }
  private prepare() {
    const key = this.hour + this.ground
    if (this.painted === key) return
    this.painted = key
    this.cache.clear()
    this.items = props.extras(this.hour)
  }
  private strip(c: HTMLCanvasElement, scroll: number, y: number) {
    for (let x = -(((Math.round(scroll) % c.width) + c.width) % c.width); x < this.w; x += c.width)
      this.ctx.drawImage(c, x, y)
  }

  /** Disegna la via a partire da `scroll` (pixel d'arte interi). */
  draw(scroll: number, now: number, chosen = '') {
    this.prepare()
    const { ctx, hour, ground, base } = this
    const t = calm() ? 0 : now / 1000
    const lit = hour !== 'day'
    ctx.imageSmoothingEnabled = false
    const height = Math.max(40, ground)
    this.strip(
      this.once('sky', () => sky(hour, height)),
      scroll * 0.1 + t * 0.8,
      0,
    )
    this.strip(
      this.once('hills', () => hills(hour)),
      scroll * 0.3,
      ground - 120,
    )
    this.strip(
      this.once('village', () => village(hour)),
      scroll * 0.6,
      ground - 170,
    )
    this.strip(
      this.once('street', () => street(hour)),
      scroll,
      ground,
    )
    const thing = ({ name, x }: Prop, y: number) => {
      const c = this.items[name]
      const left = Math.round(x - c.width / 2 - scroll)
      if (left > this.w || left + c.width < 0) return
      this.shadow(left + c.width / 2, y, c.width * 0.45)
      ctx.drawImage(c, left, y - c.height)
      if (lit && name === 'lamp') this.glow(left + 12, y - c.height + 14, 34, t + x)
    }
    for (const p of this.things) if (p.back) thing(p, ground + 24)
    for (const s of this.stands) {
      const x = s.x - scroll
      if (x > this.w || x + s.w < 0) continue
      this.shadow(x + s.w / 2, base, s.w * 0.52)
      if (s.kind === 'board')
        ctx.drawImage(
          this.once('board', () => this.dim(props.board())),
          x,
          base - s.h,
        )
      else this.stall(s, x, base - s.h, t, chosen === s.key)
    }
    for (const p of this.things) if (!p.back) thing(p, ground + 54)
    this.motes(scroll, t)
    this.strip(
      this.once('front', () => foreground(hour)),
      scroll * 1.3,
      this.h - 40,
    )
  }

  private stall(s: Stand, x: number, y: number, t: number, chosen: boolean) {
    const { ctx, hour } = this
    const seed = hash(s.seller ?? '')
    const image =
      s.kind === 'empty'
        ? this.once('empty', () => props.emptyStall(hour))
        : this.once('stall' + s.seller, () => props.stall(AWNINGS[seed % AWNINGS.length], seed >>> 3, hour))
    ctx.drawImage(image, x, y)
    if (s.ware) {
      const blink = Math.sin(t * 1.7 + (seed % 9)) > 0.55 ? 1 : 0
      const who = this.once(`keeper${seed % 10}.${blink}`, () => props.keeper(seed % 10, blink))
      // Il venditore scelto si sporge un poco verso chi guarda.
      ctx.drawImage(who, x + 7, y + 52 - (chosen ? 1 : 0))
      this.jar(s.ware, x + 28, y + 36, t + (seed % 50))
      const w = 74
      ctx.drawImage(
        this.once('sign', () => props.sign(w)),
        x + (s.w - w) / 2,
        y + 105,
      )
    }
    if (hour !== 'day') this.glow(x + props.lanternAt.x, y + props.lanternAt.y, 28, t + seed)
  }

  private jar(ware: Ware, x: number, y: number, t: number) {
    const { ctx } = this
    const water = ware.kind === 'creature' && (ware.aquatic ?? 0) > 0.6
    const back = this.once('back' + water, () => props.jar(water ? 'water' : 'land').back)
    const front = this.once('front' + water, () => props.jar(water ? 'water' : 'land').front)
    ctx.drawImage(back, x, y)
    if (ware.kind === 'egg') {
      const nest = this.once('nest', props.nest)
      ctx.drawImage(nest, x + 14, y + 34)
      const rock = Math.sin(t * 2.2) > 0.94 ? 1 : 0
      const egg = this.once('egg' + ware.id, () => {
        const c = document.createElement('canvas')
        c.width = 36
        c.height = 40
        c.getContext('2d')!.drawImage(eggPortrait(ware, 0.75), 0, 0, 36, 40)
        return c
      })
      ctx.drawImage(egg, x + 12 + rock, y + 6)
    } else {
      // La creatura va avanti e indietro nella teca e si gira ai lati.
      const body = this.once('body' + ware.id, () => {
        const c = document.createElement('canvas')
        c.width = 38
        c.height = 32
        return c
      })
      drawPortrait(body, ware, t)
      const phase = t * 0.55
      const cx = x + 30 + Math.round(4 * Math.sin(phase))
      const cy = y + 29 + Math.round(water ? 1.6 * Math.sin(t * 1.3) : 0.8 * Math.abs(Math.sin(t * 2.4)))
      ctx.save()
      ctx.translate(cx, cy)
      if (Math.cos(phase) < 0) ctx.scale(-1, 1)
      ctx.drawImage(body, -19, -16)
      ctx.restore()
    }
    ctx.drawImage(front, x, y)
  }

  private shadow(x: number, y: number, half: number) {
    const { ctx } = this
    ctx.fillStyle = this.hour === 'night' ? '#060d2455' : '#1b244455'
    for (const [dy, k] of [
      [-2, 0.92],
      [-1, 1],
      [0, 1.02],
      [1, 1],
      [2, 0.9],
    ])
      ctx.fillRect(Math.round(x - half * k), y + dy, Math.round(2 * half * k), 1)
  }
  private glow(x: number, y: number, r: number, t: number) {
    // La fiamma tremola a scatti, come il resto della pixel art.
    const size = r + (Math.sin(t * 5) + Math.sin(t * 8.3) > 1.1 ? 1 : 0)
    const c = this.once('glow' + size, () => props.glow(size))
    this.ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2))
  }
  private dim(c: HTMLCanvasElement) {
    if (this.hour === 'day') return c
    const g = c.getContext('2d')!
    g.globalCompositeOperation = 'source-atop'
    g.fillStyle = this.hour === 'night' ? '#10204a80' : '#4a285040'
    g.fillRect(0, 0, c.width, c.height)
    return c
  }
  // Farfalle e petali di giorno, lucciole quando fa buio.
  private motes(scroll: number, t: number) {
    const { ctx, ground } = this
    const night = this.hour === 'night'
    for (let i = 0; i < 14; i++) {
      const drift = t * (3 + (i % 4)) * (i % 2 ? 1 : -1)
      const span = this.w + 40
      const x = ((((i * 97 + drift + 9 * Math.sin(t * 0.7 + i) - scroll) % span) + span) % span) - 20
      const y = ground - 20 + ((i * 37) % 80) + 7 * Math.sin(t * 0.9 + i * 2)
      if (night || this.hour === 'dusk') {
        if (Math.sin(t * 1.5 + i * 1.9) < -0.1) continue
        ctx.fillStyle = '#d9ff8a40'
        ctx.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3)
        ctx.fillStyle = '#f4ffb8'
        ctx.fillRect(Math.round(x), Math.round(y), 1, 1)
      } else if (i < 5) {
        const open = Math.sin(t * 14 + i) > 0
        ctx.fillStyle = ['#fff3c4', '#ffb3c8', '#ffd76a', '#c9b4ff', '#ffffff'][i]
        ctx.fillRect(Math.round(x) - (open ? 2 : 1), Math.round(y) - 1, open ? 2 : 1, 2)
        ctx.fillRect(Math.round(x) + 1, Math.round(y) - 1, open ? 2 : 1, 2)
        ctx.fillStyle = '#4a3340'
        ctx.fillRect(Math.round(x), Math.round(y) - 1, 1, 3)
      }
    }
  }
}
