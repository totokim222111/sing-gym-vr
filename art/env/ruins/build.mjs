// 사막 유적: carves the whole set, bakes its light and writes
//   public/models/env/ruins/scenery.glb      world-space chunks, one material
//   public/environments/ruins/light.webp     ground map: R sun, G open sky, B sand cover, A moon
// Run from the repo root: node art/env/ruins/build.mjs [--draft]
// Vertex layout read by src/environments/ruins/stone.ts:
//   COLOR_0 = square root of the pigment + open sky, _LIGHT = sun, moon, fire, kind*16, TEXCOORD_0 = chart*512 (+32 m)
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import {MeshoptSimplifier} from 'meshoptimizer';
import {mkdir,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {KIND,MORTAR,clamp,cross,dot,lerp,sub,unit} from './kit.mjs';
import {firelight,normals,openness,Rays,sunlight} from './light.mjs';
import {BASE,build,FIRES,ground,LANTERNS,MOON,SUN} from './scene.mjs';

const draft=process.argv.includes('--draft'),t0=Date.now(),say=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1).padStart(6),...a);
const soup=build();say('carved',soup.triangles);

// Drop what the sand swallowed.
const keep=[];
for(let t=0;t<soup.triangles;t++){let hidden=true;for(let v=0;v<3&&hidden;v++){const o=t*9+v*3,[x,y,z]=[soup.pos[o],soup.pos[o+1],soup.pos[o+2]];if(y>ground(x,z).y-.10)hidden=false;}if(!hidden)keep.push(t);}
let tri=keep.map(t=>({p:[0,1,2].map(v=>soup.pos.slice(t*9+v*3,t*9+v*3+3)),c:[0,1,2].map(v=>soup.col.slice(t*9+v*3,t*9+v*3+3)),k:soup.kind[t*3],u:[0,1,2].map(v=>soup.uv.slice(t*6+v*2,t*6+v*2+2)),e:soup.crease[t*3]}));
const N=normals(tri.flatMap(t=>t.p.flat()),tri.flatMap(t=>[t.e,t.e,t.e]));
tri.forEach((t,i)=>{t.n=[0,1,2].map(v=>[N[i*9+v*3],N[i*9+v*3+1],N[i*9+v*3+2]]);});say('above sand',tri.length);

// Ground: a warped grid, thinned where it is flat.
const axis=(lo,hi,fine)=>{const K=36,f=s=>Math.sinh(s)*fine*K,a=Math.asinh(lo/fine/K),b=Math.asinh(hi/fine/K),n=Math.ceil((b-a)*K);return Array.from({length:n+1},(_,i)=>f(lerp(a,b,i/n)));};
const xs=axis(-135,135,.30),zs=axis(-128,118,.32),gp=new Float32Array(xs.length*zs.length*3),gi=[];
zs.forEach((z,j)=>xs.forEach((x,i)=>gp.set([x,ground(x,z).y,z],(j*xs.length+i)*3)));
for(let j=0;j+1<zs.length;j++)for(let i=0;i+1<xs.length;i++){const a=j*xs.length+i,b=a+1,c=a+xs.length,d=c+1;gi.push(a,c,b,b,c,d);}
const [gx,gerr]=MeshoptSimplifier.simplify(new Uint32Array(gi),gp,3,22500*3,.0005,[]);say('ground',gi.length/3,'->',gx.length/3,'error',(gerr*270).toFixed(3),'m');
const slope=(x,z)=>{const e=.12,h=(a,b)=>ground(a,b).y,n=[h(x-e,z)-h(x+e,z),2*e,h(x,z-e)-h(x,z+e)],l=Math.hypot(...n);return n.map(v=>v/l);};

const all=new Float32Array(tri.length*9+gx.length*3);tri.forEach((t,i)=>all.set(t.p.flat(),i*9));for(let i=0;i<gx.length;i++)all.set(gp.subarray(gx[i]*3,gx[i]*3+3),tri.length*9+i*3);
const world=new Rays(all);say('hierarchy');
const fires=[...FIRES.map(([x,z,s])=>({at:[x,BASE+1.45*s,z],power:s>1?6.5:2.3,reach:s>1?17:6.5})),...LANTERNS.map(([x,y,z,s])=>({at:[x,y,z],power:1.5*s,reach:5.5})),
  // Two hidden bowls just inside the gate.
  ...[-1,1].map(s=>({at:[s*1.7,1.5,-99.6],power:5,reach:7.5}))];
const memo=new Map(),lit=(p,n)=>{const key=p.map(v=>v.toFixed(3)).join()+n.map(v=>v.toFixed(2)).join();let v=memo.get(key);if(!v)memo.set(key,v=sunlight(world,p,n,SUN,draft?2:5));return v;};

// The player stands on the platform and never walks. Drop what no head position there can see:
// faces turned away from the whole box, then faces that something nearer always covers.
const BOX=[[-3,3],[.35,2.6],[-2.2,5.2]],ends=[0,1,2,3,4,5,6,7].map(i=>[BOX[0][i&1],BOX[1][i>>1&1],BOX[2][i>>2]]);
const eyes=[[0,1.6,.4],[0,1.7,3.6],[-1.6,1.2,1],[1.6,1.2,1],[-3,2.6,-2.2],[3,2.6,-2.2],[-3,.5,4.8],[3,.5,4.8],[-3,1.6,1.5],[3,1.6,1.5],[0,2.6,-2.2],[0,2.6,5.2]].slice(0,draft?6:12);
// Mortar shows only through slits that the samples would miss, so it is never called covered.
const isMortar=t=>Math.abs(t.c[0][0]-MORTAR[0])<1e-4&&Math.abs(t.c[0][2]-MORTAR[2])<1e-4;
const toss=(p,q,slit=false)=>{ // p: three corners, returns true when no eye can reach it
  const n=cross(sub(p[1],p[0]),sub(p[2],p[0]));if(ends.every(e=>dot(n,sub(e,p[0]))<=0))return true;
  if(slit)return false;
  const l=unit(n),c=[0,1,2].map(k=>(p[0][k]+p[1][k]+p[2][k])/3),at=[c];
  for(let i=0;i<3;i++){const j=(i+1)%3;at.push(p[i].map((v,k)=>lerp(v,c[k],.06)),p[i].map((v,k)=>lerp((v+p[j][k])/2,c[k],.06)));}
  for(const e of eyes)for(const a of at){const d=sub(e,a),r=Math.hypot(...d);if(dot(l,d)<=0)continue;
    if(world.cast(a[0]+l[0]*q,a[1]+l[1]*q,a[2]+l[2]*q,d[0]/r,d[1]/r,d[2]/r,r-.6,true)>=r-.6)return false;}
  return true;
};
{const before=tri.length;tri=tri.filter(t=>!toss(t.p,.012,isMortar(t)));say('seen from the platform',before,'->',tri.length);}

// Split long edges that a shadow crosses, so its border stays where it falls.
for(let pass=0;pass<(draft?1:3);pass++){
  const next=[];let cut=0;
  for(const t of tri){
    const far=Math.hypot(t.p[0][0],t.p[0][2]),s=t.p.map((p,i)=>lit(p,t.n[i]));let best=-1,len=far<16?.42:far<40?.8:far<80?1.5:3;
    for(let i=0;i<3;i++){const j=(i+1)%3,l=Math.hypot(...t.p[i].map((v,k)=>v-t.p[j][k]));if(l>len&&Math.abs(s[i]-s[j])>.35){best=i;len=l;}}
    if(best<0||t.k===KIND.leaf){next.push(t);continue;}
    cut++;const i=best,j=(i+1)%3,m=(i+2)%3,half=a=>a[i].map((v,k)=>(v+a[j][k])/2),P=half(t.p),C=half(t.c),U=half(t.u),q=half(t.n),l=Math.hypot(...q),n=q.map(v=>v/l);
    next.push({...t,p:[t.p[i],P,t.p[m]],c:[t.c[i],C,t.c[m]],u:[t.u[i],U,t.u[m]],n:[t.n[i],n,t.n[m]]},{...t,p:[P,t.p[j],t.p[m]],c:[C,t.c[j],t.c[m]],u:[U,t.u[j],t.u[m]],n:[n,t.n[j],t.n[m]]});
  }
  tri=next;say('split',cut,'->',tri.length);
}

// Chunks: rings around the player cut into sectors, so whole directions drop out of view.
const rings=[[0,15.5,8],[15.5,36,9],[36,78,6],[78,400,1]];
const chunkOf=(x,z)=>{const r=Math.hypot(x,z),i=rings.findIndex(([a,b])=>r<b),n=rings[i][2],a=Math.atan2(x,-z)/(2*Math.PI)+.5+(i?0:.5/n);return i+'-'+(Math.floor(a*n+n)%n);};
const chunks=new Map(),bucket=name=>{let c=chunks.get(name);if(!c)chunks.set(name,c={index:[],map:new Map(),pos:[],nor:[],col:[],light:[],uv:[]});return c;};
let shaded=0;const seen=new Map();
const shade=(p,n,k)=>{const key=p.map(v=>v.toFixed(3)).join()+n.map(v=>v.toFixed(2)).join()+(k===KIND.leaf||k===KIND.cloth);let v=seen.get(key);
  if(!v){shaded++;const thin=k===KIND.leaf||k===KIND.cloth,far=Math.hypot(p[0],p[2])>60;
    v={sun:thin?lit(p,SUN):lit(p,n),moon:sunlight(world,p,thin?MOON:n,MOON,draft?1:4),open:openness(world,p,n,far?9:5,draft?12:far?24:40),fire:firelight(world,p,n,fires)};seen.set(key,v);}return v;};
for(const t of tri){
  const c=bucket(chunkOf(...[0,2].map(k=>(t.p[0][k]+t.p[1][k]+t.p[2][k])/3)));
  for(let v=0;v<3;v++){
    const key=[...t.p[v].map(x=>x.toFixed(3)),...t.n[v].map(x=>x.toFixed(2)),...t.c[v].map(x=>x.toFixed(2)),t.k,...t.u[v].map(x=>x.toFixed(2))].join();
    let i=c.map.get(key);
    if(i===undefined){i=c.pos.length/3;c.map.set(key,i);const s=shade(t.p[v],t.n[v],t.k);
      c.pos.push(...t.p[v]);c.nor.push(...t.n[v]);c.col.push(...t.c[v].map(x=>Math.sqrt(clamp(x))),t.k===KIND.glow?1:s.open);
      c.light.push(s.sun,s.moon,Math.sqrt(s.fire),t.k*16/255);c.uv.push(...t.u[v].map(x=>(x+32)*512));}
    c.index.push(i);
  }
}
say('shaded',shaded,'vertices');

const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('ruins');let triangles=0;
function write(name,{pos,nor,col,light,uv,index}){
  const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];pos.forEach((v,i)=>{const k=i%3;lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);});
  const mid=lo.map((v,k)=>(v+hi[k])/2),s=Math.max(...lo.map((v,k)=>hi[k]-v))/2,prim=doc.createPrimitive();
  const set=(semantic,type,array,normalized)=>prim.setAttribute(semantic,doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized));
  set('POSITION','VEC3',Int16Array.from(pos,(v,i)=>Math.round((v-mid[i%3])/s*32767)),true);set('NORMAL','VEC3',Int8Array.from(nor,v=>Math.round(v*127)),true);
  if(col)set('COLOR_0','VEC4',Uint8Array.from(col,v=>Math.round(clamp(v)*255)),true);
  if(light)set('_LIGHT','VEC4',Uint8Array.from(light,v=>Math.round(clamp(v)*255)),true);
  if(uv)set('TEXCOORD_0','VEC2',Uint16Array.from(uv,v=>clamp(Math.round(v),0,65535)),false);
  prim.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(pos.length/3<65536?new Uint16Array(index):new Uint32Array(index)));
  scene.addChild(doc.createNode(name).setTranslation(mid).setScale([s,s,s]).setMesh(doc.createMesh(name).addPrimitive(prim)));
  triangles+=index.length/3;console.log('      ',name.padEnd(14),String(index.length/3).padStart(6),'triangles',pos.length/3,'vertices');
}
for(const [name,c] of [...chunks].sort())write('set-'+name,c);
// Ground quarters. Vertices carry the light beyond the baked map.
const quarters=new Map();
for(let i=0;i<gx.length;i+=3){
  if(toss([0,1,2].map(v=>[...gp.subarray(gx[i+v]*3,gx[i+v]*3+3)]),.03))continue;
  const m=[0,2].map(k=>(gp[gx[i]*3+k]+gp[gx[i+1]*3+k]+gp[gx[i+2]*3+k])/3),a=Math.floor((Math.atan2(m[0],-m[1])/(2*Math.PI)+.5+.5/6)*6)%6;
  if(!quarters.has(a))quarters.set(a,{map:new Map(),pos:[],nor:[],light:[],index:[]});const q=quarters.get(a);
  for(let v=0;v<3;v++){const g=gx[i+v];let j=q.map.get(g);if(j===undefined){j=q.pos.length/3;q.map.set(g,j);const p=[...gp.subarray(g*3,g*3+3)],n=slope(p[0],p[2]);
    q.pos.push(...p);q.nor.push(...n);q.light.push(lit(p,n),sunlight(world,p,n,MOON,3),openness(world,p,n,6,24),ground(p[0],p[2]).cover);}q.index.push(j);}
}
for(const [a,q] of [...quarters].sort())write('sand-'+a,q);
await writeFile('src/environments/ruins/chunks.json',JSON.stringify(scene.listChildren().map(n=>n.getName()))+'\n');
await mkdir('public/models/env/ruins',{recursive:true});
await new NodeIO().registerExtensions([KHRMeshQuantization]).write('public/models/env/ruins/scenery.glb',doc);say('total',triangles);

// Ground light map. Its frame is repeated in src/environments/ruins/light.ts.
const MAP={x0:-32,x1:32,z0:-66,z1:26},ppm=draft?4:12,W=(MAP.x1-MAP.x0)*ppm,H=(MAP.z1-MAP.z0)*ppm,data=Buffer.alloc(W*H*4),half=draft?1:2;
const open=new Float32Array(Math.ceil(W/half)*Math.ceil(H/half));
for(let j=0;j<H/half;j++)for(let i=0;i<W/half;i++){const x=MAP.x0+(i+.5)*half/ppm,z=MAP.z0+(j+.5)*half/ppm;open[j*Math.ceil(W/half)+i]=openness(world,[x,ground(x,z).y+.10,z],[0,1,0],4.5,draft?8:26);}
say('sky map');
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=MAP.x0+(i+.5)/ppm,z=MAP.z0+(j+.5)/ppm,g=ground(x,z),p=[x,g.y+.09,z],o=(j*W+i)*4,w=Math.ceil(W/half);
  const u=clamp((i+.5)/half-.5,0,w-1.001),v=clamp((j+.5)/half-.5,0,H/half-1.001),a=u|0,b=v|0,O=(c,d)=>open[Math.min(b+d,H/half-1)*w+Math.min(a+c,w-1)];
  data[o]=Math.round(255*sunlight(world,p,[0,1,0],SUN,draft?3:9,.034));data[o+3]=Math.round(255*sunlight(world,p,[0,1,0],MOON,draft?2:7,.022));
  data[o+1]=Math.round(255*lerp(lerp(O(0,0),O(1,0),u-a),lerp(O(0,1),O(1,1),u-a),v-b));data[o+2]=Math.round(255*g.cover);
}
// Soften each channel alone, and keep alpha off zero: image code drops the colour of clear pixels.
const soft=Buffer.alloc(data.length);
for(let j=0;j<H;j++)for(let i=0;i<W;i++)for(let c=0;c<4;c++){let s=0;
  for(let y=-1;y<2;y++)for(let x=-1;x<2;x++)s+=(2-Math.abs(x))*(2-Math.abs(y))*data[(clamp(j+y,0,H-1)*W+clamp(i+x,0,W-1))*4+c];
  soft[(j*W+i)*4+c]=Math.round(c<3?s/16:51+s/16*.8);}
await sharp(soft,{raw:{width:W,height:H,channels:4}}).webp({quality:88,alphaQuality:90,exact:true}).toFile('public/environments/ruins/light.webp');say('light map',W,H);
