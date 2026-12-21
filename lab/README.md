# Laboratorio anatomia (passi 1-3)

Prove isolate per la proposta "Anatomia emergente". **Nessun file del gioco è stato modificato**: il laboratorio importa solo `src/engine/body.ts` (mutazione, connessione), `src/engine/terrain.ts` (generatore casuale) e, nel passo 2, `Simulation` per raccogliere corpi veri. Nessun modulo del gioco importa il laboratorio. Valutazione di partenza: [docs/valutazione-anatomia.md](../docs/valutazione-anatomia.md).

| Comando | Cosa fa | Tempo |
|---|---|---|
| `node --experimental-strip-types --test lab/transport.test.ts` | Passo 1, test del trasporto | <1 s |
| `node --experimental-strip-types lab/permute.ts` | Passo 2, corpi veri rimescolati | ~40 s |
| `node --experimental-strip-types lab/report.ts` | Passo 3, 10 semi appaiati, scrive `lab/risultati.json` | ~4 min |
| `node --experimental-strip-types lab/knockout.ts` | Passo 3, ripetibilità e contatto tolto | ~1 min |

## Passo 1: trasporto (`transport.ts`)

Un nodo per cellula, un contatto per ogni coppia di esagoni adiacenti, flusso `k·(scorta_i − scorta_j)` calcolato in simultanea. Con più vicini l'uscita di un nodo è ridotta da un unico fattore, così non va mai sotto zero; con una capienza l'entrata è limitata allo spazio libero.

Esito: 3/3 test. I sei numeri della proposta (31,21 / 15,41 / 72,81 / 18,71 / 0 / 0) escono identici e la somma consumato + residuo è 100 in ogni caso. Su 200 corpi casuali di 16 cellule, con conduttanza alta apposta, nessuna scorta negativa, capienza rispettata e totale conservato entro 1e-9.

## Passo 2: le stesse cellule disposte diversamente (`permute.ts`)

201 corpi distinti con almeno uno stomaco e un motore, presi da tre mondi del gioco (semi 42, 7, 2026) dopo 5 minuti simulati. Il cibo entra dalle cellule digestive (`gut`, `meat`), i motori lo consumano, 100 passi. Ogni corpo è confrontato con 100 versioni con **stessa forma e stessi tipi in posizioni rimescolate**.

| Domanda dei motori | Corpo originale | Media rimescolati | Scarto fra rimescolati | Togliere il contatto più usato | Togliere un contatto a caso | Energia globale (oggi) |
|---|---|---|---|---|---|---|
| alta (1 per passo) | 88,8 | 86,6 | 28,5 | −13,0 | −2,5 | 100 |
| bassa (0,2) | 19,5 | 19,2 | 4,1 | −0,9 | −0,5 | 20 |

- **La disposizione conta**: a parità di cellule, rimescolarle sposta la consegna fino a 28,5 unità su 100. La distanza fra motori e stomaci spiega gran parte della differenza (correlazione −0,73).
- **Conta solo quando la richiesta è alta**: con domanda bassa lo scarto scende a 4.
- **I corpi di oggi non sono ottimizzati per il trasporto** (percentile 54 e 51, cioè a caso). È giusto così: nel gioco l'energia è globale e la posizione dello stomaco non ha mai contato.
- Bilancio: errore massimo 3e-13.

## Passo 3: esperimento evolutivo (`evolve.ts`, `report.ts`, `knockout.ts`)

Mondo minimo senza spazio. Popolazione che parte da 120 fondatori di 5 cellule con forma e tipi a caso, mutati con gli operatori del gioco (aggiungere, togliere, cambiare tipo, spostare una cellula). Il cibo entra dalle facce esterne delle cellule digestive. Ogni cellula costa mantenimento, ogni cellula del figlio costa energia, chi finisce le scorte o arriva a fine vita muore. Nessun punteggio di forma.

- **Acqua mossa**: uno scatto ogni 20 tick, e la quota di cibo di ciascuno dipende da quanto i suoi motori sono stati serviti nell'ultimo scatto.
- **Acqua calma**: uno scatto ogni 200 tick, e il cibo non dipende dai motori.
- **Linee**: *locale* (ogni motore consuma solo la scorta della propria cellula, che arriva per contatto), *globale* (il modello di oggi: i motori pescano da tutto il corpo), *senza selezione* (stesse mutazioni, stesso numero di nascite e stessa popolazione della linea locale, ma chi nasce e chi muore è estratto a caso).
- 10 semi appaiati, 20 000 tick, conduttanza 0,05 (più una ripetizione a 0,35 in acqua mossa).
- La "consegna" finale è misurata con lo stesso banco del passo 2: percentile del corpo rispetto ai suoi tipi rimescolati (50 = a caso).

| Gruppo | Popolazione | Cellule | Motori | Digestive | Percentile consegna |
|---|---|---|---|---|---|
| mosso · locale | 77 | 11,5 | 1,00 | 9,4 | **91,5** |
| mosso · globale | 58 | 13,2 | 1,00 | 10,9 | 83,2 |
| mosso · senza selezione | 77 | 10,4 | 1,11 | 1,7 | 52,2 |
| calmo · locale | 191 | 7,2 | **0,03** | 5,9 | — |
| calmo · globale | 195 | 7,0 | **0,01** | 5,8 | — |
| calmo · senza selezione | 191 | 7,0 | 0,52 | 1,2 | — |
| mosso · locale · k 0,35 | 56 | 13,3 | 1,01 | 11,1 | 90,0 |

(In acqua calma quasi nessuno ha motori, quindi il percentile di consegna non ha senso.)

Confronti appaiati, seme per seme, in acqua mossa:
- locale meglio di globale in **7 semi su 10**, +8,3 punti in media (per seme: 9,1 / 5,0 / 23,2 / −2,4 / 0,5 / −2,3 / −2,7 / 16,6 / 15,2 / 20,8);
- locale meglio di senza selezione in 10 su 10, +39 punti; ma qui la composizione è diversa (1,7 cellule digestive contro 9,4), quindi il confronto pulito è quello con la linea globale;
- a conduttanza 0,35: 6 su 10, +6,7 punti.

Struttura dei motori a fine prova (10 semi, acqua mossa):

| | Vicini per motore | di cui digestivi | Perdita togliendo il contatto più usato | Perdita togliendo un contatto a caso |
|---|---|---|---|---|
| locale | 4,6 | 3,7 | 7,4 | 6,3 |
| globale | 3,1 | 2,5 | **36,7** | 12,5 |

Ripetibilità: stesso seme, stesso risultato (verificato). Bilancio energetico di ogni corsa: errore massimo 6e-6 su decine di migliaia di unità.

### Cosa significa

1. **Togliere una struttura inutile emerge da sola.** In acqua calma i motori spariscono quasi del tutto (0,03 per creatura contro 0,52 senza selezione). Il criterio "un organismo può perdere strutture" è soddisfatto.
2. **La selezione cambia la disposizione, ma non come previsto.** Con il trasporto locale il motore finisce **circondato** da cellule digestive (4,6 vicini, 3,7 digestivi), invece che collegato a uno stomaco da una via dedicata. Il risultato è un'alimentazione **ridondante**: togliere il contatto più usato costa poco più che toglierne uno a caso (7,4 contro 6,3). Nella linea globale lo stesso motore dipende da un solo contatto (36,7 contro 12,5). Secondo il criterio della proposta, qui non c'è un "organo di trasporto" specializzato: c'è una disposizione distribuita e robusta.
3. **Una parte del vantaggio non viene dal trasporto.** Anche la linea globale arriva al percentile 83. La selezione sull'assorbimento spinge le cellule digestive verso l'esterno e lascia il motore all'interno, e questo da solo migliora la consegna. Il contributo proprio del trasporto locale è la differenza tra le due linee: +8 punti, 7 semi su 10. È un **segnale moderato**, non una tendenza forte.
4. **I corpi diventano quasi tutti digestivi** (9-11 cellule su 11-13). In questo mondo minimo assorbire cibo è l'unico modo di guadagnare, quindi questa è la soluzione più semplice. Nel gioco vero, con vista, bocca, cervello e predatori, la pressione sarebbe diversa.

### Limiti di questa prova

- Il mondo è minimo: niente spazio, predatori, acqua, cervello. Lo scatto e la sua relazione con il cibo sono una regola del laboratorio.
- I parametri (conduttanza 0,05, capienza 1,5 per cellula, scatto 0,15) sono stati scelti perché il trasporto fosse un limite. Una prima prova con capienza illimitata e scatto debole non mostrava alcun segnale di disposizione (indice di vicinanza circa 0 in tutte le linee), perché ogni motore aveva scorte sufficienti nella propria cellula. Se il trasporto non limita, la posizione non viene selezionata.
- Le linee locale e globale spendono energia in modo diverso (un motore poco servito spende meno), quindi la linea locale fa più nascite (circa 4 600 contro 1 600). Questo è un effetto del modello, non un errore di bilancio, ma pesa sui confronti.
- 10 semi sono una prova esplorativa.

### Cosa serve per il passo 4

Il segnale c'è ma è moderato, e la soluzione che emerge è la ridondanza, non una via di trasporto. Prima di portare l'energia locale nel motore conviene: (a) misurare la stessa cosa con la vista, la bocca e la predazione del gioco, quindi dentro la simulazione vera dietro un interruttore e solo per mondi nuovi, dopo l'arrivo di `fisica-corpo` e del lavoro del PC di casa; (b) dare un costo ai contatti (oggi sono gratuiti), che è la condizione per vedere vie dedicate invece che corpi compatti.

## Aggiornamento: contatti dai legami delle cellule libere (21/12 sera)

Il motore di `grafica-chatgpt` (commit `3fe0c2a`) sostituisce la griglia esagonale con cellule a coordinate continue, raggio proprio e legami elastici. Il laboratorio ora non dipende più dai sei vicini:

- `contacts()` crea un collegamento per ogni **legame**. Se il corpo espresso porta la maschera `bonds` del motore nuovo usa quella, anche quando il corpo è deformato; altrimenti ricava i legami dalla forma a riposo con la stessa regola del motore (distanza ≤ 1,28 × somma dei raggi). I corpi esagonali vecchi vengono convertiti in coordinate cartesiane come fa `cartesian()` nel motore nuovo, e su di loro la regola dà esattamente i sei vicini di prima.
- `exposure()` misura la superficie libera come frazione di contorno non coperta dalle cellule legate (in "facce" da 0 a 6, per restare confrontabile).
- Il laboratorio continua a non modificare il motore: importa `mutate`/`connected` e `Simulation` del ramo su cui gira. I risultati sotto sono stati ottenuti copiando `lab/` in una copia di lavoro di `3fe0c2a`, senza altre modifiche. Quelli della griglia sono stati rifatti con il codice nuovo (piccole differenze rispetto alla prima tabella per il nuovo calcolo della superficie).

### Passo 2 sui corpi veri

| | Corpi | Scarto fra rimescolati | Togliere il contatto più usato | Togliere un contatto a caso | Correlazione distanza-consumo |
|---|---|---|---|---|---|
| griglia esagonale | 201 | 28,5 | −13,0 | −3,9 | −0,73 |
| cellule libere | 210 | **37,0** | **−60,4** | −17,4 | −0,70 |

Con le cellule libere i corpi del gioco sono più allungati e meno compatti: la disposizione conta ancora di più e molti dipendono da un solo legame.

### Passo 3, 10 semi appaiati, acqua mossa, conduttanza 0,05

| | Locale meglio di globale | Differenza media | Locale meglio di senza selezione | Legami per motore (locale / globale) | di cui digestivi | Contatto più usato contro uno a caso (locale) | (globale) |
|---|---|---|---|---|---|---|---|
| griglia esagonale | 8/10 | +8,7 | 10/10 | 4,69 / 3,05 | 3,77 / 2,54 | 9,4 / 6,5 | 37,0 / 11,7 |
| cellule libere | **10/10** | **+10,2** | 10/10 | 4,46 / 2,96 | 3,64 / 2,23 | 21,7 / 11,8 | 32,8 / 9,7 |

In acqua calma i motori spariscono anche con le cellule libere (0,02 per creatura contro 0,65 senza selezione). Stesso seme, stesso risultato; errore di bilancio massimo 4,5e-6. Dati completi in `lab/risultati-cellule-libere.json`.

**Il segnale regge e si rafforza**: con i legami al posto degli esagoni la linea con trasporto locale batte il controllo con energia globale in tutti e 10 i semi. La soluzione è la stessa: il motore si circonda di cellule digestive legate a lui. Con le cellule libere la ridondanza è minore (togliere il legame più usato costa circa il doppio di uno a caso), quindi compare un inizio di via preferita, ancora lontano da un organo dedicato.
