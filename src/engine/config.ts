/** Secondi e distanze sono sempre riferiti al mondo simulato. */
export const HZ = 20
export const DAY = 120
export function light(tick: number) {
  return Math.min(1, Math.max(0, 0.78 + 0.85 * Math.sin((2 * Math.PI * tick) / (HZ * DAY))))
}

/**
 * Istinto del morso dei fondatori: due pesi ereditari verso l'uscita «morso» (colonna 28), che la selezione
 * può rafforzare, spostare o perdere. Il neurone 2 è quello della sazietà (tanh(4 × energia − 3,48): negativo
 * a stomaco vuoto, zero verso l'87%); con peso negativo la fame spinge a mordere. Il neurone 3 è tonico (satura
 * a circa 0,96) e trattiene con un freno costante. L'uscita vale circa tanh(−0,56 − sazietà): a energia 68 è
 * vicina a 0,08, la soglia media della personalità ((1 − aggressività) × 0,16), a 50 tutti mordono, oltre 75
 * nessuno. Alla nascita somiglia alla vecchia soglia fissa (68), ma è graduale, cambia con l'aggressività
 * di ciascuno ed evolve. I due neuroni esistono in ogni cervello, anche senza cellule cerebrali.
 */
export const biteReflex = { satiety: -1, drive: -0.58 }

export const ecology = {
  founders: 500,
  lineages: 14,
  safetyLimit: 3000,
  // Inizio primordiale: poche stirpi di 3 o 4 cellule, nate in acqua. Finché un corpo ha meno di
  // simpleUntil cellule tende ad aggiungerne, così gli organi si guadagnano in ore e non in giorni.
  primordialFounders: 16,
  // Il mondo primordiale ha regions × regions zone con una propria parte di energia per le piante: chi prospera
  // in una non affama le altre, e i fondatori sono divisi fra tutte. A separarle è solo la distanza.
  regions: 2,
  primordialLineages: 6,
  primordialAquatic: [0.55, 0.8, 0.65],
  simpleUntil: 7,
  // Probabilità di mutazione dei corpi semplici nei mondi nati prima del tasso ereditabile.
  simpleMutation: 0.4,
  simpleAddUntil: 0.58,
  simpleRemoveUntil: 0.66,
  // Distanza di specie per corpi piccoli: numero di cellule della stirpe più questo, fino a speciesDistance.
  simpleDistance: 1,
  // Quando muta lo stomaco, probabilità che si specializzi nella carne.
  primordialDiet: 0.9,
  cellEnergy: 1,
  // Leggi 13: il corpo si paga una cellula alla volta. `tissue`: energia di una cellula, `birth`: energia dispersa in
  // una divisione. Sotto `starving` di energia, senza riserve, il corpo riassorbe una cellula al secondo (l'ultima
  // cresciuta) e ne ricava la quota `reclaim`; non scende sotto la parte `core` delle sue cellule.
  body: { tissue: 1.5, birth: 13, starving: 6, reclaim: 0.8, core: 0.5 },
  // Leggi 14: indole ereditata (nature.ts). `sigma`: quanto varia un tratto da genitore a figlio; `shared`: parte del
  // carattere che viene dall'indole, il resto è individuale. Le coppie sono i valori a tratto 0 e a tratto 1 di sete
  // a cui si beve, stanchezza a cui si dorme, durata della fuga (per fearSeconds) ed energia per accoppiarsi;
  // `founder` riproduce quasi le soglie fisse di prima. Sotto `parched` e con stanchezza piena non si aspetta più.
  nature: {
    sigma: 0.06,
    shared: 0.5,
    drink: [40, 99],
    sleep: [50, 100],
    fear: [0, 2],
    mate: [40, 100],
    founder: { thirst: 0.9, wake: 0.9, fright: 0.5, patience: 0.47, night: 0.25, depth: 0.5, lure: 0.6, dread: 0.5, gasp: 0.6 },
    parched: 20,
  },
  // Leggi 16: la quota di chi nuota (0 = pelo dell'acqua, in unità del mondo). `climb`: velocità massima in verticale,
  // `cost`: parte del costo di movimento di un corpo di riferimento che sale o scende a tutta forza, `sink`: velocità
  // con cui affonda un corpo di sola corazza (il grasso galleggia), `body`: mezzo spessore di un corpo adulto, `air`:
  // distanza dalla superficie a cui i polmoni non arrivano più, `fade`: profondità che toglie il 63% della luce,
  // `settle`: distanza dalla quota preferita che chiede tutta la forza, `plant`: altezza di una pianta d'acqua (minima, e in più per taglia),
  // `afloat`: taglia sotto cui una pianta d'acqua galleggia.
  depth: { climb: 22, cost: 0.4, sink: 9, body: 7.5, air: 24, fade: 130, settle: 60, plant: [20, 110], afloat: 0.35 },
  // Leggi 15: quanto lontano si vede con la luce che c'è (sight.ts). `day` e `night`: quota della portata di giorno e
  // di notte, per chi ha occhi da giorno e per chi li ha da notte; `deep`: luce che arriva nell'acqua profonda;
  // `sharp`: parte della portata entro cui si riconosce un animale con uno, due, tre o più occhi; `rest`: quanta
  // stanchezza in meno basta per dormire nelle ore in cui i propri occhi rendono poco.
  seeing: { day: [1, 0.65], night: [0.35, 0.9], deep: 0.6, sharp: [0.6, 0.8, 1], rest: 25 },
  decaySeconds: 35,
  maxCells: 16,
  maxExtras: 3,
  // Spinta di una cellula motoria davanti al baricentro: il corpo frena il proprio flusso.
  offAxis: 0.78,
  // Mezza apertura del campo visivo di ogni occhio.
  eyeField: Math.PI / 2,
  addUntil: 0.36,
  removeUntil: 0.62,
  changeUntil: 0.86,
  maxAlgae: 3000,
  // Energia totale di alghe, corpi, riserve, uova e carcasse.
  energyBudget: 93000,
  algaePerSecond: 52,
  algaeEnergy: 15,
  spreadAlgae: 132,
  spreadFounders: 235,
  founderMinEnergy: 48,
  founderMinHydration: 52,
  founderMaxEnergy: 86,
  seedEnergy: 65,
  lifespan: 230,
  lifespanVariation: 0.1,
  // Gene della longevità: moltiplica la vita massima. Vivere di più costa:
  // metabolismo di base più alto e maturità più tarda (e viceversa).
  longevityMin: 0.5,
  longevityMax: 2,
  founderLongevity: 0.25,
  longevitySigma: 0.07,
  longevityCost: 0.6,
  longevityMaturity: 0.75,
  // Invecchiamento: forza (velocità e morso) in funzione della frazione di vita.
  // Giovani fino a youthUntil, anziani da elderFrom; la fragilità aumenta il danno subito.
  youthUntil: 0.1,
  youthVigor: 0.7,
  elderFrom: 0.7,
  elderVigor: 0.55,
  frailty: 1,
  // Vegetazione viva: le alghe nascono da semi di altre alghe vicine, se il
  // terreno è abbastanza fertile e non troppo affollato. Il pascolo impoverisce
  // il terreno, che si riprende piano; le carcasse lo concimano.
  soilFertility: [0.12, 0.75, 0.3, 0.6],
  wetBonus: 0.5,
  seedRadius: 70,
  sporeChance: 0.08,
  seedAttempts: 6,
  crowding: 14,
  grazeDepletion: 0.04,
  soilRecovery: 0.004,
  manure: 0.004,
  // Nutrienti disciolti (leggi 3, mondi primordiali). Le prime creature non hanno stomaco: assorbono
  // dall'acqua attraverso la superficie esposta, al secondo nutrientUptake × superficie × quantità della casella.
  // Fonte esterna del mondo: le alghe in acqua rilasciano essudati (nutrientExudation al secondo per alga,
  // con la luce come la loro crescita), sempre entro energyBudget. Le carcasse in acqua sciolgono nel campo
  // decayDissolve dell'energia che perdono decomponendosi, il resto è calore dei decompositori. Il campo si
  // diffonde fra caselle bagnate vicine (nutrientDiffusion al secondo) e i batteri ne degradano nutrientLoss
  // al secondo. Ogni casella bagnata parte con nutrientInitial.
  nutrientUptake: 0.3,
  nutrientExudation: 0.1,
  nutrientLoss: 0.015,
  nutrientDiffusion: 0.3,
  nutrientInitial: 2,
  decayDissolve: 0.6,
  // Semi portati dagli animali: a volte un seme di cespuglio attraversa intero l'intestino, più di rado uno si
  // attacca al corpo di chi sfiora la pianta (probabilità al secondo). Cadono dove l'animale si trova in quel momento.
  seedSurvival: 0.2,
  seedTransit: 8,
  seedCling: 0.01,
  seedClingTime: 5,
  maxCarried: 4,
  // Escrementi: la parte non digerita del pasto si accumula ed esce quando supera dungPerCell × cellule. Decomponendosi
  // restituisce energia al bilancio e fertilità al terreno, in proporzione all'energia persa.
  undigestedPlant: 0.15,
  undigestedMeat: 0.05,
  dungPerCell: 1.5,
  dungSeconds: 35,
  dungManure: 0.004,
  maxDropped: 300,
  // Flora ereditaria (leggi 4, src/engine/flora.ts). Ogni pianta ha tratti continui che si ereditano con mutazioni.
  // Energia: algaeEnergy × (sizeEnergy[0] + sizeEnergy[1] × taglia) × (1 + frutto). Fecondità (figli per occasione):
  // grow / growRange[1] × (1 − cost.size × taglia) / (1 + cost.thorns × spine + cost.toxin × veleno + cost.fruit × frutto).
  // In acqua la luce del fondo profondo vale (1 − taglia)^depthPower; il disciolto nutre con n / (n + nutrientHalf) e una
  // pianta acquatica nuova ne prende uptake della sua energia. Un morso toglie al massimo `bite`; le spine ne
  // tolgono thornGuard × spine e feriscono di thornWound × spine. Chi mangia il frutto ingoia un seme con probabilità
  // seedSurvival × animalSeed × quota animale + fruitSeed × frutto. I semi partono a reach × seedRadius secondo il
  // mezzo, a volte (sporeChance) molto più lontano (longJump). Ogni figlio muta con probabilità `mutation`
  // (deviazione `sigma` della scala di ogni tratto); oltre `split` dai tratti della fondatrice nasce una stirpe
  // nuova, finché le stirpi vive sono meno di maxLineages (poi il figlio va alla stirpe più vicina).
  flora: {
    sizeEnergy: [0.4, 1.6],
    maxFruit: 0.6,
    growRange: [0.5, 2],
    cost: { size: 0.4, thorns: 0.65, toxin: 0.65, fruit: 0.6 },
    lifeSize: [0.6, 0.8],
    depthPower: 3,
    nutrientHalf: 1.5,
    uptake: 0.25,
    bite: 15,
    thornGuard: 0.7,
    thornWound: 8,
    toxin: 1,
    fruitSeed: 1,
    animalSeed: 3,
    reach: { water: 3, wind: 2.5, animal: 0.5 },
    longJump: 8,
    mutation: 0.15,
    sigma: 0.05,
    split: 0.3,
    maxLineages: 180,
    // Occasioni (semi) per ogni unità del bilancio della luce: la fecondità decide chi fa figli, non quanti ne nascono.
    // Una pianta fa molti semi e quasi tutti muoiono: dove la vegetazione è rada (brucata) la luce torna a essere il
    // limite, come per le alghe delle leggi 3; con 30 solo un quinto della luce diventava piante e gli erbivori
    // restavano la metà.
    attempts: 120,
    // Leggi 12: parte dell'energia di una pianta già presente quando il seme attecchisce (il resto cresce con la luce), e
    // quota non digeribile del corpo di una pianta adulta di taglia 1 per chi ha una sola cellula digestiva; ogni altra
    // conta `ferment` in più, perché un intestino lungo ha tempo di scomporre la fibra.
    seedling: 0.3,
    fiber: 0.5,
    ferment: 0.5,
    // Parte di una pianta grande (per unità di taglia) che resta sotto terra quando la si bruca; se vale meno di
    // rootless di energia la pianta, brucata tutta, muore.
    roots: 0.5,
    rootless: 1,
    // Massa (in alghe delle leggi 3) da cui una pianta fa tutti i semi della sua fecondità; sotto ne fa in proporzione
    // alla radice della massa (le piccole e le brucate ne fanno meno).
    seedBiomass: 1,
    // Piante al massimo: la loro energia resta entro maxAlgae × algaeEnergy, ma le piccole possono essere di più.
    maxPlants: 4500,
    // Secondi di luce che si possono accumulare quando nessun seme attecchisce.
    store: 5,
    // Prosperità (fitness) da cui un settore regge la vegetazione piena: flora.crowding alghe. La somma sui 960
    // settori, dove crescono al meglio, è circa maxAlgae alghe: la vegetazione intera resta quella delle leggi 3, ma
    // ogni luogo ha la sua luce.
    lush: 0.5,
    // Prosperità media della vegetazione (pesata per energia) con cui tutta la luce diventa raccolto (leggi 7): è
    // quella di una buona stagione su terreno riposato. Sotto, il raccolto cala in proporzione.
    thrive: 0.44,
    crowding: 6,
    // Essudati di una pianta in acqua per unità di energia, rispetto a un'alga delle leggi 3 (nutrientExudation).
    // Nelle leggi 3 quasi tutte le alghe stanno in acqua o sulla riva ed essudano tutte; qui essuda solo ciò che sta
    // davvero in acqua: con 1,5 il flusso nel disciolto (essudati più piante morte) resta quello delle leggi 3, di cui
    // vivono i primi organismi senza stomaco. Con 1 ne arrivava la metà e i fondatori crescevano a stento.
    exudation: 1.5,
    // Sotto questa soglia spine e veleno non fanno effetto (flora.ts: il costo si paga lo stesso).
    defence: 0.1,
    // Umidità del suolo: moisture[0] lontano dall'acqua, 1 sulla riva, a metà strada dopo moisture[1] × ln 2 unità.
    moisture: [0.2, 200],
    // Repulsione innata per il gusto amaro (chemiorecezione al contatto, senza bisogno di imparare): vale
    // bitter × veleno della pianta × (1 − resistenza di chi mangia), e si confronta con la fame come il disgusto.
    bitter: 1,
    // Nemici specializzati dei semenzali: con un settore pieno (crowding alghe) di piante uguali al seme ne sopravvive
    // e^−enemies; la somiglianza cala come e^(−distanza / enemyRange) fra i tratti (geneDistance).
    enemies: 1.5,
    enemyRange: 0.3,
    // Ombra: sotto un settore pieno (crowding alghe) di piante più alte di almeno shadeSpan di taglia arriva e^−shade
    // della luce; con una differenza minore l'ombra è in proporzione.
    shade: 2,
    shadeSpan: 0.3,
  },
  // Vita media di una pianta di taglia e crescita medie (secondi, si allunga col ritmo della biologia); ogni secondo
  // una pianta brucata ricresce di regrowRate × grow della sua energia; sotto lo zero le piante muoiono con
  // probabilità coldDieback al secondo, le acquatiche e le piccole di più.
  plantLife: 150,
  regrowRate: 0.02,
  coldDieback: 0.004,
  // Un'alga diventa germoglio e poi cespuglio; solo i cespugli fanno semi.
  // Clima: temperatura media del mondo, differenza tra fasce calde e fredde,
  // escursione stagionale e tra giorno e notte (°C). Una stagione dura seasonDays giorni.
  meanTemperature: 14,
  latitudeSpread: 9,
  seasonSpread: 9,
  daySpread: 3,
  seasonDays: 6,
  // Perturbazioni: al massimo maxStorms, ne nasce una con stormChance al secondo.
  maxStorms: 6,
  stormChance: 0.05,
  stormSpeed: 6,
  stormRadius: 500,
  stormSeconds: 150,
  // Cicli lunghi (solo nei mondi primordiali): periodi caldi e freddi, siccità e anni umidi. I periodi, in giorni,
  // non sono multipli dell'anno (24 giorni) né fra loro, quindi il clima non si ripete mai uguale.
  // Dipendono solo da seme e tempo, mai da quante creature vivono, e crescono piano nei primi epochRamp giorni.
  epochHeat: [65, 41],
  epochRain: [37, 91],
  epochTemperature: 4,
  epochDrought: 0.6,
  epochRamp: 48,
  // Sotto freezeAt °C l'acqua bassa ghiaccia: si cammina, non si beve.
  freezeAt: 0,
  // Freddo: sotto coldBelow °C si spende energia per scaldarsi (meno con riserve e taglia).
  coldBelow: 6,
  coldCost: 0.02,
  // Ritmo dei corpi a sangue freddo (leggi 8): metabolismo, digestione, assorbimento, crescita, guarigione e
  // decomposizione vanno come q10^((T − reference) / 10), entro range; i muscoli come il ritmo^limbs, mai oltre 1.
  // Un q10 fra 2 e 3 è quello misurato in quasi tutti gli animali a sangue freddo. Sostituisce coldCost.
  rhythm: { reference: 16, q10: 2, range: [0.25, 1.6], limbs: 0.5 },
  // Caldo: sopra heatAbove °C la sete cresce.
  heatAbove: 28,
  heatThirst: 0.05,
  sproutSeconds: 10,
  bushSeconds: 40,
  // Acqua e terra: gene aquatic da 0 (solo terra) a 1 (solo acqua).
  // Le stirpi fondatrici sono in parte terrestri, anfibie e acquatiche; i predatori
  // fondatori (le prime stirpi) partono terrestri e scoprono l'acqua evolvendo.
  aquaticLineages: [0.12, 0.12, 0.12, 0.85, 0.5],
  founderAquaticSigma: 0.05,
  aquaticSigma: 0.04,
  // Chi è acquatico (oltre 0,5) si secca fuori dall'acqua: sete moltiplicata.
  dryRate: 8,
  // Chi è terrestre (sotto 0,4) annega in acqua profonda: danni al secondo.
  drownDamage: 8,
  // Mondi primordiali: nessuna soglia sul gene. Le branchie danno ossigeno e acqua in proporzione al gene elevato
  // a questi esponenti, e seccano all'aria; ciò che manca di ossigeno in acqua profonda diventa danno.
  breathPower: 4,
  soakPower: 4,
  dryPower: 3,
  // Leggi 10: branchie e polmoni sono due geni separati (`gills`, `lungs`), ognuno con un costo al secondo.
  breathCost: 0.03,
  // Ossigeno nell'acqua (oxygen.ts), 1 = acqua satura a 16 °C. `enough`: quanto ne serve a branchie piene per un corpo
  // che vive al ritmo 1. Al secondo: `air` scambio con l'aria (`deep` la parte che resta in acqua
  // profonda, `ice` sotto il ghiaccio), `plants` prodotto per unità di
  // energia delle piante d'acqua in piena luce, `bacteria` respiro di chi degrada il disciolto, `body` respiro di un
  // corpo di riferimento, `diffusion` fra caselle.
  oxygen: { enough: 0.25, air: 0.02, deep: 0.5, ice: 0.1, plants: 0.00008, bacteria: 0.002, body: 0.004, diffusion: 0.1 },
  // Parassiti (leggi 11, parasites.ts). `width`: quanto ceppo e difese possono differire. Al secondo: `grow`, `clear` e
  // `learn` crescita del parassita, forza e rapidità della risposta; `harm` salute persa a corpo pieno; `contact` e
  // `dung` probabilità di contagio da chi è a contatto e da un escremento infetto; `wild` comparsa di un ceppo nuovo in
  // una creatura qualsiasi. `drain`: consumo in più a corpo pieno. `memory`: quanti ceppi le difese ricordano.
  parasite: {
    width: 0.15, guardSigma: 0.03, strainSigma: 0.05, dose: 0.05, gone: 0.02, memory: 3,
    grow: 0.08, clear: 0.16, learn: 0.012, harm: 0.7, weakness: 0.8, drain: 0.4,
    contact: 0.06, dung: 0.06, wild: 0.00001,
  },
  basalCost: 0.24,
  cellCost: {
    core: 0.05,
    motor: 0.1,
    gut: 0.075,
    eye: 0.055,
    brain: 0.105,
    meat: 0.085,
    mouth: 0.095,
    armor: 0.035,
    reserve: 0.015,
    signal: 0.04,
    repro: 0.012,
  },
  // Dalle leggi 3 un organo consuma `cellCost` intero solo mentre lavora: digerire, vedere e pensare da sveglio,
  // spingere, mordere. A riposo gli basta questa quota, il mantenimento del tessuto (stima, non una misura).
  // Nucleo, corazza e riserve non hanno un lavoro da spegnere e costano sempre uguale.
  restingShare: 0.3,
  // Costo del movimento: energia al secondo per `workUnit` di lavoro muscolare (spinta × avanzamento,
  // diviso il rendimento degli arti). workUnit è circa il lavoro al secondo di un fondatore acquatico
  // che nuota a piena andatura, quindi chi nuota spende quanto prima e chi cammina di più per metro.
  movementCost: 0.3,
  workUnit: 2500,
  // Spesa dei muscoli che spingono senza avanzare (frenata, spinta contro un ostacolo): la forza tenuta costa
  // quanto la stessa forza che avanzasse di holdCost unità al secondo.
  holdCost: 2,
  // Fibre rapide reclutate per ultime: a pieno reclutamento il costo per unità di lavoro è (1 + recruitCost)
  // volte quello delle sole fibre lente.
  recruitCost: 2,
  flightSpeed: 1.3,
  thirstPerSecond: 0.74,
  drinkPerSecond: 41,
  drinkBelow: 93,
  digestionSeconds: 2,
  biteRadius: 19,
  // Velocità angolare (rad/s) chiesta dal cervello con l'uscita di sterzo al massimo: è un comando, non una
  // velocità garantita. La danno i motori col loro momento (locomotion.ts), se ce la fanno nel mezzo in cui sono.
  turnSpeed: 2.45,
  // Correzione del momento di sterzata verso la velocità angolare chiesta (1/s).
  turnGain: 6,
  // Nella fuga lo sterzo è proporzionale allo scarto dalla direzione di fuga (per radiante), fino al massimo.
  fleeSteer: 2,
  // Resistenza del mezzo alla rotazione rispetto a quella di ogni cellula che lo spazzasse (o vi strisciasse)
  // avanzando: le cellule vicine si fanno scia e il corpo vira piegandosi, non come un disco rigido. L'attrito
  // radente resta intero. Vale anche per la scia laterale di chi vira avanzando (`spinYaw`). Tarata sui fondatori
  // veri nel loro mezzo, a passo di crociera (comando 0,6): i primordiali e i maturi con due motori girano a
  // turnSpeed come prima; i maturi con un motore solo, più grandi e con le stesse fibre per avanzare e
  // sterzare, a circa 1,6 rad/s in acqua e 1,4 a terra (con 0,1 erano 1,2).
  turnDrag: 0.03,
  // Locomozione per forze (src/engine/locomotion.ts). Biomi: 0 acqua profonda, 1 acqua bassa, 2 sabbia, 3 prato.
  // Spinta di una cellula motoria a pieno comando nuotando e camminando (unità · massa / s²). Le zampe
  // spingono contro il terreno, quindi molto più forte: a terra però anche la resistenza è molto più alta.
  swimForce: 100,
  walkForce: 193,
  // Zampe in acqua remano male; pinne a terra strisciano soltanto.
  legSwim: 0.35,
  finWalk: 0.25,
  // Rendimento dovuto al gene aquatic: in acqua a + b·aquatic, a terra a − b·aquatic.
  swimGene: [0.6, 0.8],
  walkGene: [1.2, 0.6],
  // Densità della corazza rispetto alle altre cellule (pesa di più, come in soft.ts).
  armorDensity: 1.8,
  // Resistenza dell'acqua: (waterLinear·v + waterQuad·v²) × ampiezza frontale (o lunghezza, di fianco),
  // moltiplicata per il bioma: il largo ha onde e correnti, l'acqua bassa è calma.
  waterLinear: 0.3,
  waterQuad: 0.1,
  // waterSkin è l'attrito della pelle: conta la lunghezza del corpo, così un corpo sottile non è mai senza resistenza.
  waterSkin: 0.3,
  waterDrag: [0.7, 0.43, 0, 0],
  // Chiglia: rapidità (1/s) con cui l'acqua riallinea al muso la velocità di un corpo che vira, per un corpo
  // lungo quanto largo; scala col rapporto fra resistenza di fianco e di fronte.
  waterKeel: 6,
  // Quanto poggiano sul fondo le zampe in ciascun bioma (a terra tutto il corpo).
  groundContact: [0, 0.4, 1, 1],
  // Terreno, tutto proporzionale al peso: attrito radente (decelerazione in unità/s²), attrito viscoso (1/s)
  // e perdite dell'andatura che crescono col quadrato della velocità (1/unità). Il quadrato fa sì che la
  // velocità a terra cresca come la radice della spinta per unità di peso: i corpi pesanti sono lenti, non fermi.
  groundFriction: [0, 5, 6, 5],
  groundViscous: [0, 0.3, 0.3, 0.3],
  groundDrag: [0, 0.053, 0.063, 0.053],
  // A terra il corpo non scivola di lato: smorzamento laterale (1/s) e attrito radente laterale (× quello in avanti).
  groundGrip: 25,
  sideFriction: 3,
  // Andatura: a terra la spinta pulsa a gaitHz passi al secondo con ampiezza gaitPulse / numero di zampe.
  gaitHz: 2,
  gaitPulse: 0.9,
  // Correzione della spinta verso la velocità desiderata (1/s).
  thrustGain: 3,
  // Frenata di chi poggia sul terreno (1/s): puntando gli arti si ferma in pochi decimi di secondo.
  brakeGain: 15,
  // Urti fra corpi: frazione della velocità relativa lungo la normale che resta dopo il contatto (membrane molli).
  restitution: 0.15,
  // Compenetrazione fra membrane tollerata senza reazione (unità del mondo).
  contactSlop: 0.5,
  // Membrana compressa come una molla: velocità di separazione per unità di compenetrazione (1/s), fino a
  // contactMaxSpeed (unità/s). Agisce sulle velocità, quindi passa per massa, attrito e muscoli.
  contactStiffness: 3,
  contactMaxSpeed: 8,
  // Oltre questa compenetrazione (unità del mondo) si corregge anche la posizione: solo corpi sovrapposti
  // da nascite o crescita. Frazione dell'eccesso tolta a ogni passo e massimo per coppia e per passo
  // (0,4 a 20 Hz = 8 unità/s), divisi fra i due corpi in base alla massa.
  contactDeep: 6,
  contactShare: 0.2,
  contactMaxCorrection: 0.4,
  // Quanto l'urto fra membrane deforma il corpo (soft.ts deform).
  contactImpact: 0.2,
  thinkEvery: 5,
  // Pelle (simulation.ts feel): dove i due fianchi del muso toccano il mezzo, in unità del mondo e radianti.
  skinReach: 20,
  skinAngle: 0.8,
  // Fiuto (leggi 9): i due fianchi sentono il cibo sciolto con la forza n / (n + half), divisa fra loro secondo la
  // differenza relativa × gain. Come nei batteri conta il rapporto fra i due lati, non la differenza assoluta.
  smell: { half: 0.5, gain: 4 },
  vision: 120,
  visionBonus: 10,
  maxVision: 149,
  maturity: 26,
  maturitySpread: 32,
  recovery: 38,
  divisionRadius: 24,
  predatorChance: 0.2,
  eggChance: 0.5,
  organChance: 0.23,
  climateSpeed: 100,
  climateFraction: 0.18,
  climateRadius: 190,
  // Corazza rigida e rugosa: la resistenza dell'acqua cresce di (1 + armorDrag · placche)².
  armorDrag: 0.14,
  armorShield: 0.5,
  // Spine (solo nei mondi primordiali): chi morde si ferisce e affonda meno.
  // Portarle costa energia; compaiono e si perdono per mutazione alla nascita. Valori scelti su 6 ore simulate:
  // più forti dimezzano i carnivori, più deboli non si diffondono.
  // Tasso di mutazione ereditabile (solo nei mondi primordiali): probabilità che il corpo di un figlio muti.
  // Si parte da una mutazione ogni 2,5 figli; il tasso stesso varia a ogni nascita e vale, in proporzione,
  // anche per i pesi del cervello. Copiare con precisione costa energia al figlio: fidelityCost × (1 − tasso).
  founderMutability: 0.4,
  mutabilitySigma: 0.1,
  mutabilityMin: 0.02,
  mutabilityMax: 1,
  fidelityCost: 1,
  spineGain: 0.004,
  spineLoss: 0.02,
  spineCost: 0.135,
  spineWound: 10,
  spineShield: 0.4,
  // Veleno (solo nei mondi primordiali): gene da 0 a 1 che nasce e cambia per mutazione. Chi mangia la carne
  // si ammala in proporzione al veleno e al boccone; chi è velenoso resiste al veleno altrui.
  toxinMutation: 0.08,
  toxinSigma: 0.25,
  toxinCost: 0.12,
  toxinDamage: 30,
  // Veleno nel corpo (condition.ts), al secondo: quota che passa dall'intestino al sangue e quota smaltita.
  // toxinTolerance è la dose per cellula che porta la concentrazione a 1; il danno cresce col suo quadrato.
  toxinAbsorb: 0.6,
  toxinClear: 0.12,
  toxinTolerance: 3,
  toxinHarm: 13,
  // Smaltire costa energia; il veleno toglie forza e allunga la digestione (nausea) in proporzione alla concentrazione.
  toxinClearCost: 0.05,
  toxinWeakness: 1.2,
  toxinNausea: 4,
  // Da qui in su il veleno si vede sul corpo.
  toxinVisible: 0.15,
  biteDamage: 24,
  biteInterval: 3,
  biteReach: 64,
  biteDuration: 0.45,
  biteEnergy: 18,
  biteCost: 1,
  meatMeal: 29,
  meatRange: 34,
  // Leggi 5: ciò che dipende dalla taglia del corpo. Il corpo di riferimento (6 cellule medie) resta come nelle leggi
  // 4; gli altri cambiano in proporzione. La scorta di energia NON segue la massa: provata su 8 mondi, premia i corpi
  // piccoli e ne svuota uno (lab/taglia/uso).
  size: {
    reference: 6,
    // Superficie / massa del corpo di riferimento, che perde acqua come nelle leggi 4.
    skin: 11.76,
    // Vita e maturità crescono con massa^tempo.
    tempo: 0.25,
    // Fin dove una bocca addenta oltre la propria membrana (unità del mondo).
    lunge: 15,
  },
  reserveCapacity: 22,
  reserveAt: 25,
  // La schiusa dura una frazione della vita del nascituro (circa 5%).
  incubationShare: 0.05,
  matingRange: 149,
  mateReserve: 68,
  mateCost: 30,
  eggGrowth: 0.8,
  mateRecovery: 19,
  eggOverhead: 2,
  eggMaturity: 0.7,
  growSeconds: 15,
  growthReserve: 14,
  fatigueRate: 1.6,
  sleepRecovery: 14,
  healRate: 1.1,
  // Guarire ricostruisce tessuto: 100 punti di salute costano l'energia di tutte le cellule × healOverhead.
  healOverhead: 1.5,
  // Ferite: quota del danno di un morso che arriva subito; il resto si perde sanguinando
  // (bleedRate / 2 clotRate), di più in chi è disidratato e coagula piano.
  biteShock: 0.7,
  bleedRate: 0.042,
  clotRate: 0.07,
  // Acqua persa per ogni punto di salute perso sanguinando.
  bleedThirst: 0.5,
  // Una ferita di `crippling` punti toglie a un motore la quota `limp` della sua spinta.
  crippling: 24,
  limp: 0.8,
  // Sotto queste scorte i muscoli e la guarigione rendono sempre meno, fino a `weakest` a scorta finita.
  hungerWeak: 25,
  thirstWeak: 30,
  weakest: 0.5,
  painRecovery: 9,
  signalLife: 1.6,
  signalPeriod: 4,
  signalRange: 145,
  signalThreshold: 0.07,
  birthCost: 16,
  divisionReserve: 40,
  bodyMutation: 0.2,
  weightMutation: 0.09,
  weightSigma: 0.11,
  initialSigma: 0.009,
  neuronsPerCell: 4,
  maxNeurons: 24,
  // Indici 0–22 ingressi, 23 ricorrenza, 24–29 sterzo, moto, pasto, divisione, morso e segnale.
  jawPower: 4,
  shellPower: 2,
  strengthWeight: 0.32,
  energyWeight: 0.22,
  minEscapeEnergy: 10,
  escapeMargin: 0.56,
  dangerThreshold: 0.26,
  // Le colonne da 30 a 46 estendono i vecchi pesi senza riordinare gli assi; 47 e 48 sono la pelle (ingressi 40 e
  // 41): nel primo neurone, quello che sterza verso il cibo, i fondatori nascono girandosi dal fianco che il mezzo
  // ferisce, come gli altri istinti iniziali. I pesi sono simmetrici: una riva presa di fronte tocca i due fianchi
  // insieme e non fa girare, così qualcuno passa ancora da un'acqua all'altra (con pesi asimmetrici, su 6 semi,
  // il seme 42 restava chiuso nelle sue acque impoverite e quasi si estingueva). Sono pesi ereditari: la selezione
  // li rafforza, li cambia o li perde.
  // 49 e 50 sono il fiuto (ingressi 42 e 43): i fondatori nascono girandosi piano verso il fianco dove c'è più cibo
  // sciolto. Prima delle leggi 9 questi ingressi valgono sempre 0.
  // Nessuna soglia di fame scritta a mano decide il morso: lo decide l'uscita «morso» del cervello (vedi
  // biteReflex). Lo stesso impulso decide se mangiare un uovo, preda immobile.
  pursuit: { 30: -1.6, 31: -1, 33: 1, 34: 1.6, 24: 0.96, 25: 0.18 },
  evade: { 35: 1, 36: 1.3, 37: 0.9, 38: -1.3, 39: -1, 24: 0.46, 25: 0.18 },
  founderNetwork: [
    { 0: -1.6, 1: -1, 3: 1, 4: 1.6, 23: 0.14, 24: 1.4, 40: 0.15, 44: -0.24, 47: -3, 48: 3, 49: 1.2, 50: -1.2 },
    { 10: -1.5, 11: -1, 13: 1, 14: 1.5, 24: 0.18, 42: 0.65 },
    { 15: 4, 22: -3.48, 27: 1.5, 28: biteReflex.satiety },
    { 22: 2, 25: 0.87, 26: 1, 28: biteReflex.drive, 46: 0.22 },
    { 10: -1.4, 11: -1, 13: 1, 14: 1.4, 16: 6, 22: -3.4, 24: 1.2 },
    { 10: 1.4, 11: 1, 13: -1, 14: -1.4, 16: 6, 22: -3.4, 24: -1.2 },
    { 5: 1, 6: 0.6, 8: -0.6, 9: -1, 24: 0.23 },
    { 15: -3, 22: 2.8, 26: 1.5, 29: 0.6, 21: 0.45, 20: 0.25, 24: 0.08 },
  ],

  speciesDistance: 8,
  // Una varietà diventa specie con almeno tanti individui vivi per tanti secondi di fila.
  speciesMinMembers: 5,
  speciesConfirmSeconds: 90,
  compatibility: 8,
  // Specie affini: incrocio solo con corpi entro hybridDistance, con probabilità
  // hybridChance per ogni coppia; un ibrido è fertile con probabilità hybridFertility. Entrambe decise una volta sola.
  hybridDistance: 4,
  hybridChance: 0.1,
  hybridFertility: 0.4,
  sleepAt: 95,
  wakeAt: 12,
  signalCost: 0.15,
  hungryAt: 42,
  thirstyAt: 46,
  minGrowth: 0.65,
  sunBonus: 0.65,
  feedCount: 19,
  feedRadius: 65,
  touchRadius: 147,
  fearSeconds: 3,
} as const

/** Scala del mondo: 100 unità sono un millimetro. Il mondo è una pozza larga 64 mm e alta 36, le creature vanno da
 * mezzo millimetro in su, come rotiferi e tardigradi. Serve a chi guarda: il motore lavora in unità. */
export const UNITS_PER_MM = 100

/** Ritmo della vita: quante volte più lenta della Fase 2 scorre la biologia
 * (metabolismo, sete, cibo, crescita, maturità, vecchiaia, decomposizione).
 * Movimento, sensi, paura, segnali e giorno/notte restano in tempo reale,
 * per questo un ritmo troppo lento sbilancia prede e predatori: con 3 il
 * mondo resta stabile e una creatura vive in media alcuni minuti.
 * Il terrario, con una sola creatura e senza predatori, può andare molto più piano:
 * vedi src/habitat.ts. */
export const WORLD_PACE = 3
// In cattività (documento di design) una creatura vive 1-2 settimane reali.
export const TERRARIUM_PACE = 3600
const slowKeys = [
  'decaySeconds',
  'lifespan',
  'digestionSeconds',
  'maturity',
  'maturitySpread',
  'recovery',
  'biteInterval',
  'mateRecovery',
  'growSeconds',
  'seedTransit',
  'dungSeconds',
  'seedClingTime',
  'sproutSeconds',
  'bushSeconds',
  'plantLife',
] as const
// La conferma di una specie (speciesConfirmSeconds) resta in tempo reale: è già
// una frazione di vita, e rallentarla lascerebbe poche specie sovraffollate.
const rateKeys = [
  'algaePerSecond',
  'basalCost',
  'spineCost',
  'toxinCost',
  'breathCost',
  'movementCost',
  'thirstPerSecond',
  'fatigueRate',
  'sleepRecovery',
  'healRate',
  'toxinAbsorb',
  'toxinClear',
  'toxinHarm',
  'bleedRate',
  'clotRate',
  // Probabilità per incontro: gli incontri sono più frequenti nell'arco di una vita.
  'hybridChance',
  'soilRecovery',
  'nutrientUptake',
  'nutrientExudation',
  'nutrientLoss',
  'nutrientDiffusion',
  'coldCost',
  'heatThirst',
  'regrowRate',
  'coldDieback',
] as const
const base = structuredClone(ecology)
export let pace = 1
/** Riscala l'ecologia (una per worker) al ritmo dato; 1 = valori della Fase 2. */
export function applyPace(value: number) {
  const e = ecology as unknown as Record<string, number> & {
    cellCost: Record<string, number>
  }
  for (const key of slowKeys) e[key] = base[key] * value
  for (const key of rateKeys) e[key] = base[key] / value
  for (const [kind, cost] of Object.entries(base.cellCost)) e.cellCost[kind] = cost / value
  pace = value
}
applyPace(WORLD_PACE)

// Memoria episodica individuale. Le distanze sono in unità del mondo.
export const cognition = {
  learningRate: 0.013,
  learningLimit: 0.15,
  drinkReward: 0.4,
  foodReward: 1,
  painReward: -1,
  // Dalle leggi 14 si impara in proporzione a quanto si guadagna o si perde: energia di un pasto, danno e acqua bevuta
  // che valgono un premio intero, e la salute persa o ripresa fra due pensieri (sotto `noticed` non si avverte).
  fullMeal: 10,
  fullHarm: 10,
  fullDrink: 40,
  noticed: 0.5,
  socialSteer: 0.09,
  exploration: 0.085,
  tiredNoise: 0.23,
  aggressionThreshold: 0.16,
  approachRisk: 0.16,
  attackerFear: 0.4,
  caution: 0.22,
  capacity: 6,
  mergeRadius: 62,
  recallRadius: 540,
  initial: { food: 0.48, water: 0.6, danger: 0.65, attacker: 0.7 },
  reinforcement: 0.11,
  consolidation: 0.16,
  retention: 0.65,
  forgetBelow: 0.12,
  // Gusto: un pasto che fa male lascia disgusto per chi ha quell'aspetto. Ogni cellula cerebrale ne ricorda uno.
  // Un danno di tasteScale basta a impararlo del tutto; i pasti innocui e il tempo lo attenuano.
  tasteScale: 12,
  tasteSafe: 0.7,
  tasteRetention: 0.9,
} as const

export const targets = {
  minMeat: 0.1,
  maxMeat: 0.4,
  minRepro: 0.15,
  minPerSpecies: 15,
  maxPerSpecies: 40,
  maxHatchRatio: 10,
} as const

// Obiettivi della prova lunga (tests/survival-long.ts), campionati ogni 15 minuti.
export const longTargets = {
  minRepro: 0.15,
  minPerSpecies: 15,
  // Alcuni mondi attraversano fasi con poche specie dominanti: la media resta sotto 60.
  maxPerSpecies: 60,
  maxSpeciationsPerHour: 60,
  // Le specie restano distinte: gli ibridi sono una piccola parte delle uova.
  maxHybridShare: 0.1,
  // Vita media alla morte, in minuti reali, nel mondo condiviso (ritmo WORLD_PACE).
  minLifeMinutes: 4,
  maxLifeMinutes: 9,
} as const
