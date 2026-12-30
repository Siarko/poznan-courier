import osmium,math,collections
LAT0,LON0=52.4083,16.9340;KX=111320*math.cos(math.radians(LAT0))*1.0024;KZ=111267.
P=lambda n:((n.lon-LON0)*KX,-(n.lat-LAT0)*KZ)
br=[];pk=collections.Counter();en=[];C=collections.Counter()
class H(osmium.SimpleHandler):
    def node(s,n):
        t=n.tags
        if not len(t): return
        x,z=P(n.location)
        if max(abs(x),abs(z))>9000: return
        if t.get('amenity')=='parking_entrance': en.append((round(x),round(z),t.get('parking'),t.get('name')))
        for k in('amenity','shop','leisure','tourism','emergency','street_furniture','natural','man_made','barrier','advertising','historic','playground','highway','information','power'):
            if k in t: C[k+'='+t[k]]+=1
    def way(s,w):
        t=w.tags
        if ('bridge:name' in t or 'ridge' in t.get('man_made','') or ('bridge' in t and ('ost ' in t.get('name','') or 'ładka' in t.get('name','')))):
            try:q=[P(n) for n in w.nodes]
            except: return
            if max(abs(q[0][0]),abs(q[0][1]))<9000: br.append((t.get('bridge:name')or t.get('name') or '-',t.get('man_made'),t.get('highway')or t.get('railway'),t.get('bridge:structure'),round(q[0][0]),round(q[0][1]),round(q[-1][0]),round(q[-1][1])))
    def area(s,a):
        t=a.tags
        if t.get('amenity')=='parking': pk[t.get('parking')]+=1
H().apply_file('poznan.osm.pbf',locations=True)
print('CAR PARKS',pk);print('ENTRANCES',len(en),collections.Counter(e[2] for e in en));print([e for e in en if e[3]][:40])
for b in sorted(br,key=lambda b:b[0]): print(b)
print([c for c in C.most_common(110)])
