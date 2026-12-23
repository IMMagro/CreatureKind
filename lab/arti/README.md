# Laboratorio sugli arti graduali

Prove del 23 dicembre 2026. Prima, al variare del gene `aquatic` fra 0,4 e 0,6, ogni cellula motoria passava da zampa a
pinna in un colpo solo: con un solo motore la velocità sul prato cadeva di quasi due terzi. Ora ogni motore passa per
gradi, uno dopo l'altro a partire dal più arretrato (`finsOf` in `src/engine/body.ts`). Il disegno mostra l'arto che
prevale e non cambia.

Otto mondi nuovi da 180 minuti con le leggi 5, stessi semi di `lab/taglia/leggi5`, medie dei minuti 135-180.
`python3 lab/arti/tabella.py` rifà `risultati.txt`.

- Nessuna estinzione. Riproduttiva 38% contro 39%, carnivori 50% contro 54%, specie effettive 12,6 contro 13,1:
  differenze dentro il caso.
- Creature 526 contro 451 (in aumento in 6 semi su 8), cibo animale 10,1% contro 11,8%: indizi, non prove.

`insieme/` contiene quattro mondi con arti graduali e leggi 6 attive insieme.
Attenzione: lì le specie effettive sono 10,2 contro 15,9 delle leggi 5 sugli stessi semi (42, 5, 1, 1234), in calo in
tutti e quattro. Quattro mondi non bastano a dire se è un caso; una seconda serie da otto mondi è stata fermata prima
della fine, quindi il dubbio resta aperto.
