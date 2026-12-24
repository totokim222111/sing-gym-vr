// 심해 관측 돔: glass dome, tunnel and main station, the reef around them, the wreck and the animals.
// Run from the repo root: node art/env/abyss/build.mjs [--draft] [--no-map]
// Writes public/models/env/abyss/scenery.glb and public/environments/abyss/deck-light.webp.
// A vertex holds 24 bytes: POSITION in steps of the node's scale, NORMAL, COLOR_0 = square root of the
// pigment (ambient shade included) and of the lamp light (indoors) or the give in the swell (outdoors),
// TEXCOORD_0 = (surface kind, light from above or emission), TEXCOORD_1 = surface centimetres.
import {mkdir} from 'node:fs/promises';
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import sharp from 'sharp';
import {add,cross,dot,Kit,KIND,unit} from './kit.mjs';
import {fish,jelly,turtle,whale} from './life.mjs';
import {buildReef,ground} from './reef.mjs';
import {buildStation,lamps,plan} from './station.mjs';
import {Tracer} from './trace.mjs';

const DRAFT=process.argv.includes('--draft'),MAP=!process.argv.includes('--no-map'),started=Date.now(),D=180/Math.PI;
const say=(...a)=>console.log(((Date.now()-started)/1000).toFixed(1).padStart(6)+' s',...a);

// ---------------------------------------------------------------- set
const built=Object.fromEntries(['front','left','right','back','rackLeft','rackRight','far'].map(n=>[n,new Kit()]));buildStation(built);
const wild=Object.fromEntries(['reefAhead','reefLeft','reefSide','reefRear','reefBehind','shelf','shelfSide','deep','wreck'].map(n=>[n,new Kit()]));
const sectorOf=(x,z)=>{const a=Math.atan2(x,-z)*D,r=Math.hypot(x,z);return a>9&&a<150?(r<19?a<80?'shelf':'shelfSide':'deep'):a>=150||a<-152?'reefBehind':a<-118?'reefRear':a<-82?'reefSide':a<-47?'reefLeft':'reefAhead';};
const smoke=buildReef(wild,sectorOf,{quick:DRAFT});
say('modelled',Object.values(built).reduce((n,k)=>n+k.triangles,0),'+',Object.values(wild).reduce((n,k)=>n+k.triangles,0),'triangles; smoke from',smoke.map(v=>v.toFixed(2)).join());

// ---------------------------------------------------------------- what a head on the platform can see
const soup=[];for(const k of [...Object.values(built),...Object.values(wild)])for(const v of k.pos)soup.push(v);
let world=new Tracer(new Float32Array(soup));
const heads=[];for(const y of DRAFT?[1.6]:[.55,1.6,2.6])for(const [x,z] of [[0,0],[-2.2,-2.2],[2.2,-2.2],[-2.2,2.2],[2.2,2.2],[0,-3],[-3,0],[3,0]])heads.push([x,y,z]);
const both=new Set([KIND.flesh,KIND.blade,KIND.leaf]);
function cull(kit,far){
  const keep=[];
  for(let t=0;t<kit.pos.length/9;t++){
    const p=[0,1,2].map(v=>kit.pos.slice(t*9+v*3,t*9+v*3+3)),c=[0,1,2].map(i=>(p[0][i]+p[1][i]+p[2][i])/3),face=cross(add(p[1],p[0],-1),add(p[2],p[0],-1)),area=Math.hypot(...face)/2,n=unit(face),two=both.has(kit.mat[t*6]);
    const probes=[c,...p.map(v=>v.map((x,i)=>x*.88+c[i]*.12))];let seen=false;
    for(const h of far?heads.slice(0,3):heads){
      const to=add(h,c,-1),side=dot(n,to);if(side<=0&&!two)continue;
      if(area/dot(to,to)<2.2e-6)continue; // Smaller than a headset pixel: it could only shimmer.
      for(const q of probes){const o=add(q,n,side>0?.006:-.006),d=add(h,o,-1),l=Math.hypot(...d);if(world.cast(...o,...d.map(v=>v/l),l,true)>=l){seen=true;break;}}
      if(seen)break;
    }
    if(seen)keep.push(t);
  }
  for(const [key,size] of [['pos',9],['nor',9],['col',9],['mat',6],['uv',6],['lamp',3]]){const from=kit[key],out=[];for(const t of keep)for(let i=0;i<size;i++)out.push(from[t*size+i]);kit[key]=out;}
}
for(const [name,k] of [...Object.entries(built),...Object.entries(wild)]){const was=k.triangles;cull(k,name==='far');say(name.padEnd(10),String(was).padStart(6),'->',k.triangles);}

// ---------------------------------------------------------------- light
const SUN=unit(plan.sun),frame=n=>{const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n));return [a,cross(n,a)];};
const spiral=(count,spread)=>{const [a,b]=frame(SUN);return Array.from({length:count},(_,i)=>{const r=Math.sqrt((i+.5)/count)*spread,t=i*2.399963;return unit(add(add(SUN,a,r*Math.cos(t)),b,r*Math.sin(t)));});};
const above=spiral(DRAFT?3:9,.16),dome=Array.from({length:DRAFT?10:30},(_,i,q=DRAFT?10:30)=>{const u=(i+.5)/q,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];}),LIGHTS=lamps();
const sunlit=(o,rays=above)=>{let s=0;for(const d of rays)if(world.cast(...o,...d,90,true)>=90)s++;return s/rays.length;};
function open(o,n,reach){ // More weight on what opens upwards: the light comes from the surface.
  const [a,b]=frame(n);let sum=0,all=0;
  for(const [x,y,z] of dome){const d=[0,1,2].map(k=>a[k]*x+b[k]*y+n[k]*z),w=.35+Math.max(0,d[1]+.3);sum+=w*Math.sqrt(Math.min(1,world.cast(...o,...d,reach)/reach));all+=w;}
  return sum/all;
}
function lampLight(o,n){
  let sum=0;
  for(const l of LIGHTS){const d=add(l.p,o,-1),r=Math.hypot(...d);if(r>l.reach||r<.02)continue;const u=d.map(v=>v/r),c=dot(u,n),a=-dot(u,l.n);if(c<=0||a<=0)continue;
    const fall=l.power*c*(.2+.8*a)*(1-(r/l.reach)**2)**2/(r*r+.10);if(fall<.004||world.cast(...o,...u,r-.10,true)<r-.10)continue;sum+=fall;}
  return sum;
}
const glowing=new Set([KIND.lamp,KIND.window,KIND.room]);
function light(kit,{outdoors,reach,lift=.015}){
  const memo=new Map();
  for(let i=0;i<kit.pos.length/3;i++){
    const kind=kit.mat[i*2];if(glowing.has(kind)&&!outdoors)continue;
    const p=kit.pos.slice(i*3,i*3+3);let n=kit.nor.slice(i*3,i*3+3);const thin=both.has(kind)&&outdoors;if(thin&&n[1]<.5)n=unit(add(n,[0,.6,0]));
    const key=[...p,...n].map(v=>v.toFixed(3)).join();let b=memo.get(key);
    if(!b){const o=add(p,n,thin?.05:lift);b=[sunlit(o),open(o,n,reach),outdoors?0:Math.min(1,lampLight(o,n)*.45)];memo.set(key,b);}
    kit.mat[i*2+1]=b[0];if(!outdoors)kit.lamp[i]=b[2];const shade=thin?.45+.55*b[1]:.10+.90*b[1]*b[1];for(let c=0;c<3;c++)kit.col[i*3+c]*=shade;
  }
}
for(const [name,k] of Object.entries(built))light(k,{outdoors:false,reach:name==='far'?7:1.7});
for(const [name,k] of Object.entries(wild))light(k,{outdoors:true,reach:name==='wreck'||name==='deep'?4.5:2.2,lift:.03});
say('light on',Object.values(built).concat(Object.values(wild)).reduce((n,k)=>n+k.pos.length/3,0),'corners');

// Floor of the dome and the tunnel: light from above, openness, lamps. The far rows are longer than the near ones.
if(MAP){
  const {x:X,rear,knee,front,size:[W,H]}=plan.map,w=DRAFT?W/4:W,h=DRAFT?H/4:H,out=Buffer.alloc(w*h*3),soft=spiral(DRAFT?6:24,.16),y=plan.floor+.012,up=[0,1,0];
  for(let j=0;j<h;j++){const v=(j+.5)/h,z=v<.5?rear+(knee-rear)*v*2:knee+(front-knee)*(v*2-1);
    for(let i=0;i<w;i++){const x=((i+.5)/w*2-1)*X,at=(j*w+i)*3,r=Math.hypot(x,z);if(r>10.3&&(z>0||Math.abs(x)>3.9))continue;const o=[x,y,z];
      out[at]=Math.round(255*sunlit(o,soft));out[at+1]=Math.round(255*open(o,up,2.2));out[at+2]=Math.round(255*Math.min(1,Math.sqrt(lampLight(o,up)*.45)));}}
  await sharp(out,{raw:{width:w,height:h,channels:3}}).blur(DRAFT?.6:.8).webp({quality:90,smartSubsample:true}).toFile('public/environments/abyss/deck-light.webp');say('floor map');
}

// ---------------------------------------------------------------- file
const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('abyss'),byte=v=>Math.round(Math.sqrt(Math.max(0,Math.min(1,v)))*255);let bytes=0;
function write(label,kit,step,charted=()=>true){
  const rows=new Map(),index=[],P=[],N=[],C=[],M=[],U=[];
  for(let i=0;i<kit.pos.length/3;i++){
    const p=[0,1,2].map(k=>Math.round(kit.pos[i*3+k]/step)),n=[0,1,2].map(k=>Math.round(kit.nor[i*3+k]*127)),c=[...[0,1,2].map(k=>byte(kit.col[i*3+k])),byte(kit.lamp[i])];
    const m=[kit.mat[i*2],Math.round(Math.max(0,Math.min(1,kit.mat[i*2+1]))*255)],u=charted(kit.mat[i*2])?[0,1].map(k=>Math.round(Math.max(-327,Math.min(327,kit.uv[i*2+k]))*100)):[0,0],key=[...p,...n,...c,...m,...u].join();
    let at=rows.get(key);if(at===undefined){at=rows.size;rows.set(key,at);P.push(...p);N.push(...n);C.push(...c);M.push(...m);U.push(...u);}index.push(at);
  }
  const kept=[];for(let i=0;i<index.length;i+=3)if(index[i]!==index[i+1]&&index[i+1]!==index[i+2]&&index[i]!==index[i+2])kept.push(index[i],index[i+1],index[i+2]);
  if(P.some(v=>Math.abs(v)>32767))throw Error(label+' leaves the range of its step');
  const primitive=doc.createPrimitive(),put=(name,type,array,normalized=false)=>primitive.setAttribute(name,doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(normalized));
  put('POSITION','VEC3',Int16Array.from(P));put('NORMAL','VEC3',Int8Array.from(N),true);put('COLOR_0','VEC4',Uint8Array.from(C),true);put('TEXCOORD_0','VEC2',Uint8Array.from(M));put('TEXCOORD_1','VEC2',Int16Array.from(U));
  primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(rows.size<65536?new Uint16Array(kept):new Uint32Array(kept)));
  scene.addChild(doc.createNode(label).setScale([step,step,step]).setMesh(doc.createMesh(label).addPrimitive(primitive)));
  bytes+=rows.size*24+kept.length*(rows.size<65536?2:4);console.log(label.padEnd(12),String(kept.length/3).padStart(6),'triangles',rows.size,'vertices');
}
for(const [name,k] of Object.entries(built))write(name,k,name==='far'?.0045:name==='front'?.0027:.001,kind=>[KIND.rib,KIND.panel,KIND.grille,KIND.window].includes(kind));
for(const [name,k] of Object.entries(wild))write(name,k,.004,kind=>[KIND.brain,KIND.wood,KIND.sponge,KIND.coral].includes(kind));
for(const [name,make] of Object.entries({whale,fish,turtle,jelly})){const k=new Kit();make(k);write(name,k,name==='whale'?.0005:.0002);}
await mkdir('public/models/env/abyss',{recursive:true});
await new NodeIO().registerExtensions([KHRMeshQuantization]).write('public/models/env/abyss/scenery.glb',doc);
say('written',(bytes/1e6).toFixed(2),'MB');
