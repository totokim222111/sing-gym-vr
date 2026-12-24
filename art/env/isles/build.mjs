// 하늘섬: the bridge, its islands, the sanctuary with the old tree, the gate behind and the sky boat.
// Run from the repo root: node art/env/isles/build.mjs   (add --quick for a coarse light bake)
// Writes public/models/env/isles/scenery.glb and the two light maps next to the other pictures.
import {writeFile} from 'node:fs/promises';
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import sharp from 'sharp';
import * as T from 'three';
import {carrier,clamp,Hierarchy,KIND,Kit,lerp,lightBaker,noise,paint,seeded,smooth,unit} from './kit.mjs';
import {island,islandMesh} from './rock.mjs';
import * as plant from './plants.mjs';
import * as built from './buildings.mjs';
import {layPaving} from './paving.mjs';
import {Water} from './water.mjs';

const QUICK=process.argv.includes('--quick'),MODEL='public/models/env/isles/scenery.glb',DIR='public/environments/isles/';
// The same two directions stand in src/environments/isles/light.ts.
const SUN=unit([-.56,.62,.55]),MOON=unit([-.5226,.4540,-.7216]);
const DECK=-.18,PI=Math.PI;

// ---- Prototypes and placements -------------------------------------------------------
const protos=new Map(),sets=new Map(),lamps=[];
const register=(name,k)=>protos.set(name,{...k.build(),name,triangles:k.triangles});
const place=(set,p)=>{if(!sets.has(set))sets.set(set,[]);sets.get(set).push(p);};
const recipes={ // Maker, and the distances where the lighter and the lightest copies take over.
  balustrade:[built.balustrade,13,34],lantern:[built.lantern,14,40],mastA:[built.mast(built.DYE.ochre,0),17,40],mastB:[built.mast(built.DYE.azure,0),17,40],
  broadA:[plant.broad('spring',11),29,66],broadB:[plant.broad('deep',23),29,66],broadC:[plant.broad('gold',37),29,66],pine:[plant.pine(5),30,66],spire:[plant.spire('deep',9),29,66],
  bushA:[plant.bush('spring',3),13,33],bushB:[plant.bush('deep',8),13,33],hosta:[plant.hosta(4),14],
  tuftA:[plant.tuft(1),16],tuftB:[plant.tuft(2,{tall:.60,count:15,tones:['#a4bb55','#c9c874','#7fa646']}),16],
  daisy:[plant.flowers(3,'#f6f1de'),16],bell:[plant.flowers(6,'#7fa5e6','#f2e6b0'),16],butter:[plant.flowers(9,'#f3cf57','#c98a2e'),16],
  vine:[plant.vine(2),24],roots:[plant.roots(6),24],
  shrine:[built.shrine,17,50],planter:[built.planter,20],bench:[built.bench,99],crates:[built.crates,2],pavilion:[built.pavilion,20],jetty:[built.jetty,2],
  houseA:[built.hall({w:3.2,d:2.4,h:2.5}),24,60],houseB:[built.hall({w:4.2,d:2.8,h:2.7,tiers:2,rise:2.2}),24,60],
  temple:[built.hall({w:8.2,d:5.0,h:4.2,tiers:2,base:1.4,rise:4.2}),24,60],tower:[built.tower,24,60],
  elder:[plant.elder,1e9],moonGate:[built.moonGate,1e9],gatehouse:[built.gatehouse,1e9],boat:[built.boat,1e9],
  crossing:[built.footbridge(3.35),99],crossingLeft:[built.footbridge(2.5,2.0),99],
};
function put(set,name,p){
  const [make,near,far=1e9]=recipes[name],d=Math.hypot(p.x,p.z),lod=d>far?2:d>near?1:0,model=name+['','_mid','_far'][lod];
  if(!protos.has(model)){const k=new Kit(lod);make(k);register(model,k);}
  place(set,{...p,model});
  const c=carrier(p),lamp=(x,y,z,power=1,reach=9,clear=.45)=>lamps.push({at:c.point(x,y,z),power,reach,clear});
  if(name==='lantern')lamp(0,1.50,0);
  if(name==='shrine')lamp(0,.7,.9,.55,5,.2);
  if(name==='pavilion')lamp(0,2.5,0,1.5,9,.5);
  if(name==='gatehouse')for(const s of [-1,1])for(const f of [-1,1])lamp(s*4.86,2.45,f*2.75,.9,9,.25);
}
const unique=(set,name,k)=>{register(name,k);place(set,{x:0,y:0,z:0,model:name});};

// ---- Islands -------------------------------------------------------------------------
const water=new Water(),random=seeded(4242),pick=a=>a[Math.floor(random()*a.length)];
async function addIsland(set,o,detail){
  const isle=island(o),k=new Kit();await islandMesh(k,isle,detail);register('isle'+o.seed,k);
  place(set,{x:isle.x,y:isle.y,z:isle.z,model:'isle'+o.seed});return isle;
}
/** Hang ivy and roots over the rim on the side that faces the player. */
function dress(set,isle,count,scale=1){
  const toward=Math.atan2(-isle.z/isle.rz,-isle.x/isle.rx);
  for(let i=0;i<count;i++){
    const a=toward+(i/(count-1||1)-.5)*2.7+(random()-.5)*.2,[px,pz]=isle.rim(a),[qx,qz]=isle.rim(a+.05);
    let nx=qz-pz,nz=-(qx-px);if(nx*px+nz*pz<0){nx=-nx;nz=-nz;}
    put(set,random()<.76?'vine':'roots',{x:isle.x+px*.995,y:isle.y+isle.height(px*.93,pz*.93)-.34*isle.thick,z:isle.z+pz*.995,yaw:Math.atan2(nx,nz),scale:scale*(.75+.6*random()),stretch:.8+.8*random(),tint:random()});
  }
}
const on=(set,isle,name,dx,dz,o={})=>{const {lift=0,...rest}=o;put(set,name,{x:isle.x+dx,y:isle.y+isle.height(dx,dz)+lift,z:isle.z+dz,tint:random(),yaw:random()*6.28,...rest});};
/** Scatter ground cover in patches, where `ok` allows it. */
function scatter(set,isle,count,names,{scale=1,within=.86,ok=()=>true}={}){
  for(let i=0,tries=0;i<count&&tries<count*9;tries++){
    const a=random()*2*PI,r=Math.sqrt(random())*within,dx=Math.cos(a)*r*isle.rx,dz=Math.sin(a)*r*isle.rz;
    if(!ok(dx,dz)||noise((dx+isle.x)*.55,2,(dz+isle.z)*.55)<.40||isle.crags.some(c=>Math.hypot(dx-c.x,dz-c.z)<c.r))continue;
    on(set,isle,pick(names),dx,dz,{scale:scale*(.75+.6*random()),lift:-.03});i++;
  }
}
async function islet(set,o,detail,props,vines=6){
  const i=await addIsland(set,{thick:.62,roll:.22,...o},detail);
  for(const [n,x,z,s,p={}] of props)on(set,i,n,x,z,{scale:s,...p});
  dress(set,i,Math.round(vines*1.6));return i;
}

// ---- Bridge --------------------------------------------------------------------------
const BAY=built.BAY,X=3.74,C=8.35,Z1=-5.78,Z0=-10.4;
/** Balustrade from a to b. Posts stand at the near end of each bay; `lit` ones carry lanterns. */
function rail(set,a,b,lit=[]){
  const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),n=Math.round(l/BAY),yaw=Math.atan2(-dz,dx);
  for(let i=0;i<n;i++){
    const z=a[1]+dz*(i+.5)/n,s=typeof set==='function'?set(z):set;
    put(s,'balustrade',{x:a[0]+dx*(i+.5)/n,y:DECK,z,yaw});
    if(lit.includes(i))put(s,'lantern',{x:a[0]+dx*i/n,y:DECK,z:a[1]+dz*i/n,yaw,scale:1.06});
  }
}
const OPEN=2.8,BACK=Z1+BAY*3+OPEN;
for(const s of [-1,1]){
  const side=s<0?'hubL':'hubR';
  rail(z=>z>-27?'hubF':'span',[s*X,Z0],[s*X,Z0-BAY*20],s<0?[2,6,10,14,18]:[4,8,12,16]);
  rail('hubF',[s*C,Z1],[s*X,Z0],[0]);rail(side,[s*C,Z1+BAY],[s*C,Z1]);rail(side,[s*C,Z1+BAY*3+OPEN],[s*C,Z1+BAY+OPEN],[1]);
  rail('hubB',[s*X,BACK+4.61],[s*C,BACK],[1]);rail('hubB',[s*X,BACK+4.61+BAY],[s*X,BACK+4.61]);
  for(const z of [Z1+BAY,Z1+BAY+OPEN])put(side,'lantern',{x:s*C,y:DECK,z,yaw:0,scale:1.06});
  const tops=[[-10.4,'A'],[-23.4,'B'],[-55.9,'A'],[-69.0,'B']].map(([z,dye],i)=>{
    const x=s*(X+.62);put(z>-27?'rigging':'span',(i+(s>0?1:0))%2?'mastB':'mastA',{x,y:DECK-.3,z,yaw:s>0?0:PI,tint:random()});return [x,DECK+7.55,z];
  });
  put('rigging',s>0?'mastA':'mastB',{x:s*(C+.55),y:DECK-.3,z:7.2,yaw:s>0?0:PI,tint:random()});
  const near=new Kit(),ahead=new Kit(),far=new Kit(1);
  built.streamer(near,[s*(C+.55),DECK+7.5,7.2],tops[0],{sag:1.5});unique('rigging','lineNear'+s,near);built.streamer(ahead,tops[0],tops[1]);unique('rigging','lineAhead'+s,ahead);
  built.streamer(far,tops[2],tops[3],{step:1.3});unique('span','lineFar'+s,far);
}
put('span','moonGate',{x:0,y:DECK,z:-79.6,scale:1.28});

// Forecourt furniture and small growth beside the parapets.
const pots=[[-7.35,-5.1],[7.35,-5.1],[-7.35,5.9],[7.35,5.9],[-7.35,3.0],[7.35,1.1]];
put('hubL','bench',{x:-7.45,y:DECK,z:-3.95,yaw:PI/2});put('hubR','bench',{x:7.45,y:DECK,z:3.6,yaw:-PI/2});
pots.forEach(([x,z],i)=>{
  const side=x<0?'hubL':'hubR';put(side,'planter',{x,y:DECK,z});put(side,i%2?'hosta':'bushB',{x,y:DECK+.56,z,yaw:random()*6,scale:i%2?1.35:.80,tint:random()});
  for(let j=0;j<3;j++)put(side,pick(['daisy','butter','bell']),{x:x+(random()-.5)*.5,y:DECK+.58,z:z+(random()-.5)*.5,yaw:random()*6,scale:.85,tint:random()});
});
for(let i=0;i<46;i++){
  const s=i%2?1:-1,z=9-random()*34,x=z>Z1&&z<6.8?C-.40:z<Z0?X-.36:0;if(!x||z>Z1+BAY-.3&&z<Z1+BAY+OPEN+.3)continue;
  put(z<-9?'hubF':s<0?'hubL':'hubR',pick(['tuftA','tuftA','daisy','hosta','butter']),{x:s*(x-random()*.10),y:DECK-.01,z,yaw:random()*6.28,scale:.42+.35*random(),tint:random()});
}

// Middle island: the bridge crosses its back between two groves.
const M=await addIsland('span',{seed:2,x:0,y:-.95,z:-42,rx:16,rz:9.5,depth:15,crags:[{x:-11.5,z:-2.5,r:1.5,h:2.2},{x:12.5,z:2,r:1.2,h:1.5}]},{cells:54,turf:450,rock:700});
for(const [n,x,z,s] of [['broadA',-7.2,1.2,1.05],['broadB',-11.0,3.0,1.25],['pine',7.6,2.2,1.15],['broadC',11.2,-1.6,1.15],['spire',-8.2,-5.2,1.15],['spire',7.4,-5.4,1.3],['broadA',13.2,3.2,.8]])
  on('span',M,n,x,z,{scale:s,yaw:n==='pine'?.3:random()*6});
for(let i=0;i<16;i++)on('span',M,pick(['bushA','bushB']),(i%2?1:-1)*(5.2+random()*1.4),6-i*.8,{scale:.8+.5*random()});

// The sanctuary: terraces to the left, the old tree to the right, open sky between them.
const G=await addIsland('crown',{seed:3,x:3,y:-.35,z:-121,rx:49,rz:42,depth:46,roll:.5,thick:2.0,spread:1.15,
  ground:(x,z)=>smooth(-6,-9.5,x)*smooth(31,28,z)*(2.6*smooth(30,28.6,z)+2.8*smooth(19,17.6,z)+3.0*smooth(6,4.4,z))+smooth(8,16,x)*smooth(34,12,z)*3.2,
  grooves:[[-27,31,-31,44,2.6,.8],[31,30,35,40,2.4,.8]],
  crags:[{x:-38,z:6,r:7,h:15,step:2.4},{x:-44,z:-8,r:6,h:9,step:2.2},{x:39,z:10,r:5,h:7,step:2},{x:33,z:-20,r:8,h:12,step:2.4}]},
  {cells:78,turf:650,rock:1220,path:(x,z)=>(1-smooth(2.0,3.2,Math.abs(x+3)))*smooth(20,24,z)});
{
  const y=(dx,dz)=>G.y+G.height(dx,dz),k=new Kit(1);
  for(const [n,x,z,yaw,scale] of [['temple',-25,-2,.22,1.42],['tower',-14.5,11,.1,1.25],['houseB',-34,13,.45,1.25],['elder',20,8,.15,1.36]])on('crown',G,n,x,z,{yaw,scale,lift:-.3});
  for(const [z,x0,x1,h] of [[29.3,-33,-9,2.6],[18.3,-37,-9,2.8],[5.2,-38,-9,3.0]]){ // Terrace walls with their stairs.
    const mid=(x0+x1)/2,lo=y(mid,z+1.2)-.2;
    k.box(x1-x0,h+.5,1.0,[G.x+mid,lo+(h+.5)/2,G.z+z],built.worn,{bevel:0});k.box(x1-x0+.5,.4,1.5,[G.x+mid,lo+h+.55,G.z+z],built.pale,{bevel:0});
    for(let i=0;i<7;i++)k.box(3.6,h*(i+1)/7+.2,.55,[G.x-20+(z<10?-5:0),lo+(h*(i+1)/7+.2)/2,G.z+z+3.6-i*.5],i%2?built.pale:built.stone,{bevel:0});
  }
  for(let i=0;i<5;i++)k.box(9.5-.5*i,.24,1.0,[0,DECK+.02*i,-82.2-i],i%2?built.pale:built.stone,{bevel:0});
  unique('crown','terraces',k);
}
for(const [n,x,z,s] of [['spire',-11,24,1.5],['spire',-30,24,1.7],['broadB',-26,22.6,1.3],['broadA',-15,34,1.35],['broadC',-23,35.5,1.2],['broadB',-36,28,1.6],['spire',-38,17,2],['broadA',11,33.5,1.3],['broadC',18,31,1.35],['broadB',28,25,1.7],['broadA',37,20,1.6],['spire',9.5,24,1.4],['broadB',-30,-6,2.0],['broadA',-9,1,1.8],['broadC',36,0,1.8]])
  on('crown',G,n,x,z,{scale:s});
for(let i=0;i<20;i++){const x=-34+i*3.6+random()*2,z=33+random()*4;if(Math.abs(x+3)<4.4)continue;on('crown',G,pick(['bushA','bushB']),x,z,{scale:1.6+1.1*random()});}
water.fall(G,[-27,31],[-31.6,42.6],4.4,34,3);water.fall(G,[31,30],[35.2,38.6],2.7,31,2.6);

// Middle ground left and right of the bridge.
const A=await addIsland('west',{seed:5,x:-31,y:2.2,z:-50,rx:13.5,rz:10.5,depth:20,thick:1.15,grooves:[[1,-1,8.5,9.5,1.4,.55]],
  crags:[{x:-6,z:-4,r:3.6,h:7,step:1.6},{x:-2,z:-6,r:2.6,h:4.4,step:1.4}],ground:x=>1.6*smooth(2,-9,x)},{cells:62,turf:480,rock:1100});
for(const [n,x,z,s] of [['broadA',4,4.6,1.15],['broadB',-6.5,3.6,1.5],['pine',8.8,3.0,1.1],['spire',-10,1,1.5],['broadC',1.5,-5,1.3]])on('west',A,n,x,z,{scale:s});
on('west',A,'shrine',-1.6,5.6,{yaw:.5,scale:1.4});
for(let i=0;i<8;i++)on('west',A,pick(['bushA','bushB']),-10+i*2.6,6.0+random()*1.6,{scale:1.1+.5*random()});
water.fall(A,[1,-1],[7.6,8.6],1.7,19,1.6);dress('west',A,9,1.5);
const B=await addIsland('east',{seed:8,x:32,y:-1.4,z:-54,rx:14.5,rz:11,depth:21,thick:1.15,grooves:[[-3,0,-8.6,8.6,1.4,.55]],
  crags:[{x:7,z:-5,r:3.6,h:5.5,step:1.5}],ground:x=>1.8*smooth(0,8,x)},{cells:62,turf:480,rock:1100});
on('east',B,'houseB',3.4,1.2,{yaw:-.55,scale:1.08,lift:-.2});on('east',B,'houseA',9.6,3.2,{yaw:-.9,lift:-.2});
for(const [n,x,z,s] of [['broadB',-7.6,4.4,1.2],['spire',-1.6,-4.6,1.5],['broadA',11.6,-1.6,1.45],['pine',-10.4,1.6,1.2],['broadC',7.6,6.8,.95]])on('east',B,n,x,z,{scale:s});
for(let i=0;i<8;i++)on('east',B,pick(['bushA','bushB']),-9+i*2.6,6.6+random()*1.4,{scale:1.1+.5*random()});
water.fall(B,[-3,0],[-7.6,8.2],1.6,20,1.6);dress('east',B,9,1.5);

// Small ones near the lane, above and below the eye.
const s1=await islet('westNear',{seed:12,x:-12.6,y:-2.6,z:-19,rx:3.9,rz:3.3,depth:7},{cells:46,turf:220,rock:680},[['pine',.4,-.6,.82,{yaw:2.6}],['shrine',-1.5,1.0,.62,{yaw:.5}],['bushA',1.9,1.4,.8]]);
const s2=await islet('eastNear',{seed:14,x:13.0,y:-3.1,z:-20,rx:4.3,rz:3.6,depth:7.5,crags:[{x:1.8,z:-1.4,r:1.0,h:1.5}]},{cells:46,turf:220,rock:680},[['broadC',-1.0,-.8,.72],['bushB',1.2,1.5,.9],['bushA',-2.6,1.2,.7]]);
await islet('west',{seed:17,x:-18.5,y:9.2,z:-36,rx:4.2,rz:3.4,depth:8.5},{cells:42,turf:150,rock:550},[['broadB',-.6,0,.9],['spire',1.9,-.6,.75],['bushA',-2.2,1.2,.9]],7);
const s4=await islet('east',{seed:19,x:17.5,y:7.4,z:-33,rx:3.6,rz:3.1,depth:8,grooves:[[0,0,-2.2,3,.7,.3]]},{cells:42,turf:150,rock:550},[['pine',.8,-.4,.9,{yaw:3.3}],['bushB',-1.7,.8,.8]],7);
water.fall(s4,[0,0],[-2.0,2.55],.75,13,.8);
scatter('westNear',s1,16,['tuftB','tuftA','daisy','bell','butter']);scatter('eastNear',s2,16,['tuftB','tuftA','daisy','bell','butter']);

// Left: the landing, and the islands beyond its boat.
const L=await islet('port',{seed:21,x:-16.2,y:-.42,z:.9,rx:5.4,rz:4.6,depth:9,thick:.75,crags:[{x:-3.4,z:-1.7,r:1.15,h:2.0}]},
  {cells:54,turf:410,rock:810,path:(x,z)=>Math.max((1-smooth(.9,1.5,Math.abs(z+2.1-.10*x)))*smooth(-1.5,.5,x),1-smooth(1.1,1.8,Math.hypot(x+.6,z+2.2)))},
  [['broadA',-1.2,2.0,.92,{yaw:1.1}],['crates',1.4,.2,1,{yaw:.5}],['bushA',-3.9,1.0,.9],['bushB',3.6,2.2,.8],['shrine',-2.4,-.1,.62,{yaw:1.2}],['lantern',.9,-3.0,.9,{yaw:.1}]],7);
put('port','crossingLeft',{x:-10.5,y:DECK-.03,z:-1.10,yaw:0});put('port','jetty',{x:-16.0,y:-.36,z:-2.4,yaw:PI+.12});
scatter('port',L,30,['tuftA','tuftB','daisy','butter','bell'],{ok:(x,z)=>Math.abs(z+2.1)>1.3||x<-1.8});
const P2=await islet('portFar',{seed:24,x:-35,y:-4.2,z:-12,rx:8.2,rz:7,depth:14,thick:.95,grooves:[[-1,0,5.4,1.4,1.0,.45]],crags:[{x:-3.5,z:-1.5,r:2.4,h:4.8,step:1.4}]},{cells:50,turf:300,rock:750},
  [['broadB',1.4,-3.0,1.3],['broadA',2.8,3.6,1.1],['spire',-2.6,3.4,1.3],['bushA',5.4,-1.2,1.2],['bushB',4.6,3.9,1.1],['houseA',-.6,.9,.95,{yaw:1.35,lift:-.2}]],8);
water.fall(P2,[-1,-.4],[7.2,1.8],1.2,15,1.3);
await islet('portFar',{seed:26,x:-27,y:8.2,z:7,rx:3.8,rz:4.4,depth:8.5},{cells:42,turf:160,rock:550},[['pine',.6,.6,1.0,{yaw:1.9}],['bushA',1.6,-1.8,.9]],7);

// Right: the water garden and its pavilion.
const basin=(x,z)=>Math.hypot((x+1.4)*.8,(z+1.2)*1.15);
const R=await islet('garden',{seed:31,x:21.4,y:-.62,z:-9.0,rx:9.6,rz:8.4,depth:13,thick:.85,grooves:[[3.4,-3.4,-3.4,-1.0,.9,.34],[-3.4,-1.0,-6.0,-7.6,.9,.42]],
  ground:(x,z)=>-.42*(1-smooth(2.0,2.9,basin(x,z)))+1.0*smooth(3,7,x),crags:[{x:5.0,z:-4.6,r:2.0,h:4.4,step:1.2},{x:3.2,z:-5.8,r:1.4,h:2.9,step:1.0},{x:6.6,z:-2.6,r:1.2,h:1.9}]},
  {cells:64,turf:480,rock:900,path:(x,z)=>(1-smooth(.75,1.3,Math.abs(z-3.9+.015*x*x)))*smooth(4.4,3.2,x)},
  [['pavilion',4.2,3.0,.86,{yaw:-1.12,lift:-.02}],['pine',-5.6,.9,1.0,{yaw:.2}],['broadC',7.6,.2,1.08],['broadA',-1.2,6.2,.82],['bushA',-3.6,-4.4,1],['bushB',.8,-4.6,1.1],['bushA',7.8,3.6,1.1],['bushB',-7.6,-1.6,.9],['lantern',-3.0,2.3,.82,{yaw:-.8}],['spire',1.0,-7.0,1.0]],9);
water.pool(R,-1.4,-1.2,2.75,2.0,-.22);water.fall(R,[-3.6,-1.6],[-6.05,-6.9],.95,13,1.1);water.cascade([R.x+3.5,R.y+3.0,R.z-3.6],[R.x+.7,R.y-.2,R.z-1.9],.7);
put('garden','crossing',{x:11.4,y:DECK-.05,z:-2.35,yaw:.36});
scatter('garden',R,54,['tuftA','tuftB','tuftA','daisy','bell','butter','hosta'],{ok:(x,z)=>basin(x,z)>2.7&&Math.hypot(x-4.2,z-3)>3.4&&Math.abs(z-3.9)>1.1});
for(let i=0;i<15;i++){const a=i/15*6.28+.2;on('garden',R,pick(['hosta','tuftB','bell','hosta']),-1.4+Math.cos(a)*3.45,-1.2+Math.sin(a)*2.5,{scale:1.0+.4*random()});}
const R2=await islet('gardenHigh',{seed:35,x:34,y:7.5,z:7,rx:5,rz:4.4,depth:10,grooves:[[0,0,-4.0,-1.6,.8,.35]]},{cells:42,turf:190,rock:580},[['broadB',.8,.6,1.0],['spire',2.4,-1.6,.9],['bushA',-2.6,1.4,1]],7);
water.fall(R2,[0,0],[-4.6,-1.85],.9,14,.9);

// Behind: the gate, a village street and a wooded hill.
const V=await addIsland('rear',{seed:41,x:0,y:-.42,z:41,rx:30,rz:26.5,depth:30,thick:1.4,wobble:.75,
  ground:(x,z)=>7.5*smooth(6,24,z+Math.abs(x)*.35)*smooth(30,12,Math.abs(x))+1.4*smooth(9,20,Math.abs(x)),crags:[{x:-19,z:4,r:3.4,h:5,step:1.5},{x:21,z:12,r:4.2,h:7.5,step:1.7}]},
  {cells:66,turf:800,rock:930,path:(x,z)=>1-smooth(1.7,2.6,Math.abs(x-1.6*Math.sin((z+20)*.10)))});
put('gate','gatehouse',{x:0,y:DECK-.12,z:18.2,yaw:PI});
for(const [n,x,z,s,yaw] of [['houseB',-11,-11,1.0,PI-.9],['houseA',11.5,-12,1.05,PI+1.0],['houseA',-9.5,2,1.05,PI-1.25],['houseB',10.5,1.5,1.0,PI+1.2],['tower',2.5,17,1.35,PI]])on('rear',V,n,x,z,{scale:s,yaw,lift:-.35});
for(const [n,x,z,s] of [['broadA',-16.5,-14,1.5],['broadB',17,-14.5,1.55],['pine',-7.6,-18.5,1.15],['broadC',8.4,-19.0,1.1],['spire',-20,-6,1.8],['broadB',-17,8,1.9],['broadA',16.5,6,1.7],['spire',7,10,1.8],['broadC',-6,13,1.8],['broadB',12,18,2.0],['broadA',-14,18,2.0],['spire',-3.4,20,1.9],['broadB',22,-5,1.7]])
  on('rear',V,n,x,z,{scale:s});
for(let i=0;i<14;i++)on('rear',V,pick(['bushA','bushB']),(i%2?1:-1)*(4.4+random()*16),-20+random()*7,{scale:1+.7*random()});
scatter('rear',V,46,['tuftA','tuftB','daisy','butter'],{scale:1.2,ok:(x,z)=>z<-14&&Math.abs(x)>2.8&&Math.abs(x)<17&&!(Math.abs(x)<7.2&&z<-19.5)});
dress('rear',V,11,1.4);
await islet('rearL',{seed:44,x:-25,y:-1.5,z:17,rx:5.6,rz:5,depth:10},{cells:44,turf:190,rock:580},[['broadA',.4,.4,1.15],['bushB',2.6,-1.6,1.1],['bushA',-1.8,-2.4,1]],7);
const V2=await islet('rearR',{seed:46,x:26,y:4.6,z:22,rx:5,rz:4.4,depth:10,grooves:[[0,0,-3.6,-2.6,.8,.35]]},{cells:44,turf:190,rock:580},[['pine',.6,.4,1.15,{yaw:2.4}],['spire',2.4,1.0,.95],['bushA',-2.0,.8,1]],7);
{ // Flagstones lead from the gate into the village.
  const k=new Kit();for(let i=0;i<20;i++){const z=-20.5+i*1.15,x=1.6*Math.sin((z+20)*.10)+(random()-.5)*.3;for(const s of [-1,1])k.box(1.35+.3*random(),.16,.95,[V.x+x+s*.76,V.y+V.height(x,z)+.02,V.z+z],i%2?built.pale:built.stone,{yaw:(random()-.5)*.12,bevel:.03});}
  unique('rear','street',k);
}
water.fall(V2,[0,0],[-3.7,-2.7],.9,15,.9);

put('boat','boat',{x:-19.4,y:.45,z:-9.2,yaw:-.22});
const paving=layPaving({DECK,X,C,Z0,Z1});

// The village joins the islet on its own side: one wide sector would be drawn in views that only brush its box.
sets.set('rear',sets.get('rear').filter(p=>{
  if(/^isle|^street/.test(p.model))return true;
  sets.get(p.x<0?'rearL':'rearR').push(p);return false;
}));

// ---- What can be seen at all ---------------------------------------------------------
// The player stays on the platform. Faces that point away from every place a head can be are never drawn.
const HEAD={at:[0,1.5,.7],half:[1.9,1.0,2.2]};
function visible(set,p){
  const g=protos.get(p.model),c=carrier(p),n=g.index.length/3,bits=new Uint8Array(Math.ceil(n/32)*4),used=new Uint8Array(g.count);let seen=0;
  for(let t=0;t<n;t++){
    const v=[0,1,2].map(i=>g.index[t*3+i]);
    if(set!=='boat'&&g.meta[v[0]*4]!==KIND.cloth){
      const [a,b,d]=v.map(i=>c.point(g.pos[i*3],g.pos[i*3+1],g.pos[i*3+2])),e=b.map((x,k)=>x-a[k]),f=d.map((x,k)=>x-a[k]);
      const m=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]];
      if(m.reduce((q,x,k)=>q+x*(HEAD.at[k]-a[k])+Math.abs(x)*HEAD.half[k],0)<=0)continue;
    }
    bits[t>>3]|=1<<(t&7);seen++;for(const i of v)used[i]=1;
  }
  Object.assign(p,{bits,used,seen});
}
for(const [set,list] of sets)for(const p of list)visible(set,p);

// ---- Report --------------------------------------------------------------------------
let total=0;
for(const [name,list] of sets){const t=list.reduce((n,p)=>n+p.seen,0);total+=t;console.log(name.padEnd(8),String(t).padStart(6),'triangles',list.length,'placements');}
console.log('paving',paving.triangles,'water',water.kit.triangles,'total',total);
console.log([...protos.values()].filter(p=>p.triangles>300).sort((a,b)=>b.triangles-a.triangles).map(p=>p.name+' '+p.triangles).join(', '));

{ // What each review direction draws, by the same box test the game uses.
  const boxes=[...sets].map(([name,list])=>{
    const b=new T.Box3(),v=new T.Vector3();let n=0;
    for(const p of list){const g=protos.get(p.model),c=carrier(p);n+=p.seen;for(let i=0;i<g.pos.length;i+=3)if(p.used[i/3])b.expandByPoint(v.set(...c.point(g.pos[i],g.pos[i+1],g.pos[i+2])));}
    return [name,b.expandByScalar(.6),n];
  });
  const inverse=new T.Matrix4(),corner=new T.Vector3();
  for(const [name,yaw,pitch] of [['front',0,0],['left',60,0],['right',-60,0],['back',180,0],['up',0,32],['down',30,-29]]){
    const camera=new T.PerspectiveCamera(72,1.6,.05,900);camera.position.set(0,1.6,0);camera.rotation.set(pitch*PI/180,yaw*PI/180,0,'YXZ');camera.updateMatrixWorld();
    const f=new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)),reach=new T.Box3();
    inverse.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);for(let k=0;k<8;k++)reach.expandByPoint(corner.set(k&1?1:-1,k&2?1:-1,k&4?1:-1).applyMatrix4(inverse));
    const seen=boxes.filter(([,b])=>reach.intersectsBox(b)&&f.intersectsBox(b));
    console.log(name.padEnd(6),seen.reduce((n,[,,t])=>n+t,0)+paving.triangles+water.kit.triangles,'of scenery:',seen.map(([n,,t])=>n+' '+t).join(', '));
  }
}

// ---- Bake ----------------------------------------------------------------------------
console.time('bake');
const thin=new Set([KIND.blade,KIND.petal,KIND.rope]),solid=[];
for(const [set,list] of sets){
  if(set==='boat')continue; // It moves, so nothing keeps its shadow.
  for(const p of list){const g=protos.get(p.model),c=carrier(p);
    for(let t=0;t<g.index.length;t+=3)if(!thin.has(g.meta[g.index[t]*4]))for(let i=0;i<3;i++){const v=g.index[t+i]*3;solid.push(...c.point(g.pos[v],g.pos[v+1],g.pos[v+2]));}}
}
for(const [x,z0,z1] of [[C,15,-10],[X,-10,-78]])solid.push(-x,DECK-.05,z0, x,DECK-.05,z0, x,DECK-.05,z1, -x,DECK-.05,z0, x,DECK-.05,z1, -x,DECK-.05,z1);
/** Offset of each vertex towards its own faces: a corner that ends inside a post must not bake black. */
function inward(g){
  if(g.pull)return g.pull;
  const sum=new Float32Array(g.count*4);
  for(let t=0;t<g.index.length;t+=3)for(let i=0;i<3;i++){
    const v=g.index[t+i];for(let k=0;k<3;k++)sum[v*4+k]+=(g.pos[g.index[t]*3+k]+g.pos[g.index[t+1]*3+k]+g.pos[g.index[t+2]*3+k])/3-g.pos[v*3+k];sum[v*4+3]++;
  }
  g.pull=new Float32Array(g.count*3);
  for(let v=0;v<g.count;v++){const d=[0,1,2].map(k=>sum[v*4+k]/sum[v*4+3]),l=Math.hypot(...d)||1,f=Math.min(.24,l*.22)/l;for(let k=0;k<3;k++)g.pull[v*3+k]=d[k]*f;}
  return g.pull;
}
/** Up to five points half way to the middle of the triangles around a vertex. */
function around(g,v){
  if(!g.near){g.near=Array.from({length:g.count},()=>[]);for(let t=0;t<g.index.length;t+=3)for(let i=0;i<3;i++){const list=g.near[g.index[t+i]];if(list.length<5)list.push(t);}}
  return g.near[v].map(t=>[0,1,2].map(k=>.4*g.pos[v*3+k]+.2*(g.pos[g.index[t]*3+k]+g.pos[g.index[t+1]*3+k]+g.pos[g.index[t+2]*3+k])));
}
const world=new Hierarchy(Float32Array.from(solid)),light=lightBaker(world,{sun:SUN,moon:MOON,lamps}),bakes=new Map();
for(const [set,list] of sets){
  const out=[];
  for(const p of list){
    const g=protos.get(p.model),pull=inward(g),c=carrier(p),memo=new Map(),dist=Math.hypot(p.x,p.z),big=/^isle|elder|Gate|gate/.test(g.name);
    for(let i=0;i<g.count;i++){
      if(!p.used[i])continue;
      const kind=g.meta[i*4],leaf=kind===KIND.leaf||kind===KIND.blade||kind===KIND.petal,n=[g.nor[i*3],g.nor[i*3+1],g.nor[i*3+2]],q=[g.pos[i*3]+pull[i*3],g.pos[i*3+1]+pull[i*3+1],g.pos[i*3+2]+pull[i*3+2]];
      const key=(leaf?q.map(v=>Math.round(v*2)):q.map(v=>v.toFixed(3))).join()+'|'+(leaf?n.map(v=>v>>5):n);let b=memo.get(key);
      if(!b){
        const P=c.point(...q),N=c.normal(...n),range=Math.hypot(P[0],P[2]);
        const how={leaf,spread:range>30?.03:.022,rays:QUICK?6:leaf?9:dist>30?14:22,
          lift:leaf?.10*(p.scale??1):range>30?.05:.02,reach:big?clamp(.05*range,2.4,7):kind===KIND.leaf?1.4*(p.scale??1):1.8};
        if(set==='boat')b=[255,255,Math.round(255*clamp(.62+.38*N[1])),0];
        else if(g.name.startsWith('isle')){ // Ground triangles are metres wide: light them by their area, not by one corner.
          const spots=[P,...around(g,i).map(q=>c.point(...q))].map(q=>light(q,N,how));b=[0,1,2,3].map(k=>Math.round(spots.reduce((s,v)=>s+v[k],0)/spots.length));
        }else b=light(P,N,how);
        memo.set(key,b);
      }
      out.push(...b);
    }
  }
  bakes.set(set,out);
}
console.timeEnd('bake');
console.time('maps');
{ // Bridge light: R sun, G moon, B lamps, over x -9..9 and z 16..-80. Cloud sea: island shadows over 520 m.
  const w=QUICK?96:320,h=QUICK?320:1280,data=Buffer.alloc(w*h*3),up=[0,1,0];
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const p=[-9+18*(i+.5)/w,DECK+.004,16-96*(j+.5)/h];if(Math.abs(p[0])>4.4&&(p[2]<-11.5||p[2]>13))continue;
    const [s,m,,l]=light(p,up,{rays:0,spread:.020});data.set([s,m,l],(j*w+i)*3);
  }
  await sharp(data,{raw:{width:w,height:h,channels:3}}).blur(.6).webp({quality:88}).toFile(DIR+'bridge-light.webp');
  const n=QUICK?96:256,sea=Buffer.alloc(n*n*3);
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){const [s,m]=light([-260+520*(i+.5)/n,-17,-260+520*(j+.5)/n],up,{rays:0,spread:.05});sea.set([s,m,0],(j*n+i)*3);}
  await sharp(sea,{raw:{width:n,height:n,channels:3}}).blur(1.6).webp({quality:86}).toFile(DIR+'cloud-shadow.webp');
}
console.timeEnd('maps');

// ---- Trim ----------------------------------------------------------------------------
// Hidden faces have cast their shadows by now. What no copy of a prototype shows is not shipped.
for(const [name,g] of protos){
  const copies=[...sets.values()].flat().filter(p=>p.model===name),n=g.index.length/3,shown=(p,t)=>p.bits[t>>3]>>(t&7)&1;
  const kept=[];for(let t=0;t<n;t++)if(copies.some(p=>shown(p,t)))kept.push(t);
  if(!kept.length){protos.delete(name);continue;}
  const map=new Int32Array(g.count).fill(-1);let count=0;
  for(const t of kept)for(let i=0;i<3;i++)map[g.index[t*3+i]]=0;
  for(let i=0;i<g.count;i++)if(!map[i])map[i]=count++;
  const thin=(a,size)=>Array.from(a).filter((_,i)=>map[Math.floor(i/size)]>=0);
  for(const p of copies){const bits=new Uint8Array(Math.ceil(kept.length/32)*4);kept.forEach((t,i)=>{if(shown(p,t))bits[i>>3]|=1<<(i&7);});p.bits=bits;}
  protos.set(name,{...g,pos:thin(g.pos,3),nor:thin(g.nor,3),col:thin(g.col,4),meta:thin(g.meta,4),uv:thin(g.uv,2),index:kept.flatMap(t=>[0,1,2].map(i=>map[g.index[t*3+i]])),count});
}

// ---- Write ---------------------------------------------------------------------------
const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('isles');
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
geometry('paving',paving.build());geometry('water',water.kit.build());
const node=(name,attributes)=>{const p=doc.createPrimitive();for(const [k,v] of Object.entries(attributes))p.setAttribute(k,v);scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)));};
// The light runs per vertex and the placements per copy, so they cannot share one primitive.
for(const [name,list] of sets){node('light-'+name,{_LIGHT:accessor('VEC4',Uint8Array.from(bakes.get(name)),true)});node('seen-'+name,{_SEEN:accessor('VEC4',Uint8Array.from(list.flatMap(p=>[...p.bits])))});node('set-'+name,{
  _PLACE:accessor('VEC4',Float32Array.from(list.flatMap(p=>[ids.get(p.model),p.x,p.y,p.z]))),
  _POSE:accessor('VEC4',Float32Array.from(list.flatMap(p=>[p.yaw??0,p.scale??1,p.stretch??1,p.tint??.5])))});}
node('lamps',{_LAMP:accessor('VEC4',Float32Array.from(lamps.flatMap(l=>[...l.at,l.power])))});
const bytes=await new NodeIO().registerExtensions([KHRMeshQuantization]).writeBinary(doc);await writeFile(MODEL,bytes);
console.log('scenery.glb',(bytes.length/1e6).toFixed(2),'MB,',ids.size,'prototypes');
