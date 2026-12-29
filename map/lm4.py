import pickle,math
from PIL import Image,ImageDraw
B,Pn=pickle.load(open('lm.pkl','rb'))
def plan(n,x0,z0,r,S):
    im=Image.new('RGB',(1000,1000),'white');d=ImageDraw.Draw(im);k=500/r;P=lambda x,z:(500+(x-x0)*k,500+(z-z0)*k)
    for g,t,i,w in B:
        if not('building' in t or 'building:part' in t): continue
        c=g.centroid
        if abs(c.x-x0)>r*1.2 or abs(c.y-z0)>r*1.2: continue
        for q in g.geoms:
            d.polygon([P(*p) for p in q.exterior.coords],outline='red' if 'building:part' in t else 'black',fill=None if 'building:part' in t else '#e8e0d0')
            for h in q.interiors: d.polygon([P(*p) for p in h.coords],outline='black',fill='white')
        if 'building' in t: d.text(P(c.x-2,c.y),str(i)[-4:]+' '+t.get('addr:housenumber','')+'/'+t.get('building:levels','?'),fill='blue')
    for g in range(-int(r),int(r)+1,S):
        d.text((500+g*k,4),str(round(x0+g)),fill='green');d.text((2,500+g*k),str(round(z0+g)),fill='green')
        d.line((500+g*k,0,500+g*k,1000),fill='#cfe8cf');d.line((0,500+g*k,1000,500+g*k),fill='#cfe8cf')
    im.save('../tests/output/'+n+'.png')

