# drobne detale: z mapy (hydranty, paczkomaty, place zabaw…) i dostawione (krzaki, trawy, ławki przy alejkach)
import osmium
KN={'krzak':0,'krzakD':1,'hydrant':2,'paczkomat':3,'slupOgl':4,'billboard':5,'rowery':6,'trzepak':7,'stol':8,'zjezdzalnia':9,'hustawka':10,'karuzela':11,'kiosk':12,'altana':13,'recykling':14,'skrzynka':15,'tablica':16,'krzyz':17,'automat':18,'flaga':19,'pomnik':20,'rzezba':21,'ladowarka':22,'toaleta':23,'donica':24,'lezak':25,'silownia':26,'slup':27,'szlaban':28,'kwiaty':29,'trawa':30,'glaz':31}
RD=[];AR=[]
def rodzaj(t):
    g=t.get
    if g('natural')=='shrub': return 'krzak'
    if g('emergency')=='fire_hydrant' and g('fire_hydrant:type') not in('underground','wall','pipe'): return 'hydrant'
    a=g('amenity');m=g('man_made');l=g('leisure');h=g('historic');p=g('playground')
    if a=='parcel_locker': return 'paczkomat'
    if g('advertising') in('column','totem'): return 'slupOgl'
    if g('advertising')=='billboard': return 'billboard'
    if a in('bicycle_parking','bicycle_rental'): return 'rowery'
    if m=='carpet_hanger': return 'trzepak'
    if l=='picnic_table': return 'stol'
    if p in('slide','structure','climbingframe'): return 'zjezdzalnia'
    if p in('swing','basketswing','seesaw'): return 'hustawka'
    if p in('springy','roundabout','sandpit'): return 'karuzela'
    if g('shop') in('kiosk','newsagent') : return 'kiosk'
    if a=='shelter' and g('shelter_type')!='public_transport': return 'altana'
    if a=='recycling' and g('recycling_type')!='centre' or a=='waste_disposal': return 'recykling'
    if m=='street_cabinet': return 'skrzynka'
    if g('information') in('board','map','sign','guidepost'): return 'tablica'
    if h in('wayside_cross','wayside_shrine'): return 'krzyz'
    if a=='vending_machine': return 'automat'
    if m=='flagpole': return 'flaga'
    if h=='memorial' and g('memorial') not in('plaque','plate','stolperstein','blue_plaque'): return 'pomnik'
    if g('tourism')=='artwork' and g('artwork_type') not in('mural','graffiti','relief','painting'): return 'rzezba'
    if a=='charging_station': return 'ladowarka'
    if a=='toilets': return 'toaleta'
    if g('barrier')=='planter': return 'donica'
    if a=='lounger': return 'lezak'
    if l=='fitness_station': return 'silownia'
    if g('power')=='pole' or m=='utility_pole': return 'slup'
    if g('barrier') in('lift_gate','swing_gate'): return 'szlaban'
    if g('natural')=='stone': return 'glaz'
class HD(osmium.SimpleHandler):
    def node(s,n):
        if not len(n.tags): return
        k=rodzaj(n.tags)
        if k or n.tags.get('leisure')=='playground':
            x,z=P(n.location.lon,n.location.lat)
            if abs(x)<R-5 and abs(z)<R-5:
                if k: RD.append((k,x,z))
                else: AR.append(('plac',Point(x,z).buffer(8)))
    def area(s,a):
        t=a.tags;k='plac' if t.get('leisure')=='playground' else 'kwiaty' if t.get('landuse')=='flowerbed' else 'zarosla' if t.get('natural') in('scrub','shrubbery') else 'fit' if t.get('leisure')=='fitness_station' else 'altana' if t.get('amenity')=='shelter' and 'building' not in t and t.get('shelter_type')!='public_transport' else None
        if not k: return
        try: g=conv(wkblib.loads(wf.create_multipolygon(a),hex=True))
        except Exception: return
        c=g.centroid
        if abs(c.x)<R-5 and abs(c.y)<R-5: AR.append((k,g.buffer(0)))
HD().apply_file('poznan.osm.pbf',locations=True)
for t in tiles.values(): t['z']=[]
dg=collections.defaultdict(list);dl=collections.Counter()
def blisko(x,z,d):
    a,b=int(x//12),int(z//12);return any(math.hypot(x-p,z-q)<max(d,r) for i in(-1,0,1) for j in(-1,0,1) for p,q,r in dg[a+i,b+j])
bud=STRtree([q for q,_ in bl]);jezd=STRtree([g.buffer(w/2+.35) for c,w,n,br,o,g in rd if not br and(c<5 or c>7)]);sciez=STRtree([g.buffer(w/2+.3) for c,w,n,br,o,g in rd if not br and 4<c<8])
def wolne(x,z,s=False):
    p=Point(x,z);return not len(bud.query(p,predicate='intersects')) and not len(jezd.query(p,predicate='intersects')) and not wall.contains(p) and not(s and len(sciez.query(p,predicate='intersects')))
MAXZ=760
GAR=[(-5033,1331),(-1646,772),(915,-299),(-968,435),(650,3171),(-2282,-419),(-755,1628),(1075,1356),(-3675,-872)]
def daj(k,x,z,yaw=None,d=0,r=0,s=False,lim=MAXZ):
    if any(math.hypot(x-a,z-b)<17 for a,b in GAR): return False
    q=tile(x,z)
    if not q or len(tiles[q]['z'])>=lim or(d and blisko(x,z,d)) or not wolne(x,z,s): return False
    if yaw is None: yaw=rnd.uniform(-3.1,3.1)
    tiles[q]['z'].append([KN[k],round((x-q[0]*T+R)*10),round((z-q[1]*T+R)*10),round(yaw*100)]);dg[int(x//12),int(z//12)].append((x,z,r));dl[k]+=1;return True
drogi=[g for c,w,n,br,o,g in rd if c<8];DT_=STRtree(drogi)
def front(x,z): return yawto(x,z,DT_,drogi,30)
for k,x,z in RD:
    if k=='slup': daj(k,x,z,yawto(x,z,PLS,PLT,3,True) if len(PLT) else 0,2)
    elif k=='krzak': daj(k,x,z,None,1)
    elif k in('szlaban',): # szlabany stoją na jezdni: przesuwamy na jej skraj
        i=DT_.query_nearest(Point(x,z),max_distance=4)
        if len(i):
            g=drogi[int(i[0])];e=g.project(Point(x,z));a,b=g.interpolate(max(0,e-1)),g.interpolate(min(g.length,e+1));an=math.atan2(b.x-a.x,b.y-a.y);daj(k,x+math.cos(an)*3.4,z-math.sin(an)*3.4,an,2)
    else:
        if not wolne(x,z): # przy ścianie: odsuń na chodnik
            i=bud.query(Point(x,z),predicate='intersects')
            if k not in('paczkomat','automat','kiosk') or not len(i): continue
            q=bl[int(i[0])][0];e=q.exterior;p=e.interpolate(e.project(Point(x,z)));L=math.hypot(p.x-x,p.y-z) or 1
            if L>6: continue
            x,z=p.x+(p.x-x)/L*1.1,p.y+(p.y-z)/L*1.1
        daj(k,x,z,front(x,z),1.6,1.2 if k in('kiosk','altana','paczkomat','billboard') else 0)
gx_=lambda g:(g.bounds[0],g.bounds[1],g.bounds[2],g.bounds[3])
def losuj(g,n,f):
    x0,z0,x1,z1=gx_(g);shapely.prepare(g);m=0
    while n>0 and m<n*6+30:
        m+=1;x,z=rnd.uniform(x0,x1),rnd.uniform(z0,z1)
        if g.contains(Point(x,z)): f(x,z);n-=1
for k,g in AR:
    c=g.representative_point();x,z=c.x,c.y;A=g.area
    if k=='plac':
        a=rnd.uniform(-3,3);r=min(9,max(3,math.sqrt(A)/3.2));kit=['zjezdzalnia','hustawka','karuzela']+(['stol','lawka'] if A>250 else [])+(['zjezdzalnia','karuzela'] if A>700 else [])
        for i,q in enumerate(kit):
            an=a+i*2*math.pi/len(kit);px,pz=x+math.cos(an)*r,z+math.sin(an)*r
            if q=='lawka':
                l=tile(px,pz)
                if l and wolne(px,pz): tiles[l]['p'].append([0,round((px-l[0]*T+R)*10),round((pz-l[1]*T+R)*10),round(math.atan2(x-px,z-pz)*100),0])
            else: daj(q,px,pz,math.atan2(x-px,z-pz),2.2,2)
    elif k=='fit':
        for i in range(3 if A>60 else 2): daj('silownia',x+(i-1)*3.2,z+(i%2)*2,front(x,z),1.5,1.5)
    elif k=='altana': daj('altana',x,z,front(x,z),3,2.5)
    elif k=='kwiaty': losuj(g,min(26,int(A/2.2)+2),lambda x,z: daj('kwiaty',x,z,None,.9,lim=600))
    else: losuj(g,min(70,int(A/14)+1),lambda x,z: daj('krzak' if rnd.random()<.6 else 'krzakD',x,z,None,1.3,s=True,lim=420))
print('detale z mapy',dict(dl),flush=True)
# ławki i kosze przy alejkach w zieleni, krzaki i trawy na trawnikach
ZI=[(l,q) for l,q in ld if l in(0,6,9) and q.area>250];ZT=STRtree([q for l,q in ZI]);OS=[(l,q) for l,q in ld if l==3 and q.area>1500]
LW=STRtree([Point(x,z) for _,x,z,_h in teren.nodes['b']]);nl=0
for c,w,n,br,o,g in rd:
    if c not in(5,7) or br or g.length<45: continue
    d=rnd.uniform(12,40)
    while d<g.length-8:
        a,b=g.interpolate(d),g.interpolate(d+1);d+=rnd.uniform(55,95)
        if math.hypot(a.x,a.y)>5200 or not len(ZT.query(a,predicate='within')) or len(LW.query(a.buffer(26),predicate='intersects')): continue
        an=math.atan2(b.x-a.x,b.y-a.y);s=rnd.choice((-1,1));f=w/2+.9;x,z=a.x+s*math.cos(an)*f,a.y-s*math.sin(an)*f;l=tile(x,z)
        if not l or not wolne(x,z,True) or blisko(x,z,1.5): continue
        yw=an+(-s)*math.pi/2;tiles[l]['p'].append([0,round((x-l[0]*T+R)*10),round((z-l[1]*T+R)*10),round(yw*100),0]);nl+=1;dg[int(x//12),int(z//12)].append((x,z,1.2))
        if rnd.random()<.6:
            x2,z2=x+math.sin(an)*1.6,z+math.cos(an)*1.6
            if wolne(x2,z2): tiles[l]['p'].append([1,round((x2-l[0]*T+R)*10),round((z2-l[1]*T+R)*10),0,0])
print('dostawione lawki',nl)
def gest(x,z): r=math.hypot(x,z);return 1 if r<3000 else .6 if r<5000 else .3
for l,q in ZI:
    for i,j,b in spread(q,0):
        g=q.intersection(b)
        if g.is_empty or g.area<200: continue
        c=g.centroid;k=gest(c.x,c.y);A=g.area;lim=int(620*max(.45,k))
        def grupa(x,z):
            t_='krzak' if rnd.random()<.62 else 'krzakD'
            for _ in range(rnd.choice((1,1,2,3,4))): daj(t_,x+rnd.uniform(-2.2,2.2),z+rnd.uniform(-2.2,2.2),None,1.2,s=True,lim=lim)
        losuj(g,int(min(130,A/300)*k),grupa);losuj(g,int(min(170,A/170)*k),lambda x,z: daj('trawa',x,z,None,1,s=True,lim=lim))
        if l==0: losuj(g,int(min(26,A/1700)*k),lambda x,z: daj('kwiaty' if rnd.random()<.75 else 'glaz',x,z,None,1,s=True,lim=lim))
# krzaki pod blokami i przy domach: tuż przy ścianach, z dala od wejść
for q,_ in bl:
    c=q.centroid
    if math.hypot(c.x,c.y)>6000 or q.area<90: continue
    e=q.exterior;n=int(e.length/(26 if q.area>350 else 40)*gest(c.x,c.y)+rnd.random()*.6)
    for _ in range(min(9,n)):
        d=rnd.uniform(0,e.length);a,b2=e.interpolate(d),e.interpolate((d+.6)%e.length);dx,dz=b2.x-a.x,b2.y-a.y;L=math.hypot(dx,dz)
        if L<.3: continue
        for s in(1,-1):
            x,z=a.x+s*dz/L*1.5,a.y-s*dx/L*1.5
            if not q.contains(Point(x,z)):
                if len(DT_.query(Point(x,z).buffer(2.2),predicate='intersects'))==0: daj('krzak' if rnd.random()<.55 else 'krzakD',x,z,None,1.4,s=True,lim=560)
                break
# place i deptaki: donice, a przy ruchliwszych także kioski i słupy ogłoszeniowe
for l,q in ld:
    if l!=8 or q.area<500 or math.hypot(q.centroid.x,q.centroid.y)>4500: continue
    n=min(14,int(q.area/420));w_=q.buffer(-2.5)
    if w_.is_empty: continue
    e=w_.exterior if w_.geom_type=='Polygon' else max(w_.geoms,key=lambda g:g.area).exterior
    for i in range(n):
        p=e.interpolate((i+.5)/n,True);r=rnd.random();x,z=p.x,p.y
        if len(bud.query(p.buffer(2),predicate='intersects')): continue
        an=front(x,z)
        if r<.08 and q.area>1500: daj('kiosk',x,z,an,6,3)
        elif r<.16: daj('slupOgl',x,z,an,6)
        elif r<.7: daj('donica',x,z,an,3)
        elif not blisko(x,z,2):
            l_=tile(x,z)
            if l_ and wolne(x,z): tiles[l_]['p'].append([0,round((x-l_[0]*T+R)*10),round((z-l_[1]*T+R)*10),round(an*100),0])
print('detale razem',sum(dl.values()),dict(dl),'najwiecej w kwadracie',max(len(t['z']) for t in tiles.values()),flush=True)
