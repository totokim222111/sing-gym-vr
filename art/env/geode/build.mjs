// 수정 대공동: grows the cavern once, traces its light, and keeps only what a head at the player's place can see.
// Run from the repo root: node art/env/geode/build.mjs [--draft] [--no-map] [--mirror]
// Writes scenery.glb (rock and quartz in sectors, one floating crystal) and ground-light.webp.
// --mirror also writes .local/geode-mirror.glb, the hall as the lake sees it (tools/gen/env/geode/lake.mjs).
import {mkdir,readFile} from 'node:fs/promises';
import {isMainThread,parentPort,Worker,workerData} from 'node:worker_threads';
import {Document,NodeIO} from '@gltf-transform/core';
import {EXTMeshoptCompression,KHRMeshQuantization} from '@gltf-transform/extensions';
import {MeshoptEncoder} from 'meshoptimizer';
import sharp from 'sharp';
import {Crystals,add,clamp,cross,crystal,dot,hash,len,linear,smooth,sub,unit} from './mineral.mjs';
import {build,setGround,terrain} from './scene.mjs';
import {Tracer} from './trace.mjs';

const flags=isMainThread?process.argv:workerData,has=f=>flags.includes(f),draft=has('--draft'),started=Date.now(),say=(...a)=>isMainThread&&console.log(((Date.now()-started)/1000).toFixed(1).padStart(6)+'s',...a);
const plan=JSON.parse(await readFile('src/environments/geode/plan.json','utf8'));
const deg=Math.PI/180,SUN=[Math.sin(plan.sun.azimuth*deg)*Math.cos(plan.sun.elevation*deg),Math.sin(plan.sun.elevation*deg),-Math.cos(plan.sun.azimuth*deg)*Math.cos(plan.sun.elevation*deg)];
setGround(terrain(plan));
const {S,C}=build(plan);
say('rock',S.triangles,'quartz',C.triangles,'from',C.count,'crystals');

// One hierarchy for everything; quartz comes after rock, so a hit tells them apart.
const rocks=S.triangles,total=rocks+C.triangles,P=concat(S.pos,C.pos),N=concat(S.nor,C.nor),all=new Tracer(P),stoneOnly=new Tracer(S.pos);
function concat(a,b){const o=new Float64Array(a.length+b.length);o.set(a);o.set(b,a.length);return o;}
say('hierarchy',total);

// ---- Visibility ------------------------------------------------------------------------
const eyes=[[0,1.62,0],[-2.7,1.6,.6],[2.7,1.6,.6],[-1.7,1.5,-2.4],[1.7,1.5,-2.4],[0,1.6,2.8],[0,2.5,.4],[0,.5,-.6],[-1.6,.9,1.2],[1.6,.9,1.2]],lakeEyes=[[0,2*plan.water-1.6,0]];
/** Flags for triangles `from`, `from+step`...: can any of the eyes see a part of it? */
function visible(mirror,from,step){
  const points=mirror?lakeEyes:eyes,keep=[];
  for(let i=from;i<total;i+=step){
    const o=i*9,a=[P[o],P[o+1],P[o+2]],b=[P[o+3],P[o+4],P[o+5]],c=[P[o+6],P[o+7],P[o+8]],n=cross(sub(b,a),sub(c,a)),l=len(n);if(l<1e-9)continue;
    const near=Math.min(...[a,b,c].map(p=>Math.hypot(p[0],p[1]-1.6,p[2]))),size=Math.max(len(sub(b,a)),len(sub(c,a)),len(sub(c,b)));
    if(Math.max(a[1],b[1],c[1])<plan.water)continue;
    // The causeway would show its undersides; the lake never mirrors its top.
    if(mirror&&Math.max(a[1],b[1],c[1])<plan.lane+.12&&Math.abs(a[0])<8&&a[2]>-79)continue;
    const m=Math.max(1,Math.min(draft?4:8,Math.ceil(size/near/.024)));
    search:for(const e of points){
      if(dot(n,sub(e,a))<=0)continue;
      for(let u=0;u<m;u++)for(let v=0;u+v<m;v++){
        const s=(u+1/3)/m,t=(v+1/3)/m,p=[0,1,2].map(k=>a[k]+(b[k]-a[k])*s+(c[k]-a[k])*t+n[k]/l*.004),d=sub(e,p),q=len(d);
        // Seen from the lake, only what stands above the water counts.
        const limit=mirror?(p[1]-plan.water)/(p[1]-e[1])*q:q-.001;if(limit<=0)continue;
        if(all.clear(...p,d[0]/q,d[1]/q,d[2]/q,limit)){keep.push(i);break search;}
      }
    }
  }
  return keep;
}

// ---- Light -----------------------------------------------------------------------------
/** Share of the crack that is open above a point, looking along the sun. */
function shaft(p){
  const t=(plan.vault-p[1])/SUN[1],x=p[0]+SUN[0]*t,z=p[2]+SUN[2]*t;let best=0;
  for(let i=0;i+1<plan.crack.length;i++){
    const [ax,az,aw]=plan.crack[i],[bx,bz,bw]=plan.crack[i+1],u=bx-ax,v=bz-az,k=clamp(((x-ax)*u+(z-az)*v)/(u*u+v*v)),d=Math.hypot(x-ax-u*k,z-az-v*k),w=(aw+(bw-aw)*k)*(.86+.28*Math.sin(x*.9+z*.7));
    best=Math.max(best,1-smooth(w-1.1,w+1.3,d));
  }
  return best;
}
const frame=n=>{const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n));return [a,cross(n,a)];};
const [sa,sb]=frame(SUN),sunRays=Array.from({length:draft?2:6},(_,i,l)=>{const r=.014*Math.sqrt((i+.5)/(draft?2:6)),t=i*2.399963;return unit(SUN.map((v,k)=>v+r*(sa[k]*Math.cos(t)+sb[k]*Math.sin(t))));});
const beam=(p,quartz)=>{const s=shaft(p);if(s<.01)return 0;let k=0;for(const d of sunRays){if(!stoneOnly.clear(...p,...d,95))continue;k+=quartz||all.clear(...p,...d,95)?1:.42;}return s*k/sunRays.length;};
// The opening is also a wide soft lamp for the whole hall.
const panes=[];for(let i=0;i+1<plan.crack.length;i++)for(const f of [.25,.75]){const a=plan.crack[i],b=plan.crack[i+1],w=a[2]+(b[2]-a[2])*f;panes.push({p:[a[0]+(b[0]-a[0])*f,plan.vault,a[1]+(b[1]-a[1])*f],w:w*Math.hypot(b[0]-a[0],b[1]-a[1])*.5});}
const PANES=draft?panes.filter((_,i)=>i%2):panes,paneTotal=PANES.reduce((s,q)=>s+q.w,0);
// Lit ground gives warm light back.
const spots=[];
const PACE=draft?3.4:2.4;
for(let x=-14;x<30;x+=PACE)for(let z=-100;z<2;z+=PACE){const y=30-stoneOnly.cast(x,30,z,0,-1,0,60);if(y<plan.water-.1)continue;const p=[x,y+.05,z],e=beam(p,true);if(e>.3)spots.push({p:[x,y+.25,z],e:e*PACE*PACE});}
// Dust in the shaft shines too. It is what lights the wall that turns its back on the crack.
for(let i=1;i+1<plan.crack.length;i++)for(const y of [6,15,25]){const [x,z,w]=plan.crack[i],t=(plan.vault-y)/SUN[1];if(w>1.8)spots.push({p:[x-SUN[0]*t,y,z-SUN[2]*t],e:w*w*2.6,air:true});}
say('sunlit spots',spots.length);
function soft(p,n){
  let e=0;
  for(const q of PANES){const d=sub(q.p,p),r=len(d),u=d.map(v=>v/r),c=dot(n,u);if(c>-.12&&u[1]>.05&&stoneOnly.clear(...p,...u,r-6))e+=(c+.12)/1.12*q.w/paneTotal*(70*70)/(r*r+900)*Math.min(1,u[1]*2.4);}
  let b=0;for(const q of spots){const d=sub(q.p,p),r2=dot(d,d);if(r2>(q.air?3600:1400))continue;const r=Math.sqrt(r2),u=d.map(v=>v/r),c=dot(n,u);if(c<=0)continue;const g=q.e*c*(q.air?1:.35+.65*Math.max(0,-u[1]))/(r2+6);if(g>.008&&(r<1||(q.air?stoneOnly:all).clear(...p,...u,r-.6)))b+=g;}
  return [e,b*.80];
}
const DOME=draft?8:20,dome=Array.from({length:DOME},(_,i)=>{const u=(i+.5)/DOME,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];}),REACH=4.5;
function open(p,n){const [a,b]=frame(n);let s=0;for(const [x,y,z] of dome){const d=[0,1,2].map(k=>a[k]*x+b[k]*y+n[k]*z);s+=Math.sqrt(all.cast(...p,...d,REACH)/REACH);}return s/DOME;}
function lamps(p,n){
  let e=0;for(const {at,power} of plan.lamps){const d=sub(at,p),q=dot(d,d);if(q>power*70)continue;const l=Math.sqrt(q),u=d.map(v=>v/l),c=(dot(n,u)+.2)/1.2;if(c<=0)continue;const g=power*c/(q+.4);if(g>.004&&all.clear(...p,...u,Math.max(.01,l-.36)))e+=g;}
  return e;
}
const byte=x=>Math.round(clamp(x)*255),code=(x,top)=>Math.sqrt(clamp(x/top));
/** beam, openness, lamps, soft daylight with the return of the lit shore */
const known=new Map(),keyOf=(p,n,quartz)=>p.map(v=>v.toFixed(3)).join()+'/'+n.map(v=>v.toFixed(2)).join()+(quartz?'q':'');
function trace([p,n,quartz]){
  const o=add(p,n,.02);o[1]=Math.max(o[1]+.004,plan.water+.01);const s=soft(o,n);
  return [quartz||dot(n,SUN)>-.3?beam(o,quartz):0,open(o,n),code(lamps(o,n),4),code(s[0]+s[1],1.6)];
}
const {x0,z0,width,depth}=plan.map,W=draft?256:640,H=draft?512:1216;
/** One row of the ground map: beam, openness, lamps, soft daylight. Shared by flags, low rock and the lake. */
function row(j){
  const out=new Uint8Array(W*4),up=[0,1,0];
  for(let i=0;i<W;i++){
    const x=x0+(i+.5)/W*width,z=z0+(j+.5)/H*depth,y=Math.max(plan.water,4-stoneOnly.cast(x,4,z,0,-1,0,40)),p=[x,y+.03,z],s=soft(p,up);
    out[i*4]=byte(beam(p,false));out[i*4+1]=byte(open(p,up));out[i*4+2]=byte(code(lamps(p,up),4));out[i*4+3]=byte(code(s[0]+s[1],1.6));
  }
  return out;
}
// Every thread grows the same cavern, then takes a share of the rays.
const CREW=3;let crew;
const ask=make=>{
  crew??=Array.from({length:CREW},()=>new Worker(new URL(import.meta.url),{workerData:flags}));
  return Promise.all(crew.map((w,i)=>new Promise((done,fail)=>{w.once('message',done);w.once('error',fail);w.postMessage(make(i));})));
};
async function seen(mirror){const keep=new Uint8Array(total);let n=0;for(const list of await ask(i=>({see:[mirror,i,CREW]})))for(const i of list){keep[i]=1;n++;}say('visible',n);return keep;}
async function illuminate(keep){
  const todo=[];
  for(let t=0;t<total;t++)if(keep[t])for(let v=0;v<3;v++){const [p,n]=corner(t*3+v),k=keyOf(p,n,t>=rocks);if(!known.has(k)){known.set(k,null);todo.push([k,p,n,t>=rocks]);}}
  const parts=await ask(i=>({light:todo.filter((_,k)=>k%CREW===i).map(q=>q.slice(1))}));todo.forEach(([k],i)=>known.set(k,parts[i%CREW][Math.floor(i/CREW)]));say('lit',todo.length,'points');
}
const corner=i=>[[P[i*3],P[i*3+1],P[i*3+2]],[N[i*3],N[i*3+1],N[i*3+2]]],light=(p,n,quartz)=>known.get(keyOf(p,n,quartz));

// ---- Files -----------------------------------------------------------------------------
const FORMAT=[['POSITION',Int16Array,3,'VEC3',false],['NORMAL',Int8Array,3,'VEC3',true],['COLOR_0',Uint8Array,4,'VEC4',true],['_LIGHT',Uint8Array,4,'VEC4',true]];
const ROCK=[...FORMAT,['_BAND',Uint16Array,2,'VEC2',true]],QUARTZ=[...FORMAT,['_EDGE',Uint16Array,4,'VEC4',true],['_AXIS',Int8Array,4,'VEC4',true]];
const SCALE=.004;

function record(t,v,scale=SCALE){
  const i=t*3+v,[p,n]=corner(i),body=[...p.map(x=>Math.round(x/scale)),...n.map(x=>Math.round(x*127))];
  if(t<rocks){const [kind,emit,ao,seed]=S.info.slice(i*4,i*4+4),l=light(p,n,false);return [...body,...S.col.slice(i*3,i*3+3).map(x=>byte(Math.sqrt(x))),kind+8*seed,byte(l[0]),byte(l[1]*ao),byte(kind===4?emit:l[2]),byte(l[3]),Math.round(clamp((S.band[i]+8)/12)*65535),0];}
  const j=i-rocks*3,l=light(p,n,true);return [...body,...C.col.slice(j*4,j*4+3).map(x=>byte(Math.sqrt(x))),byte(C.col[j*4+3]),...l.map(byte),...C.edge.slice(j*4,j*4+4).map(x=>Math.round(clamp(x/8)*65535)),...C.axis.slice(j*4,j*4+3).map(x=>Math.round(x*127)),Math.round(C.axis[j*4+3]*127)];
}
async function write(keep,path){
  await illuminate(keep);
  const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);const buffer=doc.createBuffer(),scene=doc.createScene('geode');let sum=0;
  const mesh=(name,format,rows,scale)=>{
    const map=new Map(),index=[],list=[];for(const q of rows){const k=q.join();let i=map.get(k);if(i===undefined){i=list.length;map.set(k,i);list.push(q);}index.push(i);}
    const primitive=doc.createPrimitive();let from=0;for(const [name,Type,n,type,norm] of format){const f=from;primitive.setAttribute(name,doc.createAccessor().setBuffer(buffer).setType(type).setArray(Type.from(list.flatMap(q=>q.slice(f,f+n)))).setNormalized(norm));from+=n;}
    primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(list.length<65536?Uint16Array.from(index):Uint32Array.from(index)));
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)).setScale([scale,scale,scale]));sum+=list.length;return list.length;
  };
  const bins=new Map();
  for(let t=0;t<total;t++){
    if(!keep[t])continue;const o=t*9,cx=(P[o]+P[o+3]+P[o+6])/3,cz=(P[o+2]+P[o+5]+P[o+8])/3,k=Math.floor(((Math.atan2(cx,-cz)/2/Math.PI+.5/12+1)%1)*12),name=(t<rocks?'rock-':'quartz-')+String(k).padStart(2,'0');
    if(!bins.has(name))bins.set(name,[]);bins.get(name).push([Math.min(...[0,1,2].map(v=>Math.hypot(P[o+v*3],P[o+v*3+2]))),t]);
  }
  for(const name of [...bins.keys()].sort()){
    const list=bins.get(name).sort((a,b)=>a[0]-b[0]),n=mesh(name,name.startsWith('rock')?ROCK:QUARTZ,(function*(){for(const [,t] of list)for(let v=0;v<3;v++)yield record(t,v);})(),SCALE);
    say(name,list.length,'triangles',n,'vertices');
  }
  { // The floating crystal, one metre long each way, in even light.
    const F=new Crystals();crystal(F,{p:[0,0,0],dir:[0,1,0],r:.27,h:1,seed:77,rgb:linear('#6b3b97'),milk:.35,double:true,chips:2});
    const rows=[];for(let i=0;i<F.pos.length/3;i++)rows.push([...F.pos.slice(i*3,i*3+3).map(x=>Math.round(x/.0005)),...F.nor.slice(i*3,i*3+3).map(x=>Math.round(x*127)),...F.col.slice(i*4,i*4+3).map(x=>byte(Math.sqrt(x))),byte(F.col[i*4+3]),0,235,0,150,...F.edge.slice(i*4,i*4+4).map(x=>Math.round(clamp(x/8)*65535)),...F.axis.slice(i*4,i*4+4).map(x=>Math.round(x*127))]);
    mesh('float',QUARTZ,rows,.0005);
  }
  await MeshoptEncoder.ready;doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({method:EXTMeshoptCompression.EncoderMethod.QUANTIZE});
  await new NodeIO().registerExtensions([KHRMeshQuantization,EXTMeshoptCompression]).registerDependencies({'meshopt.encoder':MeshoptEncoder}).write(path,doc);say(path,sum,'vertices');
}
if(!isMainThread)parentPort.on('message',job=>parentPort.postMessage(job.see?visible(...job.see):job.light?job.light.map(trace):job.rows.map(row)));
else{
  const dir='public/models/env/geode';await mkdir(dir,{recursive:true});await mkdir('.local',{recursive:true});
  await write(await seen(false),dir+'/scenery.glb');
  if(has('--mirror'))await write(await seen(true),'.local/geode-mirror.glb');
  if(!has('--no-map')){
    const out=Buffer.alloc(W*H*4);(await ask(i=>({rows:Array.from({length:H},(_,j)=>j).filter(j=>j%CREW===i)}))).forEach((rows,i)=>rows.forEach((q,k)=>out.set(q,(k*CREW+i)*W*4)));
    await sharp(out,{raw:{width:W,height:H,channels:4}}).webp({quality:90,alphaQuality:90,smartSubsample:true,effort:5,exact:true}).toFile('public/environments/geode/ground-light.webp');
    say('ground map');
  }
  for(const w of crew)w.terminate();
}
