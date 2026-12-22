import { gaussian } from './brain.ts'
import { ecology as E } from './config.ts'
import type { Flora } from '../protocol.ts'

/**
 * Flora ereditaria (leggi 4). Ogni pianta porta i propri tratti continui, copiati con piccole mutazioni a ogni
 * figlio, come i geni delle creature; le piante con tratti vicini formano una stirpe con un colore. Nessun
 * catalogo fisso: le forme iniziali sono solo punti di partenza, poi la selezione le rimodella.
 *
 * - aquatic: 0 terra asciutta, 1 acqua (sommersa o galleggiante).
 * - size: energia della pianta, tolleranza al pascolo (un morso non la finisce), radici e vita più lunga; costa
 *   semi più cari e quindi meno figli. Le piante grandi sono radicate: nell'acqua profonda la luce non arriva al
 *   fondo, le piccole galleggiano.
 * - thorns: difesa meccanica, toglie parte del boccone e ferisce chi mangia.
 * - toxin: fa ammalare chi mangia, che impara il disgusto per il colore della stirpe.
 * - fruit: parte dell'energia messa nel frutto, che premia chi porta i semi.
 * - spread: come partono i semi (acqua, vento, animali), pesi che sommano a 1.
 * - grow: velocità di crescita; matura prima ma vive meno.
 * Difese, frutto, taglia e velocità costano fecondità (`fecundity`): nessuna pianta può avere tutto.
 */
export type Spread = { water: number; wind: number; animal: number }
export type Gene = {
  aquatic: number
  size: number
  thorns: number
  toxin: number
  fruit: number
  spread: Spread
  grow: number
}
/** Una stirpe di piante: `ref` sono i tratti della pianta che l'ha fondata, `form` la forma iniziale da cui discende. */
export type FloraLineage = { id: number; color: number; ref: Gene; form: number }
/** Riga della tabella della flora per la grafica: medie delle piante vive, due decimali (il tipo è in protocol.ts). */
export type FloraRow = Flora
/** Seme in viaggio (in un animale, in un escremento o caduto a terra): tratti e stirpe della pianta madre. */
export type Seed = { gene: Gene; lineage: number }

const F = () => E.flora

/** Le forme di partenza: punti distinti dello spazio dei tratti, così si vede subito varietà. */
export const forms: { name: string; color: number; gene: Gene }[] = [
  {
    name: 'plancton',
    color: 0x58d6a0,
    gene: {
      aquatic: 0.95,
      size: 0.06,
      thorns: 0,
      toxin: 0,
      fruit: 0,
      spread: { water: 0.85, wind: 0.1, animal: 0.05 },
      grow: 1.6,
    },
  },
  {
    name: 'radicata',
    color: 0x2f9a62,
    gene: {
      aquatic: 0.85,
      size: 0.6,
      thorns: 0.05,
      toxin: 0.05,
      fruit: 0.05,
      spread: { water: 0.6, wind: 0.1, animal: 0.3 },
      grow: 0.9,
    },
  },
  {
    name: 'erba',
    color: 0x9fcf3e,
    gene: {
      aquatic: 0.25,
      size: 0.15,
      thorns: 0,
      toxin: 0,
      fruit: 0,
      spread: { water: 0.15, wind: 0.75, animal: 0.1 },
      grow: 1.5,
    },
  },
  {
    name: 'bacche',
    color: 0xc4416f,
    gene: {
      aquatic: 0.1,
      size: 0.55,
      thorns: 0.05,
      toxin: 0,
      fruit: 0.45,
      spread: { water: 0.05, wind: 0.1, animal: 0.85 },
      grow: 0.9,
    },
  },
  {
    name: 'spinoso',
    color: 0x758c3a,
    gene: {
      aquatic: 0.1,
      size: 0.6,
      thorns: 0.7,
      toxin: 0,
      fruit: 0.1,
      spread: { water: 0.1, wind: 0.3, animal: 0.6 },
      grow: 0.8,
    },
  },
  {
    name: 'velenosa',
    color: 0xf2d22c,
    gene: {
      aquatic: 0.2,
      size: 0.35,
      thorns: 0,
      toxin: 0.8,
      fruit: 0,
      spread: { water: 0.2, wind: 0.6, animal: 0.2 },
      grow: 1.1,
    },
  },
]

/** Energia di una pianta intera: il corpo cresce con la taglia, il frutto si aggiunge al corpo. */
export function plantEnergy(g: Gene) {
  const [base, gain] = F().sizeEnergy
  return E.algaeEnergy * (base + gain * g.size) * (1 + g.fruit)
}
/** Parte dell'energia nel frutto. */
export function fruitShare(g: Gene) {
  return g.fruit / (1 + g.fruit)
}
/** Figli per occasione, a parità di ambiente (0–1): la crescita rapida aiuta, taglia, difese e frutto costano. */
export function fecundity(g: Gene) {
  const c = F().cost
  const overhead = 1 + c.thorns * g.thorns + c.toxin * g.toxin + c.fruit * g.fruit
  return ((g.grow / F().growRange[1]) * (1 - c.size * g.size)) / overhead
}
/** Secondi per diventare adulta e fare semi (bushSeconds / grow, come la soglia della grafica). */
export function matureSeconds(g: Gene) {
  return E.bushSeconds / g.grow
}
/** Vita media in secondi: più lunga per le grandi, più corta per chi cresce in fretta. */
export function lifeSeconds(g: Gene) {
  const [base, gain] = F().lifeSize
  return (E.plantLife * (base + gain * g.size)) / g.grow
}
/** Luce che arriva alla pianta: nell'acqua profonda il fondo è buio e vivono solo le piccole che galleggiano. */
export function depthLight(g: Gene, biome: number) {
  return biome === 0 ? (1 - g.size) ** F().depthPower : 1
}
/** Umidità del suolo (0–1) a `distance` unità dall'acqua più vicina: alta sulle rive, poca nell'entroterra. */
export function moisture(distance: number) {
  const [dry, range] = F().moisture
  return dry + (1 - dry) * Math.exp(-distance / range)
}
/** Quanto la pianta prospera in un punto (0–1). In acqua: luce secondo la profondità e nutrimento, dal disciolto e dal
 * fondale rimescolato per la parte che galleggia e dal fondale (fertilità) per la parte radicata. Sulla terra: fertilità e umidità del suolo
 * (`wet`, vedi moisture). */
export function quality(g: Gene, biome: number, warmth: number, soil: number, dissolved: number, wet = 1) {
  if (warmth <= 0) return 0
  if (biome <= 1) {
    // Chi galleggia vive del disciolto e, dove l'acqua è bassa e rimescolata, anche di ciò che sale dal fondale
    // (metà e metà); chi ha radici vive del fondale. Il largo, col fondo povero, nutre poco.
    const floating = 1 - g.size
    const mixed = (dissolved / (dissolved + F().nutrientHalf) + soil) / 2
    const feed = floating * mixed + g.size * soil
    return g.aquatic * depthLight(g, biome) * feed * Math.min(1, warmth)
  }
  return (1 - g.aquatic) * soil * wet * Math.min(1, warmth)
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
/** Figlio con piccole mutazioni su ogni tratto (deviazione floraSigma della scala del tratto). */
export function mutateGene(g: Gene, random: () => number): Gene {
  const s = F().sigma,
    [lo, hi] = F().growRange
  const w = Math.max(0, g.spread.water + gaussian(random) * s)
  const v = Math.max(0, g.spread.wind + gaussian(random) * s)
  const a = Math.max(0, g.spread.animal + gaussian(random) * s)
  const sum = w + v + a || 1
  return {
    aquatic: clamp(g.aquatic + gaussian(random) * s, 0, 1),
    size: clamp(g.size + gaussian(random) * s, 0, 1),
    thorns: clamp(g.thorns + gaussian(random) * s, 0, 1),
    toxin: clamp(g.toxin + gaussian(random) * s, 0, 1),
    fruit: clamp(g.fruit + gaussian(random) * s * F().maxFruit, 0, F().maxFruit),
    spread: { water: w / sum, wind: v / sum, animal: a / sum },
    grow: clamp(g.grow + gaussian(random) * s * (hi - lo), lo, hi),
  }
}
/** Distanza fra due insiemi di tratti, ogni tratto riportato alla sua scala (0–1). */
export function geneDistance(a: Gene, b: Gene) {
  const [lo, hi] = F().growRange
  const d = [
    a.aquatic - b.aquatic,
    a.size - b.size,
    a.thorns - b.thorns,
    a.toxin - b.toxin,
    (a.fruit - b.fruit) / F().maxFruit,
    (a.grow - b.grow) / (hi - lo),
    a.spread.water - b.spread.water,
    a.spread.wind - b.spread.wind,
    a.spread.animal - b.spread.animal,
  ]
  return Math.sqrt(d.reduce((s, x) => s + x * x, 0))
}

/** Colore di una stirpe figlia: la tinta della madre ruotata di un poco, così le parentele si riconoscono. */
export function shiftColor(color: number, random: () => number) {
  const r = ((color >> 16) & 255) / 255,
    g = ((color >> 8) & 255) / 255,
    b = (color & 255) / 255
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    l = (max + min) / 2,
    d = max - min
  let h = 0
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  if (d) h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h = (h * 60 + (random() < 0.5 ? -1 : 1) * (15 + 25 * random()) + 360) % 360
  const light = clamp(l + (random() - 0.5) * 0.1, 0.3, 0.7),
    sat = clamp(s + (random() - 0.5) * 0.1, 0.35, 0.95)
  const c = (1 - Math.abs(2 * light - 1)) * sat,
    x = c * (1 - Math.abs(((h / 60) % 2) - 1)),
    m = light - c / 2
  const [rr, gg, bb] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x]
  const to = (v: number) => Math.round((v + m) * 255)
  return (to(rr) << 16) | (to(gg) << 8) | to(bb)
}

const two = (v: number) => Math.round(v * 100) / 100
/** Riga della tabella: medie dei tratti delle piante vive di una stirpe. */
export function row(lineage: FloraLineage, genes: Gene[]): FloraRow {
  const list = genes.length ? genes : [lineage.ref]
  const avg = (f: (g: Gene) => number) => two(list.reduce((s, g) => s + f(g), 0) / list.length)
  return {
    id: lineage.id,
    color: lineage.color,
    aquatic: avg((g) => g.aquatic),
    size: avg((g) => g.size),
    thorns: avg((g) => g.thorns),
    toxin: avg((g) => g.toxin),
    fruit: avg((g) => g.fruit),
    spread: {
      water: avg((g) => g.spread.water),
      wind: avg((g) => g.spread.wind),
      animal: avg((g) => g.spread.animal),
    },
    grow: avg((g) => g.grow),
  }
}
