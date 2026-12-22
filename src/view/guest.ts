/** Il comportamento dell'ospite in serra: solo ciò che si vede. Bisogni e scorte arrivano già
 * calcolati da habitat.ts, e niente di quello che succede qui li cambia. */
export type Act = 'rest' | 'walk' | 'drink' | 'eat' | 'sleep' | 'wait'
export type Scene = {
  // Estremi della passeggiata e centro delle ciotole, in pixel della tela.
  from: number
  to: number
  food: number
  // La ciotola dell'acqua, oppure la vasca in cui l'ospite può nuotare.
  water: number
  pool?: { from: number; to: number }
}
export type Mind = {
  water: number
  food: number
  hydration: number
  energy: number
  health: number
  night: boolean
  // Semiasse dello specchio d'acqua nella vasca, che cala con la scorta.
  shore?: number
  // Distanza fra il centro del corpo e il muso.
  reach: number
}

const RIM = 15
const SPEED = 15
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export class Routine {
  x: number
  way: 1 | -1 = 1
  act: Act = 'rest'
  private goal: { x: number; act: Act; face?: number } | undefined
  private left = 1.5
  private scene: Scene
  private random: () => number

  constructor(scene: Scene, random = Math.random) {
    this.scene = scene
    this.random = random
    this.x = (scene.from + scene.to) / 2
  }

  step(dt: number, mind: Mind) {
    if (this.goal) {
      const gap = this.goal.x - this.x
      const stride = SPEED * (mind.health < 40 ? 0.45 : 1) * dt
      if (Math.abs(gap) > stride) {
        this.way = gap > 0 ? 1 : -1
        this.x += this.way * stride
        this.act = 'walk'
        return
      }
      this.x = this.goal.x
      this.act = this.goal.act
      if (this.goal.face !== undefined) this.way = this.goal.face >= this.x ? 1 : -1
      this.left = (this.act === 'sleep' ? 25 : this.act === 'rest' ? 2 : 5) * (0.7 + 0.6 * this.random())
      this.goal = undefined
      return
    }
    // La ciotola può svuotarsi, o riempirsi, mentre le sta davanti.
    if (this.act === 'drink' && mind.water <= 0) this.act = 'wait'
    if (this.act === 'eat' && mind.food <= 0) this.act = 'wait'
    if (this.act === 'sleep' && !mind.night) this.left = 0
    if ((this.left -= dt) <= 0) this.choose(mind)
  }

  /** Va subito a una ciotola: succede quando viene riempita. */
  call(supply: 'water' | 'food', mind: Mind) {
    const { pool, water, food } = this.scene
    const act = supply === 'water' ? 'drink' : 'eat'
    const available = mind[supply] > 0
    if (supply === 'water' && pool) {
      // Beve dove l'acqua c'è ancora, non sul fango del bordo.
      const half = Math.max(0, (mind.shore ?? Infinity) - 6)
      const from = available ? Math.max(pool.from, water - half) : pool.from,
        to = available ? Math.min(pool.to, water + half) : pool.to
      this.goal = { x: clamp(this.x, from, to), act: available ? act : 'wait' }
      return
    }
    const bowl = supply === 'water' ? water : food
    // Si ferma dal lato da cui arriva, se lì c'è posto.
    let side = this.x <= bowl ? -1 : 1
    const spot = () => bowl + side * (RIM + mind.reach)
    if (spot() < this.scene.from || spot() > this.scene.to) side = -side
    this.goal = { x: clamp(spot(), this.scene.from, this.scene.to), act: available ? act : 'wait', face: bowl }
  }

  private choose(mind: Mind) {
    const thirst = mind.water <= 0 ? 1 : (100 - mind.hydration) / 60
    const hunger = mind.food <= 0 ? 1 : (100 - mind.energy) / 60
    // Di notte dorme, ma sete e fame la svegliano.
    if (mind.night && this.random() > Math.max(thirst, hunger) * 0.7) {
      this.goal = { x: this.x, act: 'sleep' }
      return
    }
    const wishes: [number, () => void][] = [
      [0.15 + thirst, () => this.call('water', mind)],
      [0.15 + hunger, () => this.call('food', mind)],
      [0.55, () => (this.goal = { x: this.clearing(mind.reach), act: 'rest' })],
      [0.2, () => (this.goal = { x: this.x, act: 'rest' })],
    ]
    let pick = this.random() * wishes.reduce((n, [w]) => n + w, 0)
    const chosen = wishes.find(([w]) => (pick -= w) < 0) ?? wishes[2]
    chosen[1]()
  }

  // Un punto a caso in cui fermarsi senza coprire le ciotole.
  private clearing(reach: number) {
    const { from, to, food, water, pool } = this.scene
    const bowls = pool ? [food] : [food, water]
    for (let i = 0; i < 12; i++) {
      const x = from + (to - from) * this.random()
      if (bowls.every((b) => Math.abs(x - b) >= RIM + reach * 0.7)) return x
    }
    return this.x
  }
}
