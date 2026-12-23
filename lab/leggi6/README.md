# Laboratorio sulle leggi 6: il cervello vede sempre il predatore

Prove del 23 dicembre 2026. Fino alle leggi 5 una regola nostra decide chi è preda e chi è minaccia, e nasconde la
minaccia da cui non si può fuggire. Con le leggi 6 ogni altra specie è insieme preda e minaccia, in proporzione a quanto
è grande rispetto a chi guarda (`look()` in `src/engine/brain.ts`).

Mondi nuovi da 180 minuti, stessi semi per le due parti, medie dei minuti 135-180. `python3 lab/leggi6/tabella.py`
rifà `risultati.txt`.

- **Prima serie, 8 semi.** Le leggi 5 vengono da `lab/taglia/leggi5`: rifatte su due semi danno gli stessi numeri finché
  una specie estinta non ricompare, cosa che oggi non può più succedere. Le creature con la cellula riproduttiva
  scendevano dal 39 al 26%: per questo è stata fatta la seconda serie, prima di decidere.
- **Seconda serie, 8 semi (`secondi/`).** Leggi 5 e 6 sullo stesso codice. La riproduttiva sale dal 26 al 36%.
- **Insieme, 16 semi.** Nessuna estinzione. Riproduttiva 31% contro 32%: il calo era un caso. Specie effettive 14,0 contro
  12,9, carnivori 55% contro 49%, cibo animale 14% contro 11%: differenze a favore, ma entro circa due errori standard,
  quindi non dimostrate. Creature 451 contro 476.

**Decisione:** le leggi 6 sono attive nei mondi nuovi. Non fanno danni misurabili e tolgono una regola scritta a mano.
Un punto resta aperto: tre ore non dimostrano un equilibrio di giorni.
