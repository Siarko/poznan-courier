"""Places where one walks freely (squares, wide pavements, platforms) from OpenStreetMap, without what stands on them. Writes DATA/squares.json; game/city/squares.js describes it.
usage: python3 squares.py FILE.osm.pbf DATA"""
import osmium,json,math,sys,shapely
from shapely.geometry import Polygon,box
from shapely.ops import unary_union
from shapely.strtree import STRtree
LAT0,LON0=52.4083,16.9340;KX=111320*math.cos(math.radians(LAT0))*1.0024;KZ=111267.;R=9000
CLEAR=.4;LEAST=4   # metres kept from walls, square metres
INSIDE=.8          # a lawn is in the way only when this part of it lies in the square; often a pavement is drawn over a big one
HOLE=6             # square metres; smaller ones are mostly trees and lamps
WAYS={'pedestrian','footway','platform','path','cycleway','steps','living_street'};CLOSED={'no','private','permit','military','emergency','forestry','agricultural','official','unknown'};OPEN={'yes','designated','permissive'}
xy=lambda r:[((n.lon-LON0)*KX,-(n.lat-LAT0)*KZ) for n in r]
def shape(a):
    try: return shapely.make_valid(unary_union([Polygon(xy(o),[xy(i) for i in a.inner_rings(o)]) for o in a.outer_rings()]))
    except (osmium.InvalidLocationError,ValueError): return None
def whole(v):
    try: return int(float(v.split(';')[0]))
    except ValueError: return 0
squares=[];stands=[]
class H(osmium.SimpleHandler):
    def area(s,a):
        t=a.tags;h=t.get('highway');mp=not a.from_way();platform=h=='platform' or t.get('railway')=='platform' or t.get('public_transport')=='platform'
        house='building' in t and t['building'] not in('no','roof')
        if house or t.get('natural')=='water' or t.get('landuse') in('grass','flowerbed','construction') or t.get('leisure') in('garden','park') or t.get('amenity')=='fountain':
            if (g:=shape(a)) is not None: stands.append((g,house))
            if 'highway' not in t: return
        if h in WAYS and (t.get('area')=='yes' or mp) or platform and h in(None,'platform') or t.get('place')=='square':
            who=next((t[k] for k in('foot','access') if k in t),'yes')
            if who in CLOSED or t.get('indoor') in('yes','area','room') or (g:=shape(a)) is None: return
            level=whole(t.get('layer') or t.get('level') or '0') or (-1 if t.get('tunnel')=='yes' or t.get('location')=='underground' else 0)
            squares.append(dict(id=('w' if a.from_way() else 'r')+str(a.orig_id()),g=g,name=t.get('name') or '',bike=h in('cycleway','path','living_street') or t.get('bicycle') in OPEN,level=level,rank=1 if platform else 0 if h else 2))
H().apply_file(sys.argv[1],locations=True)
frame=box(-R,-R,R,R);tree=STRtree([g for g,_ in stands]);out=[];lost=0
squares.sort(key=lambda q:(q['rank'],q['id']))
ground=STRtree([q['g'] for q in squares]);nth=[q['rank'] for q in squares]
for q in squares:
    g=q['g'].intersection(frame)
    if not q['level']: g=g.difference(unary_union([stands[i][0].buffer(CLEAR,join_style=2) for i in tree.query(g,predicate='intersects') if stands[i][1] or stands[i][0].intersection(g).area>INSIDE*stands[i][0].area]))
    # `place=square` is only a name of a place, often with streets and lawns: what the map draws there as an area to walk on goes first
    if q['rank']==2:
        inner=[i for i in ground.query(g,predicate='intersects') if nth[i]<2];had=unary_union([squares[i]['g'] for i in inner]).intersection(g)
        if had.area>.15*g.area:
            if q['name']:
                for i in inner:
                    if squares[i]['g'].intersection(g).area>.5*squares[i]['g'].area: squares[i]['name']=squares[i]['name'] or q['name']
            continue
    parts=[p.simplify(.2) for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>=LEAST];q['parts']=parts
    if not parts: lost+=1
for q in squares:
    for n,p in enumerate(sorted(q.get('parts',[]),key=lambda p:-p.area)):
        rings=[]
        for r in [p.exterior,*[i for i in p.interiors if Polygon(i).area>HOLE]]:
            l=[];u=v=0
            for x,z in shapely.get_coordinates(r)[:-1]:
                a,b=round(x*10),round(z*10);l+=[a-u,b-v];u,v=a,b
            rings.append(l)
        out.append([q['id']+(f'.{n}' if n else ''),q['name'],(2 if q['bike'] else 0)+(1 if q['rank']==1 else 0),q['level'],*rings])
date=osmium.io.Reader(sys.argv[1]).header().get('osmosis_replication_timestamp')[:10]
open(sys.argv[2]+'/squares.json','w').write('{"date":'+json.dumps(date)+',\n"squares":[\n'+',\n'.join(json.dumps(r,separators=(',',':'),ensure_ascii=False) for r in out)+'\n]}\n')
print('squares',len(out),'nothing left of',lost,'points',sum(len(r)//2 for q in out for r in q[4:]))
