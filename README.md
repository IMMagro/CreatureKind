# CreatureKind

Simulazione locale di vita artificiale in pixel art. La Fase 2 parte con 500 creature e 3.000 alghe in un mondo toroidale di 6.400 × 3.600 unità.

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

1. Clicca su una creatura con **Osserva**. Attiva **Segui** e **Vista**. Le linee mostrano direzione e portata dei cinque raggi, se la creatura ha occhi.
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

Il nucleo occupa l’origine di una griglia esagonale. I figli ereditano tipo e coordinate delle cellule. Un motore sul retro fornisce una spinta piena, mentre altrove contribuisce al 78%. Se nessun occhio è davanti, la portata scende al 78%. I colori delle membrane identificano le specie. Durante le pulsazioni il centro del nucleo indica lo stato.

Il cervello trasforma 22 segnali più un bias in sei azioni attraverso 4–24 neuroni ricorrenti. Le connessioni sono ereditabili, lo stato transitorio si azzera alla nascita. La rete propone la divisione e il motore verifica maturità e disponibilità di energia.

I frammenti rosati indicano una carcassa. Ogni cellula vale un’unità di energia oltre alle riserve residue. La divisione paga 16 unità, sufficienti per il corpo più grande. La decomposizione libera il bilancio in 35 secondi simulati. La ricrescita dipende anche dalla luce e dalla disponibilità di spazio per nuove alghe.

## Verifiche

- `npm test` controlla bordi, sensi, idratazione, alimentazione, ereditarietà e riproducibilità.
- `npm run survival` esegue tre prove indipendenti di 36.000 tick l'una, senza strumenti del giocatore. Controlla a ogni passo che la popolazione sia viva, a ogni secondo che il bilancio energetico sia rispettato e alla fine che ci sia ricambio generazionale.
- `npm run build` controlla i tipi e compila in `dist/`. Con `npm run preview` puoi provare questa build.

## Struttura

- `src/engine/` contiene il motore TypeScript senza API del browser. `config.ts` raccoglie i parametri di bilanciamento. Il terreno è periodico e le griglie spaziali comprendono i settori adiacenti oltre i bordi.
- `src/worker.ts` esegue il motore a 20 passi per secondo simulato. `src/protocol.ts` definisce i messaggi con la pagina.
- `src/view/` contiene le texture pixel art, la scena PixiJS, la navigazione e l'audio generativo. `src/main.ts` collega dati e interfaccia.

## Alimentazione e discendenza

Il genoma può contenere fino a 16 cellule di 11 tipi. La digestione vegetale consente di mangiare alghe, quella carnivora di consumare carcasse. Con la bocca e la digestione carnivora si può mordere una preda. Le corazze attenuano il danno e riducono la velocità. Le riserve accumulano il cibo in eccesso. Le cellule comunicative trasmettono impulsi il cui valore dipende dalla rete. Dolore, paura, sete e stanchezza cambiano lo stato della creatura.

La divisione rimane disponibile. Due individui maturi e compatibili con cellule riproduttive possono deporre due uova. I figli incrociano i pesi dei genitori e i tipi di cellula nelle posizioni condivise. Le uova si schiudono dopo otto secondi simulati. I piccoli crescono da metà taglia e aggiungono cellule adiacenti se hanno abbastanza energia.

Il mondo condiviso e gli account sono previsti per la fase successiva.
