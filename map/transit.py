# Bus, tram and train lines with their stops; run by traffic.py, which has enc, simp and byid. Rows of RT_ go to traffic.json, and transit.json says what each of them is.
from shapely.geometry import LineString as LS_,Point as PT_
from scipy.spatial import cKDTree
def stitch(ids):
    """the ways of a relation as runs that follow one another: [[(way, reversed), ...], ...]"""
    out=[];cur=None;last=None
    for q,i in enumerate(ids):
        w=byid.get(i)
        if w is None:
            if cur: out.append(cur)
            cur=None;last=None;continue
        a,b=w.n[0],w.n[-1];ahead=lambda:(lambda nx:nx is not None and a in(nx.n[0],nx.n[-1]) and b not in(nx.n[0],nx.n[-1]))(byid.get(ids[q+1]) if q+1<len(ids) else None)
        if cur is None: rev=ahead();cur=[]
        elif a==last: rev=False
        elif b==last: rev=True
        else: out.append(cur);cur=[];rev=ahead()
        cur.append((w,rev));last=a if rev else b
    if cur: out.append(cur)
    return out
aside=lambda w:(w.w/2-1.75 if w.w>6.2 else .6) if w.one else max(1.5,w.w/4 if w.w<9 else w.w/2-1.9) # how far to the right of the middle of a street a bus drives
def poly(seq,kind):
    """points of a run, heights and offsets to the right"""
    XY=[];Z=[];OF=[]
    for w,rev in seq:
        xy=w.xy[::-1] if rev else w.xy;z=w.z[::-1] if rev else w.z;o=aside(w) if kind=='b' else 0
        s_=1 if XY else 0;XY+=list(map(tuple,xy[s_:]));Z+=list(z[s_:]);OF+=[o]*len(xy[s_:])
    return np.array(XY),np.array(Z),np.array(OF,float)
BRIDGED=140 # metres; a shorter gap between runs, such as a bus loop that the map does not draw, is crossed straight
def course(ids,kind):
    """parts of a line inside the map, longer than 900 m: [(length, xy, z), ...]"""
    parts=[]
    for sq in stitch(ids):
        p=poly(sq,kind)
        if len(p[0])<2: continue
        if parts and np.hypot(*(parts[-1][0][-1]-p[0][0]))<BRIDGED: parts[-1]=tuple(np.concatenate([a,b]) for a,b in zip(parts[-1],p))
        else: parts.append(p)
    return inside(parts,kind)
def inside(parts,kind):
    res=[]
    for XY,Z,OF in parts:
        ok=(np.abs(XY).max(1)<R-20);i=0
        while i<len(ok):
            if not ok[i]: i+=1;continue
            j=i
            while j<len(ok) and ok[j]: j+=1
            xy,z,o=XY[i:j],Z[i:j],OF[i:j];i=j;d=np.r_[True,np.hypot(*np.diff(xy,axis=0).T)>.05];xy,z,o=xy[d],z[d],o[d]
            if len(xy)<4: continue
            if kind=='b': o=np.convolve(np.pad(o,2,'edge'),np.ones(5)/5,'valid');t=np.gradient(xy,axis=0);t/=np.hypot(*t.T)[:,None]+1e-9;xy=xy+np.column_stack([-t[:,1],t[:,0]])*o[:,None]
            L=float(np.hypot(*np.diff(xy,axis=0).T).sum())
            if L>900: res.append((L,xy,z))
    return res
# The members of many relations are out of order or missing, so buses and trams are led from stop to stop by the shortest way, on which the ways of the relation are cheap.
import heapq
web_={};against_=set();flows_=collections.Counter() # directions in which no tram should use a track, and how many trams use each
def web(kind):
    if kind not in web_:
        g=collections.defaultdict(list);P={}
        for w in USE:
            if not(w.c==9 if kind=='t' else w.c<=5): continue
            for k,n in enumerate(w.n): P[n]=w.xy[w.on[k]]
            for k in range(len(w.n)-1): g[w.n[k]].append((w.n[k+1],w,k,False));g[w.n[k+1]].append((w.n[k],w,k,True))
        web_[kind]=g,P
    return web_[kind]
def lead(kind,mine,a,b,back):
    """edges (way, piece, reversed) from the node a to b, coming to a from the node `back`; None when b is too far"""
    g,P=web(kind);goal=P[b];far=np.hypot(*(P[a]-goal))*4+800;h=[(0,0,a,back)];cost={(a,back):0};came={};n=0;turn=.2 if kind=='t' else -.9
    while h:
        c,_,v,u=heapq.heappop(h)
        if v==b and c>=0:
            out=[];s_=(v,u)
            while s_ in came: s_,e=came[s_];out.append(e)
            if sum(float(np.hypot(*np.diff(w.xy[w.on[k]:w.on[k+1]+1],axis=0).T).sum()) for w,k,_ in out)>np.hypot(*(P[a]-goal))*2.6+700: return None
            return out[::-1],s_[1] if not out else u
        if c>cost.get((v,u),1e9) or c>far*3: continue
        for x,w,k,rev in g[v]:
            i,j=w.on[k],w.on[k+1];d=P[x]-P[v];l=np.hypot(*d);f=1 if w.id in mine else 3
            if w.one and rev:
                if kind=='t': continue
                f*=4
            if kind=='t' and (w.id,rev) in against_: continue
            e=0
            if u is not None:
                q=P[v]-P[u];dot=(q@d)/(np.hypot(*q)*l+1e-9)
                if dot<turn:
                    if kind=='t': continue
                    e=600
            m=c+float(np.hypot(*np.diff(w.xy[i:j+1],axis=0).T).sum())*f+e
            if m<cost.get((x,v),1e9): cost[x,v]=m;came[x,v]=((v,u),(w,k,rev));n+=1;heapq.heappush(h,(m,n,x,v))
    return None
def in_order(l):
    """stops inside the map without those listed in a wrong place"""
    l=[i for i in l if i in terrain.stops];d=lambda a,b:math.hypot(terrain.stops[a][0]-terrain.stops[b][0],terrain.stops[a][1]-terrain.stops[b][1]);o=[]
    for k,i in enumerate(l):
        if o and k+1<len(l) and d(o[-1],i)+d(i,l[k+1])>d(o[-1],l[k+1])*3+2500: continue
        if len(o)>1 and k+1==len(l) and d(o[-1],i)>4000>d(o[-2],o[-1])*2: continue
        if len(o)==1 and k+1<len(l) and d(o[0],i)>4000>d(i,l[k+1])*2: o=[]
        o.append(i)
    return o
def led(rel,kind):
    """the same as course, along the stops of the relation"""
    g,P=web(kind);mine=set(rel[4]);parts=[];cur=None;at=back=own=None;missed=0
    for i in in_order(rel[7]):
        n=i
        if n not in g:
            if own is None: own=[k for w in rel[4] if w in byid for k in byid[w].n if k in P]
            p=np.array(terrain.stops[i][:2]);near=min(own,key=lambda k:np.hypot(*(P[k]-p)),default=None)
            if near is None or np.hypot(*(P[near]-p))>25: continue
            n=near
        if n==at: continue
        r=lead(kind,mine,at,n,back) if at is not None else None
        if r is None:
            # one stop on the wrong track must not cut the line
            missed+=1
            if cur and missed<3: continue
            if cur: parts.append(cur)
            cur=[];back=None
        else:
            cur+=r[0];back=r[1]
            for q in {(w.id,rev) for w,_,rev in r[0] if w.id in mine}: flows_[q]+=1
        at=n;missed=0
    if cur: parts.append(cur)
    size=lambda es:sum(float(np.hypot(*np.diff(w.xy[w.on[k]:w.on[k+1]+1],axis=0).T).sum()) for w,k,_ in es)
    whole=sum(map(size,parts));off=sum(size([e for e in es if e[0].id not in mine]) for es in parts);wrong=sum(size([e for e in es if e[0].one and e[2]]) for es in parts)
    if whole and (off>whole*.6 or wrong>whole*.06): print('left out',kind,rel[1],rel[2],f'{whole/1000:.1f} km, {off/whole:.0%} beside its ways, {wrong/whole:.0%} against one-way');return None
    res=[]
    for es in parts:
        XY=[];Z=[];OF=[]
        for w,k,rev in es:
            i,j=w.on[k],w.on[k+1]+1;xy,z=w.xy[i:j],w.z[i:j]
            if rev: xy,z=xy[::-1],z[::-1]
            s_=1 if XY else 0;XY+=list(map(tuple,xy[s_:]));Z+=list(z[s_:]);OF+=[aside(w) if kind=='b' else 0]*len(xy[s_:])
        res.append((np.array(XY),np.array(Z),np.array(OF,float)))
    return inside(res,kind)
def along_ways(rel,kind):
    """course, when the ways of the relation make one line with nearly all its stops, otherwise None"""
    c=course(rel[4],kind);l=[i for i in rel[7] if i in terrain.stops]
    if len(c)!=1 or not l: return None
    h=[m for _,m in halts(c[0][1],l,20)];up=sum(b>a for a,b in zip(h,h[1:]));return c if len(h)>=len(l)*.85 and max(up,len(h)-1-up)>=(len(h)-1)*.9 else None
def halts(xy,l,reach):
    """stops of a relation close to a part of its line, in their order: [[id, metres], ...]"""
    g=LS_(xy);return [(i,g.project(PT_(terrain.stops[i][:2]))) for i in l if i in terrain.stops and g.distance(PT_(terrain.stops[i][:2]))<reach]
HERITAGE=('0','20','H') # museum trams, whose relations list ways in no order
RT_=[];LN_=[];ST_={};long_=set();cov=collections.Counter();count_=collections.Counter()
MAIN=[i for i,p in terrain.stops.items() if p[2].startswith('Poznań Główny')] # long-distance trains without stops in their relations
def put(kind,rel,L,xy,z,k):
    _,ref,name,net,ids,id_,tags,stops=rel;l=halts(xy,stops,15 if kind=='b' else 9)
    if kind=='p' and not l: l=halts(xy,MAIN,4)[:1]
    if kind!='p' and len(l)<4 or kind=='t' and L>1000*len(l): return # a tram that passes so few stops goes round something that is not in the relation
    up=sum(np.sign(b[1]-a[1]) for a,b in zip(l,l[1:]))
    if up<0: xy,z=xy[::-1],z[::-1] # listed from the last stop to the first
    kp=simp(xy,z,.2);RT_.append([kind,ref,*enc(xy[kp],z[kp])]);LN_.append(dict(id=f'route:{id_}'+(f'/{k}' if k else ''),ends=[tags.get('from',''),tags.get('to','')],color=tags.get('colour','').lower(),night=int('Night' in name),stops=[ST_.setdefault(i,len(ST_)) for i,_ in l]));count_[kind,'lines']+=1;count_[kind,'km']+=L/1000;count_[kind,'stops']+=len(l)
def ends_apart(a,b): return np.hypot(*(a[1][-1]-b[1][0]))+np.hypot(*(a[1][0]-b[1][-1]))<np.hypot(*(a[1][0]-b[1][0]))+np.hypot(*(a[1][-1]-b[1][-1]))
# many tracks have no one-way tag, but nearly all trams use them in one direction
for rel in terrain.rel:
    if rel[0]=='tram': led(rel,'t')
TR_=[w for w in USE if w.c==9];seg_=[(p,q,w.id) for w in TR_ for p,q in zip(w.xy,w.xy[1:]) if np.hypot(*(q-p))>.5];mid_=cKDTree([(p+q)/2 for p,q,_ in seg_])
def side_of(w):
    """1 when the other track of a street is mostly to the left of this one, which is then used along its points, -1 to the right"""
    n=0
    for p,q in zip(w.xy,w.xy[1:]):
        d=q-p;l=np.hypot(*d);m=(p+q)/2
        if l<.5: continue
        for k in mid_.query_ball_point(m,40):
            a,b,i=seg_[k];e=b-a;t=np.clip(((m-a)@e)/(e@e),0,1);c=a+e*t-m;v=(c[0]*d[1]-c[1]*d[0])/l # positive = left, because z goes south
            if i!=w.id and abs(d@e)/l/np.hypot(*e)>.97 and 2<abs(v)<5 and abs(c@d)/l<.5: n+=l*np.sign(v)
    return np.sign(n)
for w in TR_:
    a,b=flows_[w.id,False],flows_[w.id,True];v=side_of(w)
    if w.one: continue
    if a+b>3 and max(a,b)>2*min(a,b): v=1 if a>b else -1
    if v: against_.add((w.id,v>0))
print('tracks with one direction',len(against_),'of',len(TR_))
for kind,rts in(('t',('tram',)),('b',('bus',))):
    by_ref=collections.defaultdict(list)
    for rel in terrain.rel:
        if rel[0] in rts and rel[3] not in('Flixbus','Eurolines') and rel[1] not in HERITAGE and rel[6].get('state') in(None,'connection'):
            c=kind=='b' and along_ways(rel,kind) or led(rel,kind)
            if kind=='b': count_['b','as listed']+=c is not None and len(c)==1
            if c==[]: c=course(rel[4],kind)
            if c: by_ref[rel[3],rel[1]].append((sum(p[0] for p in c),c,rel))
    for key in sorted(by_ref,key=str):
        # the longest variant and the longest one of those that go the other way
        l=sorted(by_ref[key],key=lambda a:(-a[0],a[2][5]));main=l[0];big=lambda a:max(a[1],key=lambda p:p[0]);back=next((a for a in l[1:] if ends_apart(big(main),big(a))),None)
        for a in(main,back):
            if a:
                for k,(L,xy,z) in enumerate(a[1]): put(kind,a[2],L,xy,z,k)
# trains: relations of long journeys share most tracks, so only those that add something
c=[(L,xy,z,rel,k) for rel in terrain.rel if rel[0] in('train','light_rail') for k,(L,xy,z) in enumerate(course(rel[4],'p'))];c.sort(key=lambda a:-a[0]);n=0
for L,xy,z,rel,k in c:
    ids=rel[4]
    if sum(1 for i in ids if cov[i]<2)/len(ids)<.12 or n>=16: continue
    for i in ids: cov[i]+=1
    put('p',rel,L,xy,z,k);n+=1
print('lines',{k:round(v) for k,v in count_.items()},'stops',len(ST_),flush=True)
stops_=[[f'stop:{i}',terrain.stops[i][2],round(terrain.stops[i][0]*10),round(terrain.stops[i][1]*10)] for i in ST_]
json.dump(dict(stops=stops_,routes=LN_),open(f'{OUT}/transit.json','w'),separators=(',',':'),ensure_ascii=False)
