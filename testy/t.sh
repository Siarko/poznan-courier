#!/bin/bash
# bash t.sh NAZWA  → uruchamia NAZWA.mjs w grze odpalonej w Chrome bez okna
cd "$(dirname "$0")"; mkdir -p wynik; timeout 290 node test.mjs "$1" 2>&1 | grep -v "GL Driver\|ERR_FAILED\|^$"
