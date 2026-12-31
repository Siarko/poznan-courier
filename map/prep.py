import osmium,math,json,os,collections,random,sys,re
import numpy as np, shapely, shapely.wkb as wkblib
from shapely.geometry import Polygon,LineString,box,Point,MultiPolygon
from shapely.strtree import STRtree
from shapely.ops import unary_union
import mapbox_earcut as earcut
import terrain,tunnels,lanes,base64,zlib
LAT0,LON0=52.4083,16.9340;KX=111320*math.cos(math.radians(LAT0))*1.0024;KZ=111267.
T=500;R=9000;NT=R*2//T;REG=4;OUT='out'
rnd=random.Random(5)
# Everything drawn by lot depends on the object it belongs to, so that a change in OpenStreetMap does not alter the rest of the city
def lot(*k): rnd.seed('/'.join(map(str,k)))
spot=lambda g:f'{round(g.centroid.x)},{round(g.centroid.y)}'
# seeds of the buildings already on the map, which keep their looks; SEEDS is the directory of the current base
SEED={}
for f in os.listdir(os.environ['SEEDS']) if os.environ.get('SEEDS') else ():
    if not re.match(r'\d+_\d+\.json',f): continue
    for t in json.load(open(f"{os.environ['SEEDS']}/{f}"))['objects']:
        if t['kind']=='building' and t['rows']: a_,b_=t['columns'].index('id'),t['columns'].index('seed');SEED.update((r[a_],r[b_]) for r in t['rows'])
P=lambda lon,lat:((lon-LON0)*KX,-(lat-LAT0)*KZ)
def conv(g): return shapely.transform(g,lambda a:np.column_stack([(a[:,0]-LON0)*KX,-(a[:,1]-LAT0)*KZ]))
wf=osmium.geom.WKBFactory()
W={'motorway':11,'trunk':10,'primary':9,'secondary':8.5,'tertiary':7.5,'unclassified':6.5,'residential':6.2,'living_street':5.5,'service':4,'motorway_link':6,'trunk_link':6,'primary_link':6,'secondary_link':6,'tertiary_link':6,'pedestrian':6,'track':3,'footway':2,'path':1.8,'cycleway':2.2,'construction':6}
CLS={'motorway':0,'trunk':0,'primary':1,'secondary':1,'motorway_link':0,'trunk_link':0,'primary_link':1,'secondary_link':1,'tertiary':2,'tertiary_link':2,'unclassified':3,'residential':3,'living_street':3,'service':4,'construction':4,'pedestrian':5,'track':6,'footway':7,'path':7,'cycleway':7}
LAND={'landuse':{'grass':0,'meadow':0,'recreation_ground':0,'village_green':0,'forest':1,'farmland':2,'orchard':6,'residential':3,'industrial':4,'commercial':4,'retail':4,'construction':7,'railway':10,'allotments':6,'cemetery':9,'garages':8,'education':3,'greenhouse_horticulture':4},'leisure':{'park':0,'garden':0,'pitch':5,'golf_course':0,'nature_reserve':None,'stadium':4,'playground':7},'natural':{'wood':1,'scrub':1,'grassland':0,'wetland':0,'sand':7,'beach':7,'shrubbery':0},'amenity':{'parking':8,'school':3,'university':3}}
rid=[];bl,rd,ld,wt,tr,parts,names=[],[],[],[],[],[],collections.defaultdict(list)
ND={'crossing':[],'street_lamp':[],'traffic_signals':[],'bus_stop':[]};PK=[]
num=lambda s:(lambda m:float(m.group()) if m else None)(re.search(r'\d+(\.\d+)?',s.replace(',','.')))
# OSM ids of what ends up in the tiles, for source.py: areas by id() of the geometry, nodes by kind and place, rows by tile and key
AID,NID,ROWS,KEPT={},{},collections.defaultdict(list),[]
def mark(k,key,row,osm):
    if osm: ROWS[k,key].append((json.dumps(row,separators=(',',':')),osm))
B0=box(-R-300,-R-300,R+300,R+300)
class H(osmium.SimpleHandler):
    def node(s,n):
        if n.tags.get('natural')=='tree':
            x,z=P(n.location.lon,n.location.lat)
            if abs(x)<R and abs(z)<R: tr.append((x,z));NID['tree',x,z]=f'osm:n{n.id}'
        hw=n.tags.get('highway')
        if hw in ND:
            x,z=P(n.location.lon,n.location.lat)
            if abs(x)<R and abs(z)<R: ND[hw].append((x,z));NID[hw,x,z]=f'osm:n{n.id}'
    def way(s,w):
        t=w.tags;h=t.get('highway');rl=t.get('railway')
        if (h in W and t.get('area')!='yes') or rl in('rail','tram','light_rail'):
            if w.id in terrain.ways and terrain.ways[w.id].tu: return
            if t.get('tunnel') in('yes','building_passage') and not(rl and not h and terrain.ways.get(w.id) and not terrain.ways[w.id].tu): return
            try: g=conv(wkblib.loads(wf.create_linestring(w),hex=True))
            except Exception: return
            if not g.intersects(B0): return
            if h: 
                c=CLS[h];wd=W[h];one=t.get('oneway')=='yes'
                wd=lanes.width(w.id) or wd
                if t.get('footway')in('sidewalk','crossing'): c=7
            else: c=8 if rl=='rail' else 9;wd=3 if rl=='rail' else 2.4;one=False
            rd.append((c,wd,t.get('name','') if h and c<6 else '',1 if t.get('bridge') and t['bridge']!='no' else 0,1 if h and one else 0,g));rid.append(w.id)
    def area(s,a):
        t=a.tags
        isb='building' in t and t['building'] not in('no','construction','proposed') and not(t['building']=='stadium' and t.get('abandoned')=='yes');isp='building:part' in t and t['building:part']!='no'
        w=t.get('natural')=='water' or t.get('waterway')=='riverbank'
        l=None
        for k,m in LAND.items():
            if k in t and m.get(t[k]) is not None: l=m[t[k]]
        if t.get('highway') in('pedestrian','footway') or t.get('place')=='square': l=8
        if not(isb or isp or w or l is not None): return
        try: g=conv(wkblib.loads(wf.create_multipolygon(a),hex=True))
        except Exception: return
        if not g.intersects(B0): return
        if t.get('amenity')=='parking' and t.get('parking') not in('underground','multi-storey'): PK.extend(g.geoms)
        if 'name' in t: names[t['name']].append((round(g.centroid.x),round(g.centroid.y),round(g.area)))
        tg={k:t[k] for k in('building','building:part','building:levels','height','min_height','building:min_level','roof:shape','roof:height','amenity','roof:levels','location','layer') if k in t}
        osm=f"osm:{'w' if a.from_way() else 'r'}{a.orig_id()}"
        for part,q in enumerate(g.geoms):
            AID[id(q)]=osm+(f'/{part}' if part else '');KEPT.append(q)
            if isp: parts.append((q,tg))
            elif isb:
                if tg.get('location')=='underground': continue
                bl.append((q,tg))
            if w and q.area>500: wt.append(q)
            elif l is not None and q.area>60 and not isb: ld.append((l,q))
H().apply_file('poznan.osm.pbf',locations=True,idx='flex_mem')
print('raw',len(bl),len(parts),len(rd),len(ld),len(wt),len(tr),flush=True)
# building parts replace the outline if they cover most of it
pt=STRtree([p[0] for p in parts]);nb=[]
for q,t in bl:
    ix=pt.query(q,predicate='intersects');cv=sum(parts[i][0].intersection(q).area for i in ix) if len(ix) else 0
    if cv<q.area*.6: nb.append((q,t))
bl=nb+parts
res=STRtree([q for l,q in ld if l==3]);
tiles={(i,j):dict(b=[],r=[],l=[],w=[],t=[],k=[],n=[],h=0,f=[],p=[],e=[],x=[],o=[],s=[],u=[],c=[]) for i in range(NT) for j in range(NT)}
WU=[w.simplify(1.2) for w in wt];WU=[w if w.is_valid else w.buffer(0) for w in WU];WID=[AID[id(q)] for q,w in zip(wt,WU) for p in getattr(w,'geoms',[w])];WU=[p for w in WU for p in getattr(w,'geoms',[w])]
LEV=terrain.water(WU);MESH,HT,BEHIND,USE,DECK=terrain.run(WU,LEV,None)   # HT: the ground above the tunnels, MESH: the terrain with their trenches
yat=lambda x,z: terrain.samp(HT,np.atleast_1d(x),np.atleast_1d(z))
def tile(x,z):
    i,j=int((x+R)//T),int((z+R)//T);return (i,j) if (i,j) in tiles else None
def ring(c,ox,oz):
    a=[(round((x-ox)*10),round((z-oz)*10)) for x,z in list(c)[:-1]];o=[]
    for p in a:
        if not o or p!=o[-1]: o.append(p)
    if len(o)>1 and o[0]==o[-1]: o.pop()
    return o
CEN=Point(0,0);st=collections.Counter()
SMALL={'garage','garages','shed','outbuilding','farm_auxiliary','allotment_house','roof','greenhouse','carport','hut','service','kiosk','toilets','container'}
for q,t in bl:
    osm=AID[id(q)];q=q.simplify(.3)
    if q.is_empty or q.geom_type!='Polygon' or q.area<9: continue
    c=q.representative_point();k=tile(c.x,c.y)
    if not k: continue
    ty=t.get('building') or t.get('building:part');A=q.area;lv=num(t['building:levels']) if 'building:levels' in t else None;hh=num(t['height']) if 'height' in t else None
    dc=math.hypot(c.x,c.y);lot('building',osm);seed=(SEED[osm]+.5)/997 if osm in SEED else rnd.random()
    office=ty in('office','commercial','hotel');ind=ty in('industrial','warehouse','hangar','manufacture');small=ty in SMALL
    if lv is not None and lv>40: lv=None
    old=dc<4200 and ty in('yes','residential','apartments','terrace','house','school','university','public','civic','tenement') and lv and 3<=lv<=6 and not small
    if hh is None:
        if lv: hh=lv*(3.7 if office else 4.6 if ind or ty in('retail','supermarket') else 3.65 if old else 2.85 if lv>=5 else 3.0)+(1.6 if old else 1.2 if lv>2 else .6)
        elif ty in('church','cathedral','chapel'): hh=17 if A>250 else 8
        elif small or A<42: hh=3+(seed<.2)*.8
        elif ind: hh=8+seed*3
        elif ty in('retail','supermarket'): hh=6.5
        elif ty=='apartments' or(ty=='residential' and A>230): hh=16.5
        elif A<330: hh=6.2+seed*1.6 if dc>1800 else 15.5
        else: hh=8+seed*2 if dc>1800 else 18
    mn=num(t['min_height']) if 'min_height' in t else (num(t['building:min_level'])*3.1 if 'building:min_level' in t else 0) or 0
    lev=lv or hh/(3.75 if dc<=1800 and hh>11 else 3.2)
    # material: 0 plaster, 1 panel, 2 brick, 3 glass, 4 sheet metal, 5 smooth
    if ty in('church','cathedral','chapel'): m=2
    elif small or A<42 and not lv: m=5
    elif ind or ty in('retail','supermarket') and A>900: m=4
    elif office and lev>=4: m=3
    elif lev>=5 and(dc>1500 or lev>=9) : m=1
    elif lev>=3 and seed<.2: m=2
    elif lev>12: m=3
    else: m=0
    rs=t.get('roof:shape');rt=0;rh=0;ob=None
    if not q.interiors and rs!='flat' and hh<24 and 36<A<900 and not ind and ty not in('garage','garages','roof','greenhouse','service','retail','supermarket','carport','kiosk') and (m in(0,2) or m==5 and A>45):
        mr=q.minimum_rotated_rectangle
        if mr.area and A/mr.area>.84:
            p=list(mr.exterior.coords);e1=(p[1][0]-p[0][0],p[1][1]-p[0][1]);e2=(p[2][0]-p[1][0],p[2][1]-p[1][1]);L1,L2=math.hypot(*e1),math.hypot(*e2)
            if L1<L2: e1,L1,L2=e2,L2,L1
            if L2<17 or m==2:
                rt=2 if rs in('hipped','pyramidal') or(not rs and lev<3.4 and seed<.3) else 1;rh=min(L2*(.42 if lev<4 or m==2 and ty!='yes' else .3),7 if ty not in('church','cathedral') else 12)
                cx,cz=mr.centroid.x,mr.centroid.y;ob=[cx,cz,L1/2,L2/2,math.atan2(e1[1],e1[0])]
                if hh-rh*.55>2.6: hh-=rh*.55
    rc=0 if rt==0 and lev>=4.5 or m in(3,4,1) else (1 if seed<.62 else 2 if seed<.84 else 3) if rt else (1 if dc<1600 and lev>2 and m in(0,2) else 0)
    ox,oz=k[0]*T-R,k[1]*T-R;rs_=[ring(q.exterior.coords,ox,oz)]+[ring(i.coords,ox,oz) for i in q.interiors if Polygon(i).area>6]
    rs_=[x for x in rs_ if len(x)>=3]
    if not rs_: continue
    def orient(r,ccw):
        s=sum(r[i][0]*r[(i+1)%len(r)][1]-r[(i+1)%len(r)][0]*r[i][1] for i in range(len(r)));return r if (s>0)==ccw else r[::-1]
    rs_=[orient(x,i==0) for i,x in enumerate(rs_)]
    tri=0
    if not rt:
        v=np.array([p for x in rs_ for p in x],dtype=np.float64);tri=earcut.triangulate_float64(v,np.cumsum([len(x) for x in rs_]).astype(np.uint32)).tolist()
    else: ob=[round((ob[0]-ox)*10),round((ob[1]-oz)*10),round(ob[2]*10),round(ob[3]*10),round(ob[4]*1000)]
    ex=np.array(q.exterior.coords);ey=yat(ex[:,0],ex[:,1])
    tiles[k]['b'].append([round(hh*10),m,int(seed*997),rt,round(rh*10),round(mn*10),rc+4*max(1,min(60,round(lev-(mn/3.1)))),ob or tri,[round(float(np.percentile(ey,60))*10),round(float(ey.min())*10)],*[[c for p in x for c in p] for x in rs_]]);mark(k,'b',tiles[k]['b'][-1],osm);st[m]+=1
print('buildings',sum(st.values()),st,flush=True)
wtree=STRtree(WU);wall=unary_union([w for w in WU]);shapely.prepare(wall)
def spread(g,pad):
    x0,z0,x1,z1=g.bounds
    for i in range(max(0,int((x0-pad+R)//T)),min(NT-1,int((x1+pad+R)//T))+1):
        for j in range(max(0,int((z0-pad+R)//T)),min(NT-1,int((z1+pad+R)//T))+1): yield i,j,box(i*T-R-pad,j*T-R-pad,(i+1)*T-R+pad,(j+1)*T-R+pad)
flat=lambda cs,i,j:[c for x,z in cs for c in(round((x-i*T+R)*10),round((z-j*T+R)*10))]
polys=lambda g:[p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>25]
ld.sort(key=lambda a:-a[1].area)
for l,q in ld:
    q=q.simplify(1.5 if l!=8 else .5)
    if not q.is_valid: q=q.buffer(0)
    for i,j,b in spread(q,6):
        for p in polys(q.intersection(b)): tiles[i,j]['l'].append([l,flat(p.exterior.coords[:-1],i,j),*[flat(h.coords[:-1],i,j) for h in p.interiors if Polygon(h).area>80]])
for q,lv in zip(WU,LEV):
    for i,j,b in spread(q,6):
        for p in polys(q.intersection(b)): tiles[i,j]['w'].append([round(lv*100),flat(p.exterior.coords[:-1],i,j),*[flat(h.coords[:-1],i,j) for h in p.interiors if Polygon(h).area>80]])
lines=lambda g:[p for p in getattr(g,'geoms',[g]) if p.geom_type=='LineString' and p.length>1]
near=wall.buffer(13)
from shapely.ops import substring
# r[3]: 1 one-way, 2 bridge, lanes along the way << 2, lanes against it << 5, 256 lane lines, 512 open ramp of a tunnel
def shown():
    tap=lanes.tapers()
    for (c,wd,n,br,one,g),i in zip(rd,rid):
        q=lanes.S.get(i) if c<4 else None;w=terrain.ways.get(i);fl=one+2*br+(512 if w and w.ramp else 0)
        if not q: yield i,c,wd,n,fl,g;continue
        ln=fl+(min(7,q.f)<<2)+(min(7,q.b)<<5);cut=[0,g.length]
        if not br:
            for e in(0,1):
                nw=tap.get((i,e))
                if nw is None: continue
                l=min((wd-nw)*5,g.length/2,30);m=max(1,round(l/3))
                for k in range(m): a,b=l*k/m,l*(k+1)/m;yield i,c,nw+(wd-nw)*(k+.5)/m,n,ln,substring(g,*((a,b) if e==0 else(g.length-b,g.length-a)))
                cut[e]=l if e==0 else g.length-l
        if cut[1]-cut[0]>.1: yield i,c,wd,n,ln+(256 if q.mark else 0),substring(g,*cut)
# a way running on a deck high above the ground is marked as a bridge there, so that it is not painted on the slope below
raised={}
for w,k,hm in DECK:
    if not w.br and min(w.z[k],w.z[k+1])-hm>1: raised.setdefault(w.id,[]).append(LineString([w.xy[k],w.xy[k+1]]).buffer(.2,cap_style=2))
raised={k:unary_union(v) for k,v in raised.items()}
def painted():
    for i,c,wd,n,fl,g in shown():
        u=raised.get(i)
        if u is None or not u.intersects(g): yield c,wd,n,fl,g;continue
        for p in lines(g.difference(u)):
            if p.length>.5: yield c,wd,n,fl,p
        for p in lines(g.intersection(u)): yield c,wd,n,fl|2,p
for c,wd,n,fl,g in painted():
    if c==7 and g.length<14: continue
    g=g.simplify(.5 if c<5 else 1)
    for i,j,b in spread(g,12):
        t=tiles[i,j]
        for p in lines(g.intersection(b)):
            if n and n not in t['n']: t['n'].append(n)
            t['r'].append([c,round(wd*10),t['n'].index(n) if n else -1,fl,*flat(p.coords,i,j)])
import bridges,pickle
def put_section(w,s,a,b,na,nb,half,walls,off,ta,tb):
    k=tile((a[0]+b[0])/2,(a[1]+b[1])/2);q=lanes.S.get(w.id) if w.c<4 else None
    if k: ox,oz=k[0]*T-R,k[1]*T-R;tiles[k].setdefault('g',[]).append([w.c,walls+((min(7,q.f)<<2)+(min(7,q.b)<<5)+(256 if q.mark else 0) if q else 0),*[round(v) for v in(s*10,half*10,(a[0]-ox)*10,(a[1]-oz)*10,a[2]*100,(b[0]-ox)*10,(b[1]-oz)*10,b[2]*100,na[0]*1000,na[1]*1000,nb[0]*1000,nb[1]*1000,*[o*10 for o in off],*[y*100 for y in ta],*[y*100 for y in tb])]])
def put_wall(x,z,ux,uz,half,y0,y1):
    k=tile(x,z)
    if k: tiles[k].setdefault('gw',[]).append([round(v) for v in((x-k[0]*T+R)*10,(z-k[1]*T+R)*10,ux*1000,uz*1000,half*10,y0*100,y1*100)])
tunnels.build(USE,*[lambda x,z,A=A: terrain.samp(A,x,z) for A in(MESH,HT,BEHIND)],put_section,put_wall)
SL=[];ONM={}
for oi,ws in bridges.members(USE).items():
    o=bridges.O[oi];r=bridges.slab(o,ws)
    if r: SL.append((o,*r));ONM[oi]=len(SL)-1
for oi,ws in bridges.members(USE).items():
    if oi not in ONM and bridges.O[oi]['g'].area>300: print('  no slab',bridges.O[oi]['n'],round(bridges.O[oi]['g'].centroid.x),round(bridges.O[oi]['g'].centroid.y),round(bridges.O[oi]['g'].area),bridges.O[oi].get('coverage'))
print('bridge slabs',len(SL),'of',len(bridges.O),'length',round(sum(math.dist(S[i][:2],S[i+1][:2]) for o,S,w in SL for i in range(len(S)-1))),flush=True)
ZZ=0;STY={'beam':0,'humpback':1,'truss':2,'arch':3,'cable-stayed':4}
UND=[(g.buffer(wd/2+(.9 if c<8 else 1.2)),c) for c,wd,n,br,one,g in rd if not br and (c<5 or c>7)];UT=STRtree([u[0] for u in UND]);MD={}
def onslab(w,x,z,y):
    for i in bridges.TR.query(Point(x,z),predicate='within'):
        if int(i) not in ONM: continue
        o,S,ref=SL[ONM[int(i)]];b=None
        for q,r in zip(S,S[1:]):
            dx,dz=r[0]-q[0],r[1]-q[1];t=min(1,max(0,((x-q[0])*dx+(z-q[1])*dz)/(dx*dx+dz*dz)));d=math.hypot(q[0]+dx*t-x,q[1]+dz*t-z)
            if b is None or d<b[0]: b=(d,q[2]+(r[2]-q[2])*t)
        if abs(b[1]-y)<1.1: return b[1]
    return None
nin=0
for w,i,hm in DECK:
    a,b2=w.xy[i],w.xy[i+1];mx,mz=(a[0]+b2[0])/2,(a[1]+b2[1])/2;k=tile(mx,mz)
    if k:
        inn=0;za,zb=w.z[i],w.z[i+1];y=onslab(w,mx,mz,(za+zb)/2)
        if y is not None: inn=1;nin+=1
        ox,oz=k[0]*T-R,k[1]*T-R;tiles[k]['k'].append([w.c,round(w.w*5+(6 if w.c<4 and not inn else 3 if not inn else 0)),round((a[0]-ox)*10),round((a[1]-oz)*10),round(za*100),round((b2[0]-ox)*10),round((b2[1]-oz)*10),round(zb*100),round(hm*100),*([1] if inn else [])])
print('spans on slabs',nin,'of',len(DECK))
# tracks on the ground keep their own profile, because the 5 m terrain grid only follows it roughly
decked={(w.id,i) for w,i,hm in DECK}
for w in USE:
    if w.c<8 or w.tu: continue
    for i in range(len(w.v)-1):
        if (w.id,i) in decked: continue
        a,b2=w.xy[i],w.xy[i+1];k=tile((a[0]+b2[0])/2,(a[1]+b2[1])/2)
        if k: ox,oz=k[0]*T-R,k[1]*T-R;tiles[k].setdefault('rt',[]).append([w.c,*[round(v) for v in((a[0]-ox)*10,(a[1]-oz)*10,w.z[i]*100,(b2[0]-ox)*10,(b2[1]-oz)*10,w.z[i+1]*100)]])
npi=0
for o,S,w in SL:
    st=STY.get(o['st'],0);rail=w.c>=8;L=[0]
    if o['sp']: st+=8
    for q,r in zip(S,S[1:]): L.append(L[-1]+math.dist(q[:2],r[:2]))
    hu=[float(yat(q[0],q[1])[0]) for q in S];foot=4<w.c<8
    if o['sp']: MD.setdefault(o['sp'],[]).append(dict(S=S,L=L,g=list(o['g'].exterior.coords),h=hu,c=w.c,n=o['n']))
    def pyl(ox,oz):
        if st!=4: return ()
        i=max(x for x in range(len(L)-1) if L[x]<=L[-1]/2);q,r=S[i],S[i+1];t=(L[-1]/2-L[i])/((L[i+1]-L[i]) or 1);return ((q[0]+(r[0]-q[0])*t-ox)*10,(q[1]+(r[1]-q[1])*t-oz)*10,(q[2]+(r[2]-q[2])*t)*100)
    for i,(q,r) in enumerate(zip(S,S[1:])):
        k=tile((q[0]+r[0])/2,(q[1]+r[1])/2)
        if not k: continue
        ox,oz=k[0]*T-R,k[1]*T-R;tiles[k].setdefault('m',[]).append([st,(1 if i==0 else 0)+(2 if i==len(S)-2 else 0)+(4 if rail else 0)+(8 if foot else 0),*[round(v) for v in((q[0]-ox)*10,(q[1]-oz)*10,q[2]*100,(r[0]-ox)*10,(r[1]-oz)*10,r[2]*100,q[3]*10,q[4]*10,r[3]*10,r[4]*10,q[5]*1000,q[6]*1000,r[5]*1000,r[6]*1000,L[i]*10,L[-1]*10,*pyl(ox,oz))]])
    if o['sp'] and o['sp'] not in('dworcowy','teatralny'): continue
    sp=26 if not foot else 18;n=max(1,round(L[-1]/sp))
    for j in range(1,n):
        for off in(0,3,-3,6,-6,9,-9):
            d=L[-1]*j/n+off
            if not 4<d<L[-1]-4: continue
            i=max(x for x in range(len(L)-1) if L[x]<=d);q,r=S[i],S[i+1];t=(d-L[i])/((L[i+1]-L[i]) or 1);F=lambda m:q[m]+(r[m]-q[m])*t;x,z,y,l_,r_,nx,nz=[F(m) for m in range(7)];y-=1.1 if not foot else .5
            W_=r_-l_;m=1 if W_<7 else max(2,round(W_/6));cs=[];ok=0
            for c in range(m):
                e=(l_+r_)/2 if m==1 else l_+W_*(.16+.68*c/(m-1));px,pz=x+nx*e,z+nz*e;g0=float(yat(px,pz)[0]);bad=y-g0<1.6 or any(True for u in UT.query(Point(px,pz),predicate='within'))
                if not bad: cs.append((px,pz,g0))
            if len(cs)>=max(1,m*.6): ok=1;break
        if not ok: continue
        k=tile(x,z)
        if not k: continue
        ox,oz=k[0]*T-R,k[1]*T-R;npi+=1;tiles[k].setdefault('q',[]).append([1 if foot else 2 if rail else 0,round((x+nx*(l_+r_)/2-ox)*10),round((z+nz*(l_+r_)/2-oz)*10),round(y*100),round(nx*1000),round(nz*1000),round(W_*5),*[round(v) for c in cs for v in((c[0]-ox)*10,(c[1]-oz)*10,c[2]*100)]])
print('pier rows',npi);json.dump(MD,open('md.json','w'));pickle.dump([(o['n'],o['st'],S) for o,S,w in SL],open('sl.pkl','wb'))
# 101x101 grid every 5 m, in cm: second differences, deflate, base64
for (i,j),t in tiles.items():
    a,up=(np.round(A[j*100:j*100+101,i*100:i*100+101]*100).astype(np.int32) for A in(MESH,HT))
    if (a!=up).any(): t['v']=[int(v) for k in np.flatnonzero(a!=up) for v in(k,up.flat[k])]
    d=np.diff(a,axis=1,prepend=0);d=np.diff(d,axis=0,prepend=0);t['h']=base64.b64encode(zlib.compress(d.astype('<i2').tobytes(),9)).decode()
FT={'fence':0,'wall':1,'retaining_wall':2,'hedge':3,'guard_rail':4,'city_wall':5,'jersey_barrier':6};DR=STRtree([g.buffer(w/2+.2) for c,w,n,br,o,g in rd if c<5 or c>7])
for (k_,hh,a,x),osm in zip(terrain.bar,terrain.bar_ids):
    if k_=='line':
        for p,q in zip(a,a[1:]):
            k=tile((p[0]+q[0])/2,(p[1]+q[1])/2)
            if k and math.dist(p,q)>60: ox,oz=k[0]*T-R,k[1]*T-R;yy=yat([p[0],q[0]],[p[1],q[1]]);tiles[k]['e'].append([round((p[0]-ox)*10),round((p[1]-oz)*10),round(float(yy[0])*10),round((q[0]-ox)*10),round((q[1]-oz)*10),round(float(yy[1])*10)]);mark(k,'e',tiles[k]['e'][-1],osm)
        continue
    g=LineString(a).simplify(.35)
    if g.length<1.5: continue
    if k_ not in('guard_rail','jersey_barrier') and len(DR.query(g,predicate='intersects')):
        g=g.difference(unary_union([DR.geometries[z] for z in DR.query(g,predicate='intersects')]))
    if k_ in('guard_rail','jersey_barrier','fence','wall'):
        for m in bridges.TR.query(g,predicate='intersects'):
            if int(m) in ONM and g.intersection(bridges.O[int(m)]['g']).length>(3 if k_ in('guard_rail','jersey_barrier') else .75*g.length): g=g.difference(bridges.O[int(m)]['g'].buffer(.4))
    if g.is_empty: continue
    for i,j,b in spread(g,0):
        for p in lines(g.intersection(b)): tiles[i,j]['f'].append([FT[k_],round(hh*10),*flat(p.coords,i,j)]);mark((i,j),'f',tiles[i,j]['f'][-1],osm)
RAILS=[g for c,w,n,br,o,g in rd if c>7];RLT=STRtree(RAILS);PLT=[LineString(a) for k,h_,a,x in terrain.bar if k=='line'];PLS=STRtree(PLT);RD5=[g for c,w,n,br,o,g in rd if c<8];R5=STRtree(RD5)
def yawto(x,z,tr,ge,mx,along=False):
    p=Point(x,z);i=tr.query_nearest(p,max_distance=mx)
    if not len(i): return 0
    g=ge[int(min(i))];d=g.project(p)
    if along: a,b=g.interpolate(max(0,d-4)),g.interpolate(min(g.length,d+4));return math.atan2(b.x-a.x,b.y-a.y)
    q=g.interpolate(d);return math.atan2(q.x-x,q.y-z)
for kk,l in terrain.nodes.items():
    kd='bkptecmf'.index(kk)
    for id_,x,z,hg in l:
        k=tile(x,z)
        if not k: continue
        yw=yawto(x,z,RLT,RAILS,12) if kk=='t' else yawto(x,z,PLS,PLT,3,True) if kk=='e' else yawto(x,z,R5,RD5,14) if kk=='b' else 0
        tiles[k]['p'].append([kd,round((x-k[0]*T+R)*10),round((z-k[1]*T+R)*10),round(yw*100),round(hg*10)]);mark(k,'p',tiles[k]['p'][-1],f'osm:n{id_}')
rb=STRtree([g.buffer(w/2+1.5) for c,w,n,br,o,g in rd if c<7]);bb=STRtree([q for q,_ in bl])
def free(x,z):
    p=Point(x,z);return not len(rb.query(p,predicate='intersects')) and not len(bb.query(p,predicate='intersects')) and not wall.contains(p)
for x,z in tr:
    k=tile(x,z)
    if k and free(x,z): tiles[k]['t'].append((x,z));mark(k,'t',[round(x-k[0]*T+R),round(z-k[1]*T+R)],NID['tree',x,z])
for l,q in ld:
    if l not in(0,1,6,9): continue
    sp={0:900,1:170,6:500,9:320}[l]
    if q.area<sp: continue
    for i,j,b in spread(q,0):
        g=q.intersection(b)
        if g.is_empty: continue
        lot('trees',AID[id(q)],i,j);n=min(330,int(g.area/sp));x0,z0,x1,z1=g.bounds;shapely.prepare(g);t=tiles[i,j]['t'];m=0
        while n>0 and m<900 and len(t)<430:
            m+=1;x,z=rnd.uniform(x0,x1),rnd.uniform(z0,z1)
            if g.contains(Point(x,z)):
                n-=1
                if free(x,z): t.append((x,z))

RL=[(g,w,c,br) for c,w,n,br,o,g in rd if c<=4];RI=[i for q,i in zip(rd,rid) if q[0]<=4];RT=STRtree([a[0] for a in RL])
def nearest(x,z,mx):
    p=Point(x,z);i=RT.query_nearest(p,max_distance=mx)
    if not len(i): return None
    i=int(min(i));g,w,c,br=RL[i];d=g.project(p);a,b=g.interpolate(max(0,d-1)),g.interpolate(min(g.length,d+1));q=g.interpolate(d);an=math.atan2(b.x-a.x,b.y-a.y);return i,q.x,q.y,an,w,c
def loc(x,z):
    k=tile(x,z);return k and (k,round((x-k[0]*T+R)*10),round((z-k[1]*T+R)*10))
seen=set()
for x,z in ND['crossing']:
    n=nearest(x,z,2.5)
    if not n: continue
    key=(round(n[1]/4),round(n[2]/4))
    if key in seen: continue
    seen.add(key);l=loc(n[1],n[2]);tiles[l[0]]['x'].append([l[1],l[2],round(n[3]*100),round(n[4]*10)]);mark(l[0],'x',tiles[l[0]]['x'][-1],NID['crossing',x,z])
for x,z in ND['traffic_signals']:
    n=nearest(x,z,4)
    if not n: continue
    for s_ in(1,-1):
        off=n[4]/2+1;a=n[3];l=loc(n[1]+s_*math.cos(a)*off,n[2]-s_*math.sin(a)*off)
        if l: tiles[l[0]]['s'].append([l[1],l[2],round((a+(0 if s_<0 else math.pi))*100)]);mark(l[0],'s',tiles[l[0]]['s'][-1],NID['traffic_signals',x,z]+('/1' if s_<0 else ''))
for x,z in ND['bus_stop']:
    n=nearest(x,z,14);l=loc(x,z)
    if n and l:
        a=n[3];side=1 if (x-n[1])*math.cos(a)-(z-n[2])*math.sin(a)>0 else -1;off=n[4]/2+2.6;l=loc(n[1]+side*math.cos(a)*off,n[2]-side*math.sin(a)*off)
        if l: tiles[l[0]]['u'].append([l[1],l[2],round((a+(math.pi if side>0 else 0))*100)]);mark(l[0],'u',tiles[l[0]]['u'][-1],NID['bus_stop',x,z])
lampG=collections.defaultdict(list)
def lampnear(x,z,d):
    a,b=int(x//30),int(z//30);return any(math.hypot(x-p,z-q)<d for i in(-1,0,1) for j in(-1,0,1) for p,q in lampG[a+i,b+j])
def lamp(x,z,yaw,osm=None):
    l=loc(x,z)
    if l: tiles[l[0]]['o'].append([l[1],l[2],round(yaw*100)]);lampG[int(x//30),int(z//30)].append((x,z));mark(l[0],'o',tiles[l[0]]['o'][-1],osm)
for x,z in ND['street_lamp']:
    n=nearest(x,z,16)
    if lampnear(x,z,7): continue
    lamp(x,z,math.atan2(n[1]-x,n[2]-z) if n else 0,NID['street_lamp',x,z])
real=sum(len(t['o']) for t in tiles.values())
BB=STRtree([q for q,_ in bl]);RB=[a[0].buffer(a[1]/2+.25) for a in RL];RBT=STRtree(RB);ZX=STRtree([Point(x,z) for x,z in ND['crossing']]);GR=STRtree([q.buffer(-.5) for l,q in ld if l in(3,4)])
dens=lambda x,z: len(BB.query(Point(x,z).buffer(45)))
for i,(g,w,c,br) in enumerate(RL):
    if c>3 or br or g.length<18: continue
    d=9;sd=1
    while d<g.length-6:
        a,b=g.interpolate(d),g.interpolate(min(g.length,d+1));an=math.atan2(b.x-a.x,b.y-a.y);sd=-sd;off=w/2+1.1;x,z=a.x+sd*math.cos(an)*off,a.y-sd*math.sin(an)*off;d+=34
        if abs(x)>R or abs(z)>R or lampnear(x,z,24): continue
        p=Point(x,z)
        if len(RBT.query(p,predicate='intersects')) or len(BB.query(p,predicate='intersects')) or dens(x,z)<3: continue
        lamp(x,z,math.atan2(a.x-x,a.y-z))
def carfits(x,z,an,own=-1):
    dx,dz=math.sin(an)*2.3,math.cos(an)*2.3;b=LineString([(x-dx,z-dz),(x+dx,z+dz)]).buffer(1.0,cap_style=2)
    if len(BB.query(b,predicate='intersects')): return False
    if any(j!=own for j in RBT.query(b,predicate='intersects')): return False
    return not len(ZX.query(Point(x,z).buffer(8),predicate='intersects'))
def car(x,z,an):
    l=loc(x,z)
    if l and len(tiles[l[0]]['c'])<240: tiles[l[0]]['c'].append([l[1],l[2],round(an*100)])
for i,(g,w,c,br) in enumerate(RL):
    if c not in(2,3) or br or g.length<30: continue
    m=g.interpolate(g.length/2)
    if abs(m.x)>R or abs(m.y)>R: continue
    dn=dens(m.x,m.y)
    if dn<4: continue
    lot('cars',RI[i]);pr=.5 if dn>14 else .28
    if c==2: pr*=.45
    for sd in(1,-1):
        d=11
        while d<g.length-11:
            a,b=g.interpolate(d),g.interpolate(min(g.length,d+1));an=math.atan2(b.x-a.x,b.y-a.y);off=w/2+.95;x,z=a.x-sd*math.cos(an)*off,a.y+sd*math.sin(an)*off;d+=6.1
            if rnd.random()<pr and carfits(x,z,an,i): car(x,z,an+(math.pi if sd<0 else 0))
for q in PK:
    if q.area<90 or q.area>40000: continue
    m=list(q.minimum_rotated_rectangle.exterior.coords);e1=(m[1][0]-m[0][0],m[1][1]-m[0][1]);e2=(m[2][0]-m[1][0],m[2][1]-m[1][1])
    if math.hypot(*e1)<math.hypot(*e2): e1,e2,m=e2,(-e1[0],-e1[1]),[m[1],m[2],m[3],m[0]]
    L,Wd=math.hypot(*e1),math.hypot(*e2);u=(e1[0]/L,e1[1]/L);v=(e2[0]/Wd,e2[1]/Wd);shapely.prepare(q);an=math.atan2(v[0],v[1]);k=2.7;row=0;lot('parking',spot(q));pr=rnd.uniform(.35,.8)
    if Wd<4.6: continue
    while k<Wd-2:
        s_=1.6
        while s_<L-1.2:
            x,z=m[0][0]+u[0]*s_+v[0]*k,m[0][1]+u[1]*s_+v[1]*k;s_+=2.65
            if rnd.random()<pr and q.contains(Point(x,z).buffer(1.6)) and carfits(x,z,an): car(x,z,an+(math.pi if row%2 else 0))
        k+=5.2 if row%2 else 11.2;row+=1
exec(open('details.py').read())
for (i,j),t in tiles.items(): t['c']=[c for c in t['c'] if not is_near(c[0]/10+i*T-R,c[1]/10+j*T-R,1.9)]
rd8=[br for c,w,n,br,o,g in rd if c<8];rl8=[br for c,w,n,br,o,g in rd if c>7]
# objects on bridges get the slab height; mapped lamps are dropped where the bridge model has its own
for (i,j),t in tiles.items():
    dk={};ox,oz=i*T-R,j*T-R
    for key in('o','s','u','c','p','z'):
        out_=[]
        for e in t[key]:
            a=1 if key in('p','z') else 0;x,z=e[a]/10+ox,e[a+1]/10+oz;p=Point(x,z);keep_=True
            for m in bridges.TR.query(p,predicate='within'):
                if int(m) not in ONM: continue
                o,S,ref=SL[ONM[int(m)]];b_=None
                for q,r in zip(S,S[1:]):
                    dx,dz=r[0]-q[0],r[1]-q[1];tt=min(1,max(0,((x-q[0])*dx+(z-q[1])*dz)/(dx*dx+dz*dz)));d=math.hypot(q[0]+dx*tt-x,q[1]+dz*tt-z)
                    if b_ is None or d<b_[0]: b_=(d,q[2]+(r[2]-q[2])*tt)
                n_=DT_.query_nearest(p,max_distance=12);na=len(n_) and any(rd8[int(k_)] for k_ in n_)
                if key in('z','b') or (key=='p' and e[0]!=3) and not na: keep_=float(yat(x,z)[0])<b_[1]-2.4 and key=='z' and False or key!='z';continue
                if key!='c' and not na and key!='p': continue
                if key=='p' and e[0]==3:
                    n_=RLT.query_nearest(p,max_distance=8)
                    if not len(n_) or not any(rl8[int(k_)] for k_ in n_): continue
                if key=='o' and o['sp'] and o['sp'] not in('berd',): keep_=False;break
                dk[e[a],e[a+1]]=round(b_[1]*100)
            if keep_: out_.append(e)
        t[key]=out_
    if dk: t['d']=[v for (a,b),y in dk.items() for v in(a,b,y)]
print('on bridges',sum(len(t.get('d',[]))//3 for t in tiles.values()))
exec(open('traffic.py').read())
cn=lambda k:sum(len(t[k]) for t in tiles.values())
print('crossings',cn('x'),'lamps from the map',real,'added',cn('o')-real,'traffic lights',cn('s'),'stops',cn('u'),'cars',cn('c'),flush=True)
os.makedirs(OUT,exist_ok=True);tot=0;big=0
for f in os.listdir(OUT):
    if f[0]=='r' and f[1].isdigit(): os.remove(os.path.join(OUT,f))
for a in range(0,NT,REG):
    for b in range(0,NT,REG):
        rows=[]
        for i in range(a,min(a+REG,NT)):
            for j in range(b,min(b+REG,NT)):
                t=tiles[i,j];t['t']=[c for x,z in t['t'] for c in(round(x-i*T+R),round(z-j*T+R))];rows.append(json.dumps(dict(i=i,j=j,**t),separators=(',',':'),ensure_ascii=False))
        s='[\n'+',\n'.join(rows)+'\n]\n';open(f'{OUT}/r{a//REG}_{b//REG}.json','w').write(s);tot+=len(s.encode());big=max(big,len(s.encode()))
np.save('h.npy',HT)
exec(open('source.py').read())
print('files',len(os.listdir(OUT)),'MB',tot/1e6,'largest',big/1e6,'spans',sum(len(t['k']) for t in tiles.values()),'trees',sum(len(t['t'])//2 for t in tiles.values()),'max buildings per tile',max(len(t['b']) for t in tiles.values()))
for n in names:
    if re.search('Zamek Ces|Okrąglak|^Ratusz|Bazylika Arch|Andersia T|Stadion Miej|Enea Stadion|Iglica|Stary Browar|Cytadel|Jezioro Malt|^Bałtyk|Stary Rynek|Opera|Teatr Wielki|Palmiarnia|Poznań Główny|Uniwersytet im|Collegium Minus',n): print(n,names[n][:2])
