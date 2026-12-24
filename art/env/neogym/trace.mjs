// Daylight and lamplight inside the hall. A bounding hierarchy over the whole place is shared by three worker
// threads; every point gathers a hemisphere of rays, twice, so sun on the floor warms the ceiling above it.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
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
    this.order=order;this.stack=new Int32Array(160);this.count=n;this.at=-1;this.u=this.v=0;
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
        if(t>1e-4&&t<best){best=t;this.at=i;this.u=u;this.v=v;if(any)return t;}
      }
    }
    return best;
  }
}

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>{const l=Math.hypot(...a);return a.map(v=>v/l);};
const cosine=count=>Array.from({length:count},(_,i)=>{const u=(i+.5)/count,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
export function disc(d,degrees,count){
  const a=norm([d[2],0,-d[0]]),b=[d[1]*a[2]-d[2]*a[1],d[2]*a[0]-d[0]*a[2],d[0]*a[1]-d[1]*a[0]],r=Math.tan(degrees*Math.PI/180);
  return Array.from({length:count},(_,i)=>{const t=i*2.399963,s=r*Math.sqrt((i+.5)/count);return norm([0,1,2].map(k=>d[k]+a[k]*Math.cos(t)*s+b[k]*Math.sin(t)*s));});
}

if(!isMainThread){
  const {soup,facade,rest,plan}=workerData,world=new Tracer(soup.tri),front=new Tracer(facade),inner=new Tracer(rest);
  const {sun,lamps,SUNLIGHT,rays:RAYS}=plan,wide=disc(sun,.62,plan.sunRays);
  const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
  // What a ray meets outside: morning sky, warm under the sun, and the bay below it.
  const flat=norm([sun[0],0,sun[2]]);
  const sky=(d,out)=>{
    const up=Math.max(0,d[1]),t=Math.max(0,d[0]*flat[0]+d[2]*flat[2]),w=t**6*Math.exp(-up*3);
    if(d[1]<0){out[0]=.17+.10*w;out[1]=.215+.07*w;out[2]=.245+.02*w;out[3]=.012;out[4]=.018;out[5]=.036;return;}
    const k=smooth(0,.7,up);out[0]=.66-.36*k+.62*w;out[1]=.72-.26*k+.44*w;out[2]=.80-.06*k+.16*w;
    out[3]=.026-.012*k;out[4]=.036-.008*k;out[5]=.066+.004*k;
  };
  const frame=n=>{const a=Math.abs(n[1])>.9?norm([0,n[2],-n[1]]):norm([n[2],0,-n[0]]);return [a,[n[1]*a[2]-n[2]*a[1],n[2]*a[0]-n[0]*a[2],n[0]*a[1]-n[1]*a[0]]];};
  const share=(t,o,rays)=>{let s=0;for(const d of rays)if(t.cast(o[0],o[1],o[2],d[0],d[1],d[2],140,true)>=140)s++;return s/rays.length;};
  function direct(o,n,out){
    for(const l of lamps){
      const x=l.at[0]-o[0],y=l.at[1]-o[1],z=l.at[2]-o[2],q=x*x+y*y+z*z;if(q>l.reach*l.reach)continue;
      const r=Math.sqrt(q),c=(x*n[0]+y*n[1]+z*n[2])/r;if(c<=0)continue;
      let g=l.power*c/(q+.12)*(1-(q/(l.reach*l.reach))**2);
      if(l.aim){const f=-(x*l.aim[0]+y*l.aim[1]+z*l.aim[2])/r;g*=l.spread+(1-l.spread)*Math.max(0,f)**(l.focus??1);}
      if(g<.0012)continue;
      const clear=l.clear??.12;if(r>clear+.02&&world.cast(o[0],o[1],o[2],x/r,y/r,z/r,r-clear,true)<r-clear)continue;
      for(let k=0;k<3;k++)out[k]+=g*l.tint[k];
    }
  }
  const {ids,col,kind,mark}=soup,light=new Float32Array(6);
  /** Mean light over the hemisphere: day in 0-2, night in 3-5, openness in 6. */
  function gather(o,n,rays,last,out){
    const [a,b]=frame(n);out.fill(0);let open=0;
    for(const [x,y,z] of rays){
      const dx=a[0]*x+b[0]*y+n[0]*z,dy=a[1]*x+b[1]*y+n[1]*z,dz=a[2]*x+b[2]*y+n[2]*z,t=world.cast(o[0],o[1],o[2],dx,dy,dz,220);
      open+=Math.sqrt(Math.min(1,t/1.6));
      if(t>=220){sky([dx,dy,dz],light);for(let k=0;k<6;k++)out[k]+=light[k];continue;}
      const at=world.at,u=world.u,v=world.v,tri=world.order[at]*3,i0=ids[tri],i1=ids[tri+1],i2=ids[tri+2],w=1-u-v,s=at*9,T=world.tri,E=kind[i0];
      if(E===12){out[0]+=.62;out[1]+=.80;out[2]+=1.02;out[3]+=.010;out[4]+=.017;out[5]+=.036;continue;} // Skylight pane.
      if(E===8){const g=mark[i0];out[0]+=.5*g;out[1]+=.45*g;out[2]+=.38*g;continue;}
      let nx=T[s+4]*T[s+8]-T[s+5]*T[s+7],ny=T[s+5]*T[s+6]-T[s+3]*T[s+8],nz=T[s+3]*T[s+7]-T[s+4]*T[s+6];const l=Math.hypot(nx,ny,nz);nx/=l;ny/=l;nz/=l;
      if(nx*dx+ny*dy+nz*dz>0){nx=-nx;ny=-ny;nz=-nz;}
      const c=nx*sun[0]+ny*sun[1]+nz*sun[2];let lit=0;
      if(c>0&&world.cast(o[0]+dx*t+nx*.01,o[1]+dy*t+ny*.01,o[2]+dz*t+nz*.01,sun[0],sun[1],sun[2],140,true)>=140)lit=c;
      for(let k=0;k<3;k++){
        const p=col[i0*3+k];
        out[k]+=p*(lit*SUNLIGHT[k]+w*last[i0*8+k]+u*last[i1*8+k]+v*last[i2*8+k]);
        out[3+k]+=p*(w*last[i0*8+4+k]+u*last[i1*8+4+k]+v*last[i2*8+4+k]);
      }
      if(E===6&&mark[i0]>.05){const g=mark[i0];out[0]+=.50*g;out[1]+=.52*g;out[2]+=.50*g;} // Blinds glow with the light behind them.
    }
    for(let k=0;k<6;k++)out[k]/=rays.length;out[6]=open/rays.length;
  }
  const res=new Float32Array(7),lamp=new Float32Array(3),sets={};for(const c of [16,24,40,64,96,128])sets[c]=cosine(c);
  parentPort.on('message',job=>{
    const {from,to,points,last,next,rays,wantSun}=job;
    for(let i=from;i<to;i++){
      const n=[points[i*6+3],points[i*6+4],points[i*6+5]],o=[points[i*6]+n[0]*.012,points[i*6+1]+n[1]*.012,points[i*6+2]+n[2]*.012];
      gather(o,n,sets[rays],last,res);lamp.fill(0);direct(o,n,lamp);
      for(let k=0;k<3;k++){next[i*8+k]=res[k];next[i*8+4+k]=res[3+k]+lamp[k];}
      next[i*8+7]=res[6];
      if(wantSun)next[i*8+3]=dot(n,sun)>-.25?share(o[0]<-10.6?world:inner,o,wide):0;
      else if(job.mask){next[i*8+3]=share(front,o,wide);}
    }
    parentPort.postMessage(job.id);
  });
}

const shared=a=>{const s=new a.constructor(new SharedArrayBuffer(a.byteLength));s.set(a);return s;};
export class Lights {
  constructor(soup,facade,rest,plan,threads=3){
    this.soup=Object.fromEntries(Object.entries(soup).map(([k,v])=>[k,shared(v)]));
    this.workers=Array.from({length:threads},()=>new Worker(new URL(import.meta.url),{workerData:{soup:this.soup,facade:shared(facade),rest:shared(rest),plan}}));
    this.id=0;this.done=new Map();
    for(const w of this.workers){w.on('message',id=>this.done.get(id)?.(w));w.on('error',e=>{console.error(e);process.exit(1);});}
  }
  static block(n){return new Float32Array(new SharedArrayBuffer(n*4));}
  /** points: x y z nx ny nz each. Result: day rgb, sun, night rgb, openness each. */
  async run(points,last,options){
    const n=points.length/6,P=shared(points),next=Lights.block(n*8),size=Math.max(64,Math.min(4000,Math.ceil(n/90)));let at=0;
    await Promise.all(this.workers.map(w=>new Promise(end=>{
      const step=()=>{if(at>=n)return end();const id=++this.id,from=at;at=Math.min(n,at+size);this.done.set(id,()=>{this.done.delete(id);step();});w.postMessage({id,from,to:at,points:P,last,next,...options});};step();})));
    return next;
  }
  close(){for(const w of this.workers)void w.terminate();}
}
