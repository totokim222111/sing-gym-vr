// 거꾸로 선 도시: the cable-stayed bridge, its station, the lines beside it and the towers that hang nearest.
// Run from the repo root: node art/env/inverted/build.mjs   (--draft: coarse light bake; --keep-maps: leave the two pictures as they are)
// Writes public/models/env/inverted/scenery.glb and the two light maps next to the other pictures.
import {writeFile} from 'node:fs/promises';
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import sharp from 'sharp';
import * as T from 'three';
import {carrier,clamp,Hierarchy,KIND,Kit,lightBaker,seeded,unit} from './kit.mjs';
import {near,plan,solids,TOWER,blocks} from './city.mjs';
import * as hang from './towers.mjs';
import * as span from './bridge.mjs';

const QUICK=process.argv.includes('--draft'),MODEL='public/models/env/inverted/scenery.glb',DIR='public/environments/inverted/';
const SUN=unit(plan.sun),CITY_SUN=unit(plan.citySun),MOON=unit(plan.moon),DECK=plan.deck,TOP=plan.ceiling,PI=Math.PI;
const TINTS=['#d9d3c6','#c3c9cf','#cfc3ae','#aeb7c0','#e2ddd2','#b9b3a8'];

// ---- Prototypes and placements -------------------------------------------------------
const protos=new Map(),sets=new Map(),lamps=[];
const register=(name,k)=>protos.set(name,{...k.build(),name,triangles:k.triangles});
const place=(set,p)=>{if(!sets.has(set))sets.set(set,[]);sets.get(set).push(p);};
const recipes={ // Maker and the distance where the lighter copy takes over.
  lamp:[span.lamp,20],bench:[span.bench,16],treeA:[span.planter(true,1),21],treeB:[span.planter(true,2),21],shrubs:[span.planter(false,3),14],viewer:[span.viewer,99],kiosk:[span.kiosk,99],stools:[span.stools,99],
  windsock:[span.windsock,99],cradle:[span.cradle,99],cabinet:[span.cabinet,99],bollard:[span.bollard,99],airship:[span.airship,60],cabin:[span.cabin,99],lift:[span.lift,999],
};
function put(set,name,p){
  const [make,limit]=recipes[name],lod=Math.hypot(p.x,p.z)>limit?1:0,model=name+(lod?'_far':'');
  if(!protos.has(model)){const k=new Kit(lod);make(k);register(model,k);}
  place(set,{...p,model});
  const c=carrier(p),light=(x,y,z,power=1,reach=9,clear=.35)=>lamps.push({at:c.point(x,y,z),power,reach,clear});
  if(name==='lamp')light(0,4.80,1.15,1.7,11);
  if(name==='kiosk'){light(0,2.45,.75,1.1,7,.2);light(0,1.9,-.3,.5,3,.3);}
  if(name==='bollard')light(0,.72,0,.45,4,.2);
}
const unique=(set,name,make,p={},lod=0)=>{const k=new Kit(lod);make(k);register(name,k);place(set,{x:0,y:DECK,z:0,...p,model:name});};

// ---- Bridge --------------------------------------------------------------------------
unique('ahead','mastsFront',span.masts(false),{z:-46});unique('rear','mastsRear',span.masts(true),{z:15});
unique('rigL','staysFront',k=>{span.stays(-46,[7,11.6,16.2,20.8,25.4])(k);});
unique('far','staysFar',span.stays(-46,[-7,-11.6,-16.2,-20.8,-25.4,-30]));
unique('rigR','staysOver',span.stays(15,[-7,-20.8,-25.4,-30]));unique('rear','staysRear',span.stays(15,[7,11.6,16.2,20.8,25.4,30]));
for(const s of [-1,1]){
  const O=span.OUT,cut=(a,b,z0,z1)=>[[a[0],Math.min(a[1],z0)],[b[0],Math.max(b[1],z1)]];
  const name=s<0?'L':'R';
  unique('hub'+name,'railHub'+name,k=>{for(let i=1;i<4;i++)span.railing(k,O[i],O[i+1],s);span.railing(k,...cut(O[0],O[1],14,5.2),s);span.railing(k,...cut(O[4],O[5],-7.2,-15.4),s);});
  unique('ahead','railAhead'+name,k=>{span.railing(k,...cut(O[4],O[5],-15.4,-44.1),s,{step:2.05});});
  unique('far','railFar'+name,k=>{span.railing(k,...cut(O[4],O[5],-44.1,-77),s,{step:3.3});});
  unique('rear','railRear'+name,k=>{span.railing(k,...cut(O[0],O[1],58,14),s,{step:2.9});});
  const hub='hub'+name,yaw=-s*PI/2;
  for(const [set,z] of [[hub,-9.0],['ahead',-21.6],['ahead',-34.2],['far',-52.6],['far',-65.2],['rear',11.4],['rear',24],['rear',37],['rear',50]])put(set,'lamp',{x:s*6.72,y:DECK,z,yaw});
  for(const [set,z,n] of [[hub,-12.4,'bench'],['ahead',-28,'bench'],['ahead',-40.6,'bench'],['far',-59,'bench'],['rear',19.6,'bench'],['rear',31,'bench'],
    ['ahead',-17.0,'treeA'],['ahead',-24.8,'shrubs'],['ahead',-31.2,'treeB'],['ahead',-37.4,'shrubs'],['far',-50.0,'treeA'],['far',-56,'treeB'],['far',-62.2,'treeA'],['far',-68.4,'treeB'],['far',-74,'treeA'],
    ['rear',8.4,'shrubs'],['rear',21.8,'treeA'],['rear',28,'treeB'],['rear',34,'treeA'],['rear',43,'treeB']])
    put(set,n,{x:s*(n==='bench'?6.55:6.45),y:DECK,z,yaw:n==='bench'?yaw:PI/2});
}
// The two balconies are furnished differently.
put('hubL','viewer',{x:-9.95,y:DECK,z:-3.6,yaw:-PI/2-.25});put('hubL','viewer',{x:-9.95,y:DECK,z:.4,yaw:-PI/2+.15});
put('hubL','treeB',{x:-9.4,y:DECK,z:3.05,yaw:.42});put('hubL','bench',{x:-9.85,y:DECK,z:-1.6,yaw:PI/2});put('hubL','cabinet',{x:-6.85,y:DECK,z:-10.6,yaw:PI/2});
put('hubL','windsock',{x:-10.55,y:DECK,z:1.75,yaw:-2.5});put('hubL','cradle',{x:-7.4,y:DECK,z:-15.9,yaw:-PI/2});
put('hubR','kiosk',{x:9.35,y:DECK,z:1.05,yaw:-PI/2});put('hubR','stools',{x:7.35,y:DECK,z:.45,yaw:PI/2});put('hubR','treeA',{x:9.5,y:DECK,z:-4.1,yaw:.12});put('hubR','bench',{x:10.1,y:DECK,z:-2.15,yaw:-PI/2});put('hubR','shrubs',{x:7.0,y:DECK,z:5.0,yaw:.5});
unique('station','station',span.station);
for(const s of [-1,1])for(const [x,z] of [[5.2,-75.6],[8.6,-77.6],[11.6,-80.4]])put('station','bollard',{x:s*x,y:DECK,z});
lamps.push({at:[0,6.8,-83.5],power:1.2,reach:13,clear:.3},{at:[-4.35,4.2,-77.6],power:.5,reach:8,clear:.4},{at:[4.35,4.2,-77.6],power:.5,reach:8,clear:.4});
for(const s of [-1,1])for(const [set,z] of [['rear',15]])lamps.push({at:[s*8.2,2.1,z],power:.8,reach:6,clear:.25});
for(const x of [-4,0,4])lamps.push({at:[x,9.3,14.8],power:1.5,reach:13,clear:.3});
unique('landing','landing',span.landing);lamps.push({at:[0,3.2,74],power:2,reach:12,clear:.3});
put('landing','airship',{x:-15,y:20.5,z:79,yaw:-2.75,scale:1.1});
unique('left','ropeway',span.ropeway,{y:0});unique('right','link',span.link,{y:0});lamps.push({at:[37,16,-13],power:2,reach:12,clear:.4});
put('movers','cabin',{x:0,y:0,z:0});put('movers','airship',{x:80,y:0,z:0});put('movers','lift',{x:0,y:0,z:0});

// ---- City ----------------------------------------------------------------------------
unique('great','greatTower',hang.greatTower,{x:0,y:TOP,z:TOWER.z,hang:true,tint:4,seed:.37});
const CITY=8;
for(const t of near){
  const d=Math.hypot(t.x,t.z),lod=d>205?1:0,variant=t.seed<.5?0:1,model=t.name+variant+(lod?'_far':'');
  if(!protos.has(model)){const k=new Kit(lod);hang.tower(t.name,variant)(k);register(model,k);}
  const sector=Math.floor(((Math.atan2(t.x,-t.z)/(2*PI)+1+.5/CITY)%1)*CITY);
  place('city'+sector,{x:t.x,y:TOP,z:t.z,yaw:t.quarter*PI/2,hang:true,tint:TINTS.indexOf(t.tint),seed:t.seed,model});
}

// ---- What can be seen at all ---------------------------------------------------------
// The player stays on the platform. A face that points away from every place a head can be, or that stands behind
// something from all of them, is never drawn.
const HEAD={at:[0,1.5,.7],half:[1.9,1.0,2.2]},EYES=[[0,1.6,0],[-1.4,1.5,-.6],[1.4,1.5,-.6],[0,2.2,1.6],[0,.9,.4]];
const corners=(g,c,t)=>[0,1,2].map(i=>{const v=g.index[t+i]*3;return c.point(g.pos[v],g.pos[v+1],g.pos[v+2]);});
function facing(set,p){
  const g=protos.get(p.model),c=carrier(p),n=g.index.length/3,bits=new Uint8Array(Math.ceil(n/32)*4);
  for(let t=0;t<n;t++){
    if(set!=='movers'&&g.meta[g.index[t*3]*4]!==KIND.cloth){
      const [a,b,d]=corners(g,c,t*3),e=b.map((x,k)=>x-a[k]),f=d.map((x,k)=>x-a[k]),m=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]];
      if(m.reduce((q,x,k)=>q+x*(HEAD.at[k]-a[k])+Math.abs(x)*HEAD.half[k],0)<=0)continue;
    }
    bits[t>>3]|=1<<(t&7);
  }
  p.bits=bits;
}
const each=function*(){for(const [set,list] of sets)for(const p of list)yield [set,p];};
for(const [set,p] of each())facing(set,p);
const count=()=>{for(const [,p] of each()){const g=protos.get(p.model);p.used=new Uint8Array(g.count);p.seen=0;for(let t=0;t<g.index.length/3;t++)if(p.bits[t>>3]>>(t&7)&1){p.seen++;for(let i=0;i<3;i++)p.used[g.index[t*3+i]]=1;}}};
const thin=new Set([KIND.lamp]),gather=ok=>{const out=[];for(const [set,p] of each()){if(set==='movers'||!ok(set))continue;const g=protos.get(p.model),c=carrier(p);for(let t=0;t<g.index.length;t+=3)if(!thin.has(g.meta[g.index[t]*4]))for(const v of corners(g,c,t))out.push(...v);}return out;};
const isCity=s=>s.startsWith('city')||s==='great';
const everything=gather(()=>true),floor=[];
{ // The deck itself hides and shades what lies below it.
  const q=(x0,x1,z0,z1)=>floor.push(x0,DECK-.05,z0,x1,DECK-.05,z0,x1,DECK-.05,z1,x0,DECK-.05,z0,x1,DECK-.05,z1,x0,DECK-.05,z1);q(-7.2,7.2,58,-77);q(-10.7,10.7,4.2,-6.2);
}
{
  console.time('hidden');
  const all=new Hierarchy(Float32Array.from([...everything,...floor]));let dropped=0;
  for(const [set,p] of each()){
    if(set==='movers')continue;const g=protos.get(p.model),c=carrier(p);
    for(let t=0;t<g.index.length/3;t++){
      if(!(p.bits[t>>3]>>(t&7)&1)||g.meta[g.index[t*3]*4]===KIND.cloth)continue;
      const [a,b,d]=corners(g,c,t*3),far=Math.hypot(...a)+1,size=Math.max(Math.hypot(...a.map((v,k)=>v-b[k])),Math.hypot(...a.map((v,k)=>v-d[k])),Math.hypot(...b.map((v,k)=>v-d[k]))),n=Math.min(9,2+Math.round(size/far*40));
      let open=false;
      for(let i=0;i<=n&&!open;i++)for(let j=0;i+j<=n&&!open;j++){
        const u=.02+.94*i/n,v=.02+.94*j/n,w=1-u-v,q=[0,1,2].map(k=>a[k]*u+b[k]*v+d[k]*w);
        for(const e of EYES){const r=q.map((x,k)=>x-e[k]),l=Math.hypot(...r);if(all.trace(...e,r[0]/l,r[1]/l,r[2]/l,l*.9985-.015,true)>=l*.9985-.015){open=true;break;}}
      }
      if(!open){p.bits[t>>3]&=~(1<<(t&7));dropped++;}
    }
  }
  console.timeEnd('hidden');console.log('hidden faces dropped',dropped);
}
count();

// ---- Report --------------------------------------------------------------------------
let total=0;
for(const [name,list] of sets){const t=list.reduce((n,p)=>n+p.seen,0);total+=t;console.log(name.padEnd(8),String(t).padStart(6),'triangles',list.length,'placements');}
console.log('total',total);
{ const sum=new Map();for(const [,p] of each())sum.set(p.model,(sum.get(p.model)??0)+p.seen);console.log([...sum].sort((a,b)=>b[1]-a[1]).slice(0,30).map(([n,t])=>n+' '+t+'/'+protos.get(n).triangles).join(', ')); }

// ---- Bake ----------------------------------------------------------------------------
console.time('bake');
/** Offset of each vertex towards its own faces: a corner that ends inside a post must not bake black. */
function inward(g){
  if(g.pull)return g.pull;
  const sum=new Float32Array(g.count*4);
  for(let t=0;t<g.index.length;t+=3)for(let i=0;i<3;i++){
    const v=g.index[t+i];for(let k=0;k<3;k++)sum[v*4+k]+=(g.pos[g.index[t]*3+k]+g.pos[g.index[t+1]*3+k]+g.pos[g.index[t+2]*3+k])/3-g.pos[v*3+k];sum[v*4+3]++;
  }
  g.pull=new Float32Array(g.count*3);
  for(let v=0;v<g.count;v++){const d=[0,1,2].map(k=>sum[v*4+k]/sum[v*4+3]),l=Math.hypot(...d)||1,f=Math.min(.9,l*.22)/l;for(let k=0;k<3;k++)g.pull[v*3+k]=d[k]*f;}
  return g.pull;
}
// The bridge is lit by the sun over the clouds. The city hangs in light that comes in almost level, from under its edge.
const low=[...gather(s=>!s.startsWith('city')),...floor],streets=[];
for(const [shape,x,z,w,d,y0,y1,,,,isNear] of solids()){
  if(isNear||Math.hypot(x,z)>480)continue;const k=shape?.8:1,a=x-w*k,b=x+w*k,c=z-d*k,e=z+d*k;
  const q=(p,r,s,t)=>streets.push(...p,...r,...s,...p,...s,...t);
  q([a,y0,c],[b,y0,c],[b,y0,e],[a,y0,e]);q([a,y0,c],[b,y0,c],[b,y1,c],[a,y1,c]);q([a,y0,e],[b,y0,e],[b,y1,e],[a,y1,e]);q([a,y0,c],[a,y0,e],[a,y1,e],[a,y1,c]);q([b,y0,c],[b,y0,e],[b,y1,e],[b,y1,c]);
}
streets.push(-900,TOP,-900,900,TOP,-900,900,TOP,900,-900,TOP,-900,900,TOP,900,-900,TOP,900);
const cityWorld=new Hierarchy(Float32Array.from([...gather(isCity),...streets])),bridgeWorld=new Hierarchy(Float32Array.from(low));
const lightCity=lightBaker(cityWorld,{sun:CITY_SUN,moon:MOON,lamps:[]}),light=lightBaker(bridgeWorld,{sun:SUN,moon:MOON,lamps}),bakes=new Map();
for(const [set,list] of sets){
  const out=[],city=isCity(set);
  for(const p of list){
    const g=protos.get(p.model),pull=inward(g),c=carrier(p),memo=new Map();
    for(let i=0;i<g.count;i++){
      if(!p.used[i])continue;
      const leaf=g.meta[i*4]===KIND.leaf,n=[g.nor[i*3],g.nor[i*3+1],g.nor[i*3+2]].map(v=>v/127),q=[0,1,2].map(k=>g.pos[i*3+k]+pull[i*3+k]),key=q.map(v=>v.toFixed(2)).join()+'|'+n.map(v=>v.toFixed(leaf?1:2));let b=memo.get(key);
      if(!b){
        const P=c.point(...q),N=c.normal(...n),range=Math.hypot(P[0],P[2]);
        if(set==='movers')b=[255,255,Math.round(255*clamp(.66+.34*N[1])),0];
        else b=(city?lightCity:light)(P,N,{leaf,spread:city?.035:range>30?.02:.012,rays:QUICK?6:city?16:range>30?14:22,lift:city?.12:range>30?.05:.02,reach:city?46:leaf?1.4:clamp(.05*range,1.8,6)});
        memo.set(key,b);
      }
      out.push(...b);
    }
  }
  bakes.set(set,out);
}
console.timeEnd('bake');
console.time('maps');
if(!process.argv.includes('--keep-maps')){ // Deck light: R sun, G open sky, B lamps. Cloud sea: shadows of the bridge and the hanging towers over 520 m.
  const w=QUICK?96:384,h=QUICK?256:1024,data=Buffer.alloc(w*h*3),up=[0,1,0],{x:X,near:Z0,far:Z1}=plan.map;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const p=[-X+2*X*(i+.5)/w,DECK+.004,Z0+(Z1-Z0)*(j+.5)/h];if(Math.abs(p[0])>7.4&&(p[2]<-8.5||p[2]>6.5&&p[2]>-70))continue;
    const [s,,o,l]=light(p,up,{rays:QUICK?6:18,spread:.0055,reach:1.6});data.set([s,o,l],(j*w+i)*3);
  }
  await sharp(data,{raw:{width:w,height:h,channels:3}}).blur(.5).webp({quality:88}).toFile(DIR+'deck-light.webp');
  const n=QUICK?64:192,sea=Buffer.alloc(n*n*3),both=new Hierarchy(Float32Array.from([...low,...gather(s=>s.startsWith('city'))])),shadow=lightBaker(both,{sun:[SUN[0],SUN[1]*1.5,SUN[2]],moon:MOON,lamps:[]});
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const [s]=shadow([-260+520*(i+.5)/n,-22,-260+520*(j+.5)/n],up,{rays:0,spread:.05});sea.set([s,s,s],(j*n+i)*3);}
  await sharp(sea,{raw:{width:n,height:n,channels:3}}).blur(1.4).webp({quality:86}).toFile(DIR+'cloud-shadow.webp');
}
console.timeEnd('maps');

// ---- Traffic -------------------------------------------------------------------------
// Stretches of lane that the player can see between the buildings. The cars on them are drawn by life.ts.
const runs=[];
{
  const sight=new Hierarchy(Float32Array.from([...gather(isCity),...streets.slice(0,-18)])),clear=(x,z)=>{const e=[0,1.6,0],r=[x,TOP-.6-1.6,z],l=Math.hypot(...r);return sight.trace(...e,r[0]/l,r[1]/l,r[2]/l,l-.4,true)>=l-.4;};
  const lane=(along,fixed,dir)=>{
    let from;const flush=to=>{if(from!==undefined&&to-from>30){const a=along==='z'?[fixed,from]:[from,fixed],b=along==='z'?[fixed,to]:[to,fixed];runs.push(dir>0?[...a,...b]:[...b,...a]);}from=undefined;};
    for(let v=-330;v<=330;v+=6){const x=along==='z'?fixed:v,z=along==='z'?v:fixed,ok=Math.hypot(x,z)<335&&Math.hypot(x-TOWER.x,z-TOWER.z)>TOWER.plaza+2&&Math.hypot((x-90)/36,(z+62)/44)>1&&clear(x,z);if(ok&&from===undefined)from=v;if(!ok)flush(v-6);}flush(330);
  };
  const lines=(key0,key1,origin)=>{const edges=[...new Set(blocks.map(b=>b[key0]))].sort((a,b)=>a-b),ends=[...new Set(blocks.map(b=>b[key1]))].sort((a,b)=>a-b),out=[];for(const e of ends){const next=edges.find(v=>v>e+.1);if(next&&Math.abs(e)<340&&next-e<30)out.push([(e+next)/2,(next-e)/2]);}return out;};
  for(const [mid,half] of lines('x0','x1'))for(const o of half>13?[6.3,9.6]:half>9?[1.7,5.0]:[1.7])for(const s of [-1,1])lane('z',mid+s*o,s);
  for(const [mid,half] of lines('z0','z1'))for(const o of half>9?[1.7,5.0]:[1.7])for(const s of [-1,1])lane('x',mid+s*o,s);
}
console.log('lanes in sight',runs.length,'metres',Math.round(runs.reduce((s,r)=>s+Math.hypot(r[2]-r[0],r[3]-r[1]),0)));

// ---- Trim ----------------------------------------------------------------------------
// Hidden faces have cast their shadows by now. What no copy of a prototype shows is not shipped.
for(const [name,g] of protos){
  const copies=[...sets.values()].flat().filter(p=>p.model===name),n=g.index.length/3,shown=(p,t)=>p.bits[t>>3]>>(t&7)&1;
  const kept=[];for(let t=0;t<n;t++)if(copies.some(p=>shown(p,t)))kept.push(t);
  if(!kept.length){protos.delete(name);for(const [s,l] of sets)sets.set(s,l.filter(p=>p.model!==name));continue;}
  const map=new Int32Array(g.count).fill(-1);let size=0;
  for(const t of kept)for(let i=0;i<3;i++)map[g.index[t*3+i]]=0;
  for(let i=0;i<g.count;i++)if(!map[i])map[i]=size++;
  const some=(a,k)=>Array.from(a).filter((_,i)=>map[Math.floor(i/k)]>=0);
  for(const p of copies){const bits=new Uint8Array(Math.ceil(kept.length/32)*4);kept.forEach((t,i)=>{if(shown(p,t))bits[i>>3]|=1<<(i&7);});p.bits=bits;}
  protos.set(name,{...g,pos:some(g.pos,3),nor:some(g.nor,3),col:some(g.col,4),meta:some(g.meta,4),uv:some(g.uv,2),index:kept.flatMap(t=>[0,1,2].map(i=>map[g.index[t*3+i]])),count:size});
}

// ---- Write ---------------------------------------------------------------------------
const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('inverted');
const accessor=(type,array,normalized=false)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized);
function geometry(name,g){
  const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];g.pos.forEach((v,i)=>{lo[i%3]=Math.min(lo[i%3],v);hi[i%3]=Math.max(hi[i%3],v);});
  const mid=lo.map((v,k)=>(v+hi[k])/2),half=Math.max(...hi.map((v,k)=>(v-lo[k])/2),1e-3);
  const primitive=doc.createPrimitive().setAttribute('POSITION',accessor('VEC3',Int16Array.from(g.pos,(v,i)=>Math.round((v-mid[i%3])/half*32767)),true))
    .setAttribute('NORMAL',accessor('VEC3',Int8Array.from(g.nor),true)).setAttribute('COLOR_0',accessor('VEC4',Uint8Array.from(g.col),true))
    .setAttribute('_META',accessor('VEC4',Uint8Array.from(g.meta))).setAttribute('TEXCOORD_0',accessor('VEC2',Int16Array.from(g.uv)))
    .setIndices(accessor('SCALAR',g.count<65536?Uint16Array.from(g.index):Uint32Array.from(g.index)));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)).setTranslation(mid).setScale([half,half,half]));
}
const ids=new Map([...protos.keys()].map((name,i)=>[name,i]));for(const [name,i] of ids)geometry('p'+i,protos.get(name));
const node=(name,attributes)=>{const p=doc.createPrimitive();for(const [k,v] of Object.entries(attributes))p.setAttribute(k,v);scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)));};
// The light runs per vertex and the placements per copy, so they cannot share one primitive. A negative scale hangs a copy head down.
for(const [name,list] of sets){node('light-'+name,{_LIGHT:accessor('VEC4',Uint8Array.from(bakes.get(name)),true)});node('seen-'+name,{_SEEN:accessor('VEC4',Uint8Array.from(list.flatMap(p=>[...p.bits])))});node('set-'+name,{
  _PLACE:accessor('VEC4',Float32Array.from(list.flatMap(p=>[ids.get(p.model),p.x,p.y,p.z]))),
  _POSE:accessor('VEC4',Float32Array.from(list.flatMap(p=>[p.yaw??0,(p.scale??1)*(p.hang?-1:1),p.tint??-1,p.seed??0])))});}
node('lamps',{_LAMP:accessor('VEC4',Float32Array.from(lamps.flatMap(l=>[...l.at,l.power])))});
node('lanes',{_LANE:accessor('VEC4',Float32Array.from(runs.flat()))});
const bytes=await new NodeIO().registerExtensions([KHRMeshQuantization]).writeBinary(doc);await writeFile(MODEL,bytes);
console.log('scenery.glb',(bytes.length/1e6).toFixed(2),'MB,',ids.size,'prototypes, sets',[...sets.keys()].join(' '));
