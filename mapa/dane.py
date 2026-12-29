# dane mostów z własnym modelem → mosty-dane.js
import json,math
M=json.load(open('md.json'));o_=[]
for k in M:
    for i,o in enumerate(M[k]):
        S,L=o['S'],o['L'];a,b=S[0],S[-1];D=math.dist(a[:2],b[:2]);u=((b[0]-a[0])/D,(b[1]-a[1])/D);m=((a[0]+b[0])/2,(a[1]+b[1])/2)
        n=k+(str(i) if len(M[k])>1 else '');T=[]
        for s,h in zip(S,o['h']):
            x,z=s[0]-m[0],s[1]-m[1];uu=x*u[0]+z*u[1];off=z*u[0]-x*u[1]
            T.append([round(uu,1),round(s[2],2),round(s[3]+off,1),round(s[4]+off,1),round(h,1)])
        o_.append(f"  {n}: {{ x: {m[0]:.1f}, z: {m[1]:.1f}, a: [{u[0]:.4f}, {u[1]:.4f}], T: {json.dumps(T,separators=(',',':'))} }},")
open('../gra/mosty-dane.js','w').write("// Mosty z własnym modelem: środek, oś i przekroje [u, wysokość jezdni, lewa krawędź, prawa krawędź, grunt], w metrach miasta.\nexport const MD = {\n"+'\n'.join(o_)+'\n};\n')
