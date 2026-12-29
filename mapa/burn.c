#include <math.h>
/* wpalanie pasów dróg i torów w teren: L/U = ograniczenia od nasypów i wykopów, N = najbliższy pas */
void burn(int n,double*S,int G,double x0,double q,float*L,float*U,float*N,float*D,double sl){
 for(int k=0;k<n;k++){double*s=S+k*8,ax=s[0],az=s[1],ay=s[2],bx=s[3],bz=s[4],by=s[5],hw=s[6],R=s[7]+hw;
  double dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz;if(l2<1e-6)l2=1e-6;
  int i0=(int)floor(((ax<bx?ax:bx)-R-x0)/q),i1=(int)ceil(((ax>bx?ax:bx)+R-x0)/q),j0=(int)floor(((az<bz?az:bz)-R-x0)/q),j1=(int)ceil(((az>bz?az:bz)+R-x0)/q);
  if(i0<0)i0=0;if(j0<0)j0=0;if(i1>=G)i1=G-1;if(j1>=G)j1=G-1;
  for(int j=j0;j<=j1;j++)for(int i=i0;i<=i1;i++){double X=x0+i*q-ax,Z=x0+j*q-az,t=(X*dx+Z*dz)/l2;if(t<0)t=0;if(t>1)t=1;double ex=X-t*dx,ez=Z-t*dz,d=sqrt(ex*ex+ez*ez);if(d>R)continue;
   double y=ay+(by-ay)*t,e=d>hw?d-hw:0;long c=(long)j*G+i;float lo=y-sl*e,hi=y+sl*e;if(lo>L[c])L[c]=lo;if(hi<U[c])U[c]=hi;float nd=d/hw;if(d<=hw){if(D[c]>1||y<N[c]-.7||(y<N[c]+.7&&nd<D[c])){D[c]=nd;N[c]=y;}}}}
}
/* uskok wzdłuż linii: niżej po prawej stronie (mury oporowe, skarpy) */
void step(int n,double*S,int G,double x0,double q,float*A,float*W){
 for(int k=0;k<n;k++){double*s=S+k*6,ax=s[0],az=s[1],bx=s[2],bz=s[3],h=s[4],R=s[5],dx=bx-ax,dz=bz-az,l2=dx*dx+dz*dz;if(l2<1e-6)continue;
  int i0=(int)floor(((ax<bx?ax:bx)-R-x0)/q),i1=(int)ceil(((ax>bx?ax:bx)+R-x0)/q),j0=(int)floor(((az<bz?az:bz)-R-x0)/q),j1=(int)ceil(((az>bz?az:bz)+R-x0)/q);
  if(i0<0)i0=0;if(j0<0)j0=0;if(i1>=G)i1=G-1;if(j1>=G)j1=G-1;double l=sqrt(l2);
  for(int j=j0;j<=j1;j++)for(int i=i0;i<=i1;i++){double X=x0+i*q-ax,Z=x0+j*q-az,t=(X*dx+Z*dz)/l2;if(t<0)t=0;if(t>1)t=1;double ex=X-t*dx,ez=Z-t*dz,d=sqrt(ex*ex+ez*ez);if(d>=R)continue;
   double side=(dx*Z-dz*X)/l;/* >0: prawa (oś z w dół mapy) */long c=(long)j*G+i;if(d<W[c]){W[c]=d;A[c]=(side>0?-h:h)*(1-d/R);}}}
}
