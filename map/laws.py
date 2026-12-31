"""Traffic rules of OpenStreetMap that the streets do not show: speed limits, who may not enter, bikes against the traffic, arrows on lanes, forbidden turns. For laws.mjs.
usage: python3 laws.py FILE.osm.pbf OUT.json"""
import osmium,json,re,sys,collections,functools
CAR='motorway trunk primary secondary tertiary unclassified residential living_street motorway_link trunk_link primary_link secondary_link tertiary_link'.split()
CLOSED={'no','private','permit','military','emergency','forestry','agricultural','official','unknown'}
CHAIN={'car':('motorcar','motor_vehicle','vehicle','access'),'bus':('bus','psv','motor_vehicle','vehicle','access'),'bike':('bicycle','vehicle','access'),'walk':('foot','access')}
IMPLIED={'urban':50,'rural':90,'living_street':20,'motorway':140}   # km/h, values such as PL:urban
ARROW={'left':1,'sharp_left':1,'slight_left':1,'reverse':1,'through':2,'merge_to_left':2,'merge_to_right':2,'right':4,'sharp_right':4,'slight_right':4}
BITS={'car':1,'bike':4,'bus':32};EXCEPT={'psv':('bus',),'bus':('bus',),'bicycle':('bike',),'motorcar':('car',)}
def speed(v):
    if not v: return None
    if m:=re.fullmatch(r'\d+',v): return int(v)
    k=v.split(':')[-1];m=re.fullmatch(r'zone:?(\d+)',k)
    return int(m.group(1)) if m else IMPLIED.get(k)
def arrow(l): return functools.reduce(lambda n,a:n|ARROW.get(a,7),l.split(';'),0)
def arrows(v): return [arrow(l) for l in v.split('|')] if v else None
def law(t,h):
    o={};car=h in CAR;allow={}
    if car or h in('service','track'):
        v=[s for k in('maxspeed:forward','maxspeed:backward') if (s:=speed(t.get(k)))];s=speed(t.get('maxspeed')) or (min(v) if v else None) or speed(t.get('maxspeed:type')) or (20 if h=='living_street' else None)
        if s: o['limit']=s
        if t.get('oneway:bicycle')=='no' or t.get('cycleway','').startswith('opposite') or t.get('cycleway:left','').startswith('opposite') or t.get('cycleway:right','').startswith('opposite'): o['contra']=True
        one=t.get('oneway')in('yes','1') or t.get('junction')=='roundabout' or h=='motorway';f=arrows(t.get('turn:lanes:forward') or (t.get('turn:lanes') if one else None));b=arrows(t.get('turn:lanes:backward'))
        if f and set(f)!={7}: o['ahead']=f
        if b and set(b)!={7}: o['against']=b
    for who,chain in CHAIN.items():
        v=next((t[k] for k in chain if k in t),None)
        if v is None: continue
        if v in CLOSED or v in('use_sidepath','dismount'): allow[who]=False
        elif who in('walk','bike') and any(k in t for k in chain[:1]) and v in('yes','designated','permissive','destination','customers'): allow[who]=True
        elif who=='car' and v in('destination','customers','delivery'): o['guests']=True
    if allow: o['allow']=allow
    return o
W={};R=[];seen=collections.Counter()
class H(osmium.SimpleHandler):
    def way(s,w):
        h=w.tags.get('highway')
        if h and (o:=law({x.k:x.v for x in w.tags},h)): W[w.id]=o
    def relation(s,r):
        t=r.tags;x=t.get('restriction')
        if t.get('type')!='restriction' or not x: return
        m=collections.defaultdict(list)
        for a in r.members: m[a.role].append((a.type,a.ref))
        if len(m['via'])!=1 or m['via'][0][0]!='n' or not m['from'] or not m['to'] or not re.match('(no|only)_',x): seen['via a way']+=1;return
        who=set(BITS)-{u for e in t.get('except','').split(';') for u in EXCEPT.get(e.strip(),())}
        for f in m['from']:
            for g in m['to']: R.append([f[1],m['via'][0][1],g[1],int(x.startswith('only')),sum(BITS[u] for u in who)])
H().apply_file(sys.argv[1]);date=osmium.io.Reader(sys.argv[1]).header().get('osmosis_replication_timestamp')[:10]
json.dump(dict(date=date,ways=W,turns=R),open(sys.argv[2],'w'),separators=(',',':'))
print('laws of',len(W),'ways,',len(R),'turns; left out:',dict(seen))
