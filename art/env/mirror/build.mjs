// 하늘 거울: carves the whole set and its image in the water, bakes the light and writes
//   public/models/env/mirror/scenery.glb      world-space chunks: set-* stone, image-* reflections, shore
//   public/environments/mirror/light.webp     ground map: R sun, G open sky, B lamps, A room around stones
// Run from the repo root: node art/env/mirror/build.mjs [--draft]
// Vertex layout read by src/environments/mirror/stone.ts:
//   COLOR_0 = square root of the pigment + open sky, _LIGHT = sun, moon, lamps, kind*16, TEXCOORD_0 = chart*512 (+32 m)
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import {mkdir,writeFile} from 'node:fs/promises';
import sharp from 'sharp';
import {KIND,MORTAR,clamp,cross,dot,lerp,mix,noise,smooth,sub,unit} from './kit.mjs';
import {firelight,normals,openness,Rays,sunlight} from './light.mjs';
import {build,LAMPS,MOON,shore,SUN,WATER} from './scene.mjs';

const draft=process.argv.includes('--draft'),t0=Date.now(),say=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1).padStart(6),...a);
const fires=LAMPS.map(([x,y,z,power,reach])=>({at:[x,y,z],power,reach}));
// The player stands on the platform and never walks: the eye stays inside this box, or inside its image under the water.
const BOX=[[-3,3],[.35,2.6],[-2.2,5.2]];
const EYES=[[0,1.6,.4],[0,1.7,3.6],[-1.6,1.2,1],[1.6,1.2,1],[-3,2.6,-2.2],[3,2.6,-2.2],[-3,.5,4.8],[3,.5,4.8],[-3,1.6,1.5],[3,1.6,1.5],[0,2.6,-2.2],[0,2.6,5.2]].slice(0,draft?6:12);
const flat=[];// Water and platform, as things that shade.
for(const [a,b,c] of [[[-400,WATER,-400],[-400,WATER,400],[400,WATER,400]],[[-400,WATER,-400],[400,WATER,400],[400,WATER,-400]]])flat.push(...a,...b,...c);
const deck=[];for(let i=0;i<24;i++){const p=q=>{const a=2*Math.PI*q/24;return [5.1*Math.cos(a),1.5+5.1*Math.sin(a)];},[a,b]=[p(i),p(i+1)];deck.push(0,0,1.5,a[0],0,a[1],b[0],0,b[1],a[0],0,a[1],a[0],WATER-.05,a[1],b[0],0,b[1],b[0],0,b[1],a[0],WATER-.05,a[1],b[0],WATER-.05,b[1]);}

function bake(soup,image){
  const low=image?WATER+.004:WATER-.02,flip=y=>image?2*WATER-y:y;
  let tri=[];
  for(let t=0;t<soup.triangles;t++){
    const T={p:[0,1,2].map(v=>soup.pos.slice(t*9+v*3,t*9+v*3+3)),c:[0,1,2].map(v=>soup.col.slice(t*9+v*3,t*9+v*3+3)),k:soup.kind[t*3],u:[0,1,2].map(v=>soup.uv.slice(t*6+v*2,t*6+v*2+2)),e:soup.crease[t*3]};
    if(T.p.every(p=>p[1]<low)||T.k!==KIND.grass&&T.p.every(p=>p[1]<shore(p[0],p[2])-.10))continue;
    if(image&&T.p.some(p=>p[1]<low)){ // The image must end exactly at the water.
      const poly=[];for(let i=0;i<3;i++){const j=(i+1)%3,a=T.p[i],b=T.p[j];if(a[1]>=low)poly.push([a,T.c[i],T.u[i]]);if((a[1]<low)!==(b[1]<low)){const s=(low-a[1])/(b[1]-a[1]);poly.push([mix(a,b,s),mix(T.c[i],T.c[j],s),[lerp(T.u[i][0],T.u[j][0],s),lerp(T.u[i][1],T.u[j][1],s)]]);}}
      for(let i=1;i+1<poly.length;i++){const q=[poly[0],poly[i],poly[i+1]];tri.push({...T,p:q.map(v=>v[0]),c:q.map(v=>v[1]),u:q.map(v=>v[2])});}
      continue;
    }
    tri.push(T);
  }
  const N=normals(tri.flatMap(t=>t.p.flat()),tri.flatMap(t=>[t.e,t.e,t.e]));
  tri.forEach((t,i)=>{t.n=[0,1,2].map(v=>[N[i*9+v*3],N[i*9+v*3+1],N[i*9+v*3+2]]);});
  const carved=tri.flatMap(t=>t.p.flat()),solid=new Rays(carved),world=new Rays([...carved,...flat,...(image?[]:deck)]);say(image?'image':'set',soup.triangles,'above water',tri.length);

  const eyes=EYES.map(([x,y,z])=>[x,flip(y),z]),ends=[0,1,2,3,4,5,6,7].map(i=>[BOX[0][i&1],flip(BOX[1][i>>1&1]),BOX[2][i>>2]]);
  const isMortar=t=>Math.abs(t.c[0][0]-MORTAR[0])<1e-4&&Math.abs(t.c[0][2]-MORTAR[2])<1e-4;
  const toss=t=>{
    const p=t.p,n=cross(sub(p[1],p[0]),sub(p[2],p[0]));if(t.k===KIND.grass)return false;
    if(ends.every(e=>dot(n,sub(e,p[0]))<=0))return true;
    if(isMortar(t)||t.k===KIND.bird)return false;
    const l=unit(n),c=[0,1,2].map(k=>(p[0][k]+p[1][k]+p[2][k])/3),at=[c];
    for(let i=0;i<3;i++){const j=(i+1)%3;at.push(p[i].map((v,k)=>lerp(v,c[k],.06)),p[i].map((v,k)=>lerp((v+p[j][k])/2,c[k],.06)));}
    for(const e of eyes)for(const a of at){const d=sub(e,a),r=Math.hypot(...d);if(dot(l,d)<=0)continue;
      if(solid.cast(a[0]+l[0]*.012,a[1]+l[1]*.012,a[2]+l[2]*.012,d[0]/r,d[1]/r,d[2]/r,r-.6,true)>=r-.6)return false;}
    return true;
  };
  tri=tri.filter(t=>!toss(t));say('  seen',tri.length);
  const memo=new Map(),lit=(p,n)=>{const key=p.map(v=>v.toFixed(3)).join()+n.map(v=>v.toFixed(2)).join();let v=memo.get(key);if(!v)memo.set(key,v=sunlight(world,p,n,SUN,draft||image?2:5));return v;};
  if(!image)for(let pass=0;pass<(draft?1:2);pass++){ // Split long edges that a shadow crosses.
    const next=[];
    for(const t of tri){
      const far=Math.hypot(t.p[0][0],t.p[0][2]),s=t.p.map((p,i)=>lit(p,t.n[i]));let best=-1,len=far<16?.5:far<40?1.1:far<80?2:4.5;
      for(let i=0;i<3;i++){const j=(i+1)%3,l=Math.hypot(...t.p[i].map((v,k)=>v-t.p[j][k]));if(l>len&&Math.abs(s[i]-s[j])>.35){best=i;len=l;}}
      if(best<0||t.k===KIND.grass){next.push(t);continue;}
      const i=best,j=(i+1)%3,m=(i+2)%3,half=a=>a[i].map((v,k)=>(v+a[j][k])/2),P=half(t.p),C=half(t.c),U=half(t.u),n=unit(half(t.n));
      next.push({...t,p:[t.p[i],P,t.p[m]],c:[t.c[i],C,t.c[m]],u:[t.u[i],U,t.u[m]],n:[t.n[i],n,t.n[m]]},{...t,p:[P,t.p[j],t.p[m]],c:[C,t.c[j],t.c[m]],u:[U,t.u[j],t.u[m]],n:[n,t.n[j],t.n[m]]});
    }
    tri=next;say('  split',tri.length);
  }
  const rings=image?[[0,30,5],[30,75,3],[75,400,1]]:[[0,15.5,7],[15.5,40,7],[40,80,5],[80,400,1]];
  const chunkOf=(x,z)=>{const r=Math.hypot(x,z),i=rings.findIndex(([a,b])=>r<b),n=rings[i][2],a=Math.atan2(x,-z)/(2*Math.PI)+.5+(i?0:.5/n);return i+'-'+(Math.floor(a*n+n)%n);};
  const chunks=new Map(),seen=new Map();
  const shade=(p,n,k)=>{const thin=k===KIND.grass,key=p.map(v=>v.toFixed(3)).join()+n.map(v=>v.toFixed(2)).join()+thin;let v=seen.get(key);
    if(!v){const far=Math.hypot(p[0],p[2])>60,up=thin?[0,1,0]:n;
      v={sun:lit(p,thin?SUN:n),moon:sunlight(world,p,thin?MOON:n,MOON,draft||image?1:4),open:openness(world,p,up,far?9:4,draft||image?12:far?24:40),fire:firelight(world,p,up,fires)};seen.set(key,v);}return v;};
  for(const t of tri){
    const name=chunkOf(...[0,2].map(k=>(t.p[0][k]+t.p[1][k]+t.p[2][k])/3));let c=chunks.get(name);if(!c)chunks.set(name,c={index:[],map:new Map(),pos:[],nor:[],col:[],light:[],uv:[]});
    for(let v=0;v<3;v++){
      const key=[...t.p[v].map(x=>x.toFixed(3)),...t.n[v].map(x=>x.toFixed(2)),...t.c[v].map(x=>x.toFixed(2)),t.k,...t.u[v].map(x=>x.toFixed(2))].join();
      let i=c.map.get(key);
      if(i===undefined){i=c.pos.length/3;c.map.set(key,i);const s=shade(t.p[v],t.n[v],t.k);
        c.pos.push(...t.p[v]);c.nor.push(...t.n[v]);c.col.push(...t.c[v].map(x=>Math.sqrt(clamp(x))),t.k===KIND.glow?1:s.open);
        c.light.push(s.sun,s.moon,Math.sqrt(s.fire),t.k*16/255);c.uv.push(...t.u[v].map(x=>(x+32)*512));}
      c.index.push(i);
    }
    // Near stones of a chunk are drawn first, so what they hide is never shaded.
  }
  return {chunks,world};
}

const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('mirror');let triangles=0;
function write(name,{pos,nor,col,light,uv,index}){
  const order=Array.from({length:index.length/3},(_,t)=>t),far=order.map(t=>{const i=index[t*3]*3;return Math.hypot(pos[i],pos[i+1],pos[i+2]);});order.sort((a,b)=>far[a]-far[b]);
  // Vertices follow in the order of first use.
  const map=new Int32Array(pos.length/3).fill(-1),from=[],idx=[];for(const t of order)for(let v=0;v<3;v++){const i=index[t*3+v];if(map[i]<0){map[i]=from.length;from.push(i);}idx.push(map[i]);}
  const pick=(a,n)=>from.flatMap(i=>a.slice(i*n,i*n+n)),P=pick(pos,3);
  const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];P.forEach((v,i)=>{const k=i%3;lo[k]=Math.min(lo[k],v);hi[k]=Math.max(hi[k],v);});
  const mid=lo.map((v,k)=>(v+hi[k])/2),s=Math.max(...lo.map((v,k)=>hi[k]-v))/2,prim=doc.createPrimitive();
  const set=(semantic,type,array,normalized)=>prim.setAttribute(semantic,doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized));
  set('POSITION','VEC3',Int16Array.from(P,(v,i)=>Math.round((v-mid[i%3])/s*32767)),true);set('NORMAL','VEC3',Int8Array.from(pick(nor,3),v=>Math.round(v*127)),true);
  set('COLOR_0','VEC4',Uint8Array.from(pick(col,4),v=>Math.round(clamp(v)*255)),true);
  set('_LIGHT','VEC4',Uint8Array.from(pick(light,4),v=>Math.round(clamp(v)*255)),true);
  set('TEXCOORD_0','VEC2',Uint16Array.from(pick(uv,2),v=>clamp(Math.round(v),0,65535)),false);
  prim.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(from.length<65536?new Uint16Array(idx):new Uint32Array(idx)));
  scene.addChild(doc.createNode(name).setTranslation(mid).setScale([s,s,s]).setMesh(doc.createMesh(name).addPrimitive(prim)));
  triangles+=idx.length/3;console.log('      ',name.padEnd(14),String(idx.length/3).padStart(6),'triangles',from.length,'vertices');
}
const set=bake(build(),false);for(const [name,c] of [...set.chunks].sort())write('set-'+name,c);
const image=bake(build(true),true);for(const [name,c] of [...image.chunks].sort())write('image-'+name,c);

// Low bank behind the landing, one strip of polar cells.
{const c={pos:[],nor:[],col:[],light:[],uv:[],index:[]},A=56,R=[11,13.5,15.5,17,18.5,20,22,24.5,28,33,40,50,64,84,112,150];
  R.forEach((r,j)=>{for(let i=0;i<=A;i++){const a=(100+160*i/A)*Math.PI/180,x=Math.sin(a)*r,z=-Math.cos(a)*r,y=shore(x,z),e=.25,n=unit([shore(x-e,z)-shore(x+e,z),2*e,shore(x,z-e)-shore(x,z+e)]),p=[x,y+.02,z];
    c.pos.push(x,y,z);c.nor.push(...n);const s=smooth(WATER-.1,WATER+.7,y)*(.6+.5*noise(x*.2,z*.2)),t=mix([.62,.59,.55],[.30,.275,.20],clamp(s));
    c.col.push(...t.map(v=>Math.sqrt(v)),openness(set.world,p,n,4,draft?8:30));c.light.push(sunlight(set.world,p,n,SUN,3),sunlight(set.world,p,n,MOON,3),Math.sqrt(firelight(set.world,p,n,fires)),KIND.land*16/255);c.uv.push(32*512,32*512);}
    if(j)for(let i=0;i<A;i++){const q=(j-1)*(A+1)+i,w=j*(A+1)+i,ys=[q,q+1,w,w+1].map(v=>c.pos[v*3+1]);if(Math.max(...ys)<WATER-.02)continue;c.index.push(q,q+1,w,q+1,w+1,w);}});
  const g=c.index,p=i=>c.pos.slice(i*3,i*3+3);if(cross(sub(p(g[1]),p(g[0])),sub(p(g[2]),p(g[0])))[1]<0)for(let i=0;i<g.length;i+=3)[g[i+1],g[i+2]]=[g[i+2],g[i+1]];
  write('shore',c);}
await writeFile('src/environments/mirror/chunks.json',JSON.stringify(scene.listChildren().map(n=>n.getName()))+'\n');
await mkdir('public/models/env/mirror',{recursive:true});
await new NodeIO().registerExtensions([KHRMeshQuantization]).write('public/models/env/mirror/scenery.glb',doc);say('total',triangles);

// Ground light map. Its frame is repeated in src/environments/mirror/light.ts.
const MAP={x0:-32,x1:32,z0:-66,z1:26},ppm=draft?4:8,W=(MAP.x1-MAP.x0)*ppm,H=(MAP.z1-MAP.z0)*ppm,data=Buffer.alloc(W*H*4),world=set.world;
// Open sky, lamps and distances change slowly: every second texel, spread by the blur below.
for(const slow of [true,false])for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=MAP.x0+(i+.5)/ppm,z=MAP.z0+(j+.5)/ppm,p=[x,WATER+.05,z],o=(j*W+i)*4;
  if(!slow){data[o]=Math.round(255*sunlight(world,p,[0,1,0],SUN,draft?3:7,.030));const q=((j&~1)*W+(i&~1))*4;for(let c=1;c<4;c++)data[o+c]=data[q+c];continue;}
  if(i&1||j&1)continue;
  const open=openness(world,p,[0,1,0],3,draft?8:26);data[o+1]=Math.round(255*open);
  data[o+2]=Math.round(255*Math.sqrt(clamp(firelight(world,[x,WATER+.03,z],[0,1,0],fires)*1.5)));
  // Distance to the nearest foot, for the rings on the water: up to 1.6 m.
  let near=1.6;for(let a=0;a<(draft?8:16);a++){const t=a*2*Math.PI/(draft?8:16);near=Math.min(near,world.cast(x,WATER+.06,z,Math.cos(t),0,Math.sin(t),near));}
  data[o+3]=Math.round(51+204*near/1.6);
}
const soft=Buffer.alloc(data.length);
for(let j=0;j<H;j++)for(let i=0;i<W;i++)for(let c=0;c<4;c++){let s=0;
  for(let y=-1;y<2;y++)for(let x=-1;x<2;x++)s+=(2-Math.abs(x))*(2-Math.abs(y))*data[(clamp(j+y,0,H-1)*W+clamp(i+x,0,W-1))*4+c];
  soft[(j*W+i)*4+c]=Math.round(s/16);}
await sharp(soft,{raw:{width:W,height:H,channels:4}}).webp({quality:88,alphaQuality:88,exact:true}).toFile('public/environments/mirror/light.webp');say('light map',W,H);
