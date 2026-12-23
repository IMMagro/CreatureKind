# CreatureKind

Simulazione locale di vita artificiale in pixel art. Ogni mondo nuovo nasce da 6 stirpi acquatiche di 3 o 4 cellule (nucleo, motore, stomaco e al massimo una quarta), che si guadagnano vista, armi, corazze e riproduzione sessuata mutando. I mondi salvati prima di questa regola continuano come sono. Si parte con 16 creature in acqua, divise fra quattro zone, e 3.000 alghe in un mondo toroidale di 6.400 × 3.600 unità.

## Avvio

Con Node.js 24 e npm, esegui nella cartella del progetto

```sh
npm ci
npm run dev
```

Apri l'indirizzo indicato da Vite. Con la porta predefinita puoi provare [il mondo 42](http://localhost:5173/?seed=42). Senza il parametro `seed` si riapre il mondo salvato più di recente. Al primo avvio viene scelto un seme casuale. Il menu Impostazioni permette di passare tra i mondi, creare un mondo nuovo o ricominciare dallo stesso seme dopo una conferma.

## Salvataggi locali

Il worker salva in IndexedDB ogni 10 secondi mentre la simulazione scorre e quando si cambia velocità, si usa uno strumento o si cataloga. Prima di chiudere puoi usare **Salva ora** e controllare l'orario. Ogni mondo ha un salvataggio per profilo, browser e origine. Apri sempre lo stesso indirizzo, inclusi host e porta. Due schede che aprono lo stesso seme non possono sovrascriversi a vicenda.

La riapertura di una partita attiva recupera al massimo 120 secondi di simulazione a tempo naturale, indipendentemente dal moltiplicatore selezionato. La pausa evita il recupero. Restano memorizzati anche gli embrioni, lo stato della rete, l'ordine nelle griglie spaziali, il diario e l'enciclopedia. Il diario conserva le 80 annotazioni più recenti.

## Prima esplorazione

1. Clicca su una creatura con **Osserva**. Attiva **Segui** e **Vista**. Le linee mostrano direzione e portata dei raggi, uno per ogni settore che gli occhi coprono.
2. Avvicinati con la rotella. Controlla l'idratazione quando la creatura attraversa la fascia turchese di acqua bassa. Confronta le cellule dei figli con quelle dei genitori.
3. Prova **Nutri** vicino alla riva. Se il mondo è pieno di alghe lo strumento sposta quelle esistenti. **Tocca** provoca una fuga e **Semina** aggiunge un individuo se ci sono risorse. La barra sotto ciascun pulsante mostra il tempo di ricarica.
4. Accelera a 10× e apri il **Diario**. Un giorno dura 120 secondi simulati. Di notte rallenta la produzione di alghe. La disponibilità di alghe regola le nascite. La soglia tecnica di 3.000 individui è un arresto di sicurezza per la riproduzione.
5. Imposta il tuo nome di naturalista nelle impostazioni e regola musica ed effetti, entrambi inizialmente a zero.
6. Clicca su una creatura e scegli **Cataloga**. In **Enciclopedia** cerca una specie, consulta il grafico della popolazione e segui le parentele. Le specie da studiare restano in silhouette.
7. Usa **Clima** per concentrare parte della ricrescita in un'area. Dopo la ricarica, clicca altrove per far migrare la zona fertile lungo il percorso più corto.

| Comando | Azione |
| --- | --- |
| Trascinamento, clic sulla minimappa | Sposta la telecamera |
| Rotella, due dita, + o − | Zoom |
| Spazio | Pausa o ripresa |
| 1, 2, 3 | Velocità 1×, 2×, 10× |
| F | Segui o lascia la creatura |
| E, D, ? | Enciclopedia, diario, guida |
| Esc | Chiudi e torna a Osserva |

## Come leggere un individuo

Il nucleo occupa l’origine di una griglia esagonale. I figli ereditano tipo e coordinate delle cellule. Un motore sul retro fornisce una spinta piena, mentre altrove contribuisce al 78%. La spinta agisce nel punto in cui sta il motore: se è lontana dal baricentro fa ruotare il corpo, tanto meno quanto il corpo è grande, e il cervello deve compensare. Ogni occhio guarda dalla parte in cui sta rispetto al nucleo, con un campo di 180°. Le acquatiche hanno pinne, le terrestri zampe, le anfibie pinne sui motori più arretrati: conta il gene, non il terreno sotto. Queste regole del corpo valgono anche per i mondi già salvati. I colori delle membrane identificano le specie. Durante le pulsazioni il centro del nucleo indica lo stato.

Il cervello trasforma 39 segnali più un bias in sei azioni attraverso 4–24 neuroni ricorrenti. Le connessioni sono ereditabili, lo stato transitorio si azzera alla nascita. La rete propone la divisione e il motore verifica maturità e disponibilità di energia.

I frammenti rosati indicano una carcassa. Ogni cellula vale un’unità di energia oltre alle riserve residue. La divisione paga 16 unità, sufficienti per il corpo più grande. La decomposizione libera il bilancio in 35 secondi simulati. La ricrescita dipende anche dalla luce e dalla disponibilità di spazio per nuove alghe.

## Vita, invecchiamento e uova

Ogni creatura ha un gene della longevità (da 0,5 a 2) che moltiplica la vita massima. Si eredita come media dei genitori con una piccola mutazione. Vivere di più costa: metabolismo di base più alto e maturità più tarda. La forza (`vigor`) dipende dalla frazione di vita: i giovani (primo 10%) partono da 0,7, gli adulti sono a 1, gli anziani (ultimo 30%) scendono fino a 0,55. La forza riduce velocità e danno del morso, e chi ne ha poca subisce più danno. Per la grafica ogni creatura espone `stage` (Giovane, Adulta, Anziana), `vigor`, `age`, `maxAge` e `longevity`.

L'uovo si schiude dopo circa il 5% della vita del nascituro. I carnivori di altre specie, quando hanno fame, vedono le uova come cibo e possono mangiarle: l'uovo vale l'energia e le cellule investite dal genitore, il resto diventa carcassa. Il contatore è `eggsEaten`.

## Acqua e terra

Il gene `aquatic` (da 0 a 1) decide come respira e come si muove una creatura. Sotto 0,4 è terrestre: cammina veloce, beve fermandosi in acqua bassa e in acqua profonda annega. Sopra 0,6 è acquatica: nuota veloce, si idrata stando in acqua e sulla terra si secca in fretta. In mezzo è anfibia, discreta ovunque. Nei mondi con le leggi 2 (vedi sotto) non ci sono soglie: branchie, sete e respiro cambiano in modo continuo con il gene, e i tre nomi servono solo a descriverle. Sotto il ghiaccio resta chi nuotava, sopra chi arriva da terra. Il gene si eredita con una piccola mutazione; le stirpi fondatrici sono terrestri, anfibie o acquatiche e nascono nel loro ambiente.

## Vegetazione e clima

Le alghe nascono dai semi dei cespugli vicini (un'alga diventa germoglio dopo 10 secondi biologici e cespuglio dopo 40), dove il terreno è fertile e non troppo affollato; le spore lungo le rive ripopolano le zone vuote e gli animali spargono semi. Quando un erbivoro mangia un cespuglio, un seme su cinque sopravvive alla digestione ed esce con l'escremento successivo; tocca terra quando l'escremento si è decomposto. Nei mondi salvati prima delle leggi 3 cade invece da solo dopo 12–36 secondi. Più di rado un seme si attacca al corpo di chi sfiora un cespuglio e cade dopo 8–23 secondi. Sul corpo non si vede nulla. Chi muore lascia i semi che portava. Un seme caduto aspetta che finisca il gelo, poi ha una sola occasione: germoglia con una probabilità pari alla fertilità del terreno, corretta per temperatura e umidità, se non è troppo affollato; altrimenti va perso. Il pascolo impoverisce il terreno (`soil.ts`, caselle di 40 unità), che torna piano alla fertilità naturale del bioma; le carcasse lo concimano. La quantità totale di cibo resta quella del bilancio energetico: la vegetazione decide dove cresce.

Il clima (`climate.ts`) divide il mondo in 32 × 18 zone con temperatura e umidità che dipendono da latitudine, acqua vicina, stagione (6 giorni ciascuna), giorno e notte e perturbazioni di passaggio, che portano pioggia o neve. Sotto zero l'acqua bassa ghiaccia: le terrestri la attraversano ma non possono bere, le acquatiche nuotano sotto. Le piante non crescono dove gela e crescono meglio tra 15 e 28 °C con umidità alta. Fino alle leggi 7 il freddo costa energia (meno a chi ha riserve e un corpo grande), poi rallenta i corpi; il caldo fa venire sete. Per la grafica `sim.environment()` restituisce `{ cols, rows, zones, plants }`.

## Leggi del mondo

Ogni mondo tiene le leggi con cui è nato (`laws` nel motore): i mondi già salvati non cambiano, le novità di questa sezione valgono per quelli nuovi. I mondi nuovi nascono con le leggi 17. Dalle leggi 2 in poi:

- **Veleno** (`toxin`, da 0 a 1): compare e cambia per mutazione e costa energia. Chi mangia carne, uova o carcasse velenose si ammala nei secondi dopo. Chi ha cellule cerebrali collega il male al colore della preda e la evita finché la fame non vince: ogni cellula cerebrale ricorda una preda. Il disgusto non passa ai figli.
- **Tasso di mutazione** (`mutability`): parte da 0,4 (un figlio mutato ogni 2,5), si eredita e muta. Vale in proporzione anche per i pesi del cervello. Copiare con precisione costa energia al figlio.
- **Escrementi** (dalle leggi 3): il 15% di ogni pasto vegetale e il 5% di ogni pasto di carne non viene digerito, più ciò che gli onnivori non assimilano. Si accumula nell'intestino e, quando supera 1,5 unità di energia per cellula, esce come entità nel mondo, grande quanto l'accumulo. In 105 secondi si decompone: l'energia persa torna disponibile per le piante e il terreno sotto diventa più fertile nella stessa proporzione. Chi muore lascia anche quello che aveva nell'intestino. Per la grafica, `droppings` nel fotogramma contiene `{ id, x, y, initial, energy, born, plant, seeds }`: `initial` è la dimensione, `plant` la quota vegetale da 0 a 1 (il resto è carne), `seeds` i semi contenuti e `1 − energy / initial` lo stato di decomposizione.
- **Taglia del corpo** (dalle leggi 5): un corpo da 6 cellule medie resta come prima, gli altri cambiano in proporzione alla massa (`bulk`) e alla superficie (`exposure`); i numeri sono in `size` di `config.ts`.
  - *Morso*: il danno è la somma delle bocche che arrivano alla preda, diviso per la massa di chi lo subisce. Nessuna preda è vietata: un corpo grande si difende perché soffre meno. Anche spine e punture feriscono meno un corpo grande. Più tessuto carnivoro digerisce prima.
  - *Portata*: si mangia da dove stanno stomaco, carne e bocca, non dal nucleo.
  - *Sete*: l'acqua passa dalla pelle e si conserva nel corpo, quindi i corpi piccoli o sottili seccano prima. La corazza non perde acqua.
  - *Durata*: vita, maturità e attesa fra due figli crescono con la radice quarta della massa adulta.
  - La scorta di energia resta uguale per tutte: proporzionale alla massa premiava i corpi piccoli e svuotava un mondo su otto (`lab/taglia/uso`).
- **Preda e minaccia** (dalle leggi 6): il cervello vede ogni altra specie come preda e, se ha una bocca, anche come minaccia, in proporzione alla taglia. Prima una regola sulla forza sceglieva una delle due e nascondeva il predatore da cui non si può fuggire. Prove in `lab/leggi6`.
- **Raccolto legato a suolo e clima** (dalle leggi 7): la luce diventa piante solo per la parte che il luogo permette. Il motore misura ogni secondo quanto prospera in media la vegetazione dove si trova, e sotto il valore di una buona stagione (`flora.thrive`) la crescita totale cala in proporzione. Una pianta brucata ricresce più piano su terreno povero o secco.
- **Temperatura e ritmo** (dalle leggi 8): nessuna creatura scalda il proprio corpo. Metabolismo, digestione, assorbimento, crescita, guarigione e decomposizione raddoppiano ogni 10 °C (`rhythm` in `config.ts`), e col freddo anche i muscoli spingono meno. L'invecchiamento non cambia. Resti ed escrementi tengono il ritmo (`rot`) del punto e del momento in cui cadono.
- **Fiuto** (dalle leggi 9): i due fianchi sentono quanto cibo è sciolto nell'acqua che toccano (`smell`), in proporzione alla differenza relativa come fanno i batteri. I fondatori nascono girandosi piano verso il lato più ricco; la selezione può rafforzare o perdere questo istinto.
- **Ossigeno** (dalle leggi 10, `src/engine/oxygen.ts`): l'acqua contiene ossigeno, di più se è fredda. Lo portano l'aria in superficie e le piante d'acqua alla luce; lo consumano le creature e i batteri che degradano il disciolto. Il ghiaccio e la profondità rallentano lo scambio con l'aria. Branchie (`gills`) e polmoni (`lungs`) sono due geni separati, ognuno con un costo: `aquatic` decide solo gli arti. Sott'acqua respirano le branchie, all'aria i polmoni, in acqua bassa tutti e due. Chi non respira abbastanza perde salute, e la pelle lo sente. Un corpo minuscolo dovrebbe respirare anche dalla pelle: per ora non è simulato.
- **Parassiti** (dalle leggi 11, `src/engine/parasites.ts`): ogni creatura eredita delle difese (`guard`), ogni parassita ha un ceppo, e un ceppo attacca bene solo difese simili. Passa per contatto e dagli escrementi, cambiando un poco ogni volta, quindi insegue le difese più comuni e lascia in pace quelle rare. Chi è malata consuma di più, è più debole e perde salute; con cibo a sufficienza di solito guarisce e ricorda gli ultimi ceppi. Il figlio di due genitori prende metà delle difese da ciascuno. I ceppi nuovi compaiono di rado, e più spesso dove le creature sono tante.
- **Piante che maturano** (dalle leggi 12): una pianta nasce con il 30% della sua energia e il resto lo fissa crescendo con la luce. Chi mangia i germogli ricava poco e li uccide. Il corpo delle piante grandi e mature è fibroso (`fiber`): un intestino corto ne digerisce meno, più cellule digestive ne recuperano una parte. Fibra e cibo mangiato oltre il bisogno finiscono negli escrementi.
- **Un corpo che costa** (dalle leggi 13): la madre paga solo le cellule con cui il figlio nasce, e ogni altra si paga quando cresce. Un corpo grande quindi costa di più. Chi finisce energia e riserve riassorbe una alla volta le ultime cellule cresciute, fino a metà corpo, e ne perde le funzioni; se torna a mangiare le ricresce. La carcassa vale le cellule rimaste.
- **Carattere ereditario e meno automatismi** (dalle leggi 14, `src/engine/nature.ts`): metà del carattere si eredita, l'altra metà è individuale. Anche la sete a cui si beve, la stanchezza a cui si dorme, la durata della fuga dopo un morso (fino a nessun riflesso) e l'energia che si pretende per accoppiarsi sono geni. Chi vede un pericolo da cui guardarsi non si ferma a bere né si addormenta, finché regge. Si impara in proporzione a quanto si guadagna o si perde, compresa la salute persa per veleno, asfissia e malattia.
- **Luce che conta per i sensi** (dalle leggi 15, `src/engine/sight.ts`): di notte e nell'acqua profonda gli occhi arrivano meno lontano. Un gene (`nature.night`) sceglie fra occhi da giorno e da notte: chi vede bene al buio vede meno alla luce piena, e si addormenta prima nelle ore sbagliate per i suoi occhi. Riconoscere un animale chiede occhi migliori che sentire cibo e acqua: con un occhio solo ci si riesce fino al 60% della portata, con due all'80%, con tre a tutta.
- **Invecchiamento graduale** (dalle leggi 16, `src/engine/ageing.ts`): l'usura del corpo cresce a ogni istante e la morte di vecchiaia non ha più una data. Il rischio di morire cresce sempre più in fretta con l'usura: metà di una stirpe muore prima della vita attesa, qualcuno la supera di parecchio. Il gene della longevità è quanto un corpo si ripara, e ripararsi costa energia; chi non ha cibo o acqua smette di farlo e invecchia prima. Guarire una ferita lascia un po' di usura. La forza e la guarigione calano poco alla volta.
- **Trasporto interno** (dalle leggi 17, `src/engine/transport.ts`): il cibo parte dal nucleo e dagli organi che digeriscono e passa da una cellula alla vicina. Alle prime arriva tutto, a quelle lontane sempre meno: motori, occhi e bocche mal nutriti rendono meno e costano uguale da mantenere. Un corpo piccolo non se ne accorge, uno grande deve distribuire gli stomaci o restare compatto.
- **Zone energetiche**: il mondo è diviso in quattro, ognuna con la propria parte di energia per le piante. A separarle è solo la distanza.
- **Cicli lunghi**: siccità ed epoche calde o fredde con periodi non allineati all'anno. Dipendono solo da seme e tempo e compaiono nel diario.

Il disegno completo e i passi futuri sono in `docs/evoluzione.md`.

## Scala

100 unità del mondo sono un millimetro (`UNITS_PER_MM`): il mondo è una pozza di 64 × 36 mm e le creature misurano da mezzo millimetro in su, come rotiferi e tardigradi. Lo dicono il righello accanto alla minimappa e la misura nella scheda. Due licenze: le cellule sono circa dieci volte più grandi del vero e il tempo è accelerato.

## Ritmo della vita

`WORLD_PACE` (3) rallenta la biologia rispetto alla Fase 2: metabolismo, sete, crescita del cibo, maturità, vecchiaia, digestione e decomposizione. Movimento, sensi, paura, segnali e ciclo giorno/notte restano in tempo reale. Con 3 la vita media è di circa 6 minuti reali. Un ritmo molto più lento nel mondo aperto fa dilagare i predatori, che si muovono in tempo reale mentre le prede si riproducono piano: le vite di ore restano per il terrario (`TERRARIUM_PACE`). `applyPace(1)` riporta i valori della Fase 2, e le prove dei meccanismi lo usano.

## Mondo condiviso (Fase 3)

`npm run server -- [porta] [file] [seme]` avvia l'unico mondo condiviso (predefiniti: 8787, `data/world.bin`, 42). Il mondo avanza con un orologio globale: il tick è sempre quello che corrisponde al tempo reale trascorso dalla sua nascita, uguale per tutti, senza pausa né accelerazione. Si salva su disco ogni 30 secondi e alla chiusura; dopo un riavvio recupera il tempo perso simulandolo a tratti di circa 25 ms, così intanto risponde a tutti. Il salvataggio precedente resta in `data/world.bin.bak`: se `world.bin` manca o è rovinato il server riparte da lì e ripete le mosse registrate, mettendo da parte il file rovinato come `world.bin.rotto`. Per avere un mondo nuovo si usa **Nuovo mondo**: cancellare solo `world.bin` non basta. `http://localhost:8787/` restituisce lo stato in JSON.

In Impostazioni, **Nuovo mondo** (messaggio `{ renew: true }`) spegne il mondo, sposta file e database in `data/archivio/<data>/` e ne fa nascere uno con un altro seme. Con il mondo si archiviano anche giocatori, terrari e scoperte; non si cancella nulla. Di base è spento: il server lo permette a chi conosce la chiave della variabile d'ambiente `CK_ADMIN_TOKEN` (`CK_ADMIN_TOKEN=una-chiave-lunga npm run server`; il gioco la chiede la prima volta e la ricorda), oppure, in sviluppo, a chi gioca dal computer del server avviato con `npm run server:locale` (cioè `--locale`, o `CK_LOCALE=1`), da non usare dietro un proxy. Per riaprire un mondo archiviato si ferma il server e si rimettono i due file in `data/`.

Per giocarci si apre il gioco con `?mondo=ws://localhost:8787/world`. Senza quel parametro il mondo gira nel browser, senza server, e serve solo per le prove. In entrambi i casi le regole del retino sono quelle di `src/player.ts`; nel mondo condiviso le applica il server.

Il browser invia `{ view: { x, y, w, h } }` (il rettangolo visto, in unità del mondo, al massimo `MAX_VIEW` di `src/protocol.ts`, 4000 × 2500: il server riduce le viste più grandi intorno al loro centro), `{ focus: id }` (la creatura o l'uovo scelto, trasmesso anche fuori dalla vista) e `{ tree: id }`. Riceve `{ hello }` all'inizio e poi:

- `{ frame }` dieci volte al secondo: solo ciò che la telecamera vede (più 200 unità di margine, anche oltre la cucitura), i contatori del mondo e le perturbazioni. Gli elenchi viaggiano a differenze (`src/delta.ts`): di ogni elemento arrivano solo i campi cambiati. Il corpo di una creatura viaggia come forma a riposo (`genome`, una volta sola) più gli scostamenti di ogni cellula in 1/64 di unità (`pose`), ricostruiti nel browser da `src/wire.ts`. Ogni collegamento può mandare al massimo 20 messaggi al secondo (con riserva di 40): gli altri si scartano. `left` elenca chi è uscito dalla vista ma è ancora nel mondo.
- `{ overview }` ogni 2 secondi: posizione e colore di ogni creatura per la minimappa, e quante uova ci sono.
- `{ zones }` (clima) e `{ catalog }` (specie, a differenze) ogni 5 secondi; `{ journal }` quando il diario cambia.

`{ login: { name, token? } }` crea un naturalista o rientra con il token salvato nel browser; seguono `login`, `encyclopedia` e `player` (crediti, catture di oggi, terrario). Con la lente, `{ study: idCreatura }` cataloga la specie: il primo che lo fa ne resta lo scopritore, riceve 5 crediti e l'enciclopedia aggiornata va a tutti, con lo stato di ogni specie (emergente se non ha mai superato 10 individui, stabile, in declino sotto un quarto del suo picco, critica con 5 individui o meno, solo uova, estinta in natura se sopravvive solo nei terrari, estinta). Il retino, `{ capture: id }` o `{ captureEgg: id }`, funziona solo su ciò che si sta guardando, se il terrario ha posto (il terrario base ne tiene uno), dopo un minuto dalla cattura precedente e per 3 catture al giorno. Costa 10 crediti per una creatura e 5 per un uovo; le specie critiche, o di cui restano solo uova, sono gratis e non contano nel limite. `{ release: idCreatura, x, y }` libera nel punto guardato; un uovo riprende l'incubazione da dove era. Ogni azione riceve `{ result: { action, ok, reason } }`. 

La serra (`src/habitat.ts`) segue il tempo reale, non i tick del mondo, ed è la stessa nel mondo condiviso e in quello locale. Una ciotola piena dura 3 giorni; `{ refill: 'water' }` è gratis, `{ refill: 'food' }` costa 2 crediti. A ciotola vuota idratazione o energia finiscono in un giorno, poi la salute in altri due: circa 3 giorni in tutto. L'ospite invecchia al ritmo `TERRARIUM_PACE`, in media una decina di giorni di vita. Le uova restano sospese. Se l'orologio torna indietro e poi si corregge, il salto non conta come assenza. Il primo ingresso di ogni giorno vale 5 crediti, tranne quello d'iscrizione. Il server aggiorna le serre quando il giocatore è collegato e comunque ogni dieci minuti; una morte in serra è una mossa registrata (`bury`), così la genealogia resta giusta anche dopo un arresto brusco.

Il comportamento che si vede nel pannello (`src/view/guest.ts`: esplora, beve, mangia, dorme di notte, aspetta davanti a una ciotola vuota) è solo rappresentazione e non cambia bisogni né scorte. Le specie con `aquatic` da 0,4 in su hanno una vasca al posto della ciotola, con il livello uguale alla scorta d'acqua. La luce segue l'ora vera di chi gioca. Il rilascio chiede conferma.

Il mercato (`src/market.ts` per le regole, `server/market.ts` per la logica) scambia creature e uova tra giocatori, solo in crediti del gioco. Si vende a prezzo fisso (l'annuncio dura 72 ore) o ricevendo offerte (24 ore), tra 5 e 9999 crediti; chi vende perde il 10% arrotondato per eccesso. L'ospite in vendita resta nel terrario di chi vende, continua a invecchiare e non si può liberare; se muore l'annuncio si chiude. Chi compra deve avere un posto libero. I crediti di un'offerta si mettono da parte subito e tornano se non va in porto. I messaggi sono `{ market: { do, … } }` con `do` tra `open`, `close`, `sell`, `withdraw`, `buy`, `offer`, `retract`, `accept` e `reject` (tipo `Deal`); chi ha il mercato aperto riceve `{ market: { listings, news } }` a ogni cambiamento, e `unread` conta i movimenti non letti. Uno scambio non tocca il mondo, quindi non è una mossa da ripetere. Ogni nome nuovo riceve 50 crediti, che il mercato permette di trasferire: per questo si può creare un solo naturalista per collegamento e 10 all'ora dallo stesso indirizzo (`CK_ACCOUNT_ORA` cambia il numero; dietro un proxy tutti risultano allo stesso indirizzo, quindi va alzato).

Giocatori, terrari, enciclopedia e genealogia sono in SQLite (`data/world.db`, con le ultime scritture in `world.db-wal`: per una copia a server acceso servono entrambi). Ogni cattura o rilascio si registra lì, insieme al terrario, con il tick in cui è avvenuto: dopo un arresto brusco il mondo riparte dall'ultimo salvataggio e ripete le mosse al loro tick, così nessuna creatura è doppia o perduta. Durante il recupero si può guardare ma non intervenire. La genealogia permanente (`ancestors`) si aggiorna ogni minuto di mondo.

## Verifiche

- `npm test` controlla bordi, sensi, idratazione, alimentazione, ereditarietà e riproducibilità.
- `npm run survival:long` esegue tre prove di 3 ore simulate (circa 9 minuti in tutto) con un campione ogni 15 minuti. Verifica che erbivori e carnivori non si estinguano, che le creature con cellula riproduttiva restino almeno il 15%, che dopo il minuto 30 la media sia tra 15 e 60 individui per specie, che nascano al massimo 60 nuove specie all'ora che gli ibridi restino sotto il 10% delle schiuse e che, dopo il minuto 30, la vita media alla morte sia tra 4 e 9 minuti reali. Stampa anche quante uova sono state mangiate.
- `npm run survival:primordial [-- minuti seme...]` fa crescere mondi primordiali per 3 ore simulate e verifica che non si estinguano, che i corpi crescano, che la vista si diffonda e che nascano specie e predatori. `survival` e `survival:long` usano invece i fondatori già evoluti dei mondi precedenti.
- `npm run survival` esegue tre prove indipendenti di 36.000 tick l'una, senza strumenti del giocatore. Controlla a ogni passo che la popolazione sia viva, a ogni secondo che il bilancio energetico sia rispettato e alla fine che ci sia ricambio generazionale.
- `npm run build` controlla i tipi e compila in `dist/`. Con `npm run preview` puoi provare questa build.

## Struttura

- `src/engine/` contiene il motore TypeScript senza API del browser. `config.ts` raccoglie i parametri di bilanciamento. Il terreno è periodico e le griglie spaziali comprendono i settori adiacenti oltre i bordi.
- `src/worker.ts` esegue il motore a 20 passi per secondo simulato. `src/protocol.ts` definisce i messaggi con la pagina.
- `src/view/` contiene le texture pixel art, la scena PixiJS, la navigazione e l'audio generativo. `src/main.ts` collega dati e interfaccia.

## Alimentazione e discendenza

Il genoma può contenere fino a 16 cellule di 11 tipi. La digestione vegetale consente di mangiare alghe, quella carnivora di consumare carcasse. Con la bocca e la digestione carnivora si può mordere una preda più debole; se farlo lo decide il cervello, senza soglie di fame: i fondatori nascono con un istinto ereditario che spinge a mordere quando hanno fame (e a mangiare uova), che la selezione può cambiare o perdere, e chi morde sazio perde il boccone in più. Le corazze attenuano il danno e riducono la velocità. Nei mondi primordiali può comparire per mutazione il gene delle spine (`spines`), che passa ai figli e costa un po' di energia: chi morde una creatura spinosa le fa il 40% di danno in meno e perde 10 punti di salute (meno se ha la corazza). Le riserve accumulano il cibo in eccesso. Le cellule comunicative trasmettono impulsi il cui valore dipende dalla rete. Dolore, paura, sete e stanchezza cambiano lo stato della creatura.

La divisione rimane disponibile. Due individui maturi e compatibili con cellule riproduttive possono deporre due uova. I figli incrociano i pesi dei genitori e i tipi di cellula nelle posizioni condivise. I piccoli nati dalle uova partono dall’80% della taglia e aggiungono cellule adiacenti se hanno abbastanza energia.

Nessuna dieta ha bonus o penalità propri: il costo è quello delle cellule. Un intestino misto digerisce ciascun cibo con la sola parte di tessuto adatta (alghe: stomaci / (stomaci + carne); carcasse, uova e morsi: carne / (stomaci + carne)), e il resto finisce negli escrementi. La soglia di distanza tra specie è 8. Una forma che supera la soglia nasce come varietà della specie madre (stesso nome e colore) e diventa una specie nuova, con nome, colore e voce in enciclopedia, solo quando almeno 5 individui restano vivi insieme per 90 secondi simulati di fila. Ci si accoppia con la propria specie se la distanza dei corpi è al massimo 8. Tra specie affini, con corpi a distanza al massimo 4, l'incrocio è possibile solo per il 10% delle coppie, e solo il 40% degli ibridi è fertile: l'esito è fisso per ogni coppia e per ogni ibrido, non si ritenta. La probabilità di mutazione dei pesi è 0,09 con sigma 0,11 (con le leggi 2 segue il tasso ereditabile).

## Comportamento e memoria

I cinque raggi distinguono conspecifici, prede potenziali e minacce. La creatura valuta la propria forza, le riserve e la possibilità di allontanarsi. Nella scheda, **Personalità e ricordi** mostra audacia, socialità, curiosità e aggressività. La memoria conserva fino a sei ricordi tra cibo, acqua, pericoli e aggressori. Durante il sonno i ricordi utili si consolidano e gli altri si attenuano. La stanchezza rende le decisioni meno precise. Anche senza occhi, la pelle dei due fianchi del muso sente quanto nuoce il mezzo che tocca: l'asciutto a chi ha le branchie, l'acqua profonda a chi ha i polmoni, in proporzione al gene acqua/terra. I fondatori nascono con l'istinto ereditario di girarsi dal fianco che ferisce.

Mangiare, bere e subire morsi modificano i pesi individuali in uscita. I figli ereditano solo i pesi genetici. Quando si carica un vecchio mondo, i nuovi ingressi della rete hanno pesi inizialmente nulli e la memoria personale parte vuota. Per osservare i nuovi istinti dei fondatori, crea un mondo nuovo.

La prova di sopravvivenza registra un campione ogni cinque minuti. Al minuto 30 verifica la presenza di erbivori puri, una quota di digestione carnivora tra il 10% e il 40% inclusi gli onnivori, almeno il 15% di individui con cellula riproduttiva e almeno 15 individui per specie viva. Il rapporto tra il massimo e il minimo delle schiuse dei tre mondi deve essere al più 10.
