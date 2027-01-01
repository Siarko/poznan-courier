#!/bin/bash
# The whole map from a file of OpenStreetMap, with the edits carried over to it. Takes about 10 minutes.
# usage: bash rebuild.sh FILE.osm.pbf   (PYTHON=… for another interpreter; the current data are replaced only when everything has worked)
set -euo pipefail
file=$(realpath "$1"); cd "$(dirname "$0")"; py=${PYTHON:-python3}; data=../game/city/data; new=out
[ -e burn.so ] || gcc -O3 -shared -fPIC burn.c -o burn.so -lm
[ -L poznan.osm.pbf ] || [ ! -e poznan.osm.pbf ] || [ "$file" -ef poznan.osm.pbf ] || { echo 'another poznan.osm.pbf is already in map/, move it away'; exit 1; }
[ "$file" -ef poznan.osm.pbf ] || ln -sf "$file" poznan.osm.pbf
export MAP_DATE=$($py -c "import osmium;print(osmium.io.Reader('poznan.osm.pbf').header().get('osmosis_replication_timestamp')[:10])")
[ -n "$MAP_DATE" ] || { echo 'the file does not say its date'; exit 1; }
echo "data from $MAP_DATE"
rm -rf "$new"; mkdir "$new"
SEEDS=$data/base $py prep.py; $py bridge_data.py
node flow.mjs "$new" --streets
(cd ../tests && node clean.mjs ../map/$new)
node junctions.mjs "$new"
node base.mjs "$new" "$new/base"; node decks.mjs "$new"
$py sides.py poznan.osm.pbf sides.json; node shape.mjs "$new" sides.json shape.json
# joints.mjs reads the network, which is made again below, after the streets have moved
node ways.mjs "$new"; $py laws.py poznan.osm.pbf laws.json; node laws.mjs laws.json "$new"; node joints.mjs "$new" shape.json
node bake.mjs "$new" shape.json
node signals.mjs "$new"; node passing.mjs "$new"; node places.mjs "$new"; node ways.mjs "$new"
$py laws.py poznan.osm.pbf laws.json; node laws.mjs laws.json "$new"; $py squares.py poznan.osm.pbf "$new"
node compare.mjs "$data/base" "$new/base" "$data"
rm -rf "$data/base" "$data/plain" "$data"/r[0-9]*.json; cp -r "$new"/. "$data"
node publish.mjs "$data/edits.json" "$data"
echo 'now, in tests/: node world.mjs, node shape.mjs -v, node overview.mjs'
