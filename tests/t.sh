#!/bin/bash
# usage: bash t.sh NAME
cd "$(dirname "$0")"; mkdir -p output; timeout 290 node test.mjs "$1" 2>&1 | grep -v "GL Driver\|ERR_FAILED\|^$"
