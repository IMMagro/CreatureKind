# Perché i mondi perdono sesso, carnivori e varietà

Solo diagnosi (22-23 dicembre 2026, base 3ea6ebe): nessun file di `src/` o `server/` è cambiato.

**Causa più probabile.** Ogni organo consuma energia in ogni istante, che lavori o no, e quasi mai rende quanto costa.
I corpi piccoli e semplici muoiono meno di fame e vincono; le cellule del sesso e della carne spariscono con i corpi
che le portano. Non è l'accoppiamento a costare troppo, né la caccia.

## Come

Mondi primordiali (quelli del gioco) ripresi dal minuto 120 e continuati per 60 minuti, sei semi (5 1 2 3 7 9), un solo
fattore cambiato per volta. Fra parentesi: in quanti semi su sei il valore finale supera il controllo.
«Specie eff.» = numero di specie pesato per abbondanza; «corpi» = differenza media fra due corpi presi a caso.

| Prova | Sesso % | Carne % | Cibo animale % | Specie eff. | Corpi |
|---|---|---|---|---|---|
| Controllo | 18,5 | 13,3 | 5,1 | 6,8 | 7,3 |
| Accoppiamento spento (`nosesso`) | 18,5 (2) | 15,1 (4) | 4,5 (2) | 7,9 (3) | 7,3 (3) |
| Si morde chi ha un corpo diverso, non un altro nome (`fratelli`) | 10,0 (0) | 14,1 (3) | 5,3 (4) | 6,1 (1) | 6,3 (2) |
| Istinto d'inseguimento (`istinto`) | 18,3 (3) | 17,1 (4) | 5,4 (2) | 5,7 (2) | 7,4 (5) |
| Parassiti specifici (`parassiti`) | 16,7 (3) | 9,4 (3) | 3,7 (2) | 7,3 (5) | 6,8 (3) |
| **Organi senza costo fisso (`costo0`)** | **29,6 (5)** | **41,2 (6)** | **9,2 (6)** | **9,5 (5)** | **11,9 (6)** |
| Consumo ∝ massa^0,75 (`kleiber`) | 18,1 (3) | 17,4 (3) | 5,3 (4) | 9,7 (5) | 8,8 (6) |
| Sole scorte ∝ massa (`taglia`) | 10,5 (0) | 9,6 (2) | 3,8 (1) | 4,3 (0) | 4,8 (0) |
| **Organi che consumano al lavoro (`uso`)** | 26,2 (4) | 23,6 (5) | 6,6 (6) | 8,9 (4) | 9,2 (6) |
| `uso` + `kleiber` (`usok`) | 32,3 (6) | 23,8 (5) | 5,4 (4) | 8,5 (4) | 10,4 (5) |

Mondi maturi (solo nelle prove, il gioco non li usa), dall'inizio per 60 minuti, stessi semi:

| Prova | Sesso % | Carne % | Cibo animale % | Specie eff. |
|---|---|---|---|---|
| Controllo | 40,4 | 18,9 | 12,6 | 4,0 |
| Accoppiamento spento | 33,2 (1) | 12,9 (1) | 10,8 (2) | 3,9 (3) |
| Organi senza costo fisso | 65,9 (5) | 44,6 (5) | 19,6 (6) | 5,7 (4) |

Bilancio (nascite meno morti per individuo all'ora) nel controllo primordiale: corpi fino a 6 cellule +0,35, da 7 in su
−1,27 e −0,74; morti di fame 3,6 contro 5,2 e 6,5. Chi ha la cellula del sesso: −0,95; con l'accoppiamento spento −1,10.

## Limiti

- Un'ora di continuazione e sei semi: bastano per effetti grandi come `costo0`, non per differenze piccole. `istinto`,
  `parassiti`, `fratelli` e `kleiber` vanno letti come «nessun effetto grande», non come «nessun effetto».
- `costo0` è un controllo, non una regola proponibile: organi gratis non esistono.
- La varietà ha anche altre cause: nei mondi maturi cala pure senza costi, e il seme 5 (una sola specie già al
  minuto 120) resta povero in ogni prova. Tutte le piante sono uguali: una sola risorsa per tutti.
- Il 30% a riposo di `uso` è una prima stima, non tarata né presa da misure.
- Nel seme 5, con una sola specie, i carnivori non possono mordere nessuno: non si morde la propria specie.

## Rifare le prove

    node --experimental-strip-types lab/varieta/mondo.ts '{"seed":42,"minutes":120,"save":"/tmp/p42.bin"}'
    node --experimental-strip-types lab/varieta/mondo.ts '{"seed":42,"from":"/tmp/p42.bin","minutes":60,"set":{"mateReserve":1000}}'

`varianti/*.patch` si applicano a una copia del progetto. `tabella.py ctl costo0 uso` e `confronta.py ctl costo0` leggono `dati/`.
