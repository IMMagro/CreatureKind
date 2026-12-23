# Leggi di taglia sopra gli organi che consumano al lavoro

Prove del 23 dicembre 2026. `leggi-uso.patch` si applica al commit `d741a16` (ramo `claude/project-thread-rby1g5`), solo
in una copia separata: legge variabili d'ambiente e non va unita. `v.sh <nome> <seme> <leggi>` lancia un mondo da tre
ore con `lab/varieta/mondo.ts`; il controllo è `nuovouso_*` di `lab/varieta/dati`. Semi 5 1 2 3 7 9 42 817, medie dei
minuti 135-180.

| Prova | Leggi | Specie eff. | Sesso % | Carne % | Cibo animale % | Cellule | Popolazione minima |
|---|---|---|---|---|---|---|---|
| `nuovouso` | nessuna | 11,3 | 33,7 | 29,0 | 7,3 | 8,6 | 419 |
| `tutte` | tank,bite,water,reach,life | 9,1 | 22,5 | 29,5 | 23,4 | 6,5 | 18 |
| `senzascorta` | bite,water,reach,life | 10,9 | 35,2 | 40,4 | 9,7 | 8,4 | 410 |
| `senzamorso` | tank,water,reach,life | 8,1 | 11,6 | 16,2 | 5,8 | 6,4 | 34 |

`tank` (scorta, soglie, costo dei figli e crescita ∝ massa) è la legge che riduce corpi e varietà: nel seme 2 il mondo
si svuota con `tutte` e `senzamorso`, non con `senzascorta`. Non è separato quale delle sue parti pesi di più.
Il 23,4% di cibo animale di `tutte` è gonfiato dal seme 2, dove restano 18 creature.
