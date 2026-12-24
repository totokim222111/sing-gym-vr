// Geometry kit for the palace set: chamfered blocks, lathes, sweeps and curved roof
// surfaces, with ray-traced vertex occlusion and a compact glTF writer.
// TEXCOORD_0 = (surface kind, baked warm light or emission), TEXCOORD_1 = metres on the surface.
import * as T from 'three';
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {mkdir} from 'node:fs/promises';

export const KIND={stone:0,timber:1,tile:2,dancheong:3,lattice:4,plaster:5,rafter:6,silk:7,metal:8};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
export const paint=(hex,kind='stone',light=0)=>({hex,kind:KIND[kind],light});

export class Kit {
  constructor(far=false){this.far=far;this.pos=[];this.nor=[];this.col=[];this.mat=[];this.uv=[];this.tint=new T.Color();}
  vertex(p,n,m,uv=[0,0]){
    this.tint.set(m.hex);
    this.pos.push(...p);this.nor.push(...n);this.col.push(this.tint.r,this.tint.g,this.tint.b);
    this.mat.push(m.kind,m.light);this.uv.push(...uv);
  }
  tri(a,b,c,m,uv=[[0,0],[0,0],[0,0]],outside){
    let n=unit(cross(sub(b,a),sub(c,a)));
    if(outside&&dot(n,outside)<0){[b,c]=[c,b];uv=[uv[0],uv[2],uv[1]];n=n.map(v=>-v);}
    this.vertex(a,n,m,uv[0]);this.vertex(b,n,m,uv[1]);this.vertex(c,n,m,uv[2]);
  }
  // Corners in ring order. `outside` fixes the winding.
  quad(a,b,c,d,m,uv=[[0,0],[1,0],[1,1],[0,1]],outside){
    this.tri(a,b,c,m,[uv[0],uv[1],uv[2]],outside);this.tri(a,c,d,m,[uv[0],uv[2],uv[3]],outside);
  }
  box(w,h,d,at,m,{bevel=.02,yaw=0,pitch=0,bottom=false,taper=1}={}){
    const half=[w/2,h/2,d/2],b=this.far?0:Math.min(bevel,w*.3,h*.3,d*.3);
    const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const turn=([x,y,z])=>{const v=y*cp-z*sp,r=y*sp+z*cp;return [x*cy+r*sy,v,-x*sy+r*cy];};
    const place=p=>{const k=p[1]>0?taper:1,q=turn([p[0]*k,p[1],p[2]*k]);return [q[0]+at[0],q[1]+at[1],q[2]+at[2]];};
    const point=(axis,s,t,u)=>{const p=[0,0,0];p[axis]=s*half[axis];p[(axis+1)%3]=t*(half[(axis+1)%3]-b);p[(axis+2)%3]=u*(half[(axis+2)%3]-b);return p;};
    for(let axis=0;axis<3;axis++)for(const s of [-1,1]){
      if(axis===1&&s<0&&!bottom)continue;
      const out=[0,0,0];out[axis]=s;
      const ring=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([t,u])=>point(axis,s,t,u));
      const [i,j]=axis===0?[2,1]:axis===1?[0,2]:[0,1];
      this.quad(...ring.map(place),m,ring.map(p=>[p[i],p[j]]),turn(out));
    }
    if(!b)return this;
    for(let axis=0;axis<3;axis++){
      const e=(axis+1)%3,f=(axis+2)%3;
      for(const s of [-1,1])for(const t of [-1,1]){
        if((axis===1||e===1)&&(axis===1?s:t)<0&&!bottom)continue;
        const p=(onAxis,u)=>{const v=[0,0,0];v[axis]=s*(half[axis]-(onAxis?0:b));v[e]=t*(half[e]-(onAxis?b:0));v[f]=u*(half[f]-b);return v;};
        const out=[0,0,0];out[axis]=s;out[e]=t;
        this.quad(...[p(true,-1),p(true,1),p(false,1),p(false,-1)].map(place),m,undefined,turn(out));
      }
    }
    for(const s of [-1,1])for(const t of [-1,1])for(const u of [-1,1]){
      if(t<0&&!bottom)continue;
      const c=[s*half[0],t*half[1],u*half[2]],q=(i)=>c.map((v,k)=>k===i?v:v-Math.sign(v)*b);
      this.tri(place(q(0)),place(q(1)),place(q(2)),m,undefined,turn([s,t,u]));
    }
    return this;
  }
  // Vertical turning. `sides` with `facet` keeps the crisp octagonal faces of dressed stone.
  lathe(profile,at,m,sides=12,{facet=false,turn=0,squash=1,smooth=true}={}){
    const n=this.far&&!facet?Math.max(5,Math.round(sides*.55)):sides;
    const p=(j,i)=>{const a=turn+2*Math.PI*i/n,[r,y]=profile[j];return [at[0]+r*Math.sin(a),at[1]+y,at[2]+r*Math.cos(a)*squash];};
    for(let j=0;j+1<profile.length;j++){
      const [r0,y0]=profile[j],[r1,y1]=profile[j+1],slope=[y1-y0,r0-r1];
      for(let i=0;i<n;i++){
        const ring=[p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i)];
        if(facet||!smooth){
          const a=turn+2*Math.PI*(i+.5)/n,out=[slope[0]*Math.sin(a),slope[1],slope[0]*Math.cos(a)];
          if(r0<1e-4)this.tri(ring[0],ring[2],ring[3],m,undefined,out);
          else if(r1<1e-4)this.tri(ring[0],ring[1],ring[2],m,undefined,out);
          else this.quad(...ring,m,undefined,out);
          continue;
        }
        const normal=k=>{const a=turn+2*Math.PI*k/n;return unit([slope[0]*Math.sin(a),slope[1],slope[0]*Math.cos(a)]);};
        const v=[[ring[0],normal(i),[i/n,y0]],[ring[1],normal(i+1),[(i+1)/n,y0]],[ring[2],normal(i+1),[(i+1)/n,y1]],[ring[3],normal(i),[i/n,y1]]];
        const face=order=>{for(const k of order)this.vertex(v[k][0],v[k][1],m,v[k][2]);};
        if(r0>1e-4)face([0,1,2]);
        if(r1>1e-4)face([0,2,3]);
      }
    }
    return this;
  }
  // Rectangular or round section carried along a path. Up stays vertical in the section plane.
  sweep(path,w,h,m,{sides=4,cap=true,lift=0,bottom=false}={}){
    const frames=path.map((p,i)=>{
      const d=unit(sub(path[Math.min(path.length-1,i+1)],path[Math.max(0,i-1)]));
      const side=unit(cross(d,[0,1,0])),up=cross(side,d);return {p,d,side,up};
    });
    const ring=({p,side,up},k)=>{
      const wide=typeof w==='function'?w(k):w,tall=typeof h==='function'?h(k):h;
      const at=(x,y)=>[0,1,2].map(i=>p[i]+side[i]*x+up[i]*(y+lift));
      if(sides===4){const b=this.far?0:Math.min(wide,tall)*.12;
        return b?[at(-wide/2,0),at(-wide/2,tall-b),at(-wide/2+b,tall),at(wide/2-b,tall),at(wide/2,tall-b),at(wide/2,0)]
          :[at(-wide/2,0),at(-wide/2,tall),at(wide/2,tall),at(wide/2,0)];}
      return Array.from({length:sides},(_,i)=>{const a=2*Math.PI*i/sides;return at(Math.sin(a)*wide/2,tall/2+Math.cos(a)*tall/2);});
    };
    const rings=frames.map((f,i)=>ring(f,i/(frames.length-1)));
    const n=rings[0].length,last=bottom||sides!==4?n:n-1;
    let run=0;
    for(let i=0;i+1<rings.length;i++){
      const next=run+Math.hypot(...sub(path[i+1],path[i]));
      for(let j=0;j<last;j++){
        const a=rings[i][j],b=rings[i][(j+1)%n],c=rings[i+1][(j+1)%n],d=rings[i+1][j];
        const mid=[0,1,2].map(k=>(a[k]+b[k]+c[k]+d[k])/4),axis=[0,1,2].map(k=>(frames[i].p[k]+frames[i+1].p[k])/2+frames[i].up[k]*((typeof h==='function'?h(0):h)/2+lift));
        this.quad(a,b,c,d,m,[[run,0],[run,1],[next,1],[next,0]],sub(mid,axis));
      }
      run=next;
    }
    if(cap)for(const [k,s] of [[0,-1],[rings.length-1,1]])for(let j=1;j+1<n;j++)
      this.tri(rings[k][0],rings[k][j],rings[k][j+1],m,undefined,frames[k].d.map(v=>v*s));
    return this;
  }
  // Smooth curved sheet. fn(u,v) returns a point, uv(u,v) its metres; `outside` orients it.
  sheet(fn,nu,nv,m,uv,outside){
    const e=.004,normal=(u,v)=>{
      const u0=Math.max(0,u-e),u1=Math.min(1,u+e),v0=Math.max(0,v-e),v1=Math.min(1,v+e);
      const n=unit(cross(sub(fn(u1,v),fn(u0,v)),sub(fn(u,v1),fn(u,v0))));
      return dot(n,outside)<0?n.map(x=>-x):n;
    };
    const at=(i,j)=>{const u=i/nu,v=j/nv;return [fn(u,v),normal(u,v),uv(u,v)];};
    for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
      const q=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
      for(const order of [[0,1,2],[0,2,3]]){
        const face=cross(sub(q[order[1]][0],q[order[0]][0]),sub(q[order[2]][0],q[order[0]][0]));
        if(Math.hypot(...face)<1e-7)continue;
        const o=dot(face,q[order[0]][1])<0?[order[0],order[2],order[1]]:order;
        for(const k of o)this.vertex(q[k][0],q[k][1],m,q[k][2]);
      }
    }
    return this;
  }
  // Flat outline in the XY plane pushed along Z, then turned about Y.
  slab(points,depth,at,m,{yaw=0,bevel=0}={}){
    const b=this.far?0:bevel,co=Math.cos(yaw),si=Math.sin(yaw);
    const centre=points.reduce((s,p)=>[s[0]+p[0]/points.length,s[1]+p[1]/points.length],[0,0]);
    const inset=points.map(([x,y])=>{const dx=centre[0]-x,dy=centre[1]-y,l=Math.hypot(dx,dy)||1;return [x+dx/l*b,y+dy/l*b];});
    const put=([x,y],z)=>[at[0]+x*co+z*si,at[1]+y,at[2]-x*si+z*co],turn=(x,y,z)=>[x*co+z*si,y,-x*si+z*co];
    const shape=T.ShapeUtils.triangulateShape(points.map(p=>new T.Vector2(...p)),[]);
    for(const s of [-1,1])for(const t of shape)this.tri(...t.map(i=>put(inset[i],s*depth/2)),m,t.map(i=>inset[i]),turn(0,0,s));
    const area=points.reduce((s,p,i)=>{const q=points[(i+1)%points.length];return s+p[0]*q[1]-q[0]*p[1];},0);
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length,dx=points[j][0]-points[i][0],dy=points[j][1]-points[i][1];
      const out=turn(dy*Math.sign(area),-dx*Math.sign(area),0),z=depth/2-b;
      this.quad(put(points[i],-z),put(points[j],-z),put(points[j],z),put(points[i],z),m,undefined,out);
      if(b)for(const s of [-1,1])this.quad(put(points[i],s*z),put(points[j],s*z),put(inset[j],s*depth/2),put(inset[i],s*depth/2),m,undefined,[out[0],out[1],out[2]].map((v,k)=>v+turn(0,0,s*Math.hypot(dx,dy))[k]));
    }
    return this;
  }
  get triangles(){return this.pos.length/9;}
}

// Median-split hierarchy, enough for a few tens of thousands of triangles.
export class Hierarchy {
  constructor(pos){
    this.pos=pos;const n=pos.length/9;this.order=Uint32Array.from({length:n},(_,i)=>i);
    this.centre=new Float32Array(n*3);
    for(let i=0;i<n;i++)for(let k=0;k<3;k++)this.centre[i*3+k]=(pos[i*9+k]+pos[i*9+3+k]+pos[i*9+6+k])/3;
    this.root=this.split(0,n);
  }
  split(from,to){
    const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];
    for(let i=from;i<to;i++)for(let v=0;v<3;v++)for(let k=0;k<3;k++){const x=this.pos[this.order[i]*9+v*3+k];if(x<lo[k])lo[k]=x;if(x>hi[k])hi[k]=x;}
    if(to-from<7)return {lo,hi,from,to};
    const size=hi.map((v,k)=>v-lo[k]),axis=size.indexOf(Math.max(...size)),c=this.centre;
    this.order.subarray(from,to).sort((a,b)=>c[a*3+axis]-c[b*3+axis]);
    const mid=(from+to)>>1;
    return {lo,hi,left:this.split(from,mid),right:this.split(mid,to)};
  }
  nearest(o,d,limit){
    let best=limit;const stack=[this.root],p=this.pos;
    while(stack.length){
      const node=stack.pop();let t0=0,t1=best;
      for(let k=0;k<3&&t0<=t1;k++){
        const inv=1/(d[k]||1e-9);let a=(node.lo[k]-o[k])*inv,b=(node.hi[k]-o[k])*inv;if(a>b)[a,b]=[b,a];
        if(a>t0)t0=a;if(b<t1)t1=b;
      }
      if(t0>t1)continue;
      if(node.left){stack.push(node.left,node.right);continue;}
      for(let i=node.from;i<node.to;i++){
        const s=this.order[i]*9;
        const e1=[p[s+3]-p[s],p[s+4]-p[s+1],p[s+5]-p[s+2]],e2=[p[s+6]-p[s],p[s+7]-p[s+1],p[s+8]-p[s+2]];
        const h=cross(d,e2),a=dot(e1,h);if(Math.abs(a)<1e-10)continue;
        const f=1/a,q=[o[0]-p[s],o[1]-p[s+1],o[2]-p[s+2]],u=f*dot(q,h);if(u<0||u>1)continue;
        const r=cross(q,e1),v=f*dot(d,r);if(v<0||u+v>1)continue;
        const t=f*dot(e2,r);if(t>.002&&t<best)best=t;
      }
    }
    return best;
  }
}
const rays=Array.from({length:44},(_,i)=>{
  const u=(i+.5)/44,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];
});
function occlusion(kit,reach,floor,depth){
  const world=new Hierarchy(kit.pos),memo=new Map(),n=kit.pos.length/3;
  for(let i=0;i<n;i++){
    if(kit.mat[i*2]===KIND.lattice||kit.mat[i*2]===KIND.silk)continue;
    const p=kit.pos.slice(i*3,i*3+3),N=kit.nor.slice(i*3,i*3+3);
    const key=[...p,...N].map(v=>v.toFixed(3)).join();
    let shade=memo.get(key);
    if(shade===undefined){
      const a=unit(cross(Math.abs(N[1])>.9?[1,0,0]:[0,1,0],N)),b=cross(N,a);
      const o=p.map((v,k)=>v+N[k]*.012);let sum=0;
      for(const [x,y,z] of rays){
        const d=[0,1,2].map(k=>a[k]*x+b[k]*y+N[k]*z);
        let open=world.nearest(o,d,reach)/reach;
        if(d[1]<0&&floor!==undefined){const t=Math.max(0,(o[1]-floor)/-d[1]);if(t<reach)open=Math.min(open,.42+.58*t/reach);}
        sum+=Math.sqrt(open);
      }
      shade=1-depth*(1-sum/rays.length);memo.set(key,shade);
    }
    for(let k=0;k<3;k++)kit.col[i*3+k]*=shade;
  }
}

// One node per kit. Unit normals and pigments need far fewer bits than positions and surface metres.
/** A kit whose light is already traced, in 24 bytes a vertex:
 * POSITION = 16-bit steps of `kit.unit` metres (the node carries the scale), COLOR_0 = square root
 * of the pigment and of the lamp light, TEXCOORD_0 = (kind, light * 255), TEXCOORD_1 = surface
 * centimetres for the kinds in `kit.charted`. */
function addBakedKit(doc,buffer,scene,label,kit){
  const unit=kit.unit??.003,rows=new Map(),index=[],columns={p:[],n:[],c:[],m:[],u:[]};
  const byte=v=>Math.round(Math.sqrt(Math.max(0,Math.min(1,v)))*255);
  for(let i=0;i<kit.pos.length/3;i++){
    const kind=kit.mat[i*2],chart=!kit.charted||kit.charted.includes(kind);
    const p=[0,1,2].map(k=>Math.round(kit.pos[i*3+k]/unit)),n=[0,1,2].map(k=>Math.round(kit.nor[i*3+k]*127));
    const c=[...[0,1,2].map(k=>byte(kit.col[i*3+k])),byte(kit.lamp[i])],m=[kind,Math.round(Math.max(0,Math.min(1,kit.mat[i*2+1]))*255)];
    const u=chart?[0,1].map(k=>Math.round(Math.max(-327,Math.min(327,kit.uv[i*2+k]))*100)):[0,0],key=[...p,...n,...c,...m,...u].join();
    let at=rows.get(key);
    if(at===undefined){at=rows.size;rows.set(key,at);columns.p.push(...p,0);columns.n.push(...n,0);columns.c.push(...c);columns.m.push(...m,0,0);columns.u.push(...u);}
    index.push(at);
  }
  // Slivers that fell onto one point carry nothing.
  const kept=[];for(let i=0;i<index.length;i+=3)if(index[i]!==index[i+1]&&index[i+1]!==index[i+2]&&index[i]!==index[i+2])kept.push(index[i],index[i+1],index[i+2]);
  const strip=(list,size,stride)=>list.filter((_,i)=>i%stride<size),primitive=doc.createPrimitive(),count=rows.size;
  for(const [semantic,type,array,normalized] of [['POSITION','VEC3',Int16Array.from(strip(columns.p,3,4))],['NORMAL','VEC3',Int8Array.from(strip(columns.n,3,4)),true],
    ['COLOR_0','VEC4',Uint8Array.from(columns.c),true],['TEXCOORD_0','VEC2',Uint8Array.from(strip(columns.m,2,4))],['TEXCOORD_1','VEC2',Int16Array.from(columns.u)]])
    primitive.setAttribute(semantic,doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(!!normalized));
  primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(count<65536?new Uint16Array(kept):new Uint32Array(kept)));
  scene.addChild(doc.createNode(label).setScale([unit,unit,unit]).setMesh(doc.createMesh(label).addPrimitive(primitive)));
  console.log(label.padEnd(18),String(kept.length/3).padStart(6),'triangles',count,'vertices');
}
function addKit(doc,buffer,scene,label,kit){
  if(kit.lamp){addBakedKit(doc,buffer,scene,label,kit);return;}
  let g=new T.BufferGeometry();
  for(const [key,data,size] of [['position',kit.pos,3],['normal',kit.nor,3],['color',kit.col,3],['uv',kit.mat,2],['uv1',kit.uv,2]])
    g.setAttribute(key,new T.Float32BufferAttribute(data,size));
  g=mergeVertices(g,1e-4);
  const primitive=doc.createPrimitive();
  for(const [key,semantic,type] of [['position','POSITION','VEC3'],['normal','NORMAL','VEC3'],['color','COLOR_0','VEC3'],['uv','TEXCOORD_0','VEC2'],['uv1','TEXCOORD_1','VEC2']]){
    const data=g.attributes[key].array;let packed=data,unit=false;
    if(key==='normal'){packed=Int8Array.from(data,v=>Math.round(v*127));unit=true;}
    else if(key==='color'){packed=Uint16Array.from(data,v=>Math.round(Math.max(0,Math.min(1,v))*65535));unit=true;}
    primitive.setAttribute(semantic,doc.createAccessor().setBuffer(buffer).setType(type).setArray(packed).setNormalized(unit));
  }
  const index=g.attributes.position.count<65536?new Uint16Array(g.index.array):g.index.array;
  primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(index));
  scene.addChild(doc.createNode(label).setMesh(doc.createMesh(label).addPrimitive(primitive)));
  console.log(label.padEnd(18),String(g.index.count/3).padStart(6),'triangles',g.attributes.position.count,'vertices');
}
async function save(doc,id,file){
  const dir='public/models/env/'+id;await mkdir(dir,{recursive:true});
  await new NodeIO().registerExtensions([KHRMeshQuantization]).write(dir+'/'+file+'.glb',doc);
}
/** Kits that already carry their light, written as they are. */
export async function writeKits(id,kits,file='scenery'){
  const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer=doc.createBuffer(),scene=doc.createScene(id);
  for(const [name,kit] of Object.entries(kits))addKit(doc,buffer,scene,name,kit);
  await save(doc,id,file);
}

/** Each recipe is {make, reach, floor, only}. `only:'far'` keeps a single distant copy. */
export async function writeLibrary(id,recipes,file='scenery'){
  const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
  const buffer=doc.createBuffer(),scene=doc.createScene(id);
  for(const [name,{make,reach=1.2,floor=0,depth=.85,only}] of Object.entries(recipes))for(const far of [false,true]){
    if(only&&only!==(far?'far':'near'))continue;
    const kit=new Kit(far);make(kit);occlusion(kit,reach,floor,depth);
    addKit(doc,buffer,scene,name+(far?'_far':''),kit);
  }
  await save(doc,id,file);
}
