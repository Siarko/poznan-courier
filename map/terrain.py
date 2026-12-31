import osmium,math,re,collections,ctypes,time
import numpy as np, shapely, shapely.wkb as wkblib
from shapely.geometry import LineString,Point,box
from shapely.strtree import STRtree
from shapely.ops import unary_union
import scipy.sparse as sp
import pypardiso
from scipy.interpolate import RectBivariateSpline
from scipy.ndimage import gaussian_filter,distance_transform_edt,map_coordinates
from scipy.spatial import cKDTree
from dem import G as DEM
import bridges,lanes,tunnels
LAT0,LON0=52.4083,16.9340;KX=111320*math.cos(math.radians(LAT0))*1.0024;KZ=111267.;R=9000;Q=5.;GN=int(2*R/Q)+1;DATUM=52.
P=lambda lon,lat:((lon-LON0)*KX,-(lat-LAT0)*KZ)
T0=time.time();log=lambda *a:print(f'[{time.time()-T0:.0f}s]',*a,flush=True)
num=lambda s:(lambda m:float(m.group()) if m else None)(re.search(r'\d+(\.\d+)?',(s or '').replace(',','.')))
W={'motorway':11,'trunk':10,'primary':9,'secondary':8.5,'tertiary':7.5,'unclassified':6.5,'residential':6.2,'living_street':5.5,'service':4,'motorway_link':6,'trunk_link':6,'primary_link':6,'secondary_link':6,'tertiary_link':6,'pedestrian':6,'track':3,'footway':2.4,'path':2.2,'cycleway':2.6,'steps':2.4,'construction':6}
CLS={'motorway':0,'trunk':0,'primary':1,'secondary':1,'motorway_link':0,'trunk_link':0,'primary_link':1,'secondary_link':1,'tertiary':2,'tertiary_link':2,'unclassified':3,'residential':3,'living_street':3,'service':4,'construction':4,'pedestrian':5,'track':6,'footway':7,'path':7,'cycleway':7,'steps':7}
class Way: __slots__=('id','kind','c','w','br','tu','ly','one','emb','n','on','xy','z','v','tags','cov','ramp')
ways={};bar=[];bar_ids=[];wwy=[];emb=[];nodes=collections.defaultdict(list);rel=[];stops={} # stops: places where buses, trams and trains stop, by the number of the node
class H(osmium.SimpleHandler):
    def node(s,n):
        t=n.tags;k=None
        for a,b,c in(('amenity','bench','b'),('amenity','waste_basket','k'),('barrier','bollard','p'),('power','catenary_mast','t'),('power','tower','e'),('man_made','chimney','c'),('man_made','mast','m'),('barrier','block','p'),('amenity','fountain','f')):
            if t.get(a)==b: k=c
        if k:
            x,z=P(n.location.lon,n.location.lat)
            if abs(x)<R and abs(z)<R: nodes[k].append((n.id,x,z,num(t.get('height')) or 0))
        if t.get('public_transport') in('stop_position','platform','station') or t.get('highway')=='bus_stop' or t.get('railway') in('tram_stop','stop','halt'):
            x,z=P(n.location.lon,n.location.lat)
            if abs(x)<R and abs(z)<R: stops[n.id]=(x,z,t.get('name',''))
    def way(s,w):
        t=w.tags;h=t.get('highway');rl=t.get('railway');ba=t.get('barrier');ww=t.get('waterway');em=t.get('man_made')=='embankment';pl=t.get('power')=='line';wall=ba in('wall','fence','retaining_wall','hedge','guard_rail','city_wall','jersey_barrier')
        rail=rl in('rail','tram','light_rail','narrow_gauge')
        if not((h in W and t.get('area')!='yes') or rail or wall or ww in('stream','ditch','drain') or em or pl): return
        try: xy=[P(n.lon,n.lat) for n in w.nodes];ids=[n.ref for n in w.nodes]
        except Exception: return
        if len(xy)<2: return
        a=np.array(xy)
        if a[:,0].max()<-R or a[:,0].min()>R or a[:,1].max()<-R or a[:,1].min()>R: return
        if wall:
            bar.append((ba,num(t.get('height')) or 0,a,t.get('fence_type','')));bar_ids.append(f'osm:w{w.id}')
            if not(h or rail): return
        if pl: bar.append(('line',0,a,ids));bar_ids.append(f'osm:w{w.id}');return
        if em: emb.append(('emb',a));return
        if ww:
            if t.get('tunnel','no')=='no': wwy.append((ww,a,num(t.get('width')) or 0))
            return
        q=Way();q.id=w.id;q.kind=h if h in W and not rail else rl;br=t.get('bridge','no')!='no';tu=t.get('tunnel','no')
        if tu=='building_passage' : return
        q.c=CLS[h] if h in W and not rail else(8 if rl in('rail','narrow_gauge') else 9 if rl=='tram' else 8)
        q.w=W[h] if q.c<8 else 3.2 if q.c==8 else 2.6
        if q.c<4: q.w=lanes.width(w.id) or q.w
        ly=0
        try: ly=int(t.get('layer','0').split(';')[0])
        except ValueError: pass
        if br and ly<1: ly=1
        q.br=br;q.tu=tu!='no' and ly<0;q.cov=tu!='no' and ly>=0 and q.c<8;q.ramp=False;q.ly=ly if br or q.tu else 0
        q.one=t.get('oneway') in('yes','1') or t.get('junction')=='roundabout';q.emb=(t.get('embankment') in('yes','both'))*1-(t.get('cutting') in('yes','both'))*1
        q.n=ids;q.xy=a;q.tags=(t.get('name',''),t.get('service',''),rl or '',t.get('footway',''),t.get('usage',''));ways[w.id]=q
    def relation(s,r):
        t=r.tags
        if t.get('type')=='route' and t.get('route') in('tram','bus','train','light_rail'): rel.append((t['route'],t.get('ref',''),t.get('name',''),t.get('network',''),[m.ref for m in r.members if m.type=='w' and m.role in('','forward','backward')],r.id,{k:t[k] for k in('from','to','colour','state') if k in t},[m.ref for m in r.members if m.type=='n' and m.role.startswith('stop')] or [m.ref for m in r.members if m.type=='n' and m.role.startswith('platform')]))
H().apply_file('poznan.osm.pbf',locations=True,idx='flex_mem')
# pieces up to 10 m long between tunnels, and tunnels without a layer that continue others, belong to the same tunnel
mouth=lambda:{n for w in ways.values() if w.tu for n in(w.n[0],w.n[-1])}
under=mouth();short=[w for w in ways.values() if w.c<4 and not w.br and not w.tu and not w.cov and LineString(w.xy).length<10]
near=under|{w.n[-1-e] for w in short for e in(0,-1) if w.n[e] in under}
for w in ways.values():
    if w.cov and w.c<4 and w.n[0] in near and w.n[-1] in near: w.cov=False;w.tu=True;w.ly=-1
under=mouth()
for w in short:
    if w.n[0] in under and w.n[-1] in under: w.tu=True;w.ly=-1;log('joins two tunnels',w.id)
log('roads',len(ways),'barriers',len(bar),'watercourses',len(wwy),'embankments',len(emb),'routes',len(rel),{k:len(v) for k,v in nodes.items()})

g26=np.linspace(-R,R,26);gx=np.linspace(-R,R,GN)
base=RectBivariateSpline(g26,g26,DEM-DATUM,kx=3,ky=3)(gx,gx).astype(np.float32);base=gaussian_filter(base,16)
def rast(polys):
    import PIL.Image as I,PIL.ImageDraw as D
    im=I.new('1',(GN,GN));d=D.Draw(im);f=lambda c:[((x+R)/Q,(z+R)/Q) for x,z in c]
    for p in polys:
        d.polygon(f(p.exterior.coords),fill=1)
        for h in p.interiors: d.polygon(f(h.coords),fill=0)
    return np.asarray(im,bool)
CV=lambda w:1.6 if w.c in(5,6,7) else 5.5 if w.c in(3,4) else 11. if w.c<3 else 20. if w.c==9 else 40.   # profile stiffness: sets the ramp length
sm=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def water(WT):
    global base
    u=unary_union([w.buffer(6) for w in WT]);grp=list(getattr(u,'geoms',[u]));tr=STRtree(WT);lev=[0.]*len(WT);river=[];lakes=[]
    big=max(grp,key=lambda g:g.length if g.intersects(box(800,-400,1600,1500)) else 0)
    for g in grp:
        ix=[i for i in tr.query(g,predicate='intersects')]
        if g is big: river+=[WT[i] for i in ix];continue
        lakes.append((g,ix))
    m=rast(river);d=distance_transform_edt(~m).astype(np.float32)*Q;k=sm(12,330,d);base=np.maximum(base,2.2)*k+(1.6+d*.012)*(1-k)
    for g,ix in lakes:
        x0,z0,x1,z1=g.bounds;M=140 if g.area>40000 else 45;i0,i1=[int(np.clip((v+R)/Q,0,GN-1)) for v in(x0-M,x1+M)];j0,j1=[int(np.clip((v+R)/Q,0,GN-1)) for v in(z0-M,z1+M)]
        if i1<=i0 or j1<=j0: continue
        import PIL.Image as I,PIL.ImageDraw as D
        im=I.new('1',(i1-i0+1,j1-j0+1));dr=D.Draw(im)
        for i in ix: dr.polygon([((x+R)/Q-i0,(z+R)/Q-j0) for x,z in WT[i].exterior.coords],fill=1)
        mm=np.asarray(im,bool);b=base[j0:j1+1,i0:i1+1]
        if not mm.any(): L=float(b.min())-.4
        else: L=float(np.percentile(b[mm],12))-.7;dd=distance_transform_edt(~mm)*Q;kk=sm(4,M,dd);base[j0:j1+1,i0:i1+1]=np.maximum(b,L+.5)*kk+(L+.8+dd*.01)*(1-kk)
        for i in ix: lev[i]=round(max(L,.6),1)
    log('water: river',len(river),'other',len(lakes),'levels',np.percentile([l for l in lev if l],[0,25,50,75,100]).round(1) if any(lev) else '')
    return lev
lib=ctypes.CDLL('./burn.so');dp=np.ctypeslib.ndpointer(np.float64,flags='C');fp=np.ctypeslib.ndpointer(np.float32,flags='C')
lib.burn.argtypes=[ctypes.c_int,dp,ctypes.c_int,ctypes.c_double,ctypes.c_double,fp,fp,fp,fp,ctypes.c_double];lib.step.argtypes=[ctypes.c_int,dp,ctypes.c_int,ctypes.c_double,ctypes.c_double,fp,fp]
def samp(A,x,z): return map_coordinates(A,[(np.asarray(z)+R)/Q,(np.asarray(x)+R)/Q],order=1,mode='nearest')
def run(WT,lev,riverU):
    global base
    # steps: retaining walls and embankments
    S=[]
    for a,h,r in [(b[2],min(1.2,(b[1] or 1.6)/2),16) for b in bar if b[0]=='retaining_wall']+[(e[1],1.0,22) for e in emb]:
        for p,q in zip(a,a[1:]): S.append((*p,*q,h,r))
    A=np.zeros((GN,GN),np.float32);D_=np.full((GN,GN),1e9,np.float32);S=np.array(S,np.float64);lib.step(len(S),S,GN,-R,Q,A,D_);base=base+A
    S=[]
    for k,a,w in wwy:
        dep=1.3 if k=='stream' else .9;y=samp(base,a[:,0],a[:,1])-dep;hw=max(1.6,min(w,8)/2)
        for i in range(len(a)-1): S.append((a[i,0],a[i,1],y[i],a[i+1,0],a[i+1,1],y[i+1],hw,4.5))
    L=np.full((GN,GN),-1e9,np.float32);U=np.full((GN,GN),1e9,np.float32);N=np.zeros((GN,GN),np.float32);D_=np.full((GN,GN),1e9,np.float32);S=np.array(S,np.float64);lib.burn(len(S),S,GN,-R,Q,L,U,N,D_,.55);base=np.minimum(base,U)
    use=[w for w in ways.values() if w.c<=4 or w.c>=8 or w.br]
    use=[w for w in use if not(w.tu and(w.c==4 or w.c==8 and w.tags[2]=='')) and not(w.c==7 and w.tu)]
    X=[];vid={};E=[]
    cnt=collections.Counter(n for w in use for n in w.n)
    for w in use:
        v=[];w.on=[]
        for k,(n,p) in enumerate(zip(w.n,w.xy)):
            if k:
                q=w.xy[k-1];d=math.dist(p,q);m=int(d//11)
                for s in range(1,m+1): v.append(len(X));X.append((q[0]+(p[0]-q[0])*s/(m+1),q[1]+(p[1]-q[1])*s/(m+1)))
            key=n
            if key not in vid: vid[key]=len(X);X.append(tuple(p))
            w.on.append(len(v));v.append(vid[key])
        w.v=np.array(v)
    X=np.array(X);NV=len(X);b=samp(base,X[:,0],X[:,1]).astype(float);log('profile nodes',NV)
    wg=np.zeros(NV);tgt=b.copy();rows=[];cols=[];val=[];rhs=[];ne=[0]
    def eq(ix,co,r,w):
        k=ne[0];ne[0]+=1
        for i,c in zip(ix,co): rows.append(k);cols.append(i);val.append(c*w)
        rhs.append(r*w)
    ends=collections.defaultdict(list)
    for w in use:
        g=1e-3 if w.br or w.tu else .06 if w.c<8 else .012
        np.maximum.at(wg,w.v,g)
        if w.emb: tgt[w.v]=b[w.v]+2.4*w.emb
    for w in use:
        if w.br or w.tu: wg[w.v[1:-1]]=1e-3
        cv=CV(w)
        P_=X[w.v];d=np.hypot(*np.diff(P_,axis=0).T);d=np.maximum(d,1.)
        for i in range(1,len(w.v)-1):
            a_,c_=d[i-1],d[i];eq((w.v[i-1],w.v[i],w.v[i+1]),(10/a_,-10/a_-10/c_,10/c_),0,cv)
        for i in range(len(w.v)-1): eq((w.v[i],w.v[i+1]),(1,-1),0,.05*11/d[i])
        ends[w.v[0]].append((w,0));ends[w.v[-1]].append((w,1))
    for v,l in ends.items(): # continuous slope between consecutive ways
        if len(l)<2 or len(l)>6: continue
        dr=[]
        for w,e in l:
            o=w.v[1] if e==0 else w.v[-2];q=X[o]-X[v];n=np.hypot(*q) or 1;dr.append((o,q/n,max(n,1),w))
        done=set();ps=sorted((float(dr[i][1]@dr[j][1]),i,j) for i in range(len(dr)) for j in range(i))
        for c,i,j in ps:
            if c>-.6 or i in done or j in done or (dr[i][3].c>=8)!=(dr[j][3].c>=8): continue
            done|={i,j};a_,c_=dr[i][2],dr[j][2];cv=CV(dr[i][3]);eq((dr[i][0],v,dr[j][0]),(10/a_,-10/a_-10/c_,10/c_),0,cv)
    # parallel tracks and carriageways share one level
    R_=[(w,i) for w in use if w.c>=8 and not w.tu for i in range(len(w.v)-1)];RG=[LineString([X[w.v[i]],X[w.v[i+1]]]) for w,i in R_];RT_=STRtree(RG);tied=0
    lev_=lambda w,i:w.ly if w.br and 0<i<len(w.v)-1 else 0
    for w in use:
        if w.c<8 or w.tu: continue
        for k,v in enumerate(w.v):
            p=Point(X[v]);d_=X[w.v[min(k+1,len(w.v)-1)]]-X[w.v[max(k-1,0)]];d_=d_/(np.hypot(*d_) or 1)
            for m in RT_.query(p.buffer(6.5),predicate='intersects'):
                o,i=R_[m];a_,c_=o.v[i],o.v[i+1]
                if v in(a_,c_) or lev_(w,k)!=lev_(o,i): continue
                q=X[c_]-X[a_];L_=np.hypot(*q) or 1;t=float((X[v]-X[a_])@q)/L_**2
                if not 0<=t<=1 or abs(q@d_)/L_<.9 or abs(b[v]-b[a_])>2: continue
                eq((v,a_,c_),(1,t-1,-t),0,2.);tied+=1
    log('track nodes tied to the next track',tied)
    for cls,rad in((lambda c:c<3,13),):
        ix=np.unique(np.concatenate([w.v for w in use if cls(w.c) and not w.tu]));ly=np.zeros(NV,int)
        for w in use:
            if w.br: ly[w.v[1:-1]]=w.ly
        for i,j in cKDTree(X[ix]).query_pairs(rad):
            i,j=ix[i],ix[j]
            if ly[i]==ly[j] and abs(b[i]-b[j])<1.5: eq((i,j),(1,-1),0,.35)
    # roads, tracks and pavements on one bridge lie on one slab
    nt=0;HUMP=[]
    for w in use: w.z=None
    for oi,ws in bridges.members(use).items():
        o=bridges.O[oi];ref=max(ws,key=lambda w:LineString(w.xy).length*(1 if w.c<4 or w.c>=8 else .5));V=ref.v;PX=X[V]
        for w in ws:
            if w is ref or w.ly!=ref.ly: continue
            for i in w.v:
                p=X[i];a_=PX[:-1];d_=PX[1:]-a_;q_=(d_**2).sum(1)+1e-9;t_=np.clip(((p-a_)*d_).sum(1)/q_,0,1);r_=np.hypot(*(a_+d_*t_[:,None]-p).T);j=int(r_.argmin())
                if r_[j]>32 or i in(V[j],V[j+1]): continue
                eq((i,V[j],V[j+1]),(1,-(1-t_[j]),-t_[j]),0,3.);nt+=1
        if o['sp']=='berd':
            L_=np.r_[0,np.cumsum(np.hypot(*np.diff(PX,axis=0).T))];big=L_[-1]>140
            for i,l_ in list(zip(V,L_))[1:-1]: HUMP.append((i,(4.6 if big else 4.2)+(4.2 if big else 3.4)*(1-(2*l_/L_[-1]-1)**2)))
        if ref.c in(5,6,7):
            for i in(V[0],V[-1]):
                if wg[i]<.01: wg[i]=.6
    log('nodes tied to a bridge slab',nt)
    segs=[];own=[]
    for w in use:
        for i in range(len(w.v)-1): segs.append(LineString([X[w.v[i]],X[w.v[i+1]]]));own.append((w,i))
    tr=STRtree(segs);cr=[];crossed=set()
    for k,(w,i) in enumerate(own):
        if not(w.br or w.tu): continue
        for m in tr.query(segs[k],predicate='intersects'):
            o,j=own[m]
            if o is w or o.ly==w.ly: continue
            under_=w.tu and not o.br and o.ly>w.ly
            if w.tu and o.br: crossed.add(w.id);continue
            if w.ly<o.ly and not under_: continue
            if set(w.v[[i,i+1]])&set(o.v[[j,j+1]]): continue
            p=segs[k].intersection(segs[m])
            if p.geom_type!='Point': continue
            def par(q,s):
                a,c=X[q.v[s]],X[q.v[s+1]];return min(1,max(0,math.dist(a,(p.x,p.y))/(math.dist(a,c) or 1)))
            if under_: crossed.add(w.id);cr.append((o.v[j],o.v[j+1],par(o,j),w.v[i],w.v[i+1],par(w,i),5.9 if w.c<8 else 6.3));continue
            if o.tu: crossed.add(o.id)
            cl=(6.6 if o.c==8 else 5.9 if o.c<8 else 6.2) if w.c<7 or w.c>=8 else(6.8 if o.c==8 else 5.2);up=w.ly-o.ly-(1 if o.tu else 0);cl=cl*up if 0<up<3 else cl*2 if up else cl
            cr.append((w.v[i],w.v[i+1],par(w,i),o.v[j],o.v[j+1],par(o,j),cl))
    log('grade-separated crossings',len(cr))
    wtr=STRtree(WT);wat=[]
    for w in use:
        if not w.br: continue
        l=LineString(w.xy);nm=next((bridges.O[k]['sp'] for k in bridges.TR.query(Point(l.interpolate(.5,True)),predicate='within')),None)
        for i in wtr.query(l,predicate='intersects'):
            s=l.intersection(WT[i]).length
            if s<4: continue
            c={'chrobry':6.6,'mieszko':5.6,'rocha':6.8,'jadwiga':7.,'przemysl':7.2,'lech':7.}.get(nm,5.8 if s>45 else 3 if s>12 else 1.6)
            if nm=='berd': continue
            for v in w.v:
                if WT[i].contains(Point(X[v])): wat.append((v,lev[i]+c))
    wat+=HUMP;log('bridges over water, nodes',len(wat))
    # a long tunnel, or one with nothing marked above it, has to go below the ground by itself
    tun=[w for w in use if w.tu];group={w.id:w.id for w in tun};bye=collections.defaultdict(list)
    def root(i):
        while group[i]!=i: i=group[i]
        return i
    for w in tun:
        for n in(w.n[0],w.n[-1]): bye[n].append(w.id)
    for l in bye.values():
        for i in l[1:]: group[root(i)]=root(l[0])
    size=collections.Counter()
    for w in tun: size[root(w.id)]+=LineString(w.xy).length
    for w in tun:   # nothing runs above a short one: a passage under a building, not a tunnel
        if size[root(w.id)]<60 and w.id not in crossed: w.tu=False;w.cov=True;w.ly=0
    log('passages',[(w.id,*map(round,w.xy[0])) for w in tun if w.cov]);tun=[w for w in tun if w.tu]
    dep={}
    for w in tun:
        if size[root(w.id)]>200 and w.c>=8 or w.id not in crossed:
            for v in w.v: dep[int(v)]=b[v]-5.8
    dep=list(dep.items());log('tunnels',len(tun),'groups over 200 m',sum(v>200 for v in size.values()),'nodes pushed under the ground',len(dep))
    base_eq=(list(rows),list(cols),list(val),list(rhs),ne[0]);act=set();actw=set();actd=set();z=b.copy()
    for it in range(5):
        rows[:],cols[:],val[:],rhs[:]=[list(a) for a in base_eq[:4]];ne[0]=base_eq[4];new=0
        for k,(a,c,s,d,e,t,cl) in enumerate(cr):
            if (z[a]*(1-s)+z[c]*s)-(z[d]*(1-t)+z[e]*t)<cl-.05 and k not in act: act.add(k);new+=1
        for k,(v,h) in enumerate(wat):
            if z[v]<h-.05 and k not in actw: actw.add(k);new+=1
        for k,(v,h) in enumerate(dep):
            if z[v]>h+.05 and k not in actd: actd.add(k);new+=1
        if it and not new: break
        for k in act: a,c,s,d,e,t,cl=cr[k];eq((a,c,d,e),(1-s,s,t-1,-t),cl,40.)
        for k in actw: eq((wat[k][0],),(1,),wat[k][1],20.)
        for k in actd: eq((dep[k][0],),(1,),dep[k][1],20.)
        M=sp.csr_matrix((val,(rows,cols)),shape=(ne[0],NV));Wg=sp.diags(wg**1);AA=(M.T@M+Wg).tocsr();AA.sort_indices();z=pypardiso.spsolve(AA,M.T@np.array(rhs)+wg*tgt);log('pass',it,'new',new,'max raise',(z-b).max().round(1),'min',(z-b).min().round(1))
    bad=[(cl-((z[a]*(1-s)+z[c]*s)-(z[d]*(1-t)+z[e]*t))) for a,c,s,d,e,t,cl in cr];log('clearance short by >1 m:',sum(x>1 for x in bad),'of',len(bad))
    for w in use: w.z=z[w.v];w.xy=X[w.v]
    # ways within 45 m of a portal are its open ramps
    joint=collections.defaultdict(list)
    for w in use:
        if not w.tu and not w.br:
            for n in(w.n[0],w.n[-1]): joint[n].append(w)
    todo=[(n,45.) for w in tun for n in(w.n[0],w.n[-1]) if w.c<4 or w.c>=8]
    while todo:
        n,left=todo.pop()
        for w in joint[n]:
            if w.ramp: continue
            w.ramp=True;l=LineString(w.xy).length
            if l<left: todo.append((w.n[-1] if w.n[0]==n else w.n[0],left-l))
    S=[];SR=[]
    for w in use:
        if w.br or w.tu: continue
        hw=w.w/2+3.6   # half the diagonal of a grid cell: every cell under the way is level with it
        for i in range(len(w.v)-1): S.append((*w.xy[i],w.z[i],*w.xy[i+1],w.z[i+1],hw,26));SR.append(w.ramp)
    np_=0
    for w in use: # embankment under the end of a footbridge, so there is no step
        if not w.br or w.c not in(5,6,7): continue
        for e in(0,1):
            if cnt[w.n[-e]]>1 or len(w.v)<2: continue
            a=w.xy[-e];b_=w.xy[1 if not e else -2];d=a-b_;d=d/(np.hypot(*d) or 1);g_=float(samp(base,[a[0]],[a[1]])[0]);zz=w.z[-e]
            if not .15<zz-g_<3.5: continue
            q_=a+d*max(8,(zz-g_)*9);SR.append(False);S.append((*(a-d*6),zz-.12,*q_,float(samp(base,[q_[0]],[q_[1]])[0]),max(6.5,w.w/2+3),10));np_+=1
    log('footbridge ramps',np_)
    def lay(S):
        L=np.full((GN,GN),-1e9,np.float32);U=np.full((GN,GN),1e9,np.float32);D_=np.full((GN,GN),1e9,np.float32);N=np.zeros((GN,GN),np.float32);S=np.ascontiguousarray(S);lib.burn(len(S),S,GN,-R,Q,L,U,N,D_,.58)
        h=np.where(L>U,U,np.clip(base,np.minimum(L,U),np.maximum(L,U)));h=np.where(D_<=1,N,h);road=D_<=1
        U2=np.full((GN,GN),1e9,np.float32);S2=S.copy();S2[:,6]+=3.3;S2[:,7]=8;L2=np.zeros_like(U2)-1e9;N2=np.zeros_like(U2);D2=np.full((GN,GN),1e9,np.float32);lib.burn(len(S2),S2,GN,-R,Q,L2,U2,N2,D2,1.3);h=np.minimum(h,U2+1.2)
        s=gaussian_filter(h,.8);return np.where(road,h,s).astype(np.float32),road
    S=np.array(S,np.float64);h,road=lay(S);behind=lay(S[~np.array(SR)])[0]
    surface,h,behind=(carve(a,WT,lev) for a in cut(h,behind,use))   # before the decks: a way needs one where water was cut out under it
    log('terrain',h.min().round(1),h.max().round(1))
    decks=[];cand=[];mesh=h
    for w in use:
        if w.tu: continue
        h=mesh if w.ramp else surface
        a=w.xy;m=(a[1:]+a[:-1])/2;zm=(w.z[1:]+w.z[:-1])/2;hm=samp(h,m[:,0],m[:,1])
        dd=np.diff(a,axis=0);ln=np.hypot(*dd.T)+1e-9;nx,nz=-dd[:,1]/ln,dd[:,0]/ln;o=w.w/2
        lo=np.minimum(np.minimum(hm,samp(h,m[:,0]+nx*o,m[:,1]+nz*o)),samp(h,m[:,0]-nx*o,m[:,1]-nz*o))
        cand.append((w,hm,w.br|(zm-lo>.45),zm-np.minimum(hm,(lo+hm)/2)))
    # a deck continues until it meets the ground, also onto the neighbouring way
    vs=set()
    for w,hm,on,gap in cand:
        for i in np.nonzero(on)[0]: vs|={int(w.v[i]),int(w.v[i+1])}
    for it in range(8):
        new=0
        for w,hm,on,gap in cand:
            if w.br: continue
            for i in np.nonzero(~on&(gap>.05))[0]:
                if int(w.v[i]) in vs or int(w.v[i+1]) in vs: on[i]=True;new+=1;vs|={int(w.v[i]),int(w.v[i+1])}
        if not new: break
        log('extended spans',new)
    for w,hm,on,gap in cand:
        for i in np.nonzero(on)[0]: decks.append((w,int(i),float(hm[i])))
    return mesh,surface,behind,use,decks
def cut(h,behind,use):
    """ground above the tunnels, and the terrain with their trenches; a grid point belongs to a tunnel or to an open ramp, whichever is nearer"""
    dt=np.full((GN,GN),1e9);dr=np.full((GN,GN),1e9);low=np.full((GN,GN),1e9);top=np.full((GN,GN),-1e9)
    for w in use:
        if w.br or not(w.tu or w.ramp): continue
        for i in range(len(w.v)-1):
            a,b=w.xy[i],w.xy[i+1];(x0,x1),(z0,z1)=((int(max(0,(min(a[k],b[k])-45+R)//Q)),int(min(GN-1,(max(a[k],b[k])+45+R)//Q+1))) for k in(0,1))
            X,Z=np.meshgrid(np.arange(x0,x1+1)*Q-R,np.arange(z0,z1+1)*Q-R);d=b-a;t=np.clip(((X-a[0])*d[0]+(Z-a[1])*d[1])/(d@d+1e-9),0,1);D=np.hypot(X-a[0]-d[0]*t,Z-a[1]-d[1]*t);k=np.s_[z0:z1+1,x0:x1+1]
            if w.tu: y=w.z[i]+(w.z[i+1]-w.z[i])*t;e=np.maximum(0,D-w.w/2-6);dt[k]=np.minimum(dt[k],D);low[k]=np.minimum(low[k],y+e*3);top[k]=np.maximum(top[k],y+tunnels.CLEAR+tunnels.ROOF-e*.5)
            else: dr[k]=np.minimum(dr[k],D)
    m=(dt<45)&(dt<dr-1e-6);behind=np.maximum(behind,top);surface=np.where(m,behind,h);return surface.astype(np.float32),np.where(m,np.minimum(surface,low),h).astype(np.float32),behind.astype(np.float32)
def carve(h,WT,lev):
    im=np.zeros((GN,GN),np.float32)
    m=rast(WT);d=distance_transform_edt(m)*Q;L=np.zeros((GN,GN),np.float32);import PIL.Image as I,PIL.ImageDraw as D
    q=I.new('F',(GN,GN),-99.);dr=D.Draw(q)
    for p,l in zip(WT,lev): dr.polygon([((x+R)/Q,(z+R)/Q) for x,z in p.buffer(7).simplify(1).exterior.coords],fill=float(l))
    L=np.asarray(q);return np.where(m,np.minimum(h,L-np.minimum(6,np.maximum(.5,(d-2)*.5))),np.where(L>-50,np.maximum(h,L+.25),h)).astype(np.float32)
