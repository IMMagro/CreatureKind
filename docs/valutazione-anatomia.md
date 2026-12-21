# Anatomia emergente: valutazione tecnica

Risposta alla proposta di design 0.1 del 21 dicembre 2026, sezione 10.
Confronto fatto sul ramo `integrazione-fase3` (commit `d4765da`) e sul ramo `fisica-corpo` (commit `f3bf1b1`).
Nessuna modifica al gioco: questo documento non tocca motore, protocollo, salvataggi né grafica.

## In breve

- **La base c'è già più di quanto la proposta immagini.** Il genoma è già una lista di cellule con posizione esagonale (`Cell = {x, y, type}`), la mutazione sa già spostare una cellula, la crescita segue l'adiacenza, e il mondo ha un bilancio energetico chiuso e verificato dai test. Manca invece del tutto la risorsa *locale*: energia, acqua e riserve sono un solo numero per tutto il corpo.
- **Ordine consigliato:** (A) prova di trasporto isolata, (B) banco di permutazione su corpi veri, (C) esperimento evolutivo in un laboratorio separato, (D) solo se C dà un segnale, energia locale nel motore dietro un interruttore e solo per mondi nuovi, (E) molto più tardi lo sviluppo a regole (sezione 6 della proposta).
- **A, B e C non toccano il gioco.** Vivono in una cartella `lab/` e usano il motore come libreria in sola lettura.
- **I numeri della sezione 4 sono giusti.** Li ho rifatti: 31,21 / 15,41, 72,81 / 18,71, 0 / 0, somma 100 in ogni riga.
- **Il primo prototipo non potrà produrre** pompe, circolazione, respirazione, digestione a stadi, sensi nuovi o coordinazione distribuita. Potrà mostrare solo *vie di distribuzione* di una risorsa e il loro costo.

## 1. Dove il gioco conserva oggi ogni cosa

| Cosa | Dove | Locale o globale |
|---|---|---|
| Genoma | `Creature.genome: Cell[]` in `src/engine/simulation.ts` (tipo `Creature`, riga ~11). Ogni `Cell` ha `x, y` assiali esagonali e `type` fra 11 tipi (`core, eye, gut, brain, motor, mouth, meat, repro, armor, signal, reserve`). Massimo 16 cellule (`maxCells` in `config.ts`). | Ereditato |
| Corpo espresso | `Creature.cells` = prefisso del genoma, ordinato da `growthOrder()` in `body.ts`. Cresce con `growth` (righe ~836-842 di `simulation.ts`). | Individuale |
| Mutazione | `mutate()` in `body.ts`: aggiunge, toglie, cambia tipo o **sposta** una cellula mantenendo il corpo connesso. `Simulation.mutate()` incrocia i genitori per locus omologo (stessa `x, y`). | Ereditato |
| Proprietà derivate | `traits()` in `simulation.ts`: conteggi per tipo, vista, velocità, costo. Il costo è la somma di `cellCost` per tipo: **non dipende dalla posizione**. | Calcolato dal corpo |
| Posizione che conta oggi | `anatomy()` in `body.ts`: occhi davanti vedono meglio, motori dietro spingono di più (`offAxis`). Sul ramo `fisica-corpo` si aggiungono momento torcente, inerzia e direzione di ogni occhio. | Solo motori e occhi |
| Energia | `Creature.energy` (0-100), un numero per corpo. Il cibo entra con `absorb()` (riga ~558) appena il centro della creatura tocca un'alga, ovunque stiano bocca o stomaco. | **Globale al corpo** |
| Riserve | `Creature.reserve`, capienza = numero di cellule `reserve` × `reserveCapacity`. Si svuota in `energy` sotto `reserveAt`. | **Globale al corpo** |
| Acqua | `Creature.hydration`, un numero. | **Globale al corpo** |
| Movimento | `speed` da `traits()`, spesa `movementCost` sottratta da `energy` (riga ~866). Nessuna cellula riceve energia propria. | Globale |
| Stato individuale | Campi di `Creature` più lo stato nascosto `[state]` (cervello, esperienza, conteggi, timer). | Individuale |
| Apprendimento | `Experience` in `experience.ts`, non passa ai figli. Coerente con la sezione 6 della proposta. | Individuale |
| Salvataggio | `exportState()` / `Simulation.restore()` in `simulation.ts`; involucro `version: 1` in `server/world.ts` e `src/storage.ts`. I campi nuovi oggi si aggiungono con `??=` al ripristino. | — |
| Bilancio energetico | `storedEnergy()` (riga ~972) somma energia, riserve, `cellEnergy` × cellule, uova e carcasse; `capacity()` limita le alghe a `energyBudget` (93 000). `tests/energy.test.ts` lo verifica. | Mondo |
| Specie | `distance()` (riga ~154) confronta conteggi per tipo e cellule nella stessa posizione. **È usata dentro la simulazione**: decide speciazione (riga ~396) e chi può accoppiarsi (riga ~675). | Regola del mondo |
| Bestiario | `src/catalog.ts`, fuori dal motore: legge le specie, non le modifica. | Osservato |

Conseguenza principale: oggi spostare uno stomaco non cambia nulla, spostare un motore cambia la spinta, spostare un occhio cambia la vista. Il criterio "la posizione conta" è soddisfatto solo per motori e occhi, e lo sarà di più dopo `fisica-corpo`. Per il metabolismo non è soddisfatto affatto.

## 2. Sovrapposizioni con i filoni in corso

**Ramo `fisica-corpo` (cloud).** È già un pezzo di questa proposta: la riga "Contrazione: applica forza nel punto di inserzione" della sezione 3 è esattamente quello che fa `anatomy()` con momento e inerzia. Tocca gli stessi file che toccherebbe l'energia locale (`body.ts`, `traits()`, `State`, `restore()`).
→ Va unito **prima** di qualunque passo D. Il laboratorio (A-C) deve partire dalla versione con fisica, così l'esperimento misura il corpo che il gioco avrà davvero.

**Filone sul PC di casa (fondatori, mutazione come gene, sesso come gene, veleno, apprendimento).** Non vedo il codice: non è ancora su GitHub. I punti di contatto prevedibili sono:
- *Mutazione come gene*: cambia `Simulation.mutate()` e i tassi `bodyMutation`/`simpleMutation`. Nell'esperimento il tasso deve essere identico fra linee trattate e di controllo, oppure registrato per individuo, altrimenti un vantaggio "anatomico" può essere solo un tasso di mutazione diverso.
- *Sesso come gene*: l'incrocio oggi è per locus omologo (stessa posizione). Se le cellule si spostano spesso, l'incrocio mescola corpi non allineati. Le due cose vanno progettate insieme.
- *Fondatori*: `founder()` e `primordial()` in `body.ts`. L'esperimento richiede una popolazione iniziale "senza percorsi privilegiati": va decisa sui fondatori nuovi, non su quelli vecchi.
- *Veleno*: è una proprietà locale nuova (sta in una cellula, agisce al morso). Si adatta bene al modello a proprietà locali, ma è un'estensione, non parte del primo prototipo.
- *Apprendimento*: nessun conflitto. La separazione ereditato/individuale della proposta coincide già con `genome` contro `Experience`.
→ Tutti questi cambiano `simulation.ts` nelle stesse funzioni. Il passo D va fatto **dopo** il loro arrivo su GitHub, mai in parallelo.

## 3. Come tenere il classificatore fuori dalla simulazione

1. Il riconoscimento di strutture ("Struttura osservata 017") vive in un modulo di sola lettura fuori da `src/engine/`, come già fa `catalog.ts`: riceve istantanee, non ha nessun canale di ritorno verso il worker o il server.
2. Non consuma numeri casuali del mondo. Se gli serve casualità usa un generatore proprio.
3. Test di garanzia: stesso seme, 10 minuti di simulazione con l'osservatore acceso e spento, l'impronta (hash) dello stato esportato deve essere identica.
4. Le funzioni ipotizzate, i nomi e le etichette non entrano mai in `Creature` né in `[state]`.
5. Una nota: la **specie** di oggi non è un classificatore neutrale, è una regola del mondo (decide con chi ci si accoppia). Va lasciata così, ma le strutture osservate non devono mai entrare in `distance()`.

## 4. Sequenza di interventi reversibili

Ogni passo si cancella togliendo una cartella o un interruttore. Fino al passo D compreso nessun mondo esistente cambia.

### A. Prova di trasporto (separata da tutto)
- File nuovi: `lab/transport.ts` (rete di contatti e flussi), `lab/transport.test.ts`.
- Rete: un nodo per cellula, un collegamento per ogni coppia di cellule esagonali adiacenti (al massimo 6 per cellula). Due cellule separate da un vuoto non hanno collegamento.
- Flusso: `k × (scorta_i − scorta_j)` calcolato in simultanea. Con più vicini si limita l'uscita totale di un nodo alla sua scorta (fattore di riduzione unico su tutte le sue uscite) e l'entrata alla capienza libera.
- Test: riprodurre i numeri della sezione 4; conservazione esatta (entrato = consumato + residuo, a meno di 1e-9) su corpi casuali di 16 cellule; nessuna scorta negativa.
- Costo stimato: mezza giornata.

### B. Banco di permutazione su corpi veri
- File nuovo: `lab/permute.ts`. Legge corpi reali da un salvataggio o da `survival:primordial`.
- Sorgenti = cellule `gut` (o `meat`), consumatori = cellule `motor` con domanda alta (scatto) o bassa (riposo).
- Per ogni corpo confronta: originale; stesse cellule in posizioni permutate a caso (100 permutazioni connesse); originale con un contatto specifico tolto; originale con un contatto casuale tolto (controllo).
- Misura: energia consegnata ai motori in 100 passi, perdita, costo dei collegamenti.
- Risponde alla domanda "la disposizione da sola cambia un risultato misurabile?" prima di qualunque evoluzione.

### C. Esperimento evolutivo nel laboratorio
- File nuovi: `lab/evolve.ts` più uno script `npm run lab:anatomy`. Usa `body.ts` (mutate, connected, growthOrder) senza modificarlo.
- Mondo minimo e senza grafica, non il mondo di gioco: popolazione fissa di piccoli organismi (3-8 cellule), cibo che entra dalle cellule di bordo, motori che rendono in proporzione all'energia locale.
- Due ambienti: *mosso* (cibo che si sposta, serve scattare spesso) e *calmo* (cibo fermo).
- Tre linee per ogni seme: (1) **trasporto locale** con selezione naturale; (2) **controllo energia globale**, cioè il modello di oggi; (3) **controllo senza selezione**: stessa mutazione, ma chi si riproduce viene estratto a caso, così si misura la deriva.
- 10 semi appaiati per linea e ambiente, gli stessi per tutte le linee. Si pubblicano tutti i risultati, anche estinzioni e nulla di fatto.
- Registrazione per generazione: costo, nascite, morti, discendenti fertili, flusso su ogni contatto, "conduttanza" fra stomaci e motori (resistenza efficace sulla rete).
- Esito utile: la conduttanza sale nell'ambiente mosso più che nel calmo e più che nel controllo senza selezione; il banco B, applicato ai vincitori, mostra che togliere *quel* contatto costa più di togliere un contatto a caso; dallo stesso salvataggio il risultato si ripete identico.

### D. Energia locale nel motore (solo se C dà un segnale)
- Interruttore `localEnergy` nel mondo, spento per default, acceso solo alla creazione di mondi nuovi, come oggi fa `primordial`. I mondi vecchi non consumano numeri casuali in più e la loro storia resta identica (lo stesso schema di `thorns()`).
- Dati: una `Float32Array` di scorte per cellula in `[state]`, rete di contatti ricostruita solo quando `cells` cambia (crescita o nascita), un passaggio per collegamento per tick.
- `Creature.energy` resta come somma delle scorte, così cervello, interfaccia e bilancio continuano a funzionare. `storedEnergy()` deve contare le scorte per cellula, altrimenti `energyBudget` si rompe.
- File coinvolti: `body.ts` (rete), `simulation.ts` (`traits`, `absorb`, consumo dei motori, `exportState`, `restore`), `config.ts` (coefficienti), `tests/energy.test.ts` (bilancio esteso), un test nuovo di determinismo.
- Protocollo: la scorta per cellula **non** va nel messaggio di ogni fotogramma. La lente la chiede per la sola creatura selezionata.

### E. Sviluppo a regole (sezione 6 della proposta)
Sostituisce `genome: Cell[]` con istruzioni locali. Tocca speciazione, incrocio, bestiario e salvataggi tutti insieme. Va progettato dopo i risultati di C e D, non prima.

## 5. Rischi per i vecchi mondi

- **Sequenza casuale.** Qualunque estrazione in più cambia per sempre la storia di un mondo salvato. Ogni novità va dietro un interruttore fissato alla creazione del mondo.
- **Bilancio energetico.** Le scorte per cellula vanno contate in `storedEnergy()`, nelle carcasse e nelle uova, sennò il mondo crea o perde energia.
- **Formato del salvataggio.** Oggi `version: 1` con campi aggiunti tramite `??=`. Una `Float32Array` per creatura richiede una conversione esplicita (all'apertura di un vecchio mondo le scorte si riempiono dividendo `energy` in parti uguali). Va provato il ripristino a metà crescita e a metà incubazione.
- **Retino e terrario.** `capture()`/`release()` copiano `animal` e `internal`: le scorte per cellula viaggiano con l'individuo e il trasferimento non deve crearne. Serve un test: cattura e rilascio lasciano `storedEnergy()` invariato.
- **Specie.** Se le mutazioni di posizione diventano più frequenti, `distance()` conta più differenze e nascono più specie. Va rimisurato il ritmo di speciazione (oggi circa 29 nuove specie all'ora).

## 6. Misure con 600 creature

Ordine di grandezza: 600 creature × 16 cellule × al massimo circa 3 collegamenti per cellula = circa 29 000 collegamenti per tick, a 20 tick al secondo circa 580 000 operazioni al secondo. È poco rispetto al resto del motore, ma va misurato e non supposto.

Da misurare a parte, con 600 creature piccole (3-5 cellule) e 600 grandi (14-16), modello attuale contro energia locale:
- tempo del motore per tick (media e 99° percentile), dal worker e dal server;
- memoria del processo;
- dimensione del messaggio per fotogramma (deve restare uguale: le scorte non viaggiano);
- fotogrammi al secondo del browser, separati dal tempo del motore;
- tempo di salvataggio e dimensione del file salvato.

Strumento: uno script `lab/bench.ts` con semi fissi, non `survival.ts`, che misura un'altra cosa.

## 7. Cosa il primo prototipo non potrà produrre

- **Pompe e circolazione attiva**: non esistono volume, pressione né contrazione ritmica che sposti un fluido. Il trasporto è solo per differenza di scorta.
- **Respirazione**: c'è una sola risorsa, niente ossigeno né scambio di gas.
- **Digestione a stadi**: il cibo diventa subito energia; non c'è risorsa grezza da trasformare.
- **Sensi nuovi**: gli unici stimoli sono quelli già simulati (vista, segnali, dolore). Una cellula non può "scoprire" un senso per cui non esiste uno stimolo fisico.
- **Coordinazione distribuita**: il cervello è una rete unica per creatura; nessun segnale si propaga da cellula a cellula.
- **Cavità e rientranze**: con 16 cellule su griglia esagonale le cavità chiuse sono quasi impossibili, e il modello non distingue chiuso da aperto.
- **Rigidità, scheletro, adesione**: nessuna deformazione del corpo è simulata.
- **Corpi grandi o organi ripetuti**: tetto di 16 cellule e niente regole di sviluppo, quindi niente segmenti o strutture ripetute.
- **Organi davvero inattesi**: con 11 tipi di cellula fissi e una sola risorsa, la "novità" possibile è una disposizione nuova, non una funzione nuova.

Potrà invece mostrare: vie di distribuzione, il loro costo, il compromesso fra ambiente mosso e calmo, e la perdita della struttura quando non serve.

## 8. Decisioni che spettano a Massi

1. **Mondi esistenti.** Quando l'energia locale entrerà nel motore (passo D), vale solo per i mondi nuovi, oppure va convertito anche il mondo condiviso? La mia proposta: solo mondi nuovi, il mondo attuale resta com'è.
2. **Tetto di 16 cellule.** Molte delle strutture che la proposta immagina richiedono corpi più grandi. Alzarlo cambia il ritmo del gioco e il costo di calcolo. La mia proposta: decidere dopo il passo C, sulla base dei numeri.
3. **Lente anatomica.** Vista struttura/flussi/segnali e scheda "osservazione / ipotesi / funzione verificata": come da regola, serve un'anteprima grafica da approvare prima di farla, ed è sensata solo dopo il passo D.

Tutto il resto (ordine dei passi, formato del laboratorio, controlli, misure) lo decide Claude e parte quando Massi dà il via al passo A.

## Aggiornamento: passi 1-3 eseguiti

Codice e risultati in [lab/README.md](../lab/README.md). In sintesi: il trasporto e il bilancio tornano; la disposizione delle stesse cellule cambia la consegna fino a 28 unità su 100; in acqua calma i motori spariscono da soli; in acqua mossa con trasporto locale la selezione circonda il motore di cellule digestive (alimentazione ridondante, non una via dedicata), con un vantaggio proprio del trasporto moderato (+8 punti, 7 semi su 10).
