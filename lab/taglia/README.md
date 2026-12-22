# Laboratorio sulla taglia

Prove del 22 dicembre 2026 sulle dimensioni delle creature. **Il motore del gioco non cambia**: le leggi di prova
stanno in `prova-leggi.patch`, da applicare solo in una copia separata (base: commit `1ed7e9b`).
La patch legge variabili d'ambiente (`process.env`), quindi non funziona nel browser e non va unita così com'è.

Come rifarle, da una copia del progetto in `/home/user/taglia` (percorso scritto in `run.sh`):

1. `git apply lab/taglia/prova-leggi.patch` e copiare questi script in `out/`.
2. `out/arm.sh <braccio> <seme> <minuti> <primordial|mature>`: A regole di oggi, B leggi nuove, C leggi nuove e
   mutazioni alla pari, D solo mutazioni alla pari, E come C con piante tre volte più ricche e più rare.
3. `node out/an.mjs A B C D E` riassume. `out/bal.ts` controlla il bilancio dell'energia, `out/cal.ts` le tarature.

In `risultati.txt`, "ombra" è la taglia di copie degli stessi genomi che mutano senza selezione e "rango" quante di
queste copie restano sotto la taglia vera. I mondi erano tre o quattro per caso: le differenze piccole non sono
affidabili. Proposta completa: https://claude.ai/artifact/8bjjdUwF1ujNKmgaMynF2Q
