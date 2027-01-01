# What OpenStreetMap says about the places of lanes: on which of them the line of a street lies and where its lanes lead.
# usage: python3 sides.py FILE.osm.pbf OUT.json
import json, sys, osmium
KEYS = ('placement', 'placement:forward', 'placement:backward', 'placement:start', 'placement:end', 'turn:lanes', 'turn:lanes:forward', 'turn:lanes:backward')
out = {}
class Ways(osmium.SimpleHandler):
    def way(self, w):
        if 'highway' not in w.tags: return
        t = {k: w.tags[k] for k in KEYS if k in w.tags}
        if t: out[w.id] = t
Ways().apply_file(sys.argv[1]); json.dump(out, open(sys.argv[2], 'w')); print('streets with places of lanes', len(out))
