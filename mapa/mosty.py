# obrysy mostów i wiaduktów (man_made=bridge) oraz ich płyty: jedna wspólna płyta zamiast osobnych pasków
import osmium,math,numpy as np,shapely,shapely.wkb as W,collections
from shapely.geometry import LineString,Point,Polygon,box
from shapely.strtree import STRtree
from shapely.ops import unary_union
LAT0,LON0=52.4083,16.9340;KX=111320*math.cos(math.radians(LAT0))*1.0024;KZ=111267.;R=9000
wf=osmium.geom.WKBFactory();O=[]
# mosty z własnym modelem: bez zwykłych filarów i barierek
SPEC={'Most Świętego Rocha':'rocha','Mosty Berdychowskie':'berd','Most Bolesława Chrobrego':'chrobry','Most Mieszka I':'mieszko','Most Królowej Jadwigi':'jadwiga','Most Przemysła I':'przemysl','Most Lecha':'lech','Most Dworcowy':'dworcowy','Most Teatralny':'teatralny'}
class H(osmium.SimpleHandler):
    def area(s,a):
        t=a.tags
        if t.get('man_made')!='bridge': return
        try: g=W.loads(wf.create_multipolygon(a),hex=True)
        except Exception: return
        g=shapely.transform(g,lambda a:np.column_stack([(a[:,0]-LON0)*KX,-(a[:,1]-LAT0)*KZ]))
        for q in g.geoms:
            c=q.centroid
            if max(abs(c.x),abs(c.y))>R-60 or q.area<25: continue
            O.append(dict(g=Polygon(q.exterior).buffer(0),n=t.get('name',''),st=t.get('bridge:structure','beam')))
H().apply_file('poznan.osm.pbf',locations=True)
O.sort(key=lambda o:(o['n']=='',-o['g'].area));u=[]
for o in O:
    if any(o['g'].intersection(p['g']).area>.6*o['g'].area for p in u): continue
    u.append(o)
O=u
for o in O: o['sp']=SPEC.get(o['n']);shapely.prepare(o['g'])
TR=STRtree([o['g'] for o in O]);print('obrysy mostow',len(O),flush=True)
def members(use):
    """drogi biegnące po mostach; wynik: lista (obrys, [drogi]) z wybraną osią"""
    M=collections.defaultdict(list)
    for w in use:
        if not w.br or w.tu: continue
        l=LineString(w.xy)
        if l.length<2: continue
        best=None
        for i in TR.query(l,predicate='intersects'):
            s=l.intersection(O[i]['g']).length
            if s>.55*l.length and(best is None or s>best[0]): best=(s,int(i))
        if best: M[best[1]].append(w)
    return M
def chain(ws):
    """najdłuższy ciąg dróg wzdłuż mostu: lista punktów [x,z,y]"""
    pr=lambda w:LineString(w.xy).length*(1 if w.c<4 or w.c>=8 else .55 if w.c<6 else .4);ws=sorted(ws,key=pr,reverse=True);w=ws[0];P=[tuple(p) for p in w.xy];Z=list(w.z) if w.z is not None else [0]*len(P);used={id(w)}
    for end in(1,0):
        while True:
            a,b=(P[-2],P[-1]) if end else (P[1],P[0]);dx,dz=b[0]-a[0],b[1]-a[1];n=math.hypot(dx,dz) or 1;best=None
            for q in ws:
                if id(q) in used or (q.c>=8)!=(w.c>=8): continue
                for r in(0,1):
                    x=q.xy if not r else q.xy[::-1]
                    if math.dist(x[0],b)>.3 or len(x)<2: continue
                    ex,ez=x[1][0]-x[0][0],x[1][1]-x[0][1];c=(dx*ex+dz*ez)/n/(math.hypot(ex,ez) or 1)
                    if c>.8 and(best is None or c>best[0]): best=(c,q,r)
            if not best: break
            q,r=best[1:];used.add(id(q));x=[tuple(p) for p in(q.xy if not r else q.xy[::-1])];z=list(q.z if q.z is not None else [0]*len(x));z=z[::-1] if r else z
            if end: P+=x[1:];Z+=z[1:]
            else: P=x[::-1][:-1]+P;Z=z[::-1][:-1]+Z
    return w,P,Z
def slab(o,ws):
    """przekroje płyty: [x,z,y, lewo, prawo, nx, nz]"""
    w,P,Z=chain(ws);g=o['g'];S=[]
    # tylko część w obrysie, przedłużona do jego krawędzi
    k0=next((i for i,p in enumerate(P) if g.buffer(.5).contains(Point(p))),None)
    if k0 is None: return None
    k1=len(P)-1-next(i for i,p in enumerate(P[::-1]) if g.buffer(.5).contains(Point(p)));P,Z=P[k0:k1+1],Z[k0:k1+1]
    if len(P)<2: return None
    for end in(0,1):
        a,b=(P[1],P[0]) if not end else (P[-2],P[-1]);za,zb=(Z[1],Z[0]) if not end else (Z[-2],Z[-1]);n=math.dist(a,b) or 1;ux,uz=(b[0]-a[0])/n,(b[1]-a[1])/n;l=LineString([b,(b[0]+ux*25,b[1]+uz*25)]).intersection(g);e=0
        if not l.is_empty: e=max((math.dist(b,c) for q in getattr(l,'geoms',[l]) for c in q.coords),default=0)
        if .6<e<24.9:
            p=(b[0]+ux*e,b[1]+uz*e);z=zb+(zb-za)/n*e
            if end: P.append(p);Z.append(z)
            else: P.insert(0,p);Z.insert(0,z)
    # bez punktów stojących na sobie
    Q=[0]
    for i in range(1,len(P)):
        if math.dist(P[i],P[Q[-1]])>(2.5 if i<len(P)-1 else .3): Q.append(i)
    P=[P[i] for i in Q];Z=[Z[i] for i in Q]
    if len(P)<2: return None
    for i,p in enumerate(P):
        a,b=P[max(0,i-1)],P[min(len(P)-1,i+1)];n=math.dist(a,b);ux,uz=(b[0]-a[0])/n,(b[1]-a[1])/n;nx,nz=-uz,ux
        # przy końcach mierzymy odrobinę w głąb, bo obrys bywa ścięty
        ins=1.2 if i==0 else -1.2 if i==len(P)-1 else 0;c=(p[0]+ux*ins,p[1]+uz*ins);l=LineString([(c[0]-nx*45,c[1]-nz*45),(c[0]+nx*45,c[1]+nz*45)]).intersection(g);iv=None
        for q in getattr(l,'geoms',[l]):
            if q.is_empty or q.geom_type!='LineString': continue
            t=sorted((x-c[0])*nx+(z-c[1])*nz for x,z in q.coords)
            if t[0]-.8<=0<=t[-1]+.8: iv=(min(t[0],-.8),max(t[-1],.8))
        S.append([p[0],p[1],Z[i],iv[0] if iv else None,iv[1] if iv else None,nx,nz])
    ok=[s for s in S if s[3] is not None]
    if len(ok)<2: return None
    for i,s in enumerate(S):
        if s[3] is None: q=min(ok,key=lambda q:math.dist(q[:2],s[:2]));s[3],s[4]=q[3],q[4]
    A=sum(math.dist(S[i][:2],S[i+1][:2])*((S[i][4]-S[i][3])+(S[i+1][4]-S[i+1][3]))/2 for i in range(len(S)-1));o['pokrycie']=A/g.area
    if not .62<o['pokrycie']<1.25: return None
    return S,w
