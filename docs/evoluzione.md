# Piano evolutivo di CreatureKind

Questo documento conserva il piano deciso con Massi. Il principio guida è uno: **noi tocchiamo solo l'ambiente**. Scriviamo leggi fisiche, costi ed eventi, mai comportamenti o esiti: l'ecosistema si regola da solo.

**Già presente** indica ciò che è nel codice. **Fatto** riassume come la proposta è entrata nel codice (leggi 2, solo mondi nuovi) e in cosa differisce. **Proposta** indica il disegno iniziale: dove c'è un **Fatto**, vale quello; altrove i numeri sono punti di partenza da tarare. "Già presente" descrive il codice prima di queste modifiche.

I riferimenti fotografano il ramo `integrazione-fase3` al 21 dicembre 2026. `E` indica `ecology` in `src/engine/config.ts`. I costi sono in energia al secondo biologico: `applyPace` li divide per 3 nel mondo condiviso.

## 1. Inizio scarno

**Già presente.** `primordial()` in `body.ts` crea corpi di 3 o 4 cellule: nucleo, motore, stomaco e a volte una quarta. Le stirpi sono 6. `tests/survival-primordial.ts` simula 3 ore per tre semi e si ferma in caso di estinzione.

**Fatto.** `E.primordialFounders` porta i fondatori da 500 a 16. Il costruttore di `Simulation` li distribuisce a turno tra le stirpi, almeno due per ciascuna, e cerca per tutti un punto in acqua. La prova primordiale ora pretende che la popolazione non scenda sotto la metà dei fondatori.

**Cosa vogliamo.** Un mondo che parte quasi vuoto e si riempie da solo, senza ripopolamenti nascosti.

**Meccanica proposta.** Nessun aiuto dopo la nascita. Se i mondi si estinguono si corregge l'ambiente, non le creature.

**Come si misura.** Almeno 10 semi per 3 ore, poi alcuni per 12 ore. Si registrano estinzioni, popolazione minima e stirpi fondatrici ancora vive.

**Rischi.** Con 16 individui il caso pesa molto: tre semi sono pochi per dire che l'inizio è sicuro.

## 2. Veleno e apprendimento durante la vita

Per Massi è un punto molto importante.

**Già presente.**

- Il veleno non esiste nel motore. C'è solo un disegno pronto in `src/view/adaptations.ts` (`venom`).
- Esistono le spine: in `bite()` feriscono chi morde.
- `Brain.reward()` modifica i pesi `plastic` tra neuroni e azioni. Cibo e acqua li rinforzano, i morsi subiti e le spine li indeboliscono.
- `Experience` conserva fino a sei ricordi: cibo, acqua, pericolo, aggressore.
- L'apprendimento non si eredita: `Brain` copia solo `genome` e ogni nato riceve una nuova `Experience`.

**Che cosa manca.** Oggi una creatura non può imparare a evitare una preda precisa, per tre motivi:

1. `look()` divide le altre specie in prede e minacce secondo la forza. Il cervello non percepisce il loro aspetto.
2. I ricordi riguardano luoghi e aggressori, non il sapore di una preda.
3. Quando morde una preda spinosa, il cacciatore riceve prima +1 (`absorb`) e subito dopo −1 (`bite`). Le due correzioni si annullano, salvo quando un peso è già al limite.

**Fatto.** Gene `toxin` con costo, danno ritardato da carne, uova e carcasse, e disgusto personale legato al colore della preda: una preda ricordata per cellula cerebrale, mai ereditata. Il disgusto riduce l'attrazione della preda in `look()` e cede alla fame. **Mancano** i geni `resistance` e `hue`: il colore resta quello della specie, quindi non possono nascere imitatori.

**Cosa vogliamo.** Chi morde una preda velenosa sta male. Se sopravvive, impara a evitare le prede che le somigliano. I figli devono impararlo da capo.

**Meccanica proposta.**

- Un gene `toxin` da 0 a 1, che parte da 0 e muta. Costa circa `0,12 × toxin`, vicino al costo delle spine (0,135).
- Chi mangia assorbe una dose pari a `toxin` per la carne ingerita. Il danno arriva in alcuni secondi, anche da carcasse e uova.
- Un gene `resistance` riduce il danno e ha un proprio costo.
- Un gene `hue`, visibile e **indipendente** dal veleno. Così possono nascere colori di avvertimento e imitatori. Il colore attuale non basta: `nextColor()` lo assegna alla specie.
- Un ricordo personale del sapore: associa `hue` all'effetto netto del pasto, cioè energia meno danno. La dose resta legata alla preda che l'ha causata, anche se il male arriva dopo.
- Un nuovo ingresso del cervello, "sapore atteso della preda in vista". Il suo peso è ereditabile, parte vicino a zero e muta.

**Come si misura.** Si confrontano i morsi a prede velenose prima e dopo la prima intossicazione, anche con un gruppo senza memoria. I figli di genitori esperti devono comportarsi come quelli di genitori inesperti. Nelle prove lunghe si segue il legame tra `toxin` e `hue`.

**Rischi.** Un veleno troppo forte uccide prima che si possa imparare. Uno troppo economico elimina i carnivori. Le vite sono brevi, quindi devono bastare uno o due errori. Un nuovo ingresso nella rete richiede di convertire i salvataggi.

## 3. Tasso di mutazione ereditabile

**Già presente.** Il tasso è scritto in `config.ts`. Nei mondi primordiali il corpo muta con probabilità 0,4 sotto le 7 cellule (`simpleMutation`), cioè una volta ogni 2,5 figli, poi 0,2 (`bodyMutation`). Alcuni tentativi non hanno effetto. A ogni nascita variano anche longevità e `aquatic`, e ogni peso del cervello muta con probabilità 0,09: circa 17 pesi su 188 nella rete più piccola.

**Fatto.** Gene `mutability`, da 0,4, che muta e si eredita; la copia precisa costa energia. A differenza della proposta governa in proporzione anche i pesi del cervello.

**Cosa vogliamo.** Un gene del tasso che muta anch'esso, partendo da circa una mutazione ogni 2-3 figli.

**Meccanica proposta.** Il gene `mutability` parte da 0,4 e sostituisce sia `simpleMutation` sia `bodyMutation`. Alla nascita varia di poco in proporzione, come fa `inherit()` per la longevità. Copiare con precisione costa: ogni nascita paga circa `1 − mutability` di energia in più. All'inizio il gene governa solo il corpo. Resta da decidere con Massi se "una mutazione" comprende anche i pesi del cervello.

**Come si misura.** Si registrano media e dispersione del gene nel tempo e le mutazioni effettive per nascita.

**Rischi.** Molte mutazioni sono dannose, quindi il tasso può scendere quasi a zero e fermare l'evoluzione. Se sale troppo, si perdono gli adattamenti.

## 4. Prima asessuata, poi sessuata

**Già presente, quasi per intero.** Nessun corpo primordiale ha la cellula `repro`. I fondatori possono quindi solo dividersi, in `think()`. La cellula può comparire in `mutate()`, tra 10 tipi estratti a caso. `pair()` richiede la cellula in **entrambi** i partner, più maturità, energia di almeno 68, vicinanza e corpi compatibili. Ognuno spende 30 e nascono due uova.

**Cosa vogliamo.** Il sesso deve affermarsi solo se conviene.

**Meccanica proposta.** Oggi `think()` prova sempre `pair()` prima della divisione, e l'accoppiamento non dipende dal cervello: è una preferenza scritta. Si propone un'uscita "accoppiati", con peso ereditabile. Il vantaggio è il rimescolamento dei geni; il costo è trovare un partner e pagare le uova.

**Come si misura.** Minuto della prima cellula `repro` e della prima schiusa, quota di nati da uova, discendenti delle due strategie.

**Rischi.** Il primo mutante sessuato non trova partner e porta un costo inutile, anche se piccolo (0,012). La prova primordiale pretende almeno una schiusa: non deve diventare un motivo per favorire il sesso a mano.

## 5. Uscita dall'acqua come conseguenza fisica

**Già presente.** Il gene `aquatic` va da 0 a 1. Le soglie scritte nel motore sono queste:

| Dove | Regola attuale |
| --- | --- |
| `suits()` | Sopra 0,6 nasce in acqua, sotto 0,4 fuori dall'acqua profonda. Vale solo per i fondatori già evoluti. |
| `advance()`, ghiaccio | Sotto 0,5 l'acqua bassa gelata vale come sabbia; da 0,5 in su si nuota sotto. |
| `advance()`, idratazione | Da 0,5 in su ci si idrata nuotando; sotto 0,5 bisogna fermarsi a bere in acqua bassa. |
| `advance()`, sete | Fuori dall'acqua la sete aumenta solo sopra 0,5 (`dryRate`). |
| `advance()`, annegamento | Sotto 0,4 si subisce danno in acqua profonda. |
| `advance()`, guarigione | Sotto 0,4, in acqua profonda, non si guarisce. |

`swim()` **non** contiene soglie sul gene: usa tre rette diverse per acqua profonda, acqua bassa e terra. È però uno scambio deciso a mano. Altre soglie a 0,4 e 0,6 sono solo nella grafica (`src/view/cells.ts`, `inspector.ts`, `terrarium.ts`).

**Fatto.** Le soglie del motore elencate sopra sono sostituite da curve continue del gene `aquatic`, e il ghiaccio è uno strato (chi sta sotto resta sotto, anche i nati lì). Resta un solo gene: `gills` e `lungs` separati, riserva di ossigeno e attrito **non** ci sono ancora.

**Cosa vogliamo.** Nessun numero che dica "da qui sei terrestre". Le creature escono se il cibo o la sicurezza a terra valgono il costo di respirare e non seccarsi.

**Meccanica proposta.**

- Due geni al posto di uno: `gills` e `lungs`. Ognuno costa circa `0,05 × valore`: averli entrambi è possibile ma caro.
- Una riserva di ossigeno. In acqua entra in proporzione a `gills`, all'aria in proporzione a `lungs`. Il consumo cresce con massa e movimento. Il danno è proporzionale a ciò che manca.
- L'acqua si perde attraverso le branchie, di più con aria calda e secca (dati già in `climate.ts`), e in acqua si recupera.
- La velocità dipende da spinta e attrito del mezzo (punto 6), non da `swim()`.
- Il ghiaccio è uno strato: chi era sotto resta sotto, chi arriva da terra resta sopra.

**Come si misura.** Si segue il tempo passato a terra e la distanza dalla riva per generazione. La controprova è togliere il cibo a terra: l'uscita dovrebbe diventare più rara. Nel codice non deve restare alcun confronto tra questi geni e una soglia.

**Rischi.** Se la terra non conviene nessuno uscirà: si può correggere solo l'ambiente.

## 6. Fisica del corpo

**Già presente.** `anatomy()` riduce il corpo a due numeri, portata visiva e spinta. Un motore non posteriore rende il 78% e **non fa ruotare**. La rotazione viene solo da `brain.turn`. Più occhi aumentano la portata, ma `look()` guarda sempre in avanti. Pinne e zampe sono un disegno: per le anfibie `src/view/cells.ts` le cambia secondo il luogo.

**Fatto.** I motori fuori asse fanno ruotare il corpo, ogni occhio guarda dalla sua parte, pinne e zampe dipendono da corpo e gene. Vale anche per i mondi già salvati. Le pinne e le zampe non cambiano ancora la spinta.

**Cosa vogliamo.** Se ne occupa un ramo separato; qui resta solo l'obiettivo. Un arto montato di lato deve produrre spinta e rotazione. Un occhio deve vedere nella direzione in cui è montato. Gli arti devono dipendere da corpo e geni, non dal luogo.

**Meccanica proposta.** Forze e rotazioni si sommano dalle posizioni delle cellule. Ogni organo conserva il proprio costo, quindi un arto mal messo spreca energia.

**Come si misura.** Un corpo simmetrico va dritto, uno sbilanciato gira su se stesso, un occhio posteriore vede solo dietro.

**Rischi.** Quasi tutti i fondatori hanno un solo motore e poche cellule: se non riescono a sterzare, si estinguono.

## 7. Cellule con proprietà numeriche libere

**Già presente.** Una cellula ha un tipo fisso tra 11 e una posizione. Costo e funzione dipendono dal tipo.

**Cosa vogliamo.** Funzioni che nessuno ha progettato, nate da combinazioni di proprietà.

**Meccanica proposta.** Ogni cellula porta valori da 0 a 1: contrazione, sensibilità alla luce, digestione vegetale, digestione animale, durezza, accumulo, conduzione, secrezione. Il costo cresce più che in proporzione, per esempio `Σ kᵢ × vᵢ²`, più il costo di base della cellula. Gli effetti usano solo i valori. I tipi attuali diventano le combinazioni di partenza.

**Come si misura.** Si contano i gruppi di cellule lontani dagli 11 tipi iniziali e quanto durano. Poi si azzera una proprietà e si guarda se la discendenza ne risente.

**Rischi.** Possono vincere cellule mediocri in tutto. Vanno riscritti specie (`distance()`), dieta, grafica e salvataggi: è il cambiamento più esteso.

## 8. Zone separate

**Già presente.** Il mondo è un toro continuo. `climate.ts` lo divide in 32 × 18 zone climatiche, ma non sono barriere. Energia, crescita delle alghe e limite di popolazione sono globali.

**Fatto.** Quattro zone (2 × 2), ognuna con la propria quota di energia per le piante; i fondatori sono divisi fra tutte. Le separa solo la distanza: **non** ci sono barriere fisiche.

**Cosa vogliamo.** Una stirpe sfortunata, o una troppo forte, non deve cancellare tutto.

**Meccanica proposta.** Il terreno forma 3 o 4 bacini separati da barriere fisiche: terra arida, acque profonde povere, fasce fredde. Attraversarle costa energia e acqua, ma è possibile. Ogni bacino ha la propria quota di bilancio energetico; altrimenti chi prospera in uno toglie cibo agli altri. I 16 fondatori si dividono tra i bacini.

**Come si misura.** Popolazione e specie per bacino, passaggi all'ora, estinzioni locali seguite da ricolonizzazione, differenza genetica tra bacini.

**Rischi.** Con 4 fondatori per bacino le estinzioni locali saranno frequenti. Se passare è troppo facile la separazione è finta; se è impossibile, un bacino vuoto resta vuoto.

## 9. Eventi ambientali periodici

**Già presente.** `season()` fa variare la temperatura: una stagione dura 6 giorni da 120 secondi, quindi un anno dura 48 minuti. Ci sono fino a 6 perturbazioni, con raggio tra 300 e 700 unità e durata tra 75 e 225 secondi. Portano pioggia o neve, umidità e 2 °C in meno. Il gelo ferma le piante e ghiaccia l'acqua bassa. Il ciclo delle stagioni è identico ogni anno e il livello dell'acqua non cambia mai.

**Fatto.** Siccità ed epoche calde o fredde con periodi non allineati all'anno, dipendenti solo da seme e tempo. Il livello dell'acqua che sale e scende **non** c'è ancora.

**Cosa vogliamo.** Cambiamenti che impediscano equilibri noiosi, senza bersagliare nessuno.

**Meccanica proposta.** Cicli più lunghi dell'anno e non allineati con esso: siccità, periodi freddi, livello dell'acqua che sale e scende, fioriture di alghe. Agiscono solo su temperatura, umidità, acqua e fertilità. Il calendario dipende dal seme, con una sequenza casuale propria, e **non** guarda mai la popolazione. Costi e benefici passano dalle leggi esistenti: freddo, sete e cibo.

**Come si misura.** Ricambio delle specie e velocità di cambiamento dei geni, con e senza eventi, a parità di semi.

**Rischi.** Un evento forte durante l'inizio scarno può estinguere tutto. Se gli eventi sono troppo frequenti vincono solo i generalisti.

## Ordine di integrazione

Stato: i punti 1, 2, 3, 5, 6, 7 e 8 dell'elenco sono nel codice, con le parti mancanti segnate sopra. Restano la scelta ereditabile tra divisione e accoppiamento (4) e le cellule a proprietà libere (9).

Le modifiche di equilibrio entrano **una alla volta**. Ognuna ha un commit proprio e prove lunghe sugli stessi semi, confrontate con la versione precedente. Se una prova fallisce ci si ferma, senza abbassare i criteri.

1. Inizio scarno, con la prova primordiale corretta.
2. Fisica del corpo, quando il ramo separato è pronto, perché cambia movimento e vista.
3. Tasso di mutazione ereditabile.
4. Scelta ereditabile tra divisione e accoppiamento.
5. Veleno: prima gene e danno, poi aspetto visibile e memoria del sapore.
6. Zone separate.
7. Eventi periodici, prima deboli.
8. Uscita dall'acqua senza soglie, che sfrutta fisica del corpo, zone e livello dell'acqua.
9. Cellule a proprietà libere, per ultime.

I geni nuovi valgono solo per i mondi nuovi, come già accade con `primordial`. I mondi salvati devono continuare con le loro regole.

Alla fine serve un **controllo indipendente**, fatto da chi non ha scritto le modifiche: rilegge codice e logica, cerca comportamenti scritti a mano, ripete le prove su semi mai usati e verifica salvataggi e bilancio energetico.
