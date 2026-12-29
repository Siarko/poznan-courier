# Run by prep.py: what the tiles do not keep (OSM ids, whole streets with their nodes, whole areas, the ground without roads), for base.mjs
R2=lambda v:round(float(v),2)
ways_=[];use_={w.id for w in USE}
for w in terrain.ways.values():
    if w.cov and w.c<4: continue
    at_=w.on if w.id in use_ else range(len(w.n));q=lanes.S.get(w.id) if w.c<4 else None;o=dict(id=f'osm:w{w.id}',kind=w.kind,name=w.tags[0],level=w.ly,on='bridge' if w.br else 'tunnel' if w.tu else 'ground',width=R2(w.w),oneway=bool(w.one),nodes=w.n,xy=[R2(v) for k in at_ for v in w.xy[k]])
    if q: o.update(forward=q.f,back=q.b,marked=bool(q.mark))
    if w.tags[3]: o['footway']=w.tags[3]
    if w.tags[1]: o['service']=w.tags[1]
    if o['on']!='ground' and w.id in use_: o['y']=[R2(w.z[k]) for k in at_]
    ways_.append(o)
rings_=lambda q:[[round(v,1) for p in list(c.coords)[:-1] for v in p] for c in(q.exterior,*q.interiors)]
areas_=[dict(id=AID[id(q)],cover=l,rings=rings_(q.simplify(.2))) for l,q in ld]
level_=dict(zip(WID,LEV))
areas_+=[dict(id=AID[id(q)],cover='water',level=R2(level_[AID[id(q)]]),rings=rings_(q.simplify(.2))) for q in wt if AID[id(q)] in level_]
def ground_(i,j):
    a=np.round(terrain.base[j*100:j*100+101,i*100:i*100+101]*100).astype(np.int32);d=np.diff(a,axis=1,prepend=0);d=np.diff(d,axis=0,prepend=0);return base64.b64encode(zlib.compress(d.astype('<i2').tobytes(),9)).decode()
rows_=collections.defaultdict(dict)
for (k,key),l in ROWS.items(): rows_[f'{k[0]}_{k[1]}'][key]=l
routes_=[dict(kind=r[0],ref=r[1],name=r[2],ways=[f'osm:w{i}' for i in r[4]]) for r in terrain.rel]
json.dump(dict(ways=ways_,areas=areas_,routes=routes_,rows=rows_,ground={f'{i}_{j}':ground_(i,j) for i,j in tiles}),open('source.json','w'),separators=(',',':'),ensure_ascii=False)
print('source: ways',len(ways_),'areas',len(areas_),'rows with ids',sum(len(l) for l in ROWS.values()))
