#!/bin/bash
# arm.sh braccio seme minuti start
L=tank,bite,water,reach,life
case $1 in A) ;; B) export TAGLIA=$L TETTO=32;; C) export TAGLIA=$L NEUTRA=1 TETTO=32;; D) export NEUTRA=1;;
 E) export TAGLIA=$L NEUTRA=1 TETTO=32 CIBO=3;; C-*) export TAGLIA=$(echo $L | tr , '\n' | grep -v "^${1#C-}$" | paste -sd,) NEUTRA=1 TETTO=32;; esac
exec out/run.sh $1 $2 $3 $4
