#!/bin/bash
# usage: bash mon.sh OUT.jpg COLUMNS WIDTH FILE…  (files from output/, needs ImageMagick)
cd "$(dirname "$0")/output"; o=$1; c=$2; w=$3; shift 3; montage "$@" -tile ${c}x -geometry ${w}x+3+3 $o
