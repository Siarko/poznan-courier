import osmium
KN={'bush':0,'dark_bush':1,'hydrant':2,'parcel_box':3,'advert_column':4,'billboard':5,'bikes':6,'carpet_frame':7,'table':8,'slide_tower':9,'swings':10,'merry_go_round':11,'kiosk':12,'gazebo':13,'recycling_bins':14,'street_box':15,'info_board':16,'cross':17,'vending':18,'flag':19,'monument':20,'sculpture':21,'charger':22,'toilet':23,'flower_pot':24,'sunbed':25,'outdoor_gym':26,'power_pole':27,'gate_arm':28,'flowers':29,'tall_grass':30,'boulder':31}
RD=[];AR=[]
def detail_kind(t):
    g=t.get
    if g('natural')=='shrub': return 'bush'
    if g('emergency')=='fire_hydrant' and g('fire_hydrant:type') not in('underground','wall','pipe'): return 'hydrant'
    a=g('amenity');m=g('man_made');l=g('leisure');h=g('historic');p=g('playground')
    if a=='parcel_locker': return 'parcel_box'
    if g('advertising') in('column','totem'): return 'advert_column'
    if g('advertising')=='billboard': return 'billboard'
    if a in('bicycle_parking','bicycle_rental'): return 'bikes'
    if m=='carpet_hanger': return 'carpet_frame'
    if l=='picnic_table': return 'table'
    if p in('slide','structure','climbingframe'): return 'slide_tower'
    if p in('swing','basketswing','seesaw'): return 'swings'
    if p in('springy','roundabout','sandpit'): return 'merry_go_round'
    if g('shop') in('kiosk','newsagent') : return 'kiosk'
    if a=='shelter' and g('shelter_type')!='public_transport': return 'gazebo'
    if a=='recycling' and g('recycling_type')!='centre' or a=='waste_disposal': return 'recycling_bins'
    if m=='street_cabinet': return 'street_box'
    if g('information') in('board','map','sign','guidepost'): return 'info_board'
    if h in('wayside_cross','wayside_shrine'): return 'cross'
    if a=='vending_machine': return 'vending'
    if m=='flagpole': return 'flag'
    if h=='memorial' and g('memorial') not in('plaque','plate','stolperstein','blue_plaque'): return 'monument'
    if g('tourism')=='artwork' and g('artwork_type') not in('mural','graffiti','relief','painting'): return 'sculpture'
    if a=='charging_station': return 'charger'
    if a=='toilets': return 'toilet'
    if g('barrier')=='planter': return 'flower_pot'
    if a=='lounger': return 'sunbed'
    if l=='fitness_station': return 'outdoor_gym'
    if g('power')=='pole' or m=='utility_pole': return 'power_pole'
    if g('barrier') in('lift_gate','swing_gate'): return 'gate_arm'
    if g('natural')=='stone': return 'boulder'
class HD(osmium.SimpleHandler):
    def node(s,n):
        if not len(n.tags): return
        k=detail_kind(n.tags)
        if k or n.tags.get('leisure')=='playground':
            x,z=P(n.location.lon,n.location.lat)
            if abs(x)<R-5 and abs(z)<R-5:
                if k: RD.append((k,x,z));NID[k,x,z]=f'osm:n{n.id}'
                else: AR.append(('play_area',Point(x,z).buffer(8)))
    def area(s,a):
        t=a.tags;k='play_area' if t.get('leisure')=='playground' else 'flowers' if t.get('landuse')=='flowerbed' else 'thicket' if t.get('natural') in('scrub','shrubbery') else 'fitness_area' if t.get('leisure')=='fitness_station' else 'gazebo' if t.get('amenity')=='shelter' and 'building' not in t and t.get('shelter_type')!='public_transport' else None
        if not k: return
        try: g=conv(wkblib.loads(wf.create_multipolygon(a),hex=True))
        except Exception: return
        c=g.centroid
        if abs(c.x)<R-5 and abs(c.y)<R-5: AR.append((k,g.buffer(0)))
HD().apply_file('poznan.osm.pbf',locations=True)
for t in tiles.values(): t['z']=[]
dg=collections.defaultdict(list);dl=collections.Counter()
def is_near(x,z,d):
    a,b=int(x//12),int(z//12);return any(math.hypot(x-p,z-q)<max(d,r) for i in(-1,0,1) for j in(-1,0,1) for p,q,r in dg[a+i,b+j])
building_tree=STRtree([q for q,_ in bl]);road_tree=STRtree([g.buffer(w/2+.35) for c,w,n,br,o,g in rd if not br and(c<5 or c>7)]);path_tree=STRtree([g.buffer(w/2+.3) for c,w,n,br,o,g in rd if not br and 4<c<8])
def is_free(x,z,s=False):
    p=Point(x,z);return not len(building_tree.query(p,predicate='intersects')) and not len(road_tree.query(p,predicate='intersects')) and not wall.contains(p) and not(s and len(path_tree.query(p,predicate='intersects')))
MAXZ=760;mapped=None   # OSM id of the detail being placed
GAR=[(-5033,1331),(-1646,772),(915,-299),(-968,435),(650,3171),(-2282,-419),(-755,1628),(1075,1356),(-3675,-872)]
def place(k,x,z,yaw=None,d=0,r=0,s=False,lim=MAXZ):
    if any(math.hypot(x-a,z-b)<17 for a,b in GAR): return False
    q=tile(x,z)
    if not q or len(tiles[q]['z'])>=lim or(d and is_near(x,z,d)) or not is_free(x,z,s): return False
    if yaw is None: yaw=rnd.uniform(-3.1,3.1)
    tiles[q]['z'].append([KN[k],round((x-q[0]*T+R)*10),round((z-q[1]*T+R)*10),round(yaw*100)]);mark(q,'z',tiles[q]['z'][-1],mapped);dg[int(x//12),int(z//12)].append((x,z,r));dl[k]+=1;return True
roads=[g for c,w,n,br,o,g in rd if c<8];DT_=STRtree(roads)
def front(x,z): return yawto(x,z,DT_,roads,30)
for k,x,z in RD:
    mapped=NID[k,x,z];lot(mapped)
    if k=='power_pole': place(k,x,z,yawto(x,z,PLS,PLT,3,True) if len(PLT) else 0,2)
    elif k=='bush': place(k,x,z,None,1)
    elif k in('gate_arm',): # mapped on the carriageway: move them to its edge
        i=DT_.query_nearest(Point(x,z),max_distance=4)
        if len(i):
            g=roads[int(min(i))];e=g.project(Point(x,z));a,b=g.interpolate(max(0,e-1)),g.interpolate(min(g.length,e+1));an=math.atan2(b.x-a.x,b.y-a.y);place(k,x+math.cos(an)*3.4,z-math.sin(an)*3.4,an,2)
    else:
        if not is_free(x,z): # mapped inside a wall: move onto the pavement
            i=building_tree.query(Point(x,z),predicate='intersects')
            if k not in('parcel_box','vending','kiosk') or not len(i): continue
            q=bl[int(i[0])][0];e=q.exterior;p=e.interpolate(e.project(Point(x,z)));L=math.hypot(p.x-x,p.y-z) or 1
            if L>6: continue
            x,z=p.x+(p.x-x)/L*1.1,p.y+(p.y-z)/L*1.1
        place(k,x,z,front(x,z),1.6,1.2 if k in('kiosk','gazebo','parcel_box','billboard') else 0)
mapped=None
gx_=lambda g:(g.bounds[0],g.bounds[1],g.bounds[2],g.bounds[3])
def scatter(g,n,f):
    x0,z0,x1,z1=gx_(g);shapely.prepare(g);m=0
    while n>0 and m<n*6+30:
        m+=1;x,z=rnd.uniform(x0,x1),rnd.uniform(z0,z1)
        if g.contains(Point(x,z)): f(x,z);n-=1
for k,g in AR:
    c=g.representative_point();x,z=c.x,c.y;A=g.area;lot(k,spot(g))
    if k=='play_area':
        a=rnd.uniform(-3,3);r=min(9,max(3,math.sqrt(A)/3.2));kit=['slide_tower','swings','merry_go_round']+(['table','seat_bench'] if A>250 else [])+(['slide_tower','merry_go_round'] if A>700 else [])
        for i,q in enumerate(kit):
            an=a+i*2*math.pi/len(kit);px,pz=x+math.cos(an)*r,z+math.sin(an)*r
            if q=='seat_bench':
                l=tile(px,pz)
                if l and is_free(px,pz): tiles[l]['p'].append([0,round((px-l[0]*T+R)*10),round((pz-l[1]*T+R)*10),round(math.atan2(x-px,z-pz)*100),0])
            else: place(q,px,pz,math.atan2(x-px,z-pz),2.2,2)
    elif k=='fitness_area':
        for i in range(3 if A>60 else 2): place('outdoor_gym',x+(i-1)*3.2,z+(i%2)*2,front(x,z),1.5,1.5)
    elif k=='gazebo': place('gazebo',x,z,front(x,z),3,2.5)
    elif k=='flowers': scatter(g,min(26,int(A/2.2)+2),lambda x,z: place('flowers',x,z,None,.9,lim=600))
    else: scatter(g,min(70,int(A/14)+1),lambda x,z: place('bush' if rnd.random()<.6 else 'dark_bush',x,z,None,1.3,s=True,lim=420))
print('details from the map',dict(dl),flush=True)
ZI=[(l,q) for l,q in ld if l in(0,6,9) and q.area>250];ZT=STRtree([q for l,q in ZI]);OS=[(l,q) for l,q in ld if l==3 and q.area>1500]
LW=STRtree([Point(x,z) for _,x,z,_h in terrain.nodes['b']]);nl=0
for c,w,n,br,o,g in rd:
    if c not in(5,7) or br or g.length<45: continue
    lot('benches',spot(g));d=rnd.uniform(12,40)
    while d<g.length-8:
        a,b=g.interpolate(d),g.interpolate(d+1);d+=rnd.uniform(55,95)
        if math.hypot(a.x,a.y)>5200 or not len(ZT.query(a,predicate='within')) or len(LW.query(a.buffer(26),predicate='intersects')): continue
        an=math.atan2(b.x-a.x,b.y-a.y);s=rnd.choice((-1,1));f=w/2+.9;x,z=a.x+s*math.cos(an)*f,a.y-s*math.sin(an)*f;l=tile(x,z)
        if not l or not is_free(x,z,True) or is_near(x,z,1.5): continue
        yw=an+(-s)*math.pi/2;tiles[l]['p'].append([0,round((x-l[0]*T+R)*10),round((z-l[1]*T+R)*10),round(yw*100),0]);nl+=1;dg[int(x//12),int(z//12)].append((x,z,1.2))
        if rnd.random()<.6:
            x2,z2=x+math.sin(an)*1.6,z+math.cos(an)*1.6
            if is_free(x2,z2): tiles[l]['p'].append([1,round((x2-l[0]*T+R)*10),round((z2-l[1]*T+R)*10),0,0])
print('benches added',nl)
def greenery_density(x,z): r=math.hypot(x,z);return 1 if r<3000 else .6 if r<5000 else .3
for l,q in ZI:
    for i,j,b in spread(q,0):
        g=q.intersection(b)
        if g.is_empty or g.area<200: continue
        lot('bushes',AID[id(q)],i,j);c=g.centroid;k=greenery_density(c.x,c.y);A=g.area;lim=int(620*max(.45,k))
        def clump(x,z):
            t_='bush' if rnd.random()<.62 else 'dark_bush'
            for _ in range(rnd.choice((1,1,2,3,4))): place(t_,x+rnd.uniform(-2.2,2.2),z+rnd.uniform(-2.2,2.2),None,1.2,s=True,lim=lim)
        scatter(g,int(min(130,A/300)*k),clump);scatter(g,int(min(170,A/170)*k),lambda x,z: place('tall_grass',x,z,None,1,s=True,lim=lim))
        if l==0: scatter(g,int(min(26,A/1700)*k),lambda x,z: place('flowers' if rnd.random()<.75 else 'boulder',x,z,None,1,s=True,lim=lim))
for q,_ in bl:
    c=q.centroid
    if math.hypot(c.x,c.y)>6000 or q.area<90: continue
    lot('around',AID[id(q)]);e=q.exterior;n=int(e.length/(26 if q.area>350 else 40)*greenery_density(c.x,c.y)+rnd.random()*.6)
    for _ in range(min(9,n)):
        d=rnd.uniform(0,e.length);a,b2=e.interpolate(d),e.interpolate((d+.6)%e.length);dx,dz=b2.x-a.x,b2.y-a.y;L=math.hypot(dx,dz)
        if L<.3: continue
        for s in(1,-1):
            x,z=a.x+s*dz/L*1.5,a.y-s*dx/L*1.5
            if not q.contains(Point(x,z)):
                if len(DT_.query(Point(x,z).buffer(2.2),predicate='intersects'))==0: place('bush' if rnd.random()<.55 else 'dark_bush',x,z,None,1.4,s=True,lim=560)
                break
for l,q in ld:
    if l!=8 or q.area<500 or math.hypot(q.centroid.x,q.centroid.y)>4500: continue
    lot('square',AID[id(q)]);n=min(14,int(q.area/420));w_=q.buffer(-2.5)
    if w_.is_empty: continue
    e=w_.exterior if w_.geom_type=='Polygon' else max(w_.geoms,key=lambda g:g.area).exterior
    for i in range(n):
        p=e.interpolate((i+.5)/n,True);r=rnd.random();x,z=p.x,p.y
        if len(building_tree.query(p.buffer(2),predicate='intersects')): continue
        an=front(x,z)
        if r<.08 and q.area>1500: place('kiosk',x,z,an,6,3)
        elif r<.16: place('advert_column',x,z,an,6)
        elif r<.7: place('flower_pot',x,z,an,3)
        elif not is_near(x,z,2):
            l_=tile(x,z)
            if l_ and is_free(x,z): tiles[l_]['p'].append([0,round((x-l_[0]*T+R)*10),round((z-l_[1]*T+R)*10),round(an*100),0])
print('details total',sum(dl.values()),dict(dl),'most per tile',max(len(t['z']) for t in tiles.values()),flush=True)
