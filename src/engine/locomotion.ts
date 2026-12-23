import { ecology as E } from './config.ts'
import { BODY_SCALE, cellMass, finsOf, mechanics, radius, type Cell } from './body.ts'

/**
 * Locomozione per forze. Il cervello chiede una velocità e una velocità di rotazione, i muscoli le traducono in
 * spinta e momento torcente e il mezzo (acqua o terreno) oppone la sua resistenza: velocità e virata sono una
 * conseguenza, non un dato imposto.
 *
 * Tutto si ricava dal corpo a riposo (il genoma espresso), una volta per forma, con la stessa meccanica di
 * body.ts (`mechanics`: massa, baricentro pesato, inerzia):
 * - massa: Σ(2r)², la corazza pesa `armorDensity` volte;
 * - ampiezza frontale: quanto il corpo è largo di traverso alla direzione di marcia (unione degli
 *   intervalli [v − r, v + r] delle cellule); è ciò che l'acqua deve spostare avanzando;
 * - lunghezza: lo stesso lungo l'asse del corpo; è la resistenza di fianco, la "chiglia";
 * - spinte massime in acqua e sul terreno, dalle cellule motorie (dietro 1, davanti `offAxis`
 *   come in body.ts anatomy) secondo l'arto: pinne in acqua, zampe sul terreno;
 * - rotazione: ogni motore spinge nel punto in cui sta, quindi produce un momento attorno al baricentro.
 *   Spingendo tutti insieme in avanti, i motori fuori asse fanno girare il corpo da sé (momento passivo);
 *   reclutati in modo diseguale, o spingendo di traverso, lo fanno girare a comando (al massimo Σ forza ×
 *   braccio). L'acqua e il terreno frenano la rotazione come frenano l'avanzamento, cellula per cellula.
 * Una fila di motori allineati dietro il corpo (una coda) spinge quanto la stessa fila messa di
 * traverso ma con un fronte stretto: in acqua va più veloce e spende meno, senza nessun gene apposta.
 * Un corpo senza motori non può né avanzare né girare da sé.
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
  // Baricentro rispetto al nucleo (unità del mondo) e momento d'inerzia attorno a esso (massa · unità²).
  cu: number
  cv: number
  inertia: number
  // Momento passivo delle spinte in avanti a pieno reclutamento, nuotando e camminando: Σ F · −(v − cv).
  swimArm: number
  walkArm: number
  // Momento massimo che i motori danno spingendo di traverso al proprio braccio: Σ F · braccio.
  swimLever: number
  walkLever: number
  // Momenti della resistenza alla rotazione: in acqua Σ 2r·d² e Σ 2r·d³ (larghezza che spazza l'acqua),
  // sul terreno Σ m·d, Σ m·d², Σ m·d³ (peso che striscia), con d distanza dal baricentro in unità del mondo;
  // `yaw` è Σ 2r·(u − cu)²: avanzando, le cellule davanti e dietro al baricentro tagliano di traverso la corrente.
  sweep: [number, number]
  yaw: number
  drag: [number, number, number]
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

/** Con `flow` (transport.ts) ogni motore spinge, e consuma, per quanto è nutrito. */
export function hull(body: readonly Cell[], aquatic: number, flow?: readonly number[]): Hull {
  const { cells, mass, cu, cv, inertia } = mechanics(body)
  const fins = finsOf(cells, aquatic)
  const gene = habitatYield(aquatic)
  const k = BODY_SCALE
  let swim = 0,
    walk = 0,
    ideal = 0,
    legs = 0,
    motors = 0,
    armor = 0,
    swimArm = 0,
    walkArm = 0,
    swimLever = 0,
    walkLever = 0
  const sweep: [number, number] = [0, 0],
    drag: [number, number, number] = [0, 0, 0]
  let yaw = 0
  const across: [number, number][] = [],
    along: [number, number][] = []
  cells.forEach((c, i) => {
    const r = radius(c)
    across.push([c.y - r, c.y + r])
    along.push([c.x - r, c.x + r])
    // Distanza dal baricentro, col raggio del disco: anche una cellula sul baricentro ruotando sposta il mezzo.
    const d = k * Math.sqrt((c.x - cu) ** 2 + (c.y - cv) ** 2 + (r * r) / 2)
    sweep[0] += 2 * r * d * d
    sweep[1] += 2 * r * d * d * d
    yaw += 2 * r * (k * (c.x - cu)) ** 2
    const m = cellMass(c)
    drag[0] += m * d
    drag[1] += m * d * d
    drag[2] += m * d * d * d
    if (c.type === 'armor') armor++
    if (c.type !== 'motor') return
    const force = (c.x < 0 ? 1 : E.offAxis) * (flow?.[i] ?? 1)
    const fin = fins[i] ?? 0
    const s = force * (E.legSwim + (1 - E.legSwim) * fin) * gene.swim,
      w = force * (1 + (E.finWalk - 1) * fin) * gene.walk
    ideal += force
    motors++
    legs += 1 - fin
    swim += s
    walk += w
    // Spinta in avanti a distanza (v − cv) dal baricentro: momento −(v − cv)·F (positivo = verso +v).
    const arm = -k * (c.y - cv)
    swimArm += s * arm
    walkArm += w * arm
    swimLever += s * d
    walkLever += w * d
  })
  return {
    mass,
    width: span(across),
    length: span(along),
    swim: E.swimForce * swim,
    walk: E.walkForce * walk,
    swimYield: ideal ? swim / ideal : 1,
    walkYield: ideal ? walk / ideal : 1,
    legShare: motors ? legs / motors : 0,
    feet: legs,
    rough: (1 + E.armorDrag * armor) ** 2,
    cu: k * cu,
    cv: k * cv,
    inertia: k * k * inertia,
    swimArm: E.swimForce * swimArm,
    walkArm: E.walkForce * walkArm,
    swimLever: E.swimForce * swimLever,
    walkLever: E.walkForce * walkLever,
    sweep,
    yaw,
    drag,
  }
}

/**
 * Coefficienti del mezzo per un corpo in un bioma: spinta massima, resistenza dell'acqua
 * (lineare e quadratica, in avanti e di fianco) e attrito del terreno (radente e viscoso), per
 * l'avanzamento e per la rotazione attorno al baricentro.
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
  const swimming = biome >= 2 ? 0 : 1 - g * h.legShare,
    walking = biome >= 2 ? 1 : g * h.legShare
  const swim = h.swim * swimming,
    walk = h.walk * walking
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
    // Rotazione: momento passivo a pieno reclutamento (in avanti e, per le sole zampe, in frenata), momento
    // massimo di sterzata e resistenze del mezzo, con gli stessi coefficienti dell'avanzamento.
    arm: h.swimArm * swimming + h.walkArm * walking,
    brakeArm: h.walkArm * walking,
    lever: h.swimLever * swimming + h.walkLever * walking,
    spinLinear:
      E.turnDrag * (water * E.waterLinear * h.sweep[0] + ground * E.groundViscous[biome] * h.drag[1]),
    spinQuad: E.turnDrag * (water * E.waterQuad * h.sweep[1] + ground * E.groundDrag[biome] * h.drag[2]),
    spinCoulomb: ground * E.groundFriction[biome] * h.drag[0],
    // Smorzamento della rotazione per unità di velocità in avanti: chi avanza in acqua tiene la rotta (come una
    // chiglia), perché girando le cellule lontane dal baricentro tagliano la corrente di traverso.
    spinYaw: E.turnDrag * water * E.waterQuad * h.yaw,
  }
}

/** Velocità di regime a piena spinta (comando 1) in un bioma: dove spinta e resistenze si equilibrano. */
export function terminal(h: Hull, biome: number, command = 1) {
  return cruise(medium(h, biome), h.mass, command)
}
function cruise(m: ReturnType<typeof medium>, mass: number, command: number) {
  const force = m.thrust * command - m.coulomb * mass
  if (force <= 0) return 0
  if (!m.quad) return force / m.linear
  return (-m.linear + Math.sqrt(m.linear ** 2 + 4 * m.quad * force)) / (2 * m.quad)
}

// Velocità di rotazione di regime (rad/s) sotto un momento costante, avanzando a `speed`, contro il mezzo.
function rate(m: ReturnType<typeof medium>, moment: number, speed: number) {
  const torque = moment - m.spinCoulomb,
    linear = m.spinLinear + m.spinYaw * speed
  if (torque <= 0) return 0
  if (!m.spinQuad) return linear ? torque / linear : 0
  return (-linear + Math.sqrt(linear ** 2 + 4 * m.spinQuad * torque)) / (2 * m.spinQuad)
}
/** Velocità di rotazione di regime (rad/s) con tutto il momento di sterzata e il reclutamento `recruit`,
 * avanzando a `speed` unità/s (predefinito: da fermo). */
export function spinRate(h: Hull, biome: number, recruit = 1, speed = 0) {
  const m = medium(h, biome)
  return rate(m, m.lever * recruit, speed)
}

export type Velocity = { vx: number; vy: number }
/**
 * Stato della rotazione di un corpo: `omega` è la velocità angolare (rad/s, positiva verso +v) e persiste fra
 * un passo e l'altro; `target` è la velocità angolare chiesta dal cervello, oppure undefined se i muscoli non
 * sterzano (sonno, bevuta): allora il corpo gira solo per il momento passivo e si ferma per attrito.
 */
export type Spin = { omega: number; target?: number }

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
 * Vale anche per la sterzata: forza = momento / braccio medio, velocità = rotazione × braccio medio.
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
 * passo alla volta.
 *
 * Con `spin` integra anche la rotazione: i motori danno il momento che serve per raggiungere la velocità
 * angolare chiesta (resistenza prevista più una correzione), tolto quello passivo delle spinte fuori asse. Gli
 * stessi muscoli servono ad avanzare e a sterzare: la quota reclutata in tutto, √(avanti² + sterzo²), non
 * supera il massimo (1, oltre nella fuga): se avanzare e sterzare insieme chiedono di più, entrambe le richieste
 * si riducono in proporzione (chi deve girare molto rallenta, chi corre al massimo gira più largo). `efficiency` (0–1) è la parte
 * della forza dei muscoli che arriva al mezzo: un corpo deformato (soft.ts) ne disperde una parte. La stessa
 * spinta chiede allora più muscoli (più lavoro e reclutamento più caro) e la spinta massima cala: la
 * deformazione costa energia e velocità di punta, non fa mai risparmiare.
 *
 * Restituisce lo spostamento in avanti e di lato nel piano del corpo, la rotazione (rad) e il lavoro
 * muscolare speso (effort() diviso il rendimento degli arti e l'efficienza).
 */
export function locomote(
  h: Hull,
  v: Velocity,
  angle: number,
  command: number,
  biome: number,
  phase: number,
  dt: number,
  spin?: Spin,
  efficiency = 1,
) {
  const m = medium(h, biome)
  // Parte della forza dei muscoli che arriva al mezzo: il resto si disperde nel corpo che si deforma.
  const e = Math.min(1, Math.max(0.2, efficiency))
  const co = Math.cos(angle),
    si = Math.sin(angle)
  let forward = v.vx * co + v.vy * si,
    side = v.vy * co - v.vx * si
  const most = Math.max(1, command)
  let thrust = 0,
    recruit = 0,
    steer = 0,
    turning = 0
  // Spinta che servirebbe per la velocità desiderata (resistenza prevista più una correzione).
  let need = 0
  if (m.thrust > 0) {
    const target = Math.max(0, command) * cruise(m, h.mass, 1)
    const hold = target > 0 ? m.quad * target * target + m.linear * target + m.coulomb * h.mass : 0
    // Per frenare gli arti puntati sul terreno reagiscono più in fretta che per accelerare.
    const gain = target < forward && m.ground ? E.brakeGain : E.thrustGain
    need = hold + gain * h.mass * (target - forward)
  }
  const omega = spin?.omega ?? 0
  // Momento di sterzata voluto (positivo verso +v).
  let want = 0
  if (spin && spin.target !== undefined && m.lever > 0) {
    const w = spin.target
    // Momento per tenere la rotazione chiesta contro il mezzo, più la correzione verso di essa, meno il momento
    // passivo previsto delle spinte fuori asse: un corpo sbilanciato va dritto solo sterzando contro, e paga.
    const passive = need > 0 ? (Math.min(need, m.thrust * e * most) / m.thrust) * m.arm : 0
    const speed = Math.abs(forward)
    const hold =
      (m.spinLinear + m.spinYaw * speed) * w +
      m.spinQuad * w * Math.abs(w) +
      (w ? Math.sign(w) * m.spinCoulomb : 0)
    want = hold + E.turnGain * h.inertia * (w - omega) - passive
  }
  if (m.thrust > 0) {
    // Quote dei muscoli chieste per avanzare (o frenare, solo con le zampe) e per sterzare. Gli stessi muscoli
    // fanno l'una e l'altra cosa: se insieme chiedono più del massimo, entrambe si riducono in proporzione.
    // Una richiesta oltre il massimo non conta più del massimo: non toglie muscoli all'altra.
    // Con il corpo deformato la stessa spinta chiede più muscoli (`e`).
    const ahead = Math.min(most, need >= 0 ? need / (m.thrust * e) : m.walk ? -need / (m.walk * e) : 0)
    const twist = m.lever ? Math.min(most, Math.abs(want) / (m.lever * e)) : 0
    const total = Math.hypot(ahead, twist)
    const k = total > most ? most / total : 1
    turning = twist * k
    steer = Math.sign(want) * turning * m.lever * e
    thrust = need >= 0 ? ahead * k * m.thrust * e : -ahead * k * m.walk * e
    // Quota della forza massima chiesta ai muscoli: in avanti sugli arti che spingono, in frenata sulle zampe.
    recruit = ahead * k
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
  // Muscoli reclutati in tutto, per avanzare e per sterzare: decide il costo di ogni unità di lavoro.
  const total = Math.hypot(recruit, turning)
  let work = effort(thrust, forward, total)
  let turn = 0
  if (spin) {
    // Momento di tutte le spinte attorno al baricentro: quello passivo delle spinte in avanti (o della
    // frenata sulle zampe) più quello di sterzata.
    const passive =
      thrust > 0 && m.thrust
        ? (thrust / m.thrust) * m.arm
        : thrust < 0 && m.walk
          ? (thrust / m.walk) * m.brakeArm
          : 0
    const torque = passive + steer
    const linear = m.spinLinear + m.spinYaw * Math.abs(forward)
    let w =
      (omega + (torque / h.inertia) * dt) / (1 + (dt * (linear + m.spinQuad * Math.abs(omega))) / h.inertia)
    w = Math.sign(w) * Math.max(0, Math.abs(w) - (m.spinCoulomb * dt) / h.inertia)
    spin.omega = w
    turn = w * dt
    if (steer) {
      // Braccio medio dei motori: la sterzata è una forza |steer| / braccio applicata a velocità ω × braccio.
      const lever = m.lever / m.thrust
      work += effort(Math.abs(steer) / lever, Math.sign(steer) * w * lever, total)
    }
  }
  return {
    forward: forward * dt,
    side: side * dt,
    turn,
    work: (work * dt) / Math.max(0.2, m.yield * e),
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
