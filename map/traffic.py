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
exec(open('transit.py').read())
s_=json.dumps(dict(e=EG,t=RT_),separators=(',',':'),ensure_ascii=False);open(f'{OUT}/traffic.json','w').write(s_);print('traffic.json MB',len(s_)/1e6)
