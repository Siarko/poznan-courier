import pickle,math,numpy as np,terrain
B,Pn=pickle.load(open('lm.pkl','rb'))
by={i:g for g,t,i,w in B};tg={i:t for g,t,i,w in B}
def find(x,z,r,mina=30):
    return [i for g,t,i,w in B if ('building' in t or 'building:part' in t) and math.hypot(g.centroid.x-x,g.centroid.y-z)<r and g.area>mina]
def loc(ids,o,ax,name,tol=.6):
    n=math.hypot(*ax);c,s=ax[0]/n,ax[1]/n;print('==',name,'axis',round(c,4),round(s,4),'centre',o)
    for i in ids:
        t=tg[i];print(' ',i,{k:v for k,v in t.items() if k in('name','height','min_height','building:levels','roof:shape','roof:height','building:part','addr:housenumber')})
        for q in by[i].geoms:
            for r in [q.exterior]+list(q.interiors):
                import shapely.geometry as S
                e=S.Polygon(r).simplify(tol).exterior
                print('     ',' '.join('%.1f,%.1f'%((x-o[0])*c+(z-o[1])*s,-(x-o[0])*s+(z-o[1])*c) for x,z in e.coords[:-1]))
H=np.load('h.npy')
def gr(n,x,z,r):
    a=[[float(terrain.samp(H,np.array([x+dx*r]),np.array([z+dz*r]))[0]) for dx in(-1,-.5,0,.5,1)] for dz in(-1,-.5,0,.5,1)];print(n,'ground');[print('   ',' '.join('%.1f'%v for v in b)) for b in a]
