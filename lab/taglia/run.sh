#!/bin/bash
# run.sh nome seme minuti start  (variabili ambiente già date)
cd /home/user/taglia; mkdir -p res/$1/out
sed "s#\`out/\${start}#\`res/$1/\${start}#" out/misura.ts > out/m-$1.ts
node --experimental-strip-types out/m-$1.ts $2 $4 $3 > res/$1/$4-$2.log 2>&1
