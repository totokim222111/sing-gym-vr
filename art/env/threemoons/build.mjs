// 세 개의 달: builds the plateau once, bakes its light, and keeps only what the player can see.
// Run from the repo root: node art/env/threemoons/build.mjs [--draft]
// Writes scenery.glb (static world in sectors, plus the turning dish) and ground-light.webp.
// COLOR_0 = square root of pigment, packed kind + 8·seed. _LIGHT = sun, moons, lamps (or own glow), openness.
import {readFile,mkdir} from 'node:fs/promises';
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import sharp from 'sharp';
import {Soup,clamp,cross,dot,hash,linear,smooth,sub,unit} from './rock.mjs';
import {cliff,dust,ground,lane,plain,pool,rocks,tracks,TERRACE} from './plateau.mjs';
import * as C from './camp.mjs';
import {Tracer} from './trace.mjs';

const draft=process.argv.includes('--draft'),started=Date.now(),say=(...a)=>console.log(((Date.now()-started)/1000).toFixed(1).padStart(6)+'s',...a);
const plan=JSON.parse(await readFile('src/environments/threemoons/plan.json','utf8'));
export const direction=({azimuth:a,elevation:e})=>{const r=Math.PI/180;return [Math.sin(a*r)*Math.cos(e*r),Math.sin(e*r),-Math.cos(a*r)*Math.cos(e*r)];};
const SUN=direction(plan.sun),MOONS=plan.moons.slice(0,2).map(direction),EYE=[0,1.6,0];

const world=new Soup();
plain(world,plan.water);lane(world,plan.causeway);rocks(world,plan);
const rockCount=world.triangles;
const set=(kit,x,z,yaw=0,o={})=>world.place(kit,{at:[x,ground(x,z)+(o.lift??0),z],yaw,...o});
// Camp on the left. The airlock looks at the player.
const DOME=[-17.4,-9.2],door=1.02;
set(C.dome,...DOME,door,{lift:-.08});
set(C.habitat,-25.2,-7.4,.35,{lift:-.06});
set(C.tanks,-21.6,1.4,1.25);
set(C.rover,-9.6,-7.9,2.42,{lift:.02});
set(C.mast,plan.dish[0],plan.dish[2],.3);
set(C.workLight,-10.2,-2.9,-2.25);set(C.workLight,-19.9,.4,2.6,{lift:.02});
for(const [k,x,z,yaw,lift=0] of [['ochre',-7.3,-5.6,.5],['shell',-7.25,-5.55,.9,.66],['slate',-8.5,-6.0,.35],['ochre',-13.9,-4.3,1.3],['slate',-15.1,-3.9,.9],['shell',-15.0,-3.9,.6,.82],['slate',-10.1,1.7,1.7],['ochre',-10.3,3.0,1.45],['shell',-16.6,3.2,.4],['ochre',7.3,-5.9,-.7],['slate',10.9,-11.2,-.4]])set(C.crates[k],x,z,yaw,{lift});
const lay=(points,r,mat)=>world.place(C.cable(points.map(([x,z])=>[x,ground(x,z)+r*.6,z]),r,mat));
lay([[-12.4,-8.3],[-11.6,-10.4],[-12.0,-13],[-12.9,-15.2],[-13.2,-17]],.05);lay([[-13.6,-9.9],[-12.6,-11.9],[-13.3,-14.4],[-13.4,-17]],.035,'ochre');
lay([[-10.2,-2.8],[-11.0,-2.6],[-12.6,-3.9],[-13.4,-5.6],[-14.6,-6.4]],.035);lay([[-20.4,.6],[-18.9,-1.4],[-18.8,-3.4],[-18.2,-4.8]],.07);lay([[-20.9,1.0],[-19.6,-1.2],[-19.4,-3.6],[-18.8,-4.9]],.05,'ochre');lay([[-19.9,.5],[-18,.9],[-16.4,-.6],[-16.5,-3]],.03);
// Survey on the right.
set(C.drill,9.6,-12.8,.35);set(C.instrument,6.75,-4.4,.6,{scale:1.1});set(C.instrument,6.9,-7.6,-.5);set(C.sounder,6.0,-6.3,.8);set(C.sounder,-6.9,-20.5,2.2);set(C.sounder,7.0,6.6,2.5);set(C.workLight,8.0,2.2,-1.0);set(C.workLight,13.2,-1.5,2.5,{scale:.62});
lay([[8.6,-10.4],[7.6,-9],[7.2,-7.9]],.03);
// Lander on its terrace, markers around the pad.
world.place(C.lander,{at:[TERRACE.x,TERRACE.y+.05,TERRACE.z],yaw:.32,scale:1.05});
for(let i=0;i<8;i++){const a=i/8*2*Math.PI+.2;world.place(C.marker,{at:[TERRACE.x+5*Math.sin(a),TERRACE.y+.02,TERRACE.z+4.9*Math.cos(a)],scale:1.25});}
for(let i=0;i<plan.stakes.count;i++)for(const s of [-1,1])world.place(C.stake,{at:[s*plan.stakes.x,plan.causeway-.05,plan.stakes.z-plan.stakes.step*i],yaw:i+s});
// Foot of the gate.
set(C.outpost,-10.2,-103.6,.35);set(C.outpost,11.6,-102.4,-.5,{scale:.9});set(C.workLight,8.2,-104.5,.3,{scale:1.6});set(C.workLight,-13.2,-101.5,-.3,{scale:1.6});
// Cone under the falling sand.
const SX=cliff(plan.sand.z)+2.35;
{const n=22,g=ground(SX-.6,plan.sand.z),ring=(r,y)=>Array.from({length:n},(_,i)=>{const a=i/n*2*Math.PI,q=r*(1+.10*(hash(i,3)-.5));return [SX-.35+q*Math.cos(a)-.25*r,g+y,plan.sand.z+q*Math.sin(a)*1.15];}),R=[ring(2.6,-.25),ring(1.9,.42),ring(1.1,1.05),ring(.4,1.55)],m={rgb:linear('#a3754f'),kind:7};
  const N=(k,i)=>{const a=i/n*2*Math.PI;return unit([Math.cos(a)*.62,k===3?1.6:.85,Math.sin(a)*.62]);};
  for(let k=0;k<3;k++)for(let i=0;i<n;i++){const j=(i+1)%n;world.tri(R[k][i],R[k+1][i],R[k+1][j],N(k,i),N(k+1,i),N(k+1,j),m);world.tri(R[k][i],R[k+1][j],R[k][j],N(k,i),N(k+1,j),N(k,j),m);}
  for(let i=0;i<n;i++)world.tri([SX-.45,g+1.68,plan.sand.z],R[3][(i+1)%n],R[3][i],[0,1,0],N(3,i+1),N(3,i),m);}
say('world',world.triangles,'triangles, rock and ground',rockCount,'things',world.triangles-rockCount,'sand x',SX.toFixed(2));

const total=world.triangles,tracer=new Tracer(world.pos);say('hierarchy');

// ---- Light --------------------------------------------------------------------------
const disc=(d,spread,n)=>{const a=unit(cross(Math.abs(d[1])>.9?[1,0,0]:[0,1,0],d)),b=cross(d,a);return Array.from({length:n},(_,i)=>{const r=spread*Math.sqrt((i+.5)/n),t=i*2.399963;return unit(d.map((v,k)=>v+r*(a[k]*Math.cos(t)+b[k]*Math.sin(t))));});};
const sunRays=disc(SUN,.017,draft?4:9),moonRays=[disc(MOONS[0],.045,draft?2:5),disc(MOONS[1],.022,draft?2:4)],MIX=[.62,.38];
const dome=Array.from({length:draft?10:22},(_,i,l)=>{const n=draft?10:22,u=(i+.5)/n,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
const seen=(p,rays)=>{let s=0;for(const d of rays)if(tracer.clear(p[0],p[1],p[2],d[0],d[1],d[2],190))s++;return s/rays.length;};
const REACH=5;
function open(p,n,share=1){
  const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n)),b=cross(n,a);let s=0;
  for(const [x,y,z] of dome){const d=[0,1,2].map(k=>a[k]*x+b[k]*y+n[k]*z);s+=Math.sqrt(tracer.cast(p[0],p[1],p[2],d[0],d[1],d[2],REACH)/REACH);}
  return s/dome.length*share;
}
function lamps(p,n){
  let e=0;
  for(const {at,power,aim} of plan.lamps){
    const d=sub(at,p),q=dot(d,d);if(q>(power>20?1600:200))continue;const l=Math.sqrt(q),u=d.map(v=>v/l),c=(dot(n,u)+.15)/1.15;if(c<=0)continue;
    let g=power*c/(q+.35);if(aim){const f=-dot(unit(aim),u);g*=.12+1.1*clamp((f-.25)/.6)**1.5;}
    if(g<.004)continue;
    if(tracer.clear(p[0],p[1],p[2],...u,Math.max(.01,l-.42)))e+=g;
  }
  return e;
}
const cool=(p,n)=>MOONS.reduce((s,d,i)=>{const c=dot(n,d);return c>0?s+MIX[i]*c*seen(p,moonRays[i]):s;},0);

// ---- Visibility ---------------------------------------------------------------------
const eyes=[[0,1.62,0],[-1.7,1.5,1.0],[1.7,1.5,1.0],[-1.3,1.75,-1.5],[1.3,1.75,-1.5],[0,2.1,.6],[0,1.05,-.6]];
const P=world.pos,keep=new Uint8Array(total);let kept=0;
for(let i=0;i<total;i++){
  const a=P.slice(i*9,i*9+3),b=P.slice(i*9+3,i*9+6),c=P.slice(i*9+6,i*9+9),n=cross(sub(b,a),sub(c,a)),l=Math.hypot(...n);if(l<1e-9)continue;
  const near=Math.min(...[a,b,c].map(p=>Math.hypot(p[0],p[1]-1.6,p[2]))),size=Math.max(Math.hypot(...sub(b,a)),Math.hypot(...sub(c,a)),Math.hypot(...sub(c,b)));
  const m=Math.max(2,Math.min(9,Math.ceil(size/near/.022)));
  search:for(const e of eyes){
    if(dot(n,sub(e,a))<=0)continue;
    for(let u=0;u<m;u++)for(let v=0;u+v<m;v++){
      const s=(u+1/3)/m,t=(v+1/3)/m,p=[0,1,2].map(k=>a[k]+(b[k]-a[k])*s+(c[k]-a[k])*t+n[k]/l*.004),d=sub(e,p),q=Math.hypot(...d);
      if(tracer.clear(...p,d[0]/q,d[1]/q,d[2]/q,q-.001)){keep[i]=1;kept++;break search;}
    }
  }
}
say('visible',kept);

const memo=new Map(),fresh=Math.fround;
function vertexLight(i,isGround){
  const p=P.slice(i*3,i*3+3),n=world.nor.slice(i*3,i*3+3),[kind,emit,ao]=world.info.slice(i*4,i*4+4);
  const key=p.map(v=>v.toFixed(3)).join()+n.map(v=>v.toFixed(2)).join()+kind+emit+ao;let r=memo.get(key);if(r)return r;
  if(isGround)r=[1,1,0,ao];
  else{
    let o=p.map((v,k)=>v+n[k]*.02+(k===1?.004:0));const face=dot(n,SUN);
    // A corner buried in another part would darken its whole face: take the light at the middle instead.
    if(open(o,n)<.12){const t=Math.floor(i/3)*3;o=[0,1,2].map(k=>(P[t*3+k]+P[t*3+3+k]+P[t*3+6+k])/3+n[k]*.02);
      const q=[face>-.35?seen(o,sunRays):0,Math.min(1,cool(o,n)*1.25),kind===4||kind===5?emit:Math.min(1,Math.sqrt(lamps(o,n)/4)),open(o,n)*.7];return q;}
    r=[face>-.35?seen(o,sunRays):0,Math.min(1,cool(o,n)*1.25),kind===4||kind===5?emit:Math.min(1,Math.sqrt(lamps(o,n)/4)),open(o,n)];}
  memo.set(key,r);return r;
}

const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('threemoons');
function write(name,items,scale){ // items: vertex records {p,n,c,a,l}
  const map=new Map(),index=[],list=[];
  for(const v of items){
    const q=[...v.p.map(x=>Math.round(x/scale)),...v.n.map(x=>Math.round(x*127)),...v.c.map(x=>Math.round(Math.sqrt(clamp(x))*255)),v.a,...v.l.map(x=>Math.round(clamp(x)*255))],k=q.join();
    let i=map.get(k);if(i===undefined){i=list.length;map.set(k,i);list.push(q);}index.push(i);
  }
  const primitive=doc.createPrimitive(),part=(s,Type,from,n,type,norm)=>primitive.setAttribute(s,doc.createAccessor().setBuffer(buffer).setType(type).setArray(Type.from(list.flatMap(q=>q.slice(from,from+n)))).setNormalized(norm));
  part('POSITION',Int16Array,0,3,'VEC3',false);part('NORMAL',Int8Array,3,3,'VEC3',true);part('COLOR_0',Uint8Array,6,4,'VEC4',true);part('_LIGHT',Uint8Array,10,4,'VEC4',true);
  primitive.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(list.length<65536?Uint16Array.from(index):Uint32Array.from(index)));
  scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)).setScale([scale,scale,scale]));
  return list.length;
}
const bins=new Map(),SCALE=.004;
for(let i=0;i<total;i++){
  if(!keep[i])continue;const g=world.ground[i],cx=(P[i*9]+P[i*9+3]+P[i*9+6])/3,cz=(P[i*9+2]+P[i*9+5]+P[i*9+8])/3;
  const n=g?6:12,k=Math.floor(((Math.atan2(cx,-cz)/2/Math.PI+1.5/n*(g?1:1/3)+1)%1)*n),name=(g?'ground-':'world-')+String(k).padStart(2,'0');
  if(!bins.has(name))bins.set(name,[]);bins.get(name).push([Math.min(...[0,1,2].map(v=>Math.hypot(P[i*9+v*3],P[i*9+v*3+2]))),i]);
}
let vertices=0;
for(const name of [...bins.keys()].sort()){
  const items=[];
  for(const [,t] of bins.get(name).sort((a,b)=>a[0]-b[0]))for(let v=t*3;v<t*3+3;v++){
    const [kind,,,seed]=world.info.slice(v*4,v*4+4);
    items.push({p:P.slice(v*3,v*3+3),n:world.nor.slice(v*3,v*3+3),c:world.col.slice(v*3,v*3+3),a:kind+8*seed,l:vertexLight(v,world.ground[t])});
  }
  const n=write(name,items,SCALE);vertices+=n;say(name,items.length/3,'triangles',n,'vertices');
}
{ // The dish turns, so it carries openness only.
  const k=C.dish,items=[];for(let i=0;i<k.pos.length/3;i++)items.push({p:k.pos.slice(i*3,i*3+3),n:k.nor.slice(i*3,i*3+3),c:k.col.slice(i*3,i*3+3),a:k.mat[i*2],l:[1,.35,k.mat[i*2]===4?k.mat[i*2+1]:0,.9]});
  write('dish',items,.0005);
}
const dir='public/models/env/threemoons';await mkdir(dir,{recursive:true});await new NodeIO().registerExtensions([KHRMeshQuantization]).write(dir+'/scenery.glb',doc);
say('glb',kept,'triangles',vertices,'vertices');

// ---- Ground map: sun, moons, lamps, openness. In the pools the first two hold the mirrored rock. ----
if(!process.argv.includes('--no-map')){
  const {x0,z0,width,depth}=plan.map,W=draft?384:1024,H=draft?384:1024,out=Buffer.alloc(W*H*4);
  const groundSoup=[];for(let i=0;i<total;i++)if(world.ground[i])groundSoup.push(...P.slice(i*9,i*9+9));
  const floor=new Tracer(groundSoup),up=[0,1,0];
  for(let j=0;j<H;j++)for(let i=0;i<W;i++){
    const x=x0+(i+.5)/W*width,z=z0+(j+.5)/H*depth,o=(j*W+i)*4,y=8-floor.cast(x,8,z,0,-1,0,40),wet=Math.abs(y-plan.water)<.0005;
    if(y<-20){out[o]=255;out[o+1]=128;out[o+3]=255;continue;}
    const p=[x,y+.02,z];
    if(wet){
      const d=unit(sub(p,EYE)),r=[d[0],-d[1],d[2]],t=tracer.cast(...p,...r,160);let hit=0,tone=0,veil=0;
      if(t<160){hit=1;const h=tracer.hit*9,q=p.map((v,k)=>v+r[k]*(t-.03)),n=unit(world.nor.slice(h,h+3)),lit=Math.max(0,dot(n,SUN));tone=(.05+.11*(.5+.5*n[0]*-SUN[0]+.5*n[2]*SUN[2])+.8*lit**.7*(lit>.02&&tracer.clear(...q,...SUN,180)?1:0))*(.55+.9*world.info[tracer.hit*12+3]/32);veil=1-Math.exp(-t*.011);}
      out[o]=hit*255;out[o+1]=Math.round(255*Math.min(1,tone));out[o+2]=Math.round(255*veil);out[o+3]=Math.round(255*open(p,up));continue;
    }
    out[o]=Math.round(255*seen(p,sunRays));
    out[o+1]=Math.round(255*(MIX[0]*seen(p,moonRays[0])+MIX[1]*seen(p,moonRays[1])));
    out[o+2]=Math.round(255*Math.min(1,Math.sqrt(lamps(p,up)/4)));
    // The rover pressed two grooves with raised lips into the dust.
    const rut=Math.abs(tracks(x,z)-.92),groove=1-smooth(.17,.25,rut),lip=smooth(.20,.29,rut)*(1-smooth(.29,.42,rut)),rib=.5+.5*Math.sign(Math.sin((x*.35+z)*17));
    out[o+3]=Math.round(255*Math.min(1,open(p,up)*(.94-groove*(.17+.13*rib)+.06*lip)));
  }
  await sharp(out,{raw:{width:W,height:H,channels:4}}).webp({quality:92,alphaQuality:92,smartSubsample:true,effort:5,exact:true}).toFile('public/environments/threemoons/ground-light.webp');
  say('ground map');
}
