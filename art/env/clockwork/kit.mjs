// Geometry kit for the clockwork garden: rounded blocks that share their corner vertices, turned
// and swept parts, toothed wheels, clipped plants, ray-traced light and a compact glTF writer.
import * as T from 'three';
import {Document,NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression,KHRMeshQuantization} from '@gltf-transform/extensions';
import {reorder} from '@gltf-transform/functions';
import {MeshoptEncoder} from 'meshoptimizer';
import {mkdir} from 'node:fs/promises';

/** Surface kinds read by src/environments/clockwork/finish.ts. */
export const KIND={stone:0,brass:1,iron:2,leaf:3,wood:4,slate:5,window:6,lamp:7,petal:8,copper:9,bird:10,sand:11,water:12,glass:13};
export const m=(hex,kind='stone',light=0)=>({hex,kind:KIND[kind],light});
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const lerp=(a,b,t)=>a+(b-a)*t;
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const step=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
export function seeded(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}
const linear=new T.Color();

export class Kit {
  /** detail: 2 at arm's length, 1 middle ground, 0 distant. */
  constructor(detail=2){this.detail=detail;this.pos=[];this.nor=[];this.col=[];this.kind=[];this.light=[];this.uv=[];this.idx=[];}
  get count(){return this.pos.length/3;}
  vertex(p,n,mat,uv){
    linear.set(mat.hex);const i=this.count;
    this.pos.push(...p);this.nor.push(...n);this.col.push(linear.r,linear.g,linear.b);
    this.kind.push(mat.kind);this.light.push(mat.light);this.uv.push(...uv);return i;
  }
  point(i){return this.pos.slice(i*3,i*3+3);}
  /** Triangle by index. `outside` fixes the winding. */
  face(a,b,c,outside){
    const p=this.point(a),n=cross(sub(this.point(b),p),sub(this.point(c),p));
    if(Math.hypot(...n)<1e-9)return;
    if(dot(n,outside)<0)this.idx.push(a,c,b);else this.idx.push(a,b,c);
  }
  /** Flat polygon in ring order. */
  flat(ring,mat,outside,uv){
    let n=unit(cross(sub(ring[1],ring[0]),sub(ring[2],ring[0])));if(dot(n,outside)<0)n=n.map(v=>-v);
    const a=Math.abs(n[1])>.7?[0,2]:Math.abs(n[0])>Math.abs(n[2])?[2,1]:[0,1];
    const at=ring.map((p,i)=>this.vertex(p,n,mat,uv?uv[i]:[p[a[0]],p[a[1]]]));
    for(let i=1;i+1<ring.length;i++)this.face(at[0],at[i],at[i+1],n);
    return this;
  }
  /** Block with softened arrises. Every corner has one vertex per face, so the bevel shades round. */
  box(w,h,d,at,mat,{bevel=.02,yaw=0,pitch=0,roll=0,bottom=false,taper=1,chip=0,random}={}){
    const H=[w/2,h/2,d/2],b=this.detail?Math.min(bevel,w*.3,h*.3,d*.3):0;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=([x,y,z])=>{const X=x*cr-y*sr,Y=x*sr+y*cr,V=Y*cp-z*sp,R=Y*sp+z*cp;return [X*cy+R*sy,V,-X*sy+R*cy];};
    const S=[-1,1],knock=new Map();
    for(const x of S)for(const y of S)for(const z of S)knock.set([x,y,z].join(),chip&&random?[0,1,2].map(()=>-random()*chip):[0,0,0]);
    const corner=(axis,s)=>{
      const k=knock.get(s.join()),t=s[1]>0?taper:1;
      const p=[0,1,2].map(i=>s[i]*(H[i]*(i===1?1:t)-(i===axis?0:b)+k[i]));
      const q=turn(p),n=[0,0,0];n[axis]=s[axis];
      const uv=axis===0?[p[2],p[1]]:axis===1?[p[0],p[2]]:[p[0],p[1]];
      return this.vertex([q[0]+at[0],q[1]+at[1],q[2]+at[2]],turn(n),mat,uv);
    };
    const skip=(axis,s)=>axis===1&&s[1]<0&&!bottom,ids=new Map();
    const id=(axis,s)=>{const key=axis+':'+s.join();if(!ids.has(key))ids.set(key,corner(axis,s));return ids.get(key);};
    for(let axis=0;axis<3;axis++)for(const s of S){
      const e=(axis+1)%3,f=(axis+2)%3,c=(t,u)=>{const v=[0,0,0];v[axis]=s;v[e]=t;v[f]=u;return v;};
      if(skip(axis,c(1,1)))continue;
      const out=[0,0,0];out[axis]=s;const o=turn(out),q=[c(-1,-1),c(1,-1),c(1,1),c(-1,1)].map(v=>id(axis,v));
      this.face(q[0],q[1],q[2],o);this.face(q[0],q[2],q[3],o);
    }
    if(!b)return this;
    for(let axis=0;axis<3;axis++){ // Edges run along `axis`.
      const e=(axis+1)%3,f=(axis+2)%3;
      for(const s of S)for(const t of S){
        const c=u=>{const v=[0,0,0];v[axis]=u;v[e]=s;v[f]=t;return v;};
        if(skip(1,c(1))&&(e===1||f===1))continue;
        const out=[0,0,0];out[e]=s;out[f]=t;const o=turn(out),q=[id(e,c(-1)),id(e,c(1)),id(f,c(1)),id(f,c(-1))];
        this.face(q[0],q[1],q[2],o);this.face(q[0],q[2],q[3],o);
      }
    }
    for(const x of S)for(const y of S)for(const z of S)if(y>0||bottom)this.face(id(0,[x,y,z]),id(1,[x,y,z]),id(2,[x,y,z]),turn([x,y,z]));
    return this;
  }
  /** Turned part about a vertical axis; profile angles sharper than `crease` stay crisp. */
  lathe(profile,at,mat,sides=12,{crease=.6,squash=1,turn=0,arc=2*Math.PI,axis}={}){
    const n=Math.max(4,this.detail===2?sides:this.detail?Math.round(sides*.7):Math.round(sides*.5)),out=profile.slice(0,-1).map(([r,y],i)=>unit([profile[i+1][1]-y,r-profile[i+1][0],0]));
    const place=axis?((x,y,z)=>{const d=unit(axis),a=unit(cross(Math.abs(d[1])>.9?[1,0,0]:[0,1,0],d)),c=cross(d,a);return [0,1,2].map(k=>a[k]*x+d[k]*y+c[k]*z);}):(x,y,z)=>[x,y,z];
    let run=0;const girth=Math.max(...profile.map(p=>p[0])); // One girth for all rings: a changing one would shear the grain.
    const ring=(j,normal)=>Array.from({length:n+1},(_,i)=>{
      const a=turn+arc*i/n,[r,y]=profile[j],s=Math.sin(a),c=Math.cos(a),p=place(r*s,y,r*c*squash);
      return this.vertex([at[0]+p[0],at[1]+p[1],at[2]+p[2]],unit(place(normal[0]*s,normal[1],normal[0]*c)),mat,[a*girth,run]);
    });
    let below;
    for(let j=0;j+1<profile.length;j++){
      const prev=out[j-1],next=out[j+1],soft=(a,b)=>b&&dot(a,b)>Math.cos(crease)?unit([a[0]+b[0],a[1]+b[1],0]):a;
      if(!below||!prev||dot(out[j],prev)<=Math.cos(crease))below=ring(j,soft(out[j],prev));
      run+=Math.hypot(profile[j+1][0]-profile[j][0],profile[j+1][1]-profile[j][1]);
      const above=ring(j+1,soft(out[j],next));
      for(let i=0;i<n;i++){
        const a=turn+arc*(i+.5)/n,o=place(out[j][0]*Math.sin(a),out[j][1],out[j][0]*Math.cos(a));
        if(profile[j][0]>1e-4)this.face(below[i],below[i+1],above[i+1],o);
        if(profile[j+1][0]>1e-4)this.face(below[i],above[i+1],above[i],o);
      }
      below=above;
    }
    return this;
  }
  /** Round section along a path, with a frame that does not twist. */
  tube(path,r,mat,sides=6,{cap=false,closed=false}={}){
    const n=Math.max(3,this.detail===2?sides:this.detail?Math.min(sides,5):3),N=path.length,radius=typeof r==='function'?r:()=>r;
    let side;let run=0;const rings=[];
    for(let i=0;i<N;i++){
      const d=unit(sub(path[closed?(i+1)%N:Math.min(N-1,i+1)],path[closed?(i+N-1)%N:Math.max(0,i-1)]));
      side=side?unit(sub(side,d.map(v=>v*dot(side,d)))):unit(cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0]));
      const up=cross(side,d);if(i)run+=Math.hypot(...sub(path[i],path[i-1]));
      rings.push(Array.from({length:n+1},(_,j)=>{const a=2*Math.PI*j/n,c=Math.cos(a),s=Math.sin(a),v=[0,1,2].map(k=>side[k]*c+up[k]*s);
        return this.vertex(path[i].map((p,k)=>p+v[k]*radius(i/(N-1))),v,mat,[a*radius(0),run]);}));
    }
    const link=(A,B)=>{for(let j=0;j<n;j++){const o=[0,1,2].map(k=>this.nor[A[j]*3+k]+this.nor[A[j+1]*3+k]);this.face(A[j],A[j+1],B[j+1],o);this.face(A[j],B[j+1],B[j],o);}};
    for(let i=0;i+1<N;i++)link(rings[i],rings[i+1]);
    if(closed)link(rings[N-1],rings[0]);
    if(cap)for(const [ring,s] of [[rings[0],-1],[rings[N-1],1]]){const i=s<0?0:N-1,d=unit(sub(path[Math.min(N-1,i+1)],path[Math.max(0,i-1)])).map(v=>v*s);this.flat(ring.slice(0,n).map(v=>this.point(v)),mat,d);}
    return this;
  }
  bar(a,b,r,mat,sides=6){return this.tube([a,b],r,mat,sides);}
  /** Smooth sheet. fn(u,v) is a point; `both` closes the back for one-sided materials. */
  sheet(fn,nu,nv,mat,uv,outside,both=false){
    const e=.004,ids=[];
    for(let j=0;j<=nv;j++)for(let i=0;i<=nu;i++){
      const u=i/nu,v=j/nv,a=sub(fn(Math.min(1,u+e),v),fn(Math.max(0,u-e),v)),b=sub(fn(u,Math.min(1,v+e)),fn(u,Math.max(0,v-e)));
      let n=unit(cross(a,b));const o=typeof outside==='function'?outside(u,v):outside;if(dot(n,o)<0)n=n.map(x=>-x);
      ids.push(this.vertex(fn(u,v),n,mat,uv?uv(u,v):[u,v]));
    }
    const base=ids[0],w=nu+1;
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
      const q=[base+j*w+i,base+j*w+i+1,base+(j+1)*w+i+1,base+(j+1)*w+i],o=[0,1,2].map(k=>q.reduce((s,v)=>s+this.nor[v*3+k],0));
      this.face(q[0],q[1],q[2],o);this.face(q[0],q[2],q[3],o);
    }
    if(both){
      const back=ids.map(i=>this.vertex(this.point(i),this.nor.slice(i*3,i*3+3).map(x=>-x),mat,this.uv.slice(i*2,i*2+2))),d=back[0]-base;
      for(let i=this.idx.length-nu*nv*6,end=this.idx.length;i<end;i+=3)this.idx.push(this.idx[i]+d,this.idx[i+2]+d,this.idx[i+1]+d);
    }
    return this;
  }
  /** Copy another part in, turned, scaled and tinted. */
  add(part,{x=0,y=0,z=0,yaw=0,scale=1,tint=1,roll=0,pitch=0}={}){
    const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll),base=this.count,k=typeof scale==='number'?[scale,scale,scale]:scale;
    const turn=(a,b,d)=>{const X=a*cr-b*sr,Y=a*sr+b*cr,V=Y*cp-d*sp,R=Y*sp+d*cp;return [X*c+R*s,V,-X*s+R*c];};
    for(let i=0;i<part.count;i++){
      const p=turn(part.pos[i*3]*k[0],part.pos[i*3+1]*k[1],part.pos[i*3+2]*k[2]);this.pos.push(p[0]+x,p[1]+y,p[2]+z);
      this.nor.push(...unit(turn(part.nor[i*3]/k[0],part.nor[i*3+1]/k[1],part.nor[i*3+2]/k[2])));
    }
    const t=typeof tint==='number'?[tint,tint,tint]:tint;
    for(let i=0;i<part.col.length;i++)this.col.push(part.col[i]*t[i%3]);
    for(const v of part.kind)this.kind.push(v);for(const v of part.light)this.light.push(v);for(const v of part.uv)this.uv.push(v);
    for(const i of part.idx)this.idx.push(i+base);
    return this;
  }
}

/** Median-split hierarchy over indexed triangles. */
export class Hierarchy {
  constructor(kits){
    let n=0;for(const k of kits)n+=k.idx.length;
    const p=this.pos=new Float32Array(n*3);let o=0;
    for(const k of kits)for(const i of k.idx){p[o++]=k.pos[i*3];p[o++]=k.pos[i*3+1];p[o++]=k.pos[i*3+2];}
    const count=n/3;this.order=Uint32Array.from({length:count},(_,i)=>i);this.centre=new Float32Array(count*3);
    for(let i=0;i<count;i++)for(let k=0;k<3;k++)this.centre[i*3+k]=(p[i*9+k]+p[i*9+3+k]+p[i*9+6+k])/3;
    // Flat node arrays keep the traversal free of object lookups.
    this.box=new Float32Array(count*2*6+64);this.link=new Int32Array(count*2*2+64);this.nodes=0;this.stack=new Int32Array(128);
    this.split(0,count);
  }
  split(from,to){
    const id=this.nodes++,lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],p=this.pos;
    for(let i=from;i<to;i++)for(let v=0;v<3;v++)for(let k=0;k<3;k++){const x=p[this.order[i]*9+v*3+k];if(x<lo[k])lo[k]=x;if(x>hi[k])hi[k]=x;}
    this.box.set([...lo,...hi],id*6);
    if(to-from<5){this.link[id*2]=-from-1;this.link[id*2+1]=to;return id;}
    const size=hi.map((v,k)=>v-lo[k]),axis=size.indexOf(Math.max(...size)),c=this.centre;
    this.order.subarray(from,to).sort((a,b)=>c[a*3+axis]-c[b*3+axis]);
    const mid=(from+to)>>1,a=this.split(from,mid),b=this.split(mid,to);
    this.link[id*2]=a;this.link[id*2+1]=b;return id;
  }
  /** Distance to the nearest hit, or any hit when `any` is set. */
  hit(ox,oy,oz,dx,dy,dz,limit,any=false){
    const {box,link,stack,pos:p,order}=this,ix=1/(dx||1e-9),iy=1/(dy||1e-9),iz=1/(dz||1e-9);
    let best=limit,top=0;stack[top++]=0;
    while(top){
      const id=stack[--top],b=id*6;
      let a=(box[b]-ox)*ix,c=(box[b+3]-ox)*ix,t0=Math.min(a,c),t1=Math.max(a,c);
      a=(box[b+1]-oy)*iy;c=(box[b+4]-oy)*iy;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));
      a=(box[b+2]-oz)*iz;c=(box[b+5]-oz)*iz;t0=Math.max(t0,Math.min(a,c));t1=Math.min(t1,Math.max(a,c));
      if(t0>t1||t1<0||t0>best)continue;
      const l=link[id*2];
      if(l>=0){stack[top++]=l;stack[top++]=link[id*2+1];continue;}
      for(let i=-l-1,end=link[id*2+1];i<end;i++){
        const s=order[i]*9,e0=p[s+3]-p[s],e1=p[s+4]-p[s+1],e2=p[s+5]-p[s+2],f0=p[s+6]-p[s],f1=p[s+7]-p[s+1],f2=p[s+8]-p[s+2];
        const h0=dy*f2-dz*f1,h1=dz*f0-dx*f2,h2=dx*f1-dy*f0,det=e0*h0+e1*h1+e2*h2;if(det<1e-10&&det>-1e-10)continue;
        const inv=1/det,q0=ox-p[s],q1=oy-p[s+1],q2=oz-p[s+2],u=inv*(q0*h0+q1*h1+q2*h2);if(u<0||u>1)continue;
        const r0=q1*e2-q2*e1,r1=q2*e0-q0*e2,r2=q0*e1-q1*e0,v=inv*(dx*r0+dy*r1+dz*r2);if(v<0||u+v>1)continue;
        const t=inv*(f0*r0+f1*r1+f2*r2);if(t>.003&&t<best){best=t;if(any)return best;}
      }
    }
    return best;
  }
}

const sphere=(count,power)=>Array.from({length:count},(_,i)=>{const u=(i+.5)/count,a=i*2.399963,r=Math.sqrt(u**power);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-r*r)];});
const DOME=sphere(26,1);
const frame=n=>{const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n));return [a,cross(n,a)];};
/** Rays inside a soft disc around a direction. */
export function disc(direction,degrees,count){
  const d=unit(direction),[a,b]=frame(d),r=Math.tan(degrees*Math.PI/180);
  return Array.from({length:count},(_,i)=>{const t=i*2.399963,s=r*Math.sqrt((i+.5)/count);return unit([0,1,2].map(k=>d[k]+a[k]*Math.cos(t)*s+b[k]*Math.sin(t)*s));});
}
export function seen(world,p,rays,limit=150){let open=0;for(const d of rays)if(world.hit(...p,...d,limit,true)>=limit)open++;return open/rays.length;}
export function ambient(world,p,n,reach,rays=DOME){
  const [a,b]=frame(n);let sum=0;
  for(const [x,y,z] of rays)sum+=Math.sqrt(world.hit(...p,a[0]*x+b[0]*y+n[0]*z,a[1]*x+b[1]*y+n[1]*z,a[2]*x+b[2]*y+n[2]*z,reach)/reach);
  return sum/rays.length;
}
/** Shadowed sum of small warm lamps. Returns irradiance relative to a lamp one metre away. */
export function lamplight(world,p,n,lamps){
  let sum=0;
  for(const [x,y,z,power=1] of lamps){
    const d=[x-p[0],y-p[1],z-p[2]],q=dot(d,d);if(q>170)continue;
    const l=Math.sqrt(q),face=n?Math.max(0,(dot(d,n)/l+.12)/1.12):1;if(!face)continue;
    const near=l-.32;if(near>.05&&world.hit(...p,d[0]/l,d[1]/l,d[2]/l,near,true)<near)continue;
    sum+=power*face/(1+q*.55)*(1-step(110,170,q));
  }
  return sum;
}

/** Trace every vertex of a finished kit against the world. */
export function light(kit,world,{sun,moon,lamps,reach=1.5,inset=.9}){
  const n=kit.count,bake=kit.bake=new Float32Array(n*4),memo=new Map(),middle=new Float32Array(n*4);
  for(let t=0;t<kit.idx.length;t+=3)for(let j=0;j<3;j++){const i=kit.idx[t+j];for(let c=0;c<3;c++)middle[i*4+c]+=(kit.pos[kit.idx[t]*3+c]+kit.pos[kit.idx[t+1]*3+c]+kit.pos[kit.idx[t+2]*3+c])/3;middle[i*4+3]++;}
  for(let i=0;i<n;i++){
    const p=kit.point(i),N=kit.nor.slice(i*3,i*3+3),key=[...p,...N,...middle.slice(i*4,i*4+3).map(v=>v/(middle[i*4+3]||1))].map(v=>v.toFixed(3)).join();
    let v=memo.get(key);
    if(!v){
      const o=p.map((c,k)=>c+N[k]*.018),count=middle[i*4+3];
      // Corner vertices sit inside the neighbour's edge, so they look from slightly further out.
      v=[seen(world,o,sun),seen(world,o,moon),lamplight(world,o,N,lamps),ambient(world,o,N,reach)];
      if(count){ // A corner buried in its neighbour must not black out a whole wall: look again from further in.
        const d=[0,1,2].map(c=>middle[i*4+c]/count-p[c]),l=Math.hypot(...d)||1,k=Math.min(inset/l,.36),q=o.map((c,j)=>c+d[j]*k),w=[seen(world,q,sun),seen(world,q,moon),lamplight(world,q,N,lamps),ambient(world,q,N,reach)];
        const a=v[3]<w[3]*.6?.12:.5;v=v.map((x,j)=>x*a+w[j]*(1-a));
      }
      memo.set(key,v);
    }
    bake.set(v,i*4);
  }
}

/** One glTF node per kit; all numbers are quantised. */
export async function write(id,kits){
  const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer=doc.createBuffer(),scene=doc.createScene(id);let bytes=0,triangles=0;
  const u8=v=>Math.round(255*Math.min(1,Math.max(0,v)));
  for(const [name,kit] of Object.entries(kits)){
    const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
    for(let i=0;i<kit.pos.length;i++){lo[i%3]=Math.min(lo[i%3],kit.pos[i]);hi[i%3]=Math.max(hi[i%3],kit.pos[i]);}
    const centre=lo.map((v,k)=>(v+hi[k])/2),size=Math.max(...hi.map((v,k)=>v-lo[k]))/2*1.0001;
    const data={POSITION:['VEC3',[],Int16Array,true],NORMAL:['VEC3',[],Int8Array,true],COLOR_0:['VEC4',[],Uint8Array,true],_BAKE:['VEC4',[],Uint8Array,true],_KIND:['VEC4',[],Uint8Array,false],TEXCOORD_0:['VEC2',[],Int16Array,false]};
    const seen=new Map(),index=[];
    for(const i of kit.idx){
      const row=[
        [0,1,2].map(k=>Math.round((kit.pos[i*3+k]-centre[k])/size*32767)),[0,1,2].map(k=>Math.round(kit.nor[i*3+k]*127)),
        // Square roots keep steps out of dark pigments; alpha is the open sky seen from the vertex.
        [...[0,1,2].map(k=>u8(Math.sqrt(kit.col[i*3+k]))),u8(kit.bake[i*4+3])],
        [u8(kit.bake[i*4]),u8(kit.bake[i*4+1]),u8(Math.sqrt(kit.bake[i*4+2]*.5)),u8(kit.light[i])],
        [kit.kind[i],kit.owner?.[i]??0,kit.seed?.[i]??0,0],
        [0,1].map(k=>Math.max(-32767,Math.min(32767,Math.round(kit.uv[i*2+k]*200)))),
      ],key=row.join();
      let at=seen.get(key);
      if(at===undefined){at=seen.size;seen.set(key,at);Object.values(data).forEach((d,k)=>d[1].push(...row[k]));}
      index.push(at);
    }
    const primitive=doc.createPrimitive();
    for(const [semantic,[type,values,Type,normalized]] of Object.entries(data))
      primitive.setAttribute(semantic,doc.createAccessor().setBuffer(buffer).setType(type).setArray(new Type(values)).setNormalized(normalized));
    primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(seen.size<65536?new Uint16Array(index):new Uint32Array(index)));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)).setTranslation(centre).setScale([size,size,size]));
    triangles+=index.length/3;console.log(name.padEnd(16),String(index.length/3).padStart(6),'triangles',seen.size,'vertices');
  }
  const dir='public/models/env/'+id;await mkdir(dir,{recursive:true});
  // Lossless packing on top of the quantised numbers. The game already carries the decoder.
  await MeshoptEncoder.ready;await doc.transform(reorder({encoder:MeshoptEncoder}));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  const io=new NodeIO().registerExtensions([KHRMeshQuantization,EXTMeshoptCompression]).registerDependencies({'meshopt.encoder':MeshoptEncoder});bytes=(await io.writeBinary(doc)).length;await io.write(dir+'/scenery.glb',doc);
  console.log('total',triangles,'triangles',(bytes/1e6).toFixed(2),'MB');
}

// ---- Clockwork -------------------------------------------------------------------------
/** Toothed wheel in the plane of x and y, axis along z, centred on the origin.
 * A flank is an involute in five points: root, foot, pitch line, shoulder, tip. */
export function wheel(k,{teeth,module:M,wide=.3,rim,arms=6,hub,shaft=0,mat,dark=mat,curl=0,back=false,phase=0,web=0}){
  const R=teeth*M/2,root=R-1.12*M,tip=R+.92*M,inner=rim?root-rim:0,h=hub??R*.17,near=k.detail>1,far=!k.detail;
  const plain={...mat,light:.12},body={...mat,light:0},bead={...mat,light:.40},worn={...mat,light:.55},bright={...mat,light:1};
  const p=(r,a,z)=>[r*Math.cos(a),r*Math.sin(a),z],pitch=2*Math.PI/teeth;
  const half=near?[[root,.335],[R-.55*M,.292],[R,.245],[R+.5*M,.180],[tip,.105]]:far?[[root,.32],[tip,.12]]:[[root,.33],[R,.245],[tip,.11]];
  const outline=[];
  for(let i=0;i<teeth;i++){const c=phase+i*pitch;for(const [r,t] of half)outline.push([r,c-t*pitch,1]);for(const [r,t] of half.slice().reverse())outline.push([r,c+t*pitch,1]);}
  const n=outline.length,z=wide/2,b=near?Math.min(.05*M+.006,.02):0;
  for(let i=0;i<n;i++){ // Flanks across the width.
    const [r0,a0]=outline[i],[r1,a1]=outline[(i+1)%n],A=p(r0,a0,0),B=p(r1,a1,0),out=unit([B[1]-A[1],A[0]-B[0],0]);
    const land=Math.abs(r0-root)<1e-6&&Math.abs(r1-root)<1e-6;
    k.flat([p(r0,a0,-z),p(r1,a1,-z),p(r1,a1,z-b),p(r0,a0,z-b)],land?plain:bright,out,[[a0*R,0],[a1*R,0],[a1*R,wide],[a0*R,wide]]);
    if(b)k.flat([p(r0,a0,z-b),p(r1,a1,z-b),p(r1-b,a1,z),p(r0-b,a0,z)],worn,[out[0],out[1],1]);
  }
  for(const s of back?[1,-1]:[1])for(let i=0;i<teeth;i++){ // Face: teeth and the rim below them.
    const o=[0,0,s],q=outline.slice(i*half.length*2,(i+1)*half.length*2),bed=root-(rim?rim*.24:R*.1);
    for(let j=0;j+1<half.length;j++){const e=q[j],f=q[j+1],g=q[q.length-2-j],l=q[q.length-1-j];k.flat([e,f,g,l].map(([r,a])=>p(r-b,a,s*z)),plain,o);}
    const c0=phase+(i-.5)*pitch,c1=c0+pitch;
    k.flat([p(bed,c0,s*z),p(bed,c1,s*z),p(root-b,c1,s*z),p(root-b,q[q.length-1][1],s*z),p(root-b,q[0][1],s*z),p(root-b,c0,s*z)],plain,o);
  }
  const ring=(r0,r1,z0,z1,m0,sides)=>k.lathe([[r0,z0],[r1,z1]],[0,0,0],m0,sides,{axis:[0,0,1],crease:.2});
  const S=Math.max(20,Math.min(teeth,56)),R0=near?S:far?Math.min(S,36):Math.round(S/.7);
  if(rim){
    const bed=root-rim*.24,lip=z*.74;
    // The rim is turned: a sunk channel between two beads.
    // The channel keeps its old oil, the beads are wiped bright.
    k.lathe([[bed,z],[bed-rim*.08,lip],[inner+rim*.22,lip]],[0,0,0],body,R0,{axis:[0,0,1],crease:.3});
    k.lathe([[inner+rim*.22,lip],[inner+rim*.14,z],[inner,z],[inner-.0001,-z]],[0,0,0],bead,R0,{axis:[0,0,1],crease:.3});
    if(back)k.lathe([[inner,-z],[bed,-z]],[0,0,0],plain,S,{axis:[0,0,1],crease:.2});
    const a0=h*.96,len=inner-a0,N=near?7:far?3:5,wideAt=t=>(R*.050+.02)*(1+1.35*(1-t)**3+1.7*t**5),zs=z*.62;
    for(let i=0;i<arms;i++){
      const base=phase+2*Math.PI*i/arms,row=[];
      for(let j=0;j<=N;j++){const t=j/N,r=a0+len*t*1.004,a=base+curl*Math.sin(Math.PI*t)*.5,w=wideAt(t);
        const c=p(r,a,0),d=unit([-Math.sin(a)-curl*Math.cos(Math.PI*t)*Math.cos(a)*.0,Math.cos(a),0]);
        row.push([w,c,d,t]);}
      for(let j=0;j<N;j++){
        const [w0,c0,d0]=row[j],[w1,c1,d1]=row[j+1],q=(c,d,w,zz)=>[c[0]+d[0]*w,c[1]+d[1]*w,zz];
        const lift=zs*.42;
        for(const s of back?[1,-1]:[1])for(const e of [-1,1]){ // Two facets meet on a ridge.
          k.flat([q(c0,d0,0,s*zs),q(c1,d1,0,s*zs),q(c1,d1,e*w1,s*(zs-lift)),q(c0,d0,e*w0,s*(zs-lift))],body,[d0[0]*e*.8,d0[1]*e*.8,s]);
        }
        for(const e of [-1,1])k.flat([q(c0,d0,e*w0,-zs),q(c1,d1,e*w1,-zs),q(c1,d1,e*w1,zs-lift),q(c0,d0,e*w0,zs-lift)],body,[d0[0]*e,d0[1]*e,0]);
      }
    }
    if(web)ring(h,inner,-zs*.4,-zs*.4,dark,S);
  }else ring(h*.9,root*.9,z,z,plain,S);
  // Hub: stepped boss, collar and the end of the shaft.
  const H=[[h,-z],[h,z*.9],[h*.94,z*1.1],[h*.70,z*1.16],[h*.66,z*1.7],[h*.60,z*1.85],[h*.44,z*1.9]];
  k.lathe(shaft?H:[...H,[h*.36,z*1.9],[h*.34,z*2.3],[0,z*2.45]],[0,0,0],worn,near?28:far?10:18,{axis:[0,0,1],crease:.45});
  if(!far&&rim)for(let i=0;i<arms;i++){const a=phase+2*Math.PI*(i+.5)/arms,r=h*.82;k.lathe([[h*.075,0],[h*.075,.07*h],[h*.05,.10*h],[0,.11*h]],p(r,a,z*1.12),dark,near?6:5,{axis:[0,0,1]});}
  if(shaft)k.lathe([[shaft,z],[shaft,z*2+shaft*.2],[shaft*.85,z*2+shaft*.35],[0,z*2+shaft*.4]],[0,0,0],bright,near?16:8,{axis:[0,0,1]});
}
/** Wheels keep turning, so the light traced on them is averaged round every circle. */
export function evenLight(kit,from,to){
  const rings=new Map();
  for(let i=from;i<to;i++){
    const key=[Math.round(Math.hypot(kit.local[i*2],kit.local[i*2+1])*12),kit.side[i]].join();
    const r=rings.get(key)??[0,0,0,0,0];for(let c=0;c<4;c++)r[c]+=kit.bake[i*4+c];r[4]++;rings.set(key,r);kit.ringKey??=[];kit.ringKey[i]=key;
  }
  for(let i=from;i<to;i++){const r=rings.get(kit.ringKey[i]);for(let c=0;c<4;c++)kit.bake[i*4+c]=r[c]/r[4];}
}
/** Where the player's eyes can be. */
const HEAD={at:[0,1.55,.6],half:[1.7,.75,2.0]};
/** Drop triangles that face away from every place the head can be, then those hidden by solid things. */
export function trim(kit,world,{hidden=false,turning=false}={}){
  const out=[],eyes=[[0,1.6,0],[-1.5,1.3,.4],[1.5,1.3,.4],[-1.2,2.1,1.9],[1.2,2.1,1.9],[0,2.2,-1.1],[-1.6,1.9,-.9],[1.6,1.9,-.9]];
  for(let t=0;t<kit.idx.length;t+=3){
    const [i,j,l]=kit.idx.slice(t,t+3),a=kit.point(i),b=kit.point(j),c=kit.point(l),n=cross(sub(b,a),sub(c,a));
    if(turning){out.push(i,j,l);continue;}
    if(n.reduce((q,x,k)=>q+x*(HEAD.at[k]-a[k])+Math.abs(x)*HEAD.half[k],0)<=0)continue;
    if(hidden){
      const u=unit(n),spots=[[1/3,1/3,1/3],[.8,.1,.1],[.1,.8,.1],[.1,.1,.8],[.48,.48,.04],[.04,.48,.48],[.48,.04,.48]];
      const visible=spots.some(w=>{const p=[0,1,2].map(k=>a[k]*w[0]+b[k]*w[1]+c[k]*w[2]+u[k]*.02);return eyes.some(e=>{const d=sub(p,e),s=Math.hypot(...d),r=d.map(v=>v/s);return world.hit(...e,...r,s-.03,true)>=s-.03;});});
      if(!visible)continue;
    }
    out.push(i,j,l);
  }
  const before=kit.idx.length/3;kit.idx=out;return [before,out.length/3];
}
/** Flat outline in the plane of x and y pushed back along z. Holes are cut out of the face. */
export function slab(k,points,depth,at,mat,{holes=[],yaw=0,back=false,edge=mat}={}){
  const cw=T.ShapeUtils.isClockWise(points.map(p=>new T.Vector2(...p))),ring=cw?points.slice().reverse():points,c=Math.cos(yaw),s=Math.sin(yaw);
  const place=([x,y],z)=>[at[0]+x*c+z*s,at[1]+y,at[2]-x*s+z*c],turn=(x,y,z)=>[x*c+z*s,y,-x*s+z*c];
  const cut=holes.map(h=>T.ShapeUtils.isClockWise(h.map(p=>new T.Vector2(...p)))?h:h.slice().reverse()),all=[...ring,...cut.flat()];
  const faces=T.ShapeUtils.triangulateShape(ring.map(p=>new T.Vector2(...p)),cut.map(h=>h.map(p=>new T.Vector2(...p))));
  for(const f of back?[1,-1]:[1]){const ids=all.map(p=>k.vertex(place(p,f>0?0:-depth),turn(0,0,f),mat,p));for(const [a,b,d] of faces)k.face(ids[a],ids[b],ids[d],turn(0,0,f));}
  for(const loop of [ring,...cut]){let run=0;for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<1e-5)continue;const o=turn((b[1]-a[1])/l,(a[0]-b[0])/l,0);
    k.flat([place(a,0),place(b,0),place(b,-depth),place(a,-depth)],edge,o,[[run,0],[run+l,0],[run+l,depth],[run,depth]]);run+=l;
  }}
  return k;
}
/** Rectangular section swept along a path that lies in the plane of x and y. */
export function band(k,path,w,z0,z1,mat,{closed=false,inside=true}={}){
  const n=path.length,width=typeof w==='function'?w:()=>w,rows=path.map((p,i)=>{
    const a=path[closed?(i+n-1)%n:Math.max(0,i-1)],b=path[closed?(i+1)%n:Math.min(n-1,i+1)],d=unit([b[0]-a[0],b[1]-a[1],0]),h=width(i/(n-1))/2;return [[p[0]-d[1]*h,p[1]+d[0]*h],[p[0]+d[1]*h,p[1]-d[0]*h],d];});
  let run=0;
  for(let i=0;i+(closed?0:1)<n;i++){
    const [a,b,d]=rows[i],[c,e]=rows[(i+1)%n],l=Math.hypot(c[0]-a[0],c[1]-a[1]),u=[[run,0],[run+l,0],[run+l,.3],[run,.3]];
    k.flat([[...a,z1],[...c,z1],[...e,z1],[...b,z1]],mat,[0,0,1],u);
    k.flat([[...a,z0],[...c,z0],[...c,z1],[...a,z1]],mat,[-d[1],d[0],0],u);
    if(inside)k.flat([[...b,z0],[...e,z0],[...e,z1],[...b,z1]],mat,[d[1],-d[0],0],u);
    run+=l;
  }
  return k;
}
/** Moulding: a profile of [out, up] pairs drawn from a to b on the ground plan, front to the right-hand side of travel. */
export function mould(k,profile,a,b,y,mat,{ends=true}={}){
  const d=unit([b[0]-a[0],0,b[1]-a[1]]),o=[-d[2],0,d[0]],L=Math.hypot(b[0]-a[0],b[1]-a[1]),at=(q,[u,v])=>[q[0]+o[0]*u,y+v,q[1]+o[2]*u];
  let run=0;
  for(let i=0;i+1<profile.length;i++){
    const p=profile[i],q=profile[i+1],l=Math.hypot(q[0]-p[0],q[1]-p[1]);
    k.flat([at(a,p),at(b,p),at(b,q),at(a,q)],mat,[o[0]*(q[1]-p[1]),p[0]-q[0],o[2]*(q[1]-p[1])],[[0,run],[L,run],[L,run+l],[0,run+l]]);run+=l;
  }
  if(ends)for(const [q,s] of [[a,-1],[b,1]])k.flat([[0,profile[0][1]],...profile,[0,profile.at(-1)[1]]].map(p=>at(q,p)),mat,d.map(v=>v*s));
  return k;
}
export const circle=(r,n,{x=0,y=0,from=0,to=2*Math.PI}={})=>Array.from({length:n},(_,i)=>{const a=from+(to-from)*i/(Math.abs(to-from-2*Math.PI)<1e-6?n:n-1);return [x+Math.cos(a)*r,y+Math.sin(a)*r];});
