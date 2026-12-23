# Leggi 5 contro leggi 4

Prove del 23 dicembre 2026 sul commit `99ffc2d` (piante a stirpi e organi che consumano al lavoro compresi). Otto mondi
primordiali nuovi per parte, stessi semi, tre ore; i semi 2 e 5 arrivano a sei ore. Medie dei minuti 135-180:

| | Specie eff. | Sesso % | Carne % | Cibo animale % | Cellule | Creature | Popolazione minima |
|---|---|---|---|---|---|---|---|
| Leggi 4 | 11,7 | 35,4 | 43,8 | 9,1 | 9,2 | 465 | 211 |
| Leggi 5 | 13,1 | 38,7 | 54,2 | 11,8 | 9,4 | 451 | 230 |

Nessuna estinzione, nemmeno a sei ore. Le specie salgono in 5 semi su 8: la differenza non è una prova. La taglia non
cambia. La popolazione minima è contata dal minuto 60. Il costo per passo è uguale (circa 2,1 ms con 480 creature).

Dopo queste prove il commit `e07b23c` corregge i morsi e i pasti persi dai corpi lunghi ai bordi dei settori: caso
raro, i mondi non sono stati rifatti.

`node --experimental-strip-types lab/varieta/mondo.ts '{"seed":5,"minutes":360,"laws":5,"label":"leggi5"}'` rifà un
mondo; `tabella.py` stampa `risultati.txt`.
