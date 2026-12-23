import { COLS, ROWS, TILE, W, H, rng, wrap, delta, type Point, type Terrain } from './terrain.ts'
import { ecology as E, HZ, DAY } from './config.ts'

/** Clima per zone. Il mondo è diviso in 32 × 18 zone di 200 unità. Ogni zona ha
 * temperatura e umidità che dipendono dalla latitudine, dall'acqua vicina,
 * dalla stagione, dal giorno e dalla notte, e dalle perturbazioni che passano.
 * Le perturbazioni portano pioggia (o neve sotto zero); l'acqua bassa ghiaccia. */
export const ZONE = 200
export const ZONE_COLS = W / ZONE,
  ZONE_ROWS = H / ZONE

export type Zone = {
  temperature: number // °C
  humidity: number // 0..1
  fertility: number // 0..1, media del terreno
  precipitation: 'none' | 'rain' | 'snow'
  ice: boolean
}
export type Storm = Point & { vx: number; vy: number; radius: number; until: number }

export function season(tick: number) {
  // 0 = metà primavera; il seno vale 1 a metà estate e -1 a metà inverno.
  return Math.sin((2 * Math.PI * tick) / (HZ * DAY * E.seasonDays * 4))
}
export function seasonName(tick: number) {
  // Ogni stagione è centrata sul suo valore di season(): l'estate sul massimo, l'inverno sul minimo.
  const phase = (tick / (HZ * DAY * E.seasonDays) + 0.5) % 4
  return ['Primavera', 'Estate', 'Autunno', 'Inverno'][Math.floor(phase)]
}

/** Cicli più lunghi dell'anno: scarto di temperatura (°C) e siccità (0–1, frazione di umidità che manca). */
export type Epoch = { temperature: number; drought: number }
export function epoch(seed: number, tick: number): Epoch {
  const day = tick / (HZ * DAY)
  const strength = Math.min(1, day / E.epochRamp)
  const phase = rng(seed ^ 0x51ab7e)
  const wave = (periods: readonly number[]) =>
    periods.reduce((sum, period) => sum + Math.sin(2 * Math.PI * (day / period + phase())), 0) / periods.length
  const heat = wave(E.epochHeat),
    rain = wave(E.epochRain)
  return { temperature: E.epochTemperature * strength * heat, drought: E.epochDrought * strength * Math.max(0, rain) }
}

export class Climate {
  zones: Zone[] = []
  storms: Storm[] = []
  // Valori fissi della zona: temperatura media e umidità di base.
  private base: Float32Array
  private damp: Float32Array

  constructor(map: Terrain) {
    const n = ZONE_COLS * ZONE_ROWS
    this.base = new Float32Array(n)
    this.damp = new Float32Array(n)
    const step = ZONE / TILE
    for (let y = 0; y < ZONE_ROWS; y++)
      for (let x = 0; x < ZONE_COLS; x++) {
        let water = 0,
          count = 0
        for (let dy = 0; dy < step; dy += 8)
          for (let dx = 0; dx < step; dx += 8) {
            const t = map.tiles[wrap(y * step + dy, ROWS) * COLS + wrap(x * step + dx, COLS)]
            if (t <= 1) water++
            count++
          }
        const wet = water / count
        // Il mondo è un toro: due fasce calde e due fasce fredde lungo l'altezza.
        const latitude = Math.cos((4 * Math.PI * (y + 0.5)) / ZONE_ROWS)
        const i = y * ZONE_COLS + x
        this.base[i] = E.meanTemperature + E.latitudeSpread * latitude
        this.damp[i] = 0.25 + 0.6 * wet
        this.zones.push({
          temperature: this.base[i],
          humidity: this.damp[i],
          fertility: 0,
          precipitation: 'none',
          ice: false,
        })
      }
  }

  index(x: number, y: number) {
    return Math.floor(wrap(y, H) / ZONE) * ZONE_COLS + Math.floor(wrap(x, W) / ZONE)
  }
  at(x: number, y: number) {
    return this.zones[this.index(x, y)]
  }

  /** Una volta al secondo: muove le perturbazioni e aggiorna le zone. */
  update(tick: number, random: () => number, fertility: (i: number) => number, long?: Epoch) {
    const time = tick / HZ
    if (this.storms.length < E.maxStorms && random() < E.stormChance) {
      const angle = random() * 2 * Math.PI
      this.storms.push({
        x: random() * W,
        y: random() * H,
        vx: Math.cos(angle) * E.stormSpeed,
        vy: Math.sin(angle) * E.stormSpeed,
        radius: E.stormRadius * (0.6 + 0.8 * random()),
        until: tick + Math.round(HZ * E.stormSeconds * (0.5 + random())),
      })
    }
    this.storms = this.storms.filter((s) => s.until > tick)
    for (const s of this.storms) {
      s.x = wrap(s.x + s.vx, W)
      s.y = wrap(s.y + s.vy, H)
    }
    const yearly = E.seasonSpread * season(tick)
    const daily = E.daySpread * Math.sin((2 * Math.PI * time) / DAY)
    for (let i = 0; i < this.zones.length; i++) {
      const z = this.zones[i]
      const cx = ((i % ZONE_COLS) + 0.5) * ZONE,
        cy = (Math.floor(i / ZONE_COLS) + 0.5) * ZONE
      let rain = 0
      for (const s of this.storms) {
        const dx = delta(cx - s.x, W),
          dy = delta(cy - s.y, H)
        if (dx * dx + dy * dy < s.radius * s.radius) rain = 1
      }
      // L'acqua mitiga gli sbalzi; la pioggia rinfresca.
      const mild = 1 - 0.4 * (this.damp[i] - 0.25)
      z.temperature = this.base[i] + (yearly + daily) * mild - rain * 2 + (long?.temperature ?? 0)
      // L'umidità sale con la pioggia e torna piano verso quella di base.
      z.humidity += ((rain ? 1 : this.damp[i] * (1 - (long?.drought ?? 0))) - z.humidity) * (rain ? 0.2 : 0.02)
      z.precipitation = rain ? (z.temperature < 0 ? 'snow' : 'rain') : 'none'
      z.ice = z.temperature < E.freezeAt
      z.fertility = fertility(i)
    }
  }

  /** Quanto bene crescono le piante nella zona: niente sotto zero, al meglio tra 15 e 28 °C. */
  growth(z: Zone) {
    const t = z.temperature
    const warm = t <= 0 ? 0 : t < 15 ? t / 15 : t <= 28 ? 1 : Math.max(0, 1 - (t - 28) / 12)
    return warm * (0.35 + 0.65 * z.humidity)
  }
}
