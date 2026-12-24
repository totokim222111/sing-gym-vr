// Geometry kit for the training hall: bevelled boxes that share their corner vertices, turned and
// swept parts, face culling from the player area and a compact glTF writer. Grown from the coast kit.
import * as T from 'three';
import {Document,NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression,KHRMeshQuantization} from '@gltf-transform/extensions';
import {reorder} from '@gltf-transform/functions';
import {MeshoptEncoder} from 'meshoptimizer';
import {mkdir} from 'node:fs/promises';

/** Surface kinds read by src/environments/neogym/finish.ts. */
export const KIND={concrete:0,oak:1,steel:2,chrome:3,rubber:4,leather:5,cloth:6,leaf:7,lamp:8,glass:9,plaster:10,slats:11,sky:12,flag:13,rope:14,panel:15,bag:16,mirror:17};
export const m=(hex,kind='steel',light=0)=>({hex,kind:KIND[kind],light});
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
  constructor(detail=2){this.detail=detail;this.pos=[];this.nor=[];this.col=[];this.kind=[];this.light=[];this.uv=[];this.idx=[];this.own=[];this.owner=0;}
  get count(){return this.pos.length/3;}
  vertex(p,n,mat,uv){
    linear.set(mat.hex);const i=this.count;
    this.pos.push(...p);this.nor.push(...n);this.col.push(linear.r,linear.g,linear.b);
    this.kind.push(mat.kind);this.light.push(mat.light);this.uv.push(...uv);this.own.push(this.owner);return i;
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
  box(w,h,d,at,mat,{bevel=.02,yaw=0,pitch=0,roll=0,bottom=false,taper=1,chip=0,random,along}={}){
    const H=[w/2,h/2,d/2],b=this.detail?Math.min(bevel,w*.3,h*.3,d*.3):0;
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
    const turn=([x,y,z])=>{const X=x*cr-y*sr,Y=x*sr+y*cr,V=Y*cp-z*sp,R=Y*sp+z*cp;return [X*cy+R*sy,V,-X*sy+R*cy];};
    const drift=(at[0]*7.31+at[1]*3.7+at[2]*5.13)%3;
    const S=[-1,1],knock=new Map();
    for(const x of S)for(const y of S)for(const z of S)knock.set([x,y,z].join(),chip&&random?[0,1,2].map(()=>-random()*chip):[0,0,0]);
    const corner=(axis,s)=>{
      const k=knock.get(s.join()),t=s[1]>0?taper:1;
      const p=[0,1,2].map(i=>s[i]*(H[i]*(i===1?1:t)-(i===axis?0:b)+k[i]));
      const q=turn(p),n=[0,0,0];n[axis]=s[axis];
      // Grain runs along the longest side unless told otherwise; each piece starts elsewhere in the plank.
      const run=along??(w>=h&&w>=d?0:h>=d?1:2),flat=[0,1,2].filter(i=>i!==axis),u=flat.includes(run)?run:flat[0],o=flat.find(i=>i!==u);
      const uv=[p[u]+drift,p[o]+drift*.37];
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
    for(const v of part.kind)this.kind.push(v);for(const v of part.own)this.own.push(this.owner||v);for(const v of part.light)this.light.push(v);for(const v of part.uv)this.uv.push(v);
    for(const i of part.idx)this.idx.push(i+base);
    return this;
  }
}


/** Fuse kits into one soup for tracing: corner positions, vertex numbers, pigment and kind. */
export function soup(kits){
  let n=0,v=0;for(const k of kits){n+=k.idx.length;v+=k.count;}
  const tri=new Float32Array(n*3),ids=new Uint32Array(n),pos=new Float32Array(v*3),nor=new Float32Array(v*3),col=new Float32Array(v*3),kind=new Uint8Array(v),mark=new Float32Array(v);let t=0,base=0;
  for(const k of kits){
    k.base=base;pos.set(k.pos,base*3);nor.set(k.nor,base*3);col.set(k.col,base*3);kind.set(k.kind,base);mark.set(k.light,base);
    for(const i of k.idx){ids[t]=base+i;tri[t*3]=k.pos[i*3];tri[t*3+1]=k.pos[i*3+1];tri[t*3+2]=k.pos[i*3+2];t++;}
    base+=k.count;
  }
  return {tri,ids,pos,nor,col,kind,mark};
}

/** One glTF node per kit; all numbers are quantised. `bake` holds day light, sun, night light and shade per vertex. */
export async function write(id,kits,bake){
  const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer=doc.createBuffer(),scene=doc.createScene(id);let triangles=0;
  const u8=v=>Math.round(255*Math.min(1,Math.max(0,v)));
  for(const [name,kit] of Object.entries(kits)){
    if(!kit.idx.length)continue;
    const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
    for(const i of kit.idx)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],kit.pos[i*3+k]);hi[k]=Math.max(hi[k],kit.pos[i*3+k]);}
    const centre=lo.map((v,k)=>(v+hi[k])/2),size=Math.max(...hi.map((v,k)=>v-lo[k]))/2*1.0001;
    const data={POSITION:['VEC3',[],Int16Array,true],NORMAL:['VEC3',[],Int8Array,true],COLOR_0:['VEC4',[],Uint8Array,true],_DAY:['VEC4',[],Uint8Array,true],_DUSK:['VEC4',[],Uint8Array,true],_KIND:['VEC4',[],Uint8Array,false],TEXCOORD_0:['VEC2',[],Int16Array,false]};
    const seen=new Map(),index=[];
    for(const i of kit.idx){
      const b=(kit.base+i)*8;
      const row=[
        [0,1,2].map(k=>Math.round((kit.pos[i*3+k]-centre[k])/size*32767)),[0,1,2].map(k=>Math.round(kit.nor[i*3+k]*127)),
        // Square roots keep steps out of dark pigments and dim light.
        [...[0,1,2].map(k=>u8(Math.sqrt(kit.col[i*3+k]))),u8(kit.light[i])],
        [...[0,1,2].map(k=>u8(Math.sqrt(bake[b+k]/2))),u8(bake[b+3])],
        [...[4,5,6].map(k=>u8(Math.sqrt(bake[b+k]/2))),u8(bake[b+7])],
        [kit.kind[i],kit.own[i],0,0],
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
  const io=new NodeIO().registerExtensions([KHRMeshQuantization,EXTMeshoptCompression]).registerDependencies({'meshopt.encoder':MeshoptEncoder}),bytes=(await io.writeBinary(doc)).length;await io.write(dir+'/scenery.glb',doc);
  console.log('total',triangles,'triangles',(bytes/1e6).toFixed(2),'MB');
}
