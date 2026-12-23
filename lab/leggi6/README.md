# Laboratorio sulle leggi 6: il cervello vede sempre il predatore

Prove del 23 dicembre 2026. Fino alle leggi 5 una regola nostra decide chi è preda e chi è minaccia, e nasconde la
minaccia da cui non si può fuggire. Con le leggi 6 ogni altra specie è insieme preda e minaccia, in proporzione a quanto
è grande rispetto a chi guarda (`look()` in `src/engine/brain.ts`).

**Le leggi 6 non sono attive**: i mondi nuovi nascono con le leggi 5.

Otto mondi nuovi da 180 minuti per parte, stessi semi. Le leggi 5 vengono da `lab/taglia/leggi5`: rifatte su due semi
danno gli stessi numeri finché una specie estinta non torna a comparire, cosa che oggi non può più succedere.
`python3 lab/leggi6/tabella.py` rifà la tabella di `risultati.txt` (medie dei minuti 135-180).

- Nessuna estinzione, popolazione minima 240 (prima 230), carnivori 54% in entrambi i casi.
- Specie effettive 12,2 contro 13,1: differenza dentro il caso.
- Creature con la cellula riproduttiva 26% contro 39%, in calo in 5 semi su 8. Con otto mondi non si distingue dal caso, ma
  è abbastanza da non attivare la regola prima di altre prove.
