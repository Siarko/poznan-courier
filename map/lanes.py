"""Carriageway width and lanes of every street, from its OSM tags or, where they are missing, from the streets it joins."""
import osmium,math,re,collections
CLS={'motorway':0,'trunk':0,'primary':1,'secondary':1,'motorway_link':0,'trunk_link':0,'primary_link':1,'secondary_link':1,'tertiary':2,'tertiary_link':2,'unclassified':3,'residential':3,'living_street':3}
LANE={0:3.5,1:3.25,2:3.,3:2.75}   # metres; usual Polish lane widths by class
num=lambda s:(lambda m:float(m.group()) if m else None)(re.search(r'\d+(\.\d+)?',(s or '').replace(',','.')))
TAGS=('name','lanes','lanes:forward','lanes:backward','turn:lanes:forward','turn:lanes:backward','turn:lanes','width','lane_markings')
class Street: __slots__=('h','c','t','one','ends','nodes','n','f','b','width','mark','src')
S={}
class H(osmium.SimpleHandler):
    def way(s,w):
        h=w.tags.get('highway')
        if h not in CLS or len(w.nodes)<2: return
        q=Street();q.h=h;q.c=CLS[h];q.t={k:w.tags[k] for k in TAGS if k in w.tags};q.one=w.tags.get('oneway') in('yes','1','-1') or w.tags.get('junction')=='roundabout' or h=='motorway'
        q.nodes=[n.ref for n in w.nodes];q.ends=(q.nodes[0],q.nodes[-1]);l=num(q.t.get('lanes'));tl=q.t.get('turn:lanes');q.n=int(l) if l and 1<=l<=9 else tl.count('|')+1 if tl and q.one else None;q.src='tag' if q.n else None;S[w.id]=q
H().apply_file('poznan.osm.pbf')
at=collections.defaultdict(list)
for q in S.values():
    for e in set(q.ends): at[e].append(q)
for _ in range(6):   # a street without the tag continues the one it joins
    new=[]
    for q in S.values():
        if q.n: continue
        l=[o.n for e in q.ends for o in at[e] if o is not q and o.n and o.h==q.h and o.one==q.one and o.t.get('name')==q.t.get('name')]
        if l: new.append((q,min(l)))
    for q,n in new: q.n=n;q.src='neighbour'
    if not new: break
for q in S.values():
    t=q.t
    if not q.n: q.n=1 if q.one else 2;q.src='class'
    if q.one: q.f,q.b=q.n,0
    elif q.n==1: q.f=q.b=0
    else:
        side=lambda d:num(t.get('lanes:'+d)) or (t['turn:lanes:'+d].count('|')+1 if 'turn:lanes:'+d in t else None);f,b=side('forward'),side('backward')
        if f and not b: b=q.n-f
        elif b and not f: f=q.n-b
        elif not f: f=(q.n+1)//2;b=q.n-f
        f,b=int(f),int(b)
        if f<1 or b<1 or f+b>9: f=(q.n+1)//2;b=q.n-f
        q.f,q.b=f,b;q.n=f+b
    lane=5. if q.h=='living_street' and q.n==2 else LANE[q.c]*q.n
    if q.n==1: lane={0:4.5,1:4.5,2:4.}.get(q.c,3.5)
    q.width=lane+(0 if q.c==3 or q.n==1 else 2. if q.h=='motorway' else .5)
    w=num(t.get('width'))
    if w and 2.5<=w<=30 and 2.2<=w/q.n<=5.5: q.width=w
    q.mark=t.get('lane_markings')!='no' and (q.c<3 or q.n>2)
print('street lanes',dict(collections.Counter((q.c,q.src) for q in S.values())),flush=True)
def width(id_): return S[id_].width if id_ in S else None
def tapers():
    """ends where a street gets wider than the only street it continues: {(way, end): narrower width}"""
    through=collections.Counter()
    for q in S.values():
        for n in q.nodes[1:-1]: through[n]+=1
    ids={id(q):k for k,q in S.items()};o={}
    for n,l in at.items():
        if len(l)!=2 or through[n]: continue
        a,b=sorted(l,key=lambda q:q.width)
        if a.one==b.one and .4<b.width-a.width<9 and b.ends[0]!=b.ends[1]: o[ids[id(b)],0 if b.ends[0]==n else 1]=a.width
    return o
