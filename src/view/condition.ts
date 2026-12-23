import { ecology as E } from '../engine/config.ts'
import type { Creature } from '../engine/simulation.ts'

/**
 * Come si vedono sul corpo gli stati di salute (engine/condition.ts). Qui solo conti, senza disegno: pochi gradini
 * per stato, perché ogni gradino è una membrana cotta e condivisa. Le soglie sono quelle in cui il motore comincia
 * a togliere forza o salute.
 */
export type Sufferer = Partial<
  Pick<Creature, 'energy' | 'hydration' | 'health' | 'toxicity' | 'wounds' | 'choking' | 'illness' | 'fitness'>
> & { cells?: Creature['cells'] }

const { hungerWeak, thirstWeak, toxinVisible } = E
export const limits = {
  // Concentrazione del veleno: si vede, toglie più salute di quanta ne guarisca, può uccidere in pochi secondi.
  poison: [toxinVisible, 0.5, 1],
  // Energia e idratazione: sotto la prima i muscoli rendono meno, sotto la seconda restano allo stremo.
  hunger: [hungerWeak, 0.4 * hungerWeak],
  thirst: [thirstWeak, 0.4 * thirstWeak],
  pallor: [70, 40],
  // Sotto 0.2 la guarigione compensa il danno dell'acqua profonda.
  choking: [0.2, 0.6],
} as const

const above = (value: number, steps: readonly number[]) => steps.filter((s) => value >= s - 1e-9).length
const below = (value: number, steps: readonly number[]) => steps.filter((s) => value < s).length

/** I gradini di ogni stato: 0 = non si vede. Chi non porta gli stati (specie, alberi) è sano. */
export function ailments(c: Sufferer) {
  const poison = above(c.toxicity ?? 0, limits.poison)
  const hunger = below(c.energy ?? 100, limits.hunger)
  const thirst = below(c.hydration ?? 100, limits.thirst)
  const pallor = below(c.health ?? 100, limits.pallor)
  const key = poison || hunger || thirst || pallor ? `${poison}${hunger}${thirst}${pallor}` : ''
  return {
    poison,
    hunger,
    thirst,
    pallor,
    choking: above(c.choking ?? 0, limits.choking),
    /** Aggiunta alla chiave della membrana: vuota per chi è sano. */
    key,
    /** Il battito rallenta a gradini, così la fase dell'animazione non salta di continuo. */
    rate: [1, 0.8, 0.6, 0.4][poison],
    /** Palpebra a mezz'asta quando uno stato è grave. */
    heavy: poison > 1 || hunger > 1 || thirst > 1 || pallor > 1,
    tint: tintOf(poison, hunger, thirst, pallor),
  }
}
export type Ailments = ReturnType<typeof ailments>

export const multiply = (a: number, b: number) =>
  [16, 8, 0].reduce((n, s) => (n << 8) + Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255), 0)

// Coda, zampe, occhi e bocca sono sprite a parte: prendono la stessa cera con una tinta.
function tintOf(poison: number, hunger: number, thirst: number, pallor: number) {
  return [
    [0xffffff, 0xe2f0c0, 0xc8e09c, 0xacc684][poison],
    [0xffffff, 0xe2dcd6, 0xc4bcb8][hunger],
    [0xffffff, 0xeee0c8, 0xdcc4a4][thirst],
    [0xffffff, 0xf4eef0, 0xe6dfe6][pallor],
  ].reduce(multiply)
}

/** Tremito di chi è avvelenato: brevi raffiche, in unità della scena. `still` per chi chiede meno movimento. */
export function tremble(c: Sufferer & { id?: number }, seconds: number, still = false) {
  const { poison } = ailments(c)
  if (!poison || still) return { x: 0, y: 0 }
  // Raffiche di mezzo secondo: più il veleno è grave, più sono vicine.
  const beat = (seconds + (c.id ?? 0) * 0.61) % [0, 3.2, 2, 1.1][poison]
  if (beat > 0.55) return { x: 0, y: 0 }
  const size = [0, 0.4, 0.6, 0.8][poison]
  const step = Math.floor(beat * 18)
  return { x: step % 2 ? size : -size, y: step % 4 === 1 ? size / 2 : 0 }
}

// Quattro colori dal buio alla luce: la cera di ogni stato segue le ombre del corpo invece di coprirle.
type Ramp = readonly [number, number, number, number]
const ramps = {
  // Violaceo nelle ombre, verdastro nella luce.
  poison: [0x2c1440, 0x65408a, 0x9cb848, 0xdcf59a],
  hunger: [0x1c1a22, 0x565058, 0x958c88, 0xc8c0b6],
  thirst: [0x2a1a16, 0x74563e, 0xb8966a, 0xdcc49a],
  pallor: [0x2a2438, 0x8f8794, 0xd9cdd0, 0xf8f1ee],
} satisfies Record<string, Ramp>
const strength = {
  poison: [0, 0.36, 0.58, 0.76],
  hunger: [0, 0.22, 0.42],
  thirst: [0, 0.3, 0.52],
  pallor: [0, 0.34, 0.62],
}
function shade(ramp: Ramp, luma: number, shift: number) {
  const at = Math.max(0, Math.min(2.999, luma * 3)),
    i = Math.floor(at),
    t = at - i
  const a = (ramp[i] >> shift) & 255
  return a + (((ramp[i + 1] >> shift) & 255) - a) * t
}

/** Cera del corpo malato, direttamente sui pixel della membrana cotta. */
export function discolor(pixels: Uint8ClampedArray, w: number, a: Ailments) {
  if (!a.key) return pixels
  for (let i = 0; i < pixels.length; i += 4) {
    if (!pixels[i + 3]) continue
    const luma = (0.3 * pixels[i] + 0.59 * pixels[i + 1] + 0.11 * pixels[i + 2]) / 255
    // Il contorno resta inchiostro.
    if (luma < 0.09) continue
    const p = i / 4,
      x = p % w,
      y = Math.floor(p / w)
    for (const kind of ['hunger', 'thirst', 'pallor', 'poison'] as const) {
      const step = a[kind]
      if (!step) continue
      let level = luma
      // Chiazze violacee larghe qualche pixel, da un'intossicazione seria in su.
      if (kind === 'poison' && step > 1) {
        const patch = Math.sin(x * 0.41 + 1.3 * Math.sin(y * 0.23)) + Math.sin(y * 0.47 + x * 0.16)
        if (patch > (step > 2 ? 0.95 : 1.3)) level = luma * 0.55
      }
      const k = strength[kind][step]
      for (const [n, shift] of [16, 8, 0].entries())
        pixels[i + n] = pixels[i + n] * (1 - k) + shade(ramps[kind], level, shift) * k
    }
  }
  return pixels
}

/** Ferite da disegnare: grandezza (0–2) e aspetto (0 viva, 1 che coagula, 2 crosta). */
export function cuts(c: Sufferer) {
  const list: { cell: number; size: number; stage: number }[] = []
  for (const w of c.wounds ?? []) {
    if (c.cells && !c.cells[w.cell]) continue
    list.push({
      cell: w.cell,
      size: w.size < 7 ? 0 : w.size < 16 ? 1 : 2,
      stage: w.open > 0.5 ? 0 : w.open > 0 ? 1 : 2,
    })
  }
  return list
}

export type Sign = { kind: string; text: string; title: string }

// Entrare in uno stato chiede di superare la soglia, uscirne di allontanarsene: chi oscilla attorno al confine
// non fa lampeggiare la scheda. `sign` vale 1 se lo stato peggiora crescendo, −1 se peggiora calando.
function hold(value: number, steps: readonly number[], margin: number, was: number, sign: 1 | -1) {
  let level = 0
  steps.forEach((s, i) => {
    if (sign * (value - s) >= (i < was ? -margin : 0)) level = i + 1
  })
  return level
}

/** Etichette degli stati per la scheda. Ricorda i gradini della creatura mostrata per non oscillare. */
export class Signs {
  private id?: number
  private poison = 0
  private hunger = 0
  private thirst = 0
  private breath = -Infinity

  read(c: Sufferer & { id: number }, seconds: number): Sign[] {
    if (c.id !== this.id) {
      this.id = c.id
      this.poison = this.hunger = this.thirst = 0
      this.breath = -Infinity
    }
    this.poison = hold(c.toxicity ?? 0, limits.poison.slice(0, 2), 0.08, this.poison, 1)
    this.hunger = hold(c.energy ?? 100, limits.hunger, 3, this.hunger, -1)
    this.thirst = hold(c.hydration ?? 100, limits.thirst, 3, this.thirst, -1)
    // Sul bordo dell'acqua profonda si entra e si esce di continuo: l'etichetta resta un paio di secondi.
    if ((c.choking ?? 0) >= limits.choking[0] - 1e-9) this.breath = seconds
    // Un orologio tornato indietro (altro mondo caricato) non deve lasciare l'etichetta accesa.
    if (seconds < this.breath) this.breath = -Infinity

    const list: Sign[] = []
    const add = (kind: string, text: string, title: string) => list.push({ kind, text, title })
    if (seconds - this.breath < 2)
      add('choking', 'Soffoca', 'Qui non riesce a respirare abbastanza: perde salute finché non si sposta')
    if (this.poison === 2)
      add('poison2', 'Avvelenata: grave', 'Troppo veleno nel sangue: perde salute più in fretta di quanta ne recuperi. Se resiste, il corpo lo smaltisce a poco a poco, spendendo energia')
    else if (this.poison)
      add('poison1', 'Avvelenata: lieve', 'Ha mangiato qualcosa di velenoso: è più debole e ha poco appetito. Il corpo smaltisce il veleno a poco a poco, spendendo energia')
    const sick = c.illness ?? 0
    if (sick >= 0.5)
      add('sick2', 'Malata: grave', 'È piena di parassiti: perde salute ed energia, e può contagiare chi tocca. Se ha cibo le sue difese possono vincere, e poi ricordano il parassita')
    else if (sick)
      add('sick1', 'Malata: lieve', 'Ha un parassita: passa a chi la tocca e a chi sta sui suoi escrementi, soprattutto se le somiglia')
    const wounds = c.wounds ?? []
    if (wounds.some((w) => w.open > 0))
      add('bleeding', 'Ferita: sanguina', 'Perde salute e acqua finché il sangue non coagula. Chi è disidratato coagula più piano')
    else if (wounds.length)
      add('healing', 'Ferita: si rimargina', 'Non sanguina più. Per ricostruire il tessuto servono cibo, acqua e sangue pulito dal veleno')
    if (wounds.some((w) => c.cells?.[w.cell]?.type === 'motor'))
      add('lame', 'Zoppa', 'È ferita a una cellula motoria, che spinge meno. Torna come prima quando la ferita si chiude')
    if (this.hunger === 2)
      add('hunger2', 'Denutrita', "Energia quasi finita: i muscoli sono allo stremo e le ferite quasi non guariscono. Se arriva a zero muore. Deve mangiare")
    else if (this.hunger)
      add('hunger1', 'Affamata', "Poca energia: i muscoli rendono meno e guarisce più piano. Si riprende mangiando")
    if (this.thirst === 2)
      add('thirst2', 'Disidratata', "Quasi senza acqua: i muscoli sono allo stremo e il sangue coagula piano. Se arriva a zero muore. Deve bere o tornare in acqua")
    else if (this.thirst)
      add('thirst1', 'Assetata', "Poca acqua nel corpo: i muscoli rendono meno e guarisce più piano. Si riprende bevendo o tornando in acqua")
    return list
  }
}
