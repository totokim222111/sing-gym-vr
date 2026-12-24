// Flat bounding hierarchy for the light and visibility bakes. One stack, no allocation per ray.
export class Tracer {
  constructor(pos){
    const n=pos.length/9;this.pos=Float64Array.from(pos);this.order=new Uint32Array(n);
    this.centre=new Float32Array(n*3);
    for(let i=0;i<n;i++){this.order[i]=i;for(let k=0;k<3;k++)this.centre[i*3+k]=(pos[i*9+k]+pos[i*9+3+k]+pos[i*9+6+k])/3;}
    this.box=new Float32Array(n*12+64);this.a=new Int32Array(n*2+16);this.b=new Int32Array(n*2+16);this.count=0;
    this.split(0,n);this.stack=new Int32Array(128);
    // Triangles in leaf order, as an origin and two edges.
    this.tri=new Float64Array(n*9);
    for(let i=0;i<n;i++){const s=this.order[i]*9,p=this.pos;for(let k=0;k<3;k++){this.tri[i*9+k]=p[s+k];this.tri[i*9+3+k]=p[s+3+k]-p[s+k];this.tri[i*9+6+k]=p[s+6+k]-p[s+k];}}
  }
  split(from,to){
    const id=this.count++,{order,centre,pos,box}=this;
    let x0=1e9,y0=1e9,z0=1e9,x1=-1e9,y1=-1e9,z1=-1e9;const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
    for(let i=from;i<to;i++){
      const s=order[i]*9,c=order[i]*3;
      for(let v=0;v<9;v+=3){const x=pos[s+v],y=pos[s+v+1],z=pos[s+v+2];if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;}
      for(let k=0;k<3;k++){const v=centre[c+k];if(v<lo[k])lo[k]=v;if(v>hi[k])hi[k]=v;}
    }
    box.set([x0-1e-4,y0-1e-4,z0-1e-4,x1+1e-4,y1+1e-4,z1+1e-4],id*6);
    if(to-from<=4){this.a[id]=from;this.b[id]=-to;return id;}
    const axis=hi[0]-lo[0]>=hi[1]-lo[1]&&hi[0]-lo[0]>=hi[2]-lo[2]?0:hi[1]-lo[1]>=hi[2]-lo[2]?1:2,cut=(lo[axis]+hi[axis])/2;
    let i=from,j=to-1;
    while(i<=j){if(centre[order[i]*3+axis]<cut)i++;else{const t=order[i];order[i]=order[j];order[j]=t;j--;}}
    if(i===from||i===to)i=(from+to)>>1;
    this.a[id]=this.split(from,i);this.b[id]=this.split(i,to);return id;
  }
  /** Distance to a hit below `limit`, or `limit`. With `any` the first hit ends the search. */
  cast(ox,oy,oz,dx,dy,dz,limit,any=false){
    const ix=1/(dx||1e-12),iy=1/(dy||1e-12),iz=1/(dz||1e-12),{box,a,b,stack,tri}=this;
    let best=limit,top=0;stack[top++]=0;this.hit=-1;
    while(top){
      const id=stack[--top],s=id*6;
      const ax=(box[s]-ox)*ix,bx=(box[s+3]-ox)*ix,ay=(box[s+1]-oy)*iy,by=(box[s+4]-oy)*iy,az=(box[s+2]-oz)*iz,bz=(box[s+5]-oz)*iz;
      const t0=Math.max(Math.min(ax,bx),Math.min(ay,by),Math.min(az,bz),0),t1=Math.min(Math.max(ax,bx),Math.max(ay,by),Math.max(az,bz),best);
      if(t0>t1)continue;
      if(b[id]>=0){stack[top++]=a[id];stack[top++]=b[id];continue;}
      for(let i=a[id],e=-b[id];i<e;i++){
        const q=i*9,e1x=tri[q+3],e1y=tri[q+4],e1z=tri[q+5],e2x=tri[q+6],e2y=tri[q+7],e2z=tri[q+8];
        const hx=dy*e2z-dz*e2y,hy=dz*e2x-dx*e2z,hz=dx*e2y-dy*e2x,det=e1x*hx+e1y*hy+e1z*hz;
        if(det<1e-12&&det>-1e-12)continue;
        const f=1/det,sx=ox-tri[q],sy=oy-tri[q+1],sz=oz-tri[q+2],u=f*(sx*hx+sy*hy+sz*hz);if(u<0||u>1)continue;
        const rx=sy*e1z-sz*e1y,ry=sz*e1x-sx*e1z,rz=sx*e1y-sy*e1x,v=f*(dx*rx+dy*ry+dz*rz);if(v<0||u+v>1)continue;
        const t=f*(e2x*rx+e2y*ry+e2z*rz);
        if(t>1e-4&&t<best){best=t;this.hit=this.order[i];if(any)return best;}
      }
    }
    return best;
  }
  clear(ox,oy,oz,dx,dy,dz,limit){return this.cast(ox,oy,oz,dx,dy,dz,limit,true)>=limit;}
}
