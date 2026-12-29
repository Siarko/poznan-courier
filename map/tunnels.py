"""Tunnel tubes: floor, walls and the ground lying on top, cut into short sections, plus the walls around the portals.
A tube is the way's width plus a kerb on each side; the terrain above it stays where it was before the cut."""
import math,numpy as np
from shapely.geometry import LineString,Point
from shapely.strtree import STRtree
KERB,CLEAR,ROOF,STEP=1.,4.9,.75,5.5
def tubes(use): return [w for w in use if w.tu and(w.c<4 or w.c>=8)]
def build(use,mesh,surface,behind,put_section,put_wall):
    """mesh, surface, behind: height samplers for the cut terrain, the ground above, and the ground above without the open ramps"""
    T=tubes(use);ends={}
    for w in T:
        for n in(w.n[0],w.n[-1]): ends[n]=ends.get(n,0)+1
    seg=[];own=[]
    for w in use:
        if w.br or not(w.c<4 or w.c>=8): continue
        for i in range(len(w.xy)-1): seg.append(LineString([w.xy[i],w.xy[i+1]]));own.append((w,i))
    tr=STRtree(seg)
    def corridor(x,z,y,skip=None,pad=-.05,opened=False,level=3):
        """floor height of another way passing through here, or None"""
        p=Point(x,z);b=None
        for k in tr.query(p.buffer(14),predicate='intersects'):
            w,i=own[k]
            if w is skip or opened and w.tu: continue
            l=seg[k];d=l.distance(p)
            if d>=w.w/2+KERB+pad: continue
            t=l.project(p)/(l.length or 1);q=w.z[i]+(w.z[i+1]-w.z[i])*t
            if abs(q-y)<level and(b is None or q>b): b=q
        return b
    out={}   # direction in which a tube leaves its end node
    for w in T:
        for n,p,q in((w.n[0],w.xy[0],w.xy[1]),(w.n[-1],w.xy[-1],w.xy[-2])): d=math.dist(p,q) or 1;out.setdefault(n,[]).append((w,(q[0]-p[0])/d,(q[1]-p[1])/d))
    def bend(w,n):
        l=out[n];o=[q for q in l if q[0] is not w]
        return o[0][1:] if len(l)==2 and o else None
    ns=nw=0
    for w in T:
        P=[(float(w.xy[0][0]),float(w.xy[0][1]),float(w.z[0]))]
        for i in range(1,len(w.xy)):
            a,b=np.r_[w.xy[i-1],w.z[i-1]],np.r_[w.xy[i],w.z[i]];L=math.dist(a[:2],b[:2]);m=max(1,math.ceil(L/STEP))
            if L<.05: continue
            for k in range(1,m+1): P.append(tuple(map(float,a+(b-a)*k/m)))
        if len(P)<2: continue
        N=[]
        for i in range(len(P)):
            a,b=P[max(0,i-1)],P[min(len(P)-1,i+1)];n=math.dist(a[:2],b[:2]) or 1;tx,tz=(b[0]-a[0])/n,(b[1]-a[1])/n;e=bend(w,w.n[0]) if i==0 else bend(w,w.n[-1]) if i==len(P)-1 else None
            if e: sg=-1 if i==0 else 1;tx+=e[0]*sg;tz+=e[1]*sg;n=math.hypot(tx,tz) or 1;tx/=n;tz/=n
            N.append((-tz,tx))
        a=w.w/2+KERB;W=w.w/2+15;side=[a+.7]+list(np.linspace(a+.7,W,5)[1:]);O=[-o for o in side[::-1]]+[-a-.6,0,a+.6]+side
        pa,pb=ends[w.n[0]]==1,ends[w.n[-1]]==1;S=[0]
        for p,q in zip(P,P[1:]): S.append(S[-1]+math.dist(p[:2],q[:2]))
        # next to an open ramp the ground above ends with a wall
        lim=[]
        for (x,z,y),(nx,nz) in zip(P,N):
            r=[]
            for sg in(-1,1):
                o=a+.7
                while o<W and corridor(x+sg*nx*(o+.4),z+sg*nz*(o+.4),y,w,.6,True) is None: o+=.5
                r.append(min(o,W))
            lim.append(r)
        off=lambda i,j:[max(o,-min(lim[i][0],lim[j][0])) if o<0 else min(o,min(lim[i][1],lim[j][1])) for o in O]
        def tops(i,o_):
            (x,z,y),(nx,nz),s=P[i],N[i],S[i];at=lambda f:f([x+nx*o for o in o_],[z+nz*o for o in o_]);g=at(behind if pa and s<9 or pb and S[-1]-s<9 else surface);b=at(behind);g=[q if min(lim[i][0 if o<0 else 1],1e9)>=W else p for o,q,p in zip(o_,g,b)];return([max(float(h),y+CLEAR+ROOF) if abs(o)<a+.65 else float(h) for h,o in zip(g,o_)])
        for i in range(len(P)-1):
            walls=0
            for bit,sg in((1,-1),(2,1)):
                free=lambda t:corridor(*(P[i][m]+(P[i+1][m]-P[i][m])*t+sg*a*(N[i][m]+(N[i+1][m]-N[i][m])*t) for m in(0,1)),(P[i][2]+P[i+1][2])/2,w) is None
                if free(.05) and free(.5) and free(.95): walls|=bit
            o_=off(i,i+1);ta,tb=tops(i,o_),tops(i+1,o_);put_section(w,S[i],P[i],P[i+1],N[i],N[i+1],a,walls,o_,ta,tb);ns+=1
            for k in(0,-1):
                if abs(o_[k])>=W-.01: continue
                p,q=[(P[m][0]+N[m][0]*o_[k],P[m][1]+N[m][1]*o_[k]) for m in(i,i+1)];L=math.dist(p,q) or 1;y_=(P[i][2]+P[i+1][2])/2;shut=all(corridor(p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,y_,w,.35) is None for t in(0,.25,.5,.75,1));put_wall((p[0]+q[0])/2,(p[1]+q[1])/2,(q[0]-p[0])/L,(q[1]-p[1])/L,L/2+.1,y_-1.5 if shut else y_+CLEAR,round(max(ta[k],tb[k])+(.6 if shut and all(corridor(*x,max(ta[k],tb[k]),None,.5,False,1.5) is None for x in(p,q)) else .1),1));nw+=1
        for portal,i,j in((pa,0,1),(pb,-1,-2)):
            if not portal: continue
            x,z,y=P[i];d=math.dist(P[i][:2],P[j][:2]) or 1;ux,uz=(x-P[j][0])/d,(z-P[j][1])/d;nx,nz=-uz,ux;cols=[];st=.8
            e=0 if i==0 else -1
            for k in range(-math.ceil(W/st),math.ceil(W/st)):
                if not -lim[e][0]-.4<(k+.5)*st*(1 if e else -1)<lim[e][1]+.4: continue
                o=(k+.5)*st;px,pz=x+nx*o,z+nz*o;top=float(behind([px-ux*.5],[pz-uz*.5])[0]);top=max(top,y+CLEAR+ROOF) if abs(o)<a+.7 else top
                c=y if abs(o)<a else max((q for q in(corridor(px+ux*.4+nx*e,pz+uz*.4+nz*e,y,w) for e in(-.3,.3)) if q is not None),default=None);fr=float(min(mesh([px+ux*1,px+ux*4],[pz+uz*1,pz+uz*4])))
                lo=c+CLEAR if c is not None else fr-1
                if top-(lo if c is not None else fr)<(.05 if c is not None else .5): lo=None
                cols.append((o,None if lo is None else round(lo*2)/2 if c is None else round(lo,2),round((top+.8)*2)/2 if corridor(px,pz,top,None,.5,False,1.5) is None else round(top-.05,1)))   # no parapet across a road or a track above
            mid=len(cols)//2
            for part in(range(mid,len(cols)),range(mid,-1,-1)):   # a wall stays in one piece with its portal
                gone=False
                for q in part:
                    gone|=abs(cols[q][0])>a+.4 and cols[q][1] is None
                    if gone: cols[q]=(cols[q][0],None,0)
            run=None
            for o,lo,hi in cols+[(1e9,None,0)]:
                if run and(lo!=run[2] or hi!=run[3] or lo is None): put_wall(x+nx*(run[0]+run[1])/2,z+nz*(run[0]+run[1])/2,nx,nz,(run[1]-run[0])/2+st/2,run[2],run[3]);nw+=1;run=None
                if lo is not None: run=[run[0],o,lo,hi] if run else [o,o,lo,hi]
    print('tunnels',len(T),'length',round(sum(LineString(w.xy).length for w in T)),'sections',ns,'portal walls',nw,flush=True)
