// Flat bounding hierarchy over a triangle soup: one million shadow or distance rays a second is enough here.
const LEAF=5;
export class Tracer {
  constructor(pos){
    const n=pos.length/9|0,order=new Uint32Array(n),centre=new Float32Array(n*3),box=new Float32Array(n*6);
    for(let i=0;i<n;i++){
      order[i]=i;
      for(let k=0;k<3;k++){
        const a=pos[i*9+k],b=pos[i*9+3+k],c=pos[i*9+6+k];
        box[i*6+k]=Math.min(a,b,c)-1e-4;box[i*6+3+k]=Math.max(a,b,c)+1e-4;centre[i*3+k]=(a+b+c)/3;
      }
    }
    const nodes=[],links=[];
    const split=(from,to)=>{
      const id=links.length/2;nodes.push(1e9,1e9,1e9,-1e9,-1e9,-1e9);links.push(0,0);
      const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
      for(let i=from;i<to;i++){
        const t=order[i];
        for(let k=0;k<3;k++){
          nodes[id*6+k]=Math.min(nodes[id*6+k],box[t*6+k]);nodes[id*6+3+k]=Math.max(nodes[id*6+3+k],box[t*6+3+k]);
          lo[k]=Math.min(lo[k],centre[t*3+k]);hi[k]=Math.max(hi[k],centre[t*3+k]);
        }
      }
      if(to-from<=LEAF){links[id*2]=-1-from;links[id*2+1]=to;return id;}
      // Binned surface-area split.
      let best=1e30,axis=0,at=0;const BINS=12;
      for(let k=0;k<3;k++){
        const size=hi[k]-lo[k];if(size<1e-6)continue;
        const bins=Array.from({length:BINS},()=>[0,1e9,1e9,1e9,-1e9,-1e9,-1e9]);
        for(let i=from;i<to;i++){
          const t=order[i],b=bins[Math.min(BINS-1,(centre[t*3+k]-lo[k])/size*BINS|0)];b[0]++;
          for(let j=0;j<3;j++){b[1+j]=Math.min(b[1+j],box[t*6+j]);b[4+j]=Math.max(b[4+j],box[t*6+3+j]);}
        }
        const area=b=>{const x=b[4]-b[1],y=b[5]-b[2],z=b[6]-b[3];return b[0]?x*y+y*z+z*x:0;};
        const join=(a,b)=>[a[0]+b[0],Math.min(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3]),Math.max(a[4],b[4]),Math.max(a[5],b[5]),Math.max(a[6],b[6])];
        const right=[];let r=[0,1e9,1e9,1e9,-1e9,-1e9,-1e9];
        for(let i=BINS-1;i>0;i--){r=join(r,bins[i]);right[i]=area(r)*r[0];}
        let l=[0,1e9,1e9,1e9,-1e9,-1e9,-1e9];
        for(let i=0;i<BINS-1;i++){l=join(l,bins[i]);const cost=area(l)*l[0]+right[i+1];if(cost<best&&l[0]&&l[0]<to-from){best=cost;axis=k;at=lo[k]+size*(i+1)/BINS;}}
      }
      let mid=from;
      if(best<1e30){
        for(let i=from;i<to;i++)if(centre[order[i]*3+axis]<at){const t=order[i];order[i]=order[mid];order[mid++]=t;}
      }
      if(mid<=from||mid>=to)mid=(from+to)>>1;
      links[id*2]=split(from,mid);links[id*2+1]=split(mid,to);return id;
    };
    split(0,n);
    this.nodes=new Float32Array(nodes);this.links=new Int32Array(links);
    // Triangles in visiting order: corner and two edges.
    this.tri=new Float32Array(n*9);
    for(let i=0;i<n;i++){const s=order[i]*9;for(let k=0;k<3;k++){this.tri[i*9+k]=pos[s+k];this.tri[i*9+3+k]=pos[s+3+k]-pos[s+k];this.tri[i*9+6+k]=pos[s+6+k]-pos[s+k];}}
    this.stack=new Int32Array(128);this.count=n;
  }
  /** Distance to the first surface, or `limit`. With `any` the first hit found ends the search. */
  cast(ox,oy,oz,dx,dy,dz,limit=1e4,any=false){
    const {nodes,links,tri,stack}=this;
    const ix=1/(dx||1e-12),iy=1/(dy||1e-12),iz=1/(dz||1e-12);let top=1,best=limit;stack[0]=0;
    while(top){
      const id=stack[--top],b=id*6;
      const x0=(nodes[b]-ox)*ix,x1=(nodes[b+3]-ox)*ix,y0=(nodes[b+1]-oy)*iy,y1=(nodes[b+4]-oy)*iy,z0=(nodes[b+2]-oz)*iz,z1=(nodes[b+5]-oz)*iz;
      const near=Math.max(Math.min(x0,x1),Math.min(y0,y1),Math.min(z0,z1),0),far=Math.min(Math.max(x0,x1),Math.max(y0,y1),Math.max(z0,z1),best);
      if(near>far)continue;
      const l=links[id*2],r=links[id*2+1];
      if(l>=0){
        const axis=Math.abs(dx)>Math.abs(dy)?(Math.abs(dx)>Math.abs(dz)?0:2):(Math.abs(dy)>Math.abs(dz)?1:2),d=axis===0?dx:axis===1?dy:dz;
        const first=(nodes[l*6+axis]+nodes[l*6+3+axis]<nodes[r*6+axis]+nodes[r*6+3+axis])===(d>0);
        stack[top++]=first?r:l;stack[top++]=first?l:r;continue;
      }
      for(let i=-1-l;i<r;i++){
        const s=i*9,ax=tri[s+3],ay=tri[s+4],az=tri[s+5],bx=tri[s+6],by=tri[s+7],bz=tri[s+8];
        const hx=dy*bz-dz*by,hy=dz*bx-dx*bz,hz=dx*by-dy*bx,a=ax*hx+ay*hy+az*hz;
        if(a>-1e-12&&a<1e-12)continue;
        const f=1/a,qx=ox-tri[s],qy=oy-tri[s+1],qz=oz-tri[s+2],u=f*(qx*hx+qy*hy+qz*hz);if(u<0||u>1)continue;
        const rx=qy*az-qz*ay,ry=qz*ax-qx*az,rz=qx*ay-qy*ax,v=f*(dx*rx+dy*ry+dz*rz);if(v<0||u+v>1)continue;
        const t=f*(bx*rx+by*ry+bz*rz);
        if(t>1e-4&&t<best){best=t;if(any)return t;}
      }
    }
    return best;
  }
}
