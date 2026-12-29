#!/bin/bash
# bash mon.sh wynik.jpg KOLUMNY SZEROKOŚĆ plik…  → skleja zrzuty z katalogu wynik/ (wymaga ImageMagick)
cd "$(dirname "$0")/wynik"; o=$1; c=$2; w=$3; shift 3; montage "$@" -tile ${c}x -geometry ${w}x+3+3 $o
