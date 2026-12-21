import { ecology as E } from './config.ts'
import { cartesian, limbsOf, radius, type Cell } from './body.ts'

/**
 * Locomozione per forze. Il cervello chiede una velocità, i muscoli la traducono in spinta e il mezzo
 * (acqua o terreno) oppone la sua resistenza: la velocità è una conseguenza, non un dato imposto.
 *
 * Tutto si ricava dal corpo a riposo (il genoma espresso), una volta per forma:
 * - massa: Σ(2r)², la corazza pesa `armorDensity` volte (come in soft.ts growBody);
 * - ampiezza frontale: quanto il corpo è largo di traverso alla direzione di marcia (unione degli
 *   intervalli [v − r, v + r] delle cellule); è ciò che l'acqua deve spostare avanzando;
 * - lunghezza: lo stesso lungo l'asse del corpo; è la resistenza di fianco, la "chiglia";
 * - spinte massime in acqua e sul terreno, dalle cellule motorie (dietro 1, davanti `offAxis`
 *   come in body.ts anatomy) secondo l'arto: pinne in acqua, zampe sul terreno.
 * Una fila di motori allineati dietro il corpo (una coda) spinge quanto la stessa fila messa di
 * traverso ma con un fronte stretto: in acqua va più veloce e spende meno, senza nessun gene apposta.
 */
export type Hull = {
  mass: number
  width: number
  length: number
  // Spinta massima nuotando e camminando (unità del mondo · massa / s²).
  swim: number
  walk: number
  // Rendimento medio degli arti in ciascun mezzo: la spinta persa costa comunque ai muscoli.
  swimYield: number
  walkYield: number
  // Quota dei motori che sono zampe: solo loro toccano il fondo nell'acqua bassa.
  legShare: number
  // Zampe che si alternano: più sono, più l'andatura è regolare.
  feet: number
  // Moltiplicatore della resistenza dell'acqua (corazza rigida e rugosa).
  rough: number
}

// Lunghezza dell'unione di intervalli [a, b].
function span(intervals: [number, number][]) {
  intervals.sort((p, q) => p[0] - q[0])
  let total = 0,
    end = -Infinity
  for (const [a, b] of intervals) {
    if (b <= end) continue
    total += b - Math.max(a, end)
    end = b
  }
  return total
}

/** Efficienza delle pinne in acqua e delle zampe a terra dovuta al gene `aquatic` (oltre al tipo di arto). */
export function habitatYield(aquatic: number) {
  return { swim: E.swimGene[0] + E.swimGene[1] * aquatic, walk: E.walkGene[0] - E.walkGene[1] * aquatic }
}

export function hull(body: readonly Cell[], aquatic: number): Hull {
  const cells = cartesian(body)
  const limbs = limbsOf(cells, aquatic)
  const gene = habitatYield(aquatic)
  let mass = 0,
    swim = 0,
    walk = 0,
    ideal = 0,
    legs = 0,
    motors = 0,
    armor = 0,
    meat = false,
    gut = false
  const across: [number, number][] = [],
    along: [number, number][] = []
  cells.forEach((c, i) => {
    const r = radius(c)
    mass += (2 * r) ** 2 * (c.type === 'armor' ? E.armorDensity : 1)
    across.push([c.y - r, c.y + r])
    along.push([c.x - r, c.x + r])
    if (c.type === 'armor') armor++
    if (c.type === 'meat') meat = true
    if (c.type === 'gut') gut = true
    if (c.type !== 'motor') return
    const force = c.x < 0 ? 1 : E.offAxis
    const fin = limbs[i] === 'fin'
    ideal += force
    motors++
    if (!fin) legs++
    swim += force * (fin ? 1 : E.legSwim)
    walk += force * (fin ? E.finWalk : 1)
  })
  // Muscolatura da caccia dei carnivori puri, come il vecchio `huntingSpeed`.
  const hunt = meat && !gut ? E.huntingSpeed : 1
  return {
    mass,
    width: span(across),
    length: span(along),
    swim: E.swimForce * swim * gene.swim * hunt,
    walk: E.walkForce * walk * gene.walk * hunt,
    swimYield: ideal ? (swim * gene.swim) / ideal : 1,
    walkYield: ideal ? (walk * gene.walk) / ideal : 1,
    legShare: motors ? legs / motors : 0,
    feet: legs,
    rough: (1 + E.armorDrag * armor) ** 2,
  }
}

/**
 * Coefficienti del mezzo per un corpo in un bioma: spinta massima, resistenza dell'acqua
 * (lineare e quadratica, in avanti e di fianco) e attrito del terreno (radente e viscoso).
 * Nell'acqua bassa le pinne nuotano e le zampe in parte poggiano sul fondo (`groundContact`).
 */
function medium(h: Hull, biome: number) {
  const water = E.waterDrag[biome] * h.rough
  // Resistenza di forma (il fronte da spostare) più attrito della pelle lungo il fianco.
  const front = h.width + E.waterSkin * h.length,
    flank = h.length + E.waterSkin * h.width
  // Quanto del corpo poggia sul terreno: tutto a terra, solo le zampe nell'acqua bassa, niente al largo.
  const ground = biome >= 2 ? 1 : E.groundContact[biome] * h.legShare
  const g = E.groundContact[biome]
  // Spinta: le pinne nuotano sempre in acqua; le zampe camminano dove toccano e remano dove no.
  const swim = biome >= 2 ? 0 : h.swim * (1 - g * h.legShare),
    walk = biome >= 2 ? h.walk : h.walk * g * h.legShare
  const thrust = swim + walk
  const ideal = swim / Math.max(0.05, h.swimYield) + walk / Math.max(0.05, h.walkYield)
  return {
    thrust,
    // Rendimento degli arti: la spinta utile sul lavoro dei muscoli.
    yield: thrust ? thrust / ideal : 1,
    walk,
    keel: biome <= 1 ? (E.waterKeel * flank) / front : 0,
    quad: water * E.waterQuad * front + ground * h.mass * E.groundDrag[biome],
    linear: water * E.waterLinear * front + ground * h.mass * E.groundViscous[biome],
    coulomb: ground * E.groundFriction[biome],
    sideQuad: water * E.waterQuad * flank,
    sideLinear: water * E.waterLinear * flank + ground * h.mass * E.groundGrip,
    ground,
  }
}

/** Velocità di regime a piena spinta (comando 1) in un bioma: dove spinta e resistenze si equilibrano. */
export function terminal(h: Hull, biome: number, command = 1) {
  const m = medium(h, biome)
  const force = m.thrust * command - m.coulomb * h.mass
  if (force <= 0) return 0
  if (!m.quad) return force / m.linear
  return (-m.linear + Math.sqrt(m.linear ** 2 + 4 * m.quad * force)) / (2 * m.quad)
}

export type Velocity = { vx: number; vy: number }
/**
 * Spesa metabolica dei muscoli per un secondo di spinta `force` a velocità `forward`, data la quota
 * `recruit` della forza massima che stanno dando (0–1, oltre 1 nella fuga).
 * - Lavoro: spinta × avanzamento, come prima.
 * - Tenuta: spingere costa anche senza avanzare (frenare, spingere contro un ostacolo): `holdCost` × forza.
 * - Reclutamento: per primo lavorano le fibre lente ed efficienti, poi via via quelle rapide che sprecano
 *   di più (principio della taglia di Henneman); il costo cresce col quadrato della quota reclutata e
 *   vale 1 a pieno reclutamento, dove è stato tarato `workUnit`. Più motori che spingono poco ciascuno
 *   costano meno di un motore solo al massimo: un corpo con tanti muscoli va a passo di crociera con
 *   poca spesa, mentre la velocità massima resta cara per tutti.
 */
export function effort(force: number, forward: number, recruit: number) {
  const f = Math.abs(force)
  const work = Math.max(0, force) * Math.max(0, forward) + E.holdCost * f
  return (work * (1 + E.recruitCost * recruit * recruit)) / (1 + E.recruitCost)
}

/**
 * Un passo di `dt` secondi. `command` è la velocità desiderata come frazione della velocità di regime
 * nel mezzo attuale (oltre 1 nella fuga: i muscoli danno più del solito). La spinta è quella che
 * mantiene la velocità desiderata (resistenza prevista più una correzione), mai oltre il massimo:
 * a velocità di crociera i muscoli reclutano solo la forza che serve. A terra arriva a impulsi, un
 * passo alla volta. Restituisce lo spostamento in avanti e di lato nel piano del corpo, il lavoro
 * muscolare speso (effort() diviso il rendimento degli arti).
 */
export function locomote(
  h: Hull,
  v: Velocity,
  angle: number,
  command: number,
  biome: number,
  phase: number,
  dt: number,
) {
  const m = medium(h, biome)
  const co = Math.cos(angle),
    si = Math.sin(angle)
  let forward = v.vx * co + v.vy * si,
    side = v.vy * co - v.vx * si
  let thrust = 0,
    recruit = 0
  if (m.thrust > 0) {
    const target = Math.max(0, command) * terminal(h, biome)
    const hold = target > 0 ? m.quad * target * target + m.linear * target + m.coulomb * h.mass : 0
    // Per frenare gli arti puntati sul terreno reagiscono più in fretta che per accelerare.
    const gain = target < forward && m.ground ? E.brakeGain : E.thrustGain
    const need = hold + gain * h.mass * (target - forward)
    // Chi poggia sul terreno può anche frenare puntando gli arti; in acqua si scivola per inerzia.
    thrust = Math.max(-m.walk, Math.min(need, m.thrust * Math.max(1, command)))
    // Quota della forza massima chiesta ai muscoli: in avanti sugli arti che spingono, in frenata sulle zampe.
    recruit = thrust >= 0 ? thrust / m.thrust : -thrust / m.walk
    // Andatura: a terra la spinta arriva a impulsi; più zampe si alternano, più è regolare.
    if (thrust > 0) thrust *= 1 + m.ground * (E.gaitPulse / Math.max(1, h.feet)) * Math.sin(phase)
  }
  // Effetto chiglia: in acqua il corpo che scivola di lato devia il flusso e riallinea la velocità alla
  // direzione del muso, senza perderla. Un corpo lungo e stretto tiene meglio la rotta di uno tozzo.
  if (m.keel) {
    const speed2 = forward * forward + side * side
    side *= Math.exp(-m.keel * dt)
    forward = (forward < 0 ? -1 : 1) * Math.sqrt(Math.max(0, speed2 - side * side))
  }
  // Integrazione semi-implicita: la resistenza non inverte mai il moto.
  forward = (forward + (thrust / h.mass) * dt) / (1 + (dt * (m.linear + m.quad * Math.abs(forward))) / h.mass)
  side = side / (1 + (dt * (m.sideLinear + m.sideQuad * Math.abs(side))) / h.mass)
  // Attrito radente: ferma del tutto un corpo che spinge meno del proprio peso.
  const stop = m.coulomb * dt
  forward = Math.sign(forward) * Math.max(0, Math.abs(forward) - stop)
  side = Math.sign(side) * Math.max(0, Math.abs(side) - stop * E.sideFriction)
  v.vx = forward * co - side * si
  v.vy = forward * si + side * co
  return {
    forward: forward * dt,
    side: side * dt,
    work: (effort(thrust, forward, recruit) * dt) / Math.max(0.2, m.yield),
  }
}

/**
 * Urto fra due corpi molli lungo la normale di contatto (nx, ny), che punta da `b` verso `a`. Se si
 * stanno avvicinando, un impulso uguale e opposto annulla la velocità relativa lungo la normale e ne
 * restituisce solo la frazione `restitution`: le membrane assorbono quasi tutto. La quantità di moto
 * totale si conserva, la componente tangenziale non cambia. Un corpo pesante che investe uno leggero
 * gli cede molta velocità e ne perde poca. `bias` (unità/s) è la velocità minima di separazione che la
 * membrana compressa impone, come una molla: con membrane compenetrate i corpi si allontanano anche se
 * erano fermi, sempre per quantità di moto e in proporzione inversa alla massa. Restituisce l'impulso
 * scambiato (massa · unità/s).
 */
export function collide(a: Velocity, ma: number, b: Velocity, mb: number, nx: number, ny: number, bias = 0) {
  const length = Math.hypot(nx, ny)
  if (!length || !(ma > 0) || !(mb > 0)) return 0
  nx /= length
  ny /= length
  const approach = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
  if (approach >= bias) return 0
  const target = Math.max(approach < 0 ? -E.restitution * approach : 0, bias)
  const impulse = (target - approach) / (1 / ma + 1 / mb)
  a.vx += (impulse / ma) * nx
  a.vy += (impulse / ma) * ny
  b.vx -= (impulse / mb) * nx
  b.vy -= (impulse / mb) * ny
  return impulse
}
