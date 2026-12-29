os.makedirs(OUT,exist_ok=True)
byid={w.id:w for w in USE}
def enc(xy,z):
    a=np.column_stack([np.round(np.asarray(xy)*10),np.round(np.asarray(z)*100)]).astype(int);d=np.diff(a,axis=0,prepend=0);return d.ravel().tolist()
def simp(xy,z,tol=.3):
    # Douglas-Peucker in 3D with height weighted x3
    p=np.column_stack([xy,np.asarray(z)*3]);keep=np.zeros(len(p),bool);keep[[0,-1]]=True;st_=[(0,len(p)-1)]
    while st_:
        a,b=st_.pop()
        if b-a<2: continue
        v=p[b]-p[a];q=p[a+1:b]-p[a];t=np.clip(q@v/(v@v+1e-9),0,1);d=np.linalg.norm(q-t[:,None]*v,axis=1);i=int(d.argmax())
        if d[i]>tol: keep[a+1+i]=True;st_+=[(a,a+1+i),(a+1+i,b)]
    return np.nonzero(keep)[0]
# flags: class, 8 one-way, 16 and 32 traffic lights at the end and the start, lanes along << 6, lanes against << 9
gw=[w for w in USE if w.c<=3 and not w.cov];cnt=collections.Counter()
for w in gw:
    for k,n in enumerate(w.n): cnt[n]+=2 if k in(0,len(w.n)-1) else 1
sig=np.array(ND['traffic_signals'] or [(1e9,1e9)]);from scipy.spatial import cKDTree;SK=cKDTree(sig);nid={};NP=[];EG=[]
def node(n,p):
    if n not in nid: nid[n]=len(NP);NP.append(p)
    return nid[n]
for w in gw:
    onodes=w.n
    idx=w.on
    a=0
    for k in range(1,len(onodes)):
        if cnt[onodes[k]]>1 or k==len(onodes)-1:
            i0,i1=idx[a],idx[k]
            if i1>i0:
                xy,z=w.xy[i0:i1+1],w.z[i0:i1+1];a0=a;a=k
                if np.abs(xy).max()>R: continue
                L=float(np.hypot(*np.diff(xy,axis=0).T).sum())
                kp=simp(xy,z);pp=xy[kp];s1=SK.query_ball_point(xy[-1],26);s0=SK.query_ball_point(xy[0],26)
                def near_line(ix):
                    l=LineString(xy);return any(l.distance(Point(sig[i]))<2.5 for i in ix)
                EG.append([node(onodes[a0],tuple(xy[0])),node(onodes[k],tuple(xy[-1])),w.c+8*(1 if w.one else 0)+16*(1 if near_line(s1) else 0)+32*(1 if near_line(s0) else 0)+(min(7,lanes.S[w.id].f)<<6)+(min(7,lanes.S[w.id].b)<<9),round(w.w*10),*enc(pp,z[kp])])
            a=k
print('graph: junctions',len(NP),'segments',len(EG),flush=True)
def stitch(ids):
    out=[];cur=None;last=None
    for q,i in enumerate(ids):
        w=byid.get(i)
        if w is None or w.cov:
            if cur: out.append(cur)
            cur=None;last=None;continue
        a,b=w.n[0],w.n[-1]
        if cur is None:
            nx=byid.get(ids[q+1]) if q+1<len(ids) else None
            rev=nx is not None and a in(nx.n[0],nx.n[-1]) and b not in(nx.n[0],nx.n[-1]);cur=[]
        elif a==last: rev=False
        elif b==last: rev=True
        else: out.append(cur);cur=[];nx=byid.get(ids[q+1]) if q+1<len(ids) else None;rev=nx is not None and a in(nx.n[0],nx.n[-1]) and b not in(nx.n[0],nx.n[-1])
        if w.one and w.c<8 and rev and w.n[0]!=w.n[-1]: rev=True
        cur.append((w,rev));last=a if rev else b
    if cur: out.append(cur)
    return out
def poly(seq,kind):
    XY=[];Z=[];OF=[]
    for w,rev in seq:
        xy=w.xy[::-1] if rev else w.xy;z=w.z[::-1] if rev else w.z;o=0
        if kind=='b': o=(w.w/2-1.75 if w.w>6.2 else .6) if w.one else max(1.5,w.w/4 if w.w<9 else w.w/2-1.9)
        s_=1 if XY else 0;XY+=list(map(tuple,xy[s_:]));Z+=list(z[s_:]);OF+=[o]*len(xy[s_:])
    XY=np.array(XY);Z=np.array(Z);OF=np.array(OF)
    ok=(np.abs(XY).max(1)<R-20);runs=[];i=0
    while i<len(ok):
        if ok[i]:
            j=i
            while j<len(ok) and ok[j]: j+=1
            runs.append((i,j));i=j
        else: i+=1
    res=[]
    for i,j in runs:
        xy,z,o=XY[i:j],Z[i:j],OF[i:j]
        if len(xy)<4: continue
        if kind=='b':
            o=np.convolve(np.pad(o,2,'edge'),np.ones(5)/5,'valid');t=np.gradient(xy,axis=0);t/=np.hypot(*t.T)[:,None]+1e-9;xy=xy+np.column_stack([-t[:,1],t[:,0]])*o[:,None]
        L=float(np.hypot(*np.diff(xy,axis=0).T).sum())
        if L>900: res.append((L,xy,z))
    return res
RT_=[];cov=collections.Counter()
for kind,rts in(('t',('tram',)),('p',('train','light_rail')),('b',('bus',))):
    c=[]
    for rt,ref,name,net,ids in terrain.rel:
        if rt not in rts: continue
        for sq in stitch(ids):
            for L,xy,z in poly(sq,kind): c.append((L,xy,z,ref,[w.id for w,_ in sq]))
    c.sort(key=lambda a:-a[0]);n=0
    lim={'t':44,'p':16,'b':64}[kind]
    for L,xy,z,ref,ids in c:
        new=sum(1 for i in ids if cov[kind,i]<(2 if kind!='b' else 1))/len(ids)
        if new<(.12 if kind!='b' else .3) or n>=lim: continue
        for i in ids: cov[kind,i]+=1
        kp=simp(xy,z,.2);RT_.append([kind,ref,*enc(xy[kp],z[kp])]);n+=1
    print('routes',kind,'candidates',len(c),'chosen',n,flush=True)
s_=json.dumps(dict(e=EG,t=RT_),separators=(',',':'),ensure_ascii=False);open(f'{OUT}/traffic.json','w').write(s_);print('traffic.json MB',len(s_)/1e6)
