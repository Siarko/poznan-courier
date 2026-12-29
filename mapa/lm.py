import osmium,math,pickle,shapely,numpy as np
import shapely.wkb as W
LAT0,LON0=52.4083,16.9340;KX=111320*math.cos(math.radians(LAT0))*1.0024;KZ=111267.
wf=osmium.geom.WKBFactory();B=[];Pn=[]
conv=lambda g:shapely.transform(g,lambda a:np.column_stack([(a[:,0]-LON0)*KX,-(a[:,1]-LAT0)*KZ]))
class H(osmium.SimpleHandler):
    def area(s,a):
        t=dict(a.tags)
        if not any(k in t for k in('building','building:part','historic','man_made','tourism','leisure','place','amenity')): return
        try:g=conv(W.loads(wf.create_multipolygon(a),hex=True))
        except Exception: return
        B.append((g,t,a.orig_id(),a.from_way()))
    def node(s,n):
        t=dict(n.tags)
        if any(k in t for k in('historic','tourism','man_made')): Pn.append(((n.location.lon-LON0)*KX,-(n.location.lat-LAT0)*KZ,t))
H().apply_file('poznan.osm.pbf',locations=True);pickle.dump((B,Pn),open('lm.pkl','wb'));print(len(B),len(Pn))
