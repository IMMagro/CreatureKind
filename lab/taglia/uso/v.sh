#!/bin/bash
# v.sh nome seme leggi
cd /home/user/taglia
TAGLIA=$3 TETTO=32 node --experimental-strip-types lab/varieta/mondo.ts "{\"seed\":$2,\"minutes\":180,\"label\":\"$1\"}" > dati/$1_$2.part 2>dati/$1_$2.err && mv dati/$1_$2.part dati/$1_$2.jsonl
