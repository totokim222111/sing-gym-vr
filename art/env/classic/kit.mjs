// Geometry kit for the balloon station (grown from art/env/coast/kit.mjs): softened blocks, turned and
// swept parts, sheets, ray-traced light, removal of faces nobody can see and a compact glTF writer.
import * as T from 'three';
import {Document,NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression,KHRMeshQuantization} from '@gltf-transform/extensions';
import {reorder} from '@gltf-transform/functions';
import {MeshoptEncoder} from 'meshoptimizer';
import {mkdir} from 'node:fs/promises';

/** Surface kinds read by src/environments/classic/finish.ts. */
export const KIND={wood:0,paint:1,metal:2,rope:3,wicker:4,balloon:5,canvas:6,shingle:7,window:8,lamp:9,flame:10,boards:11};
/** What moves together; finish.ts holds the pivots. */
export const OWNER={still:0,moored:1,lying:2,flagship:3,marker:4,flag:5,hanging:6,vane:7};
export const m=(hex,kind='wood',light=0,{owner=0,design=0,pack=0}={})=>({hex,kind:KIND[kind],light,owner,design,pack});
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
  constructor(detail=2){this.detail=detail;this.pos=[];this.nor=[];this.col=[];this.kind=[];this.light=[];this.uv=[];this.idx=[];this.extra=[];}
  get count(){return this.pos.length/3;}
  vertex(p,n,mat,uv){
    linear.set(mat.hex);const i=this.count;
    this.pos.push(...p);this.nor.push(...n);this.col.push(linear.r,linear.g,linear.b);
    this.kind.push(mat.kind);this.light.push(mat.light);this.uv.push(...uv);this.extra.push(mat.owner??0,mat.design??0,mat.pack??0);return i;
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
    let run=0;
    const ring=(j,normal)=>Array.from({length:n+1},(_,i)=>{
      const a=turn+arc*i/n,[r,y]=profile[j],s=Math.sin(a),c=Math.cos(a),p=place(r*s,y,r*c*squash);
      return this.vertex([at[0]+p[0],at[1]+p[1],at[2]+p[2]],unit(place(normal[0]*s,normal[1],normal[0]*c)),mat,[a*Math.max(r,.02),run]);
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
    const base=ids[0],w=nu+1,first=this.idx.length;
    for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){
      const q=[base+j*w+i,base+j*w+i+1,base+(j+1)*w+i+1,base+(j+1)*w+i],o=[0,1,2].map(k=>q.reduce((s,v)=>s+this.nor[v*3+k],0));
      this.face(q[0],q[1],q[2],o);this.face(q[0],q[2],q[3],o);
    }
    if(both){
      const back=ids.map(i=>this.vertex(this.point(i),this.nor.slice(i*3,i*3+3).map(x=>-x),mat,this.uv.slice(i*2,i*2+2))),d=back[0]-base;
      for(let i=first,end=this.idx.length;i<end;i+=3)this.idx.push(this.idx[i]+d,this.idx[i+2]+d,this.idx[i+1]+d);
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
    for(const v of part.kind)this.kind.push(v);for(const v of part.light)this.light.push(v);for(const v of part.uv)this.uv.push(v);for(const v of part.extra)this.extra.push(v);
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
    const d=[x-p[0],y-p[1],z-p[2]],q=dot(d,d);if(q>220)continue;
    const l=Math.sqrt(q),face=n?Math.max(0,(dot(d,n)/l+.12)/1.12):1;if(!face)continue;
    const near=l-.32;if(near>.05&&world.hit(...p,d[0]/l,d[1]/l,d[2]/l,near,true)<near)continue;
    sum+=power*face/(1+q*.55)*(1-step(150,220,q));
  }
  return sum;
}


/** Trace every vertex of a finished kit against the world. */
export function light(kit,world,{sun,moon,lamps,reach=1.5}){
  const n=kit.count,bake=kit.bake=new Float32Array(n*4),memo=new Map();
  for(let i=0;i<n;i++){
    if(!kit.used[i])continue;
    const p=kit.point(i),N=kit.nor.slice(i*3,i*3+3),kind=kit.kind[i],key=[...p,...N,kind].map(v=>v.toFixed(3)).join();
    let v=memo.get(key);
    if(!v){
      // Envelopes shade themselves through their normals; only other things cast on them.
      const o=p.map((c,k)=>c+N[k]*(kind===KIND.balloon?.16:.018));
      v=[seen(world,o,sun),seen(world,o,moon),lamplight(world,o,N,lamps),ambient(world,o,N,kind===KIND.balloon?reach*2:reach)];memo.set(key,v);
    }
    bake.set(v,i*4);
  }
}

/** Leaves out faces that no head on the platform can see: turned away from all of them, or behind something solid.
 *  `slack` lets things that sway keep a margin at their outline; Infinity keeps every face. */
export function trim(kit,world,heads,slack=()=>0){
  const keep=[],from=kit.idx.length/3;
  for(let t=0;t<kit.idx.length;t+=3){
    const ids=kit.idx.slice(t,t+3),margin=slack(kit,ids[0]);
    if(margin<Infinity){
      const [a,b,c]=ids.map(i=>kit.point(i)),n=unit(cross(sub(b,a),sub(c,a))),facing=heads.filter(h=>{const d=sub(h,a);return dot(d,n)>.002-margin*Math.hypot(...d);});
      if(!facing.length)continue;
      if(!margin){
        const mid=mix(mix(a,b,.5),c,1/3),spots=[mid,mix(a,mid,.12),mix(b,mid,.12),mix(c,mid,.12),mix(mix(a,b,.5),mid,.1),mix(mix(b,c,.5),mid,.1),mix(mix(a,c,.5),mid,.1)];
        const open=p=>facing.some(h=>{const d=sub(h,p),l=Math.hypot(...d),q=[0,1,2].map(k=>p[k]+n[k]*.01);return world.hit(...q,d[0]/l,d[1]/l,d[2]/l,l-.05,true)>=l-.05;});
        if(!spots.some(open))continue;
      }
    }
    keep.push(...ids);
  }
  kit.idx=keep;kit.used=new Uint8Array(kit.count);for(const i of keep)kit.used[i]=1;
  return [from,keep.length/3];
}

/** One glTF node per kit; all numbers are quantised. */
export async function write(id,kits){
  const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer=doc.createBuffer(),scene=doc.createScene(id);let bytes=0,triangles=0;
  const u8=v=>Math.round(255*Math.min(1,Math.max(0,v)));
  for(const [name,kit] of Object.entries(kits)){
    const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
    for(let i=0;i<kit.count;i++)if(kit.used[i])for(let k=0;k<3;k++){const v=kit.pos[i*3+k];lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);}
    const centre=lo.map((v,k)=>(v+hi[k])/2),size=Math.max(...hi.map((v,k)=>v-lo[k]))/2*1.0001;
    const data={POSITION:['VEC3',[],Int16Array,true],NORMAL:['VEC3',[],Int8Array,true],COLOR_0:['VEC4',[],Uint8Array,true],_BAKE:['VEC4',[],Uint8Array,true],_KIND:['VEC4',[],Uint8Array,false],TEXCOORD_0:['VEC2',[],Int16Array,false]};
    const seen=new Map(),index=[];
    for(const i of kit.idx){
      const row=[
        [0,1,2].map(k=>Math.round((kit.pos[i*3+k]-centre[k])/size*32767)),[0,1,2].map(k=>Math.round(kit.nor[i*3+k]*127)),
        // Square roots keep steps out of dark pigments; alpha is the open sky seen from the vertex.
        [...[0,1,2].map(k=>u8(Math.sqrt(kit.col[i*3+k]))),u8(kit.bake[i*4+3])],
        [u8(kit.bake[i*4]),u8(kit.bake[i*4+1]),u8(Math.sqrt(kit.bake[i*4+2]*.5)),u8(kit.light[i])],
        [kit.kind[i],...kit.extra.slice(i*3,i*3+3)],
        [0,1].map(k=>Math.max(-32767,Math.min(32767,Math.round(kit.uv[i*2+k]*500)))),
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
  await MeshoptEncoder.ready;await doc.transform(reorder({encoder:MeshoptEncoder}));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  const io=new NodeIO().registerExtensions([KHRMeshQuantization,EXTMeshoptCompression]).registerDependencies({'meshopt.encoder':MeshoptEncoder});bytes=(await io.writeBinary(doc)).length;await io.write(dir+'/scenery.glb',doc);
  console.log('total',triangles,'triangles',(bytes/1e6).toFixed(2),'MB');
}

/** Splits off the triangles whose first vertex fits `test`. Vertices are shared; unused ones are not written. */
export function split(kit,test){
  const out=Object.assign(new Kit(kit.detail),{pos:kit.pos,nor:kit.nor,col:kit.col,kind:kit.kind,light:kit.light,uv:kit.uv,extra:kit.extra}),stay=[];
  for(let t=0;t<kit.idx.length;t+=3)(test(kit,kit.idx[t])?out.idx:stay).push(...kit.idx.slice(t,t+3));
  kit.idx=stay;return out;
}
