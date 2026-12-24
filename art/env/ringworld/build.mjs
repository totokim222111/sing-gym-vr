// 고리 행성의 아침: snow field, broken ice, station, walk and observatory, with their light.
// Run from the repo root: node art/env/ringworld/build.mjs [--draft]
// Writes public/models/env/ringworld/scenery.glb and the two polar light maps in public/environments/ringworld/.
// Everything stands in its final place, so sun, planet light, lamps and occlusion are traced once and stored:
// per vertex for ice and buildings, per texel (azimuth by log distance) for the snow and the plates of the walk.
import {Document,NodeIO} from '@gltf-transform/core';
import {KHRMeshQuantization} from '@gltf-transform/extensions';
import {mkdir} from 'node:fs/promises';
import sharp from 'sharp';
import layout from '../../../src/environments/ringworld/layout.json' with {type:'json'};
import {clamp,half,height,groundMesh,inside,mounds,noise,seeded,smooth,WALK} from './ground.mjs';
import {block,cliff,IceField,pressureRidge} from './ice.mjs';
import {cross,dot,Kit,KIND,unit} from './kit.mjs';
import * as S from './station.mjs';
import {Tracer} from './trace.mjs';

const DRAFT=process.argv.includes('--draft'),t0=Date.now();
const log=(...a)=>console.log(((Date.now()-t0)/1000).toFixed(1).padStart(6)+'s',...a);
const toward=(az,el)=>{const a=az*Math.PI/180,e=el*Math.PI/180;return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];};
const SUN=toward(layout.sun.azimuth,layout.sun.elevation),PLANET=toward(layout.planet.azimuth,layout.planet.elevation+6);
const {P,lamp,glass}=S,HALF=Math.PI/2,Y=WALK.y;
const h0=(x,z)=>height(x,z,1),r=seeded(2027);

// ---- Ice ------------------------------------------------------------------------------
const ice=new IceField(),clear=(x,z)=>inside(x,z)<-2.2;
pressureRidge(ice,h0,mounds,[[-12.2,-26],[-14.0,-45],[-12.5,-62],[-17,-84]],{seed:11,step:2.5,h:[1.3,3.0],keep:clear});
pressureRidge(ice,h0,mounds,[[12.6,-30],[13.8,-46],[12.2,-64],[17,-84]],{seed:23,step:2.6,h:[1.2,2.9],keep:clear});
cliff(ice,h0,mounds,[[-31,-24],[-25,-38],[-23,-56],[-24,-74],[-33,-97]],{seed:5,h:[7,12.5],side:1});
cliff(ice,h0,mounds,[[37,-31],[26,-42],[23.5,-58],[25,-76],[34,-98]],{seed:8,h:[7,12],side:-1});
cliff(ice,h0,mounds,[[-43,-30],[-50,-8],[-46,16],[-38,34]],{seed:14,h:[5,8.5],side:-1,width:[3,9],bury:.42,rubble:.4});
cliff(ice,h0,mounds,[[45,-34],[51,-8],[47,14],[39,32]],{seed:19,h:[4.5,8],side:1,width:[3,9],bury:.42,rubble:.4});
cliff(ice,h0,mounds,[[-41,40],[-25,55],[-4,61],[16,58],[40,40]],{seed:29,h:[8,12.5],side:-1,width:[3,10],bury:.10});
pressureRidge(ice,h0,mounds,[[-32,22],[-22,38],[-13,49]],{seed:53,step:3.2,h:[1.6,3.6]});
pressureRidge(ice,h0,mounds,[[13,50],[23,36],[32,19]],{seed:59,step:3.2,h:[1.6,3.6]});
// Single blocks close to the walk, worth a second look.
for(const [x,z,w,h,d,yaw,tilt,cap] of [[-8.6,-20.6,2.3,1.5,1.7,.4,.24,.26],[-10.4,-21.6,1.2,4.4,1.1,.7,.16,0],[-7.2,-18.7,1.0,.8,.9,1.2,.3,.12],[11.2,-22.4,1.3,4.8,1.1,-.9,.20,0],[9.4,-20.4,2.3,1.3,1.8,.5,-.26,.22],[12.6,-21.0,1.0,2.6,.9,.3,-.24,0],[7.6,-22.1,1.2,.9,1.0,.7,.4,.14],[-10.6,10.8,1.5,4.0,1.3,.9,.2,0],[-12.3,9.6,2.4,1.3,1.9,.2,-.2,.24],[-9.2,13.0,1.1,.9,.9,.2,.5,.12],
  [11.8,10.6,2.8,1.7,2.0,.3,-.25,.28],[13.6,11.4,1.3,4.3,1.2,.5,.17,0],[10.1,12.6,1.2,1.0,1.1,1.9,.3,.14],[-12.8,17.5,1.6,3.6,1.3,.2,-.2,.14],[8.4,20.5,2.1,1.6,1.8,1.1,.3,.22],[-7.8,-33.5,1.8,1.4,1.5,.5,.35,.2],[7.6,-36,1.9,1.5,1.4,.1,-.3,.2],[21.5,3.5,1.6,4.9,1.5,.8,.16,0],[23.6,5.0,2.6,1.6,2.2,.1,.3,.26],[18.5,9.5,3.0,2.0,2.4,1.4,-.2,.32]]){
  ice.place(block(r,[w,h,d],{cuts:4,bevel:.05,lean:.18,taper:.07,slant:.34}),{at:[x,h0(x,z)+h*.5-.32,z],yaw,tilt,roll:(r()-.5)*.25,cap,seed:r()});mounds.push([x,z,w*.75,.24]);
}

log('ice',ice.pos.length/9|0,'triangles',ice.solids,'solids');

// ---- Buildings ------------------------------------------------------------------------
const k=new Kit(),lamps=[],glow=[];
/** A lamp for the light bake. `down` lights a cone below it, `out` a direction. */
const light=(at,power,{down=false,out,size=0}={})=>{lamps.push({at,power,down,out});if(size)glow.push([at,size,power]);};
const stand=(x,z,yaw,make,{scale=1,dy=0}={})=>k.put({at:[x,h0(x,z)+dy,z],yaw,scale},make);
const spot=(x,z,yaw,p,scale=1,y=h0(x,z))=>[x+(p[0]*Math.cos(yaw)+p[2]*Math.sin(yaw))*scale,y+p[1]*scale,z+(-p[0]*Math.sin(yaw)+p[2]*Math.cos(yaw))*scale];

// Station on the left: hub, two drums in line, one behind, the airlock facing the walk.
const G=-.92;k.lod=1;
k.put({at:[-21,G,-6]},()=>S.hub(k));
k.put({at:[-21,G,-13.4]},()=>S.habitat(k,{len:8.8,windows:4,side:1,lit:[.95,.35,1,.9]}));
k.put({at:[-21,G,-8.1]},()=>S.passage(k,1.1,3.05));
k.put({at:[-21,G,1.6]},()=>S.habitat(k,{len:8.2,windows:4,side:1,lit:[.9,1,.25,.95]}));
k.put({at:[-21,G,-2.4]},()=>S.passage(k,1.5,3.05));
k.lod=2;k.put({at:[-29.2,G,-6],yaw:HALF},()=>S.habitat(k,{len:9,windows:4,side:-1,lit:[.8,.9,.2,1]}));k.lod=1;
k.put({at:[-23.2,G,-6],yaw:HALF},()=>S.passage(k,1.6,3.05));
k.put({at:[-15.4,G,-6],yaw:HALF},()=>S.airlock(k));k.put({at:[-17.4,G,-6],yaw:HALF},()=>S.passage(k,1.6,2.9));
light([-14.9,G+3.7,-6],5.5,{size:.55});
for(const z of [-16.7,-12.3,-10.1,-1.4,.6,4.7])light([-18.2,G+3.4,z],1.9,{out:[.96,-.28,0]});
for(const z of [-7.4,-4.4])light([-18.0,G+3.4,z],1.2,{out:[.96,-.28,0]});
stand(-14.6,-21.6,.50,()=>S.tanks(k));
k.put({at:[layout.dish.pivot[0],h0(layout.dish.pivot[0],layout.dish.pivot[2]),layout.dish.pivot[2]]},()=>S.dishMast(k,layout.dish.pivot[1]-h0(layout.dish.pivot[0],layout.dish.pivot[2])));
stand(-10.4,-15.2,.10,()=>S.rover(k),{dy:-.03});light(spot(-10.4,-15.2,.10,[0,1.1,-2.1]),2.6,{out:[-.1,-.22,-.97]});
k.lod=0;for(const [x,z,yaw,w,h,d,m] of [[-12.0,-2.2,.3,1.2,.8,.8,P.white],[-12.9,-1.1,1.1,.9,.62,.7,P.ochre],[-12.0,-2.25,.55,.8,.5,.6,P.navy]])stand(x,z,yaw,()=>S.crate(k,w,h,d,m),{dy:m===P.navy?.80:-.02});
stand(-9.6,3.4,.6,()=>S.instrumentMast(k,{h:3.6}));k.lod=1;stand(-33,-17,2.1,()=>S.solarWing(k,{cols:2}));
// Right: core drill, racks, wings, masts, stores.
stand(18.4,-14.6,-.62,()=>S.drill(k),{dy:.02});
{const f=p=>spot(18.4,-14.6,-.62,p);light(f([0,6.2,1.1]),5,{size:.5});light(f([-1.75,2.2,-.3]),1.8,{out:[0,-.2,1]});light(f([0,3.4,1.4]),2.4);}
k.lod=0;stand(9.0,-7.6,1.28,()=>S.coreRack(k,{seed:3}));k.lod=1;stand(10.6,-10.6,1.12,()=>S.coreRack(k,{seed:9,rows:3}));
stand(30.5,-27.5,-1.18,()=>S.solarWing(k,{cols:3}));stand(27.0,-19.6,-1.22,()=>S.solarWing(k,{cols:2}));stand(37,-19,-1.15,()=>S.solarWing(k,{cols:3}));
stand(9.4,2.4,-.9,()=>S.instrumentMast(k,{h:4.4}));stand(13.4,-26.5,.5,()=>S.instrumentMast(k,{h:4.8}));stand(24,-3,2.0,()=>S.instrumentMast(k,{h:4.2,box:false}));
for(const [x,z,yaw,w,h,d,m,dy] of [[11.4,-3.0,.2,1.4,.9,.95,P.white,0],[12.9,-3.5,-.3,1.3,.85,.95,P.cream,0],[11.8,-3.1,.05,1.1,.6,.8,P.ochre,.9],[10.6,-1.6,1.2,.8,.55,.6,P.navy,0]])stand(x,z,yaw,()=>S.crate(k,w,h,d,m),{dy:dy-.02});
// Behind: pad, lander, two aerials.
k.put({at:[0,-.55,38.5]},()=>S.pad(k));k.put({at:[.6,-.21,39],yaw:Math.PI-.42},()=>S.lander(k));
for(let i=0;i<16;i+=2){const a=i/16*6.2832;light([Math.sin(a)*6.2,.05,38.5+Math.cos(a)*6.2],.75,{size:.24});}
light([.2,2.9,36.6],2.2,{size:.3});
stand(-9.5,33,.4,()=>{S.lattice(k,{w0:1.1,w1:.4,h:10,bays:8,r:.05});k.box(.3,.3,.3,[0,10.1,0],P.dark);k.box(.16,.12,.16,[0,10.3,0],lamp(.9));k.rod([0,8.6,0],[-1.2,8.6,0],.03,P.metal);k.put({at:[-1.2,8.6,0],pitch:1.1},()=>k.lathe([[0,0],[.35,.06],[.62,.20],[.60,.22],[.34,.09],[0,.05]],[0,0,0],P.white,14));});
light([-9.5,9.8,33],.8,{size:.3});
stand(10.4,31.5,1.0,()=>{S.lattice(k,{w0:.9,w1:.34,h:8,bays:7,r:.045});k.rod([0,8,0],[0,11,0],.03,P.metal,{r1:.012});for(const y of [8.8,9.4,10])k.rod([-.5+(y-8.8)*.12,y,0],[.5-(y-8.8)*.12,y,0],.016,P.metal,{sides:4});k.box(.7,.8,.4,[0,1.2,.6],P.cream,{bevel:.04});});
stand(12.8,27,-.7,()=>S.crate(k,1.5,1.0,1.0,P.ochre));stand(13.4,25.4,-.3,()=>S.crate(k,1.2,.8,.9,P.white));
k.lod=1;
// Route wands with pennants.
for(const [x,z,m] of [[-8.0,-8.6,P.flag],[7.5,-12.4,P.flagBlue],[-8.3,-25.4,P.flag],[7.9,-27.5,P.flag],[-7.4,-45,P.flagBlue],[7.8,-50,P.flag],[-8,7.6,P.flagBlue],[14.8,-6.4,P.flag],[8.2,15.4,P.flag],[-6.4,20,P.flag],[7.2,26,P.flagBlue]])
  stand(x,z,-.5+r()*.5,()=>S.wand(k,1.6+r()*.35,m));

// ---- The walk ---------------------------------------------------------------------------
// Outline of one side from the back to the front, `e` metres inside the edge.
const edge=(s,e)=>{const [a,b,c,d]=WALK.taper;return [[WALK.narrow,WALK.back],[WALK.narrow,d],[WALK.wide,c],[WALK.wide,b],[WALK.narrow,a],[WALK.narrow,WALK.front]].map(([x,z])=>[s*(x-e),z]);};
const cutUp=(path,step)=>{const out=[];for(let i=0;i+1<path.length;i++){const [a,b]=[path[i],path[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]);let s=0;while(s<l-.01){const mid=a[1]+(b[1]-a[1])*s/l,q=Math.min(l,s+(Math.abs(mid)<26?step:step*3));const at=t=>[a[0]+(b[0]-a[0])*t/l,a[1]+(b[1]-a[1])*t/l];out.push([at(s),at(q)]);s=q;}}return out;};
const gate={'-1':[.15,1.75],'1':[-1.45,.15]},gated=(s,z)=>{const g=gate[s];return z>g[0]&&z<g[1];};
for(const s of [-1,1]){
  for(const [a,b] of cutUp(edge(s,.15),3.1)){
    k.lod=Math.abs(a[1])<13?0:Math.abs(a[1])<26?1:2;
    const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz),m=[(a[0]+b[0])/2,(a[1]+b[1])/2],near=Math.abs(m[1])<26;
    k.put({at:[m[0],Y,m[1]],yaw},()=>{
      k.box(.30,.52,l-(near?.014:0),[0,-.18,0],P.steel,{bevel:near?.022:0});
      // Light rail let into the kerb, facing the lane.
      const inn=-s*Math.sign(-dz||1),y=.035;
      if(near){for(let j=0;j<2;j++)k.box(.02,.026,l*.40,[inn*.152,y,(j-.5)*l*.5],lamp(.55,'#dfe9f2'),{bevel:0,bottom:true});}
      else k.box(.02,.03,l*.82,[inn*.152,y,0],lamp(.45,'#dfe9f2'),{bevel:0,bottom:true});
      // Outside: cable tray, two conduits, a bracket on a driven leg.
      const o=-inn;k.box(.16,.03,l,[o*.25,-.30,0],P.dark,{bevel:0,bottom:true});
      if(near){k.rod([o*.21,-.235,-l/2],[o*.21,-.235,l/2],.048,P.ochre,{sides:7});k.rod([o*.31,-.245,-l/2],[o*.31,-.245,l/2],.036,P.cable,{sides:6});for(const t of [-.25,.25])k.box(.24,.035,.06,[o*.26,-.185,t*l],P.metal,{bevel:0});}
      k.rod([0,-.40,l/2-.2],[0,-1.3,l/2-.2],.075,P.dark,{sides:7});k.rod([o*.02,-.42,l/2-.2],[o*.5,-1.2,l/2-.2],.04,P.metal,{sides:5});
    });
  }
  // Rails, thicker with distance so they never fall under a pixel.
  const rails=cutUp(edge(s,.15),3.1);
  for(const [a,b] of rails){if(gated(s,(a[1]+b[1])/2)||a[1]<-79)continue;
    for(const [y,w] of [[1.08,.027],[.60,.018]]){const f=p=>Math.max(w,Math.hypot(...p)*.00085);k.lod=Math.abs(a[1])<13?0:1;k.rod([a[0],Y+y,a[1]],[b[0],Y+y,b[1]],f(a),y>1?P.ochre:P.metal,{sides:Math.abs(a[1])<20?7:5,r1:f(b)});}}
  const g=gate[s];for(const z of g)for(const y of [1.08,.6])k.rod([s*(WALK.wide-.15),Y+y,z],[s*(WALK.wide-.15),Y,z],.027,P.ochre,{sides:7});
  // Rail stations: posts everywhere, lamps and instruments on some.
  let n=0;for(const [a] of cutUp(edge(s,.15),3.1)){
    if(a[1]<-86||gated(s,a[1]))continue;k.lod=Math.abs(a[1])<9?0:1;const near=Math.abs(a[1])<26,lit=near?n%2===(s>0?1:0):n%1===0,box=near?[0,1,0,2][(n+(s>0?1:0))%4]:0;
    k.put({at:[a[0],Y+.08,a[1]],yaw:s>0?0:Math.PI},()=>{if(near)S.railPost(k,{box,lampOn:lit});else{k.box(.12,1.08,.12,[0,.54,0],P.steel,{bevel:0});k.box(.2,.07,.2,[-.04,1.14,0],P.dark,{bevel:0});k.box(.12,.04,.16,[-.08,1.09,0],lamp(1),{bevel:0,bottom:true});}});
    if(lit){const p=[a[0]-s*.10,Y+1.17,a[1]];light(p,near?1.9:3.4,{down:true,size:near?.20:.30});}
    n++;
  }
  k.lod=0;k.put({at:[s*(WALK.wide+1.62),h0(s*(WALK.wide+1.6),(g[0]+g[1])/2),(g[0]+g[1])/2],yaw:s*HALF},()=>S.stairs(k,{w:1.3,rise:Y-h0(s*(WALK.wide+1.6),(g[0]+g[1])/2)+.02,run:1.62,n:4}));
}
const heaters=[[-5.62,4.9],[5.62,-3.4],[-5.62,-3.0],[2.72,-17],[-2.72,-26.5],[2.72,-37],[-2.72,16.5]];
for(const [x,z] of heaters){k.put({at:[x,Y,z],yaw:x<0?Math.PI:0},()=>S.heater(k));light([x-Math.sign(x)*.3,Y+.12,z],.10);}

// ---- Observatory ------------------------------------------------------------------------
const OB=[0,1.55,-103.5];k.lod=2;k.put({at:OB},()=>S.observatory(k));
for(let i=-5;i<=5;i++)light([Math.sin(i*.26)*9.6,OB[1]+4.6,OB[2]+Math.cos(i*.26)*9.6],6);
for(const s of [-1,1]){light([s*17.5,OB[1]+4,OB[2]+3.4],8);glow.push([[s*25.6,OB[1]+13.4,OB[2]+.6],.75,.8]);}
light([0,OB[1]+4.9,OB[2]+9.4],10);

// Moving reflector: its own mesh around the pivot.
const dish=new Kit(1);S.reflector(dish);

// ---- Plates of the walk: flat bands, shaded from the light map -----------------------------
const plates=[];{const zs=[WALK.back,20,WALK.taper[3],WALK.taper[2],2,WALK.taper[1],WALK.taper[0],-16,-26,-40,-60,WALK.front];
  for(let i=0;i+1<zs.length;i++){const [a,b]=[zs[i],zs[i+1]],wa=half(a)-.02,wb=half(b)-.02;for(const [x0,x1] of [[-1,0],[0,1]])plates.push(x0*wa,Y,a,x1*wa,Y,a,x1*wb,Y,b,x0*wa,Y,a,x1*wb,Y,b,x0*wb,Y,b);}}

// ---- Trace ------------------------------------------------------------------------------
const drop=(kit)=>{ // Zero-area slivers and anything with a broken number.
  const keep=[],n=kit.pos.length/9;for(let i=0;i<n;i++){const p=kit.pos.slice(i*9,i*9+9),a=[p[3]-p[0],p[4]-p[1],p[5]-p[2]],b=[p[6]-p[0],p[7]-p[1],p[8]-p[2]];if(p.every(Number.isFinite)&&Math.hypot(...cross(a,b))>2e-7)keep.push(i);}
  const pick=(a,s)=>{const o=[];for(const i of keep)for(let q=0;q<s*3;q++)o.push(a[i*s*3+q]);return o;};
  const w=kit.mat.length/(kit.pos.length/3);kit.nor=pick(kit.nor,3);if(kit.col){kit.col=pick(kit.col,3);kit.uv=pick(kit.uv,2);}kit.mat=pick(kit.mat,w);kit.pos=pick(kit.pos,3);
};
drop(k);drop(ice);drop(dish);
if(process.argv.includes('--count')){const c={};console.log('built',k.triangles);process.exit();}
const land=groundMesh();log('built',k.pos.length/9,'ice',ice.pos.length/9,'ground',land.length/9,'dish',dish.pos.length/9);
const turned=[];{const c=Math.cos(layout.dish.axis*2),q=Math.sin(layout.dish.axis*2);for(let i=0;i<dish.pos.length;i+=3){const [x,y,z]=[dish.pos[i],dish.pos[i+1],dish.pos[i+2]];turned.push(x*c+z*q+layout.dish.pivot[0],y+layout.dish.pivot[1],-x*q+z*c+layout.dish.pivot[2]);}}
const solid=[...k.pos,...turned,...plates],iceTrace=new Tracer(ice.pos),all=new Tracer([...solid,...ice.pos,...land]),things=new Tracer([...solid,...ice.pos]);
log('hierarchies');
const frame=n=>{const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n));return [a,cross(n,a)];};
const cone=(dir,angle,count)=>{const [a,b]=frame(dir),t=Math.tan(angle*Math.PI/180);return Array.from({length:count},(_,i)=>{const q=i*2.39996,w=Math.sqrt((i+.5)/count)*t;return unit([0,1,2].map(j=>dir[j]+a[j]*Math.cos(q)*w+b[j]*Math.sin(q)*w));});};
const sunRays=cone(SUN,.9,6),planetRays=cone(PLANET,13,8);
const hemi=n=>Array.from({length:n},(_,i)=>{const u=(i+.5)/n,a=i*2.39996,q=Math.sqrt(u);return [q*Math.cos(a),q*Math.sin(a),Math.sqrt(1-u)];});
const hemi28=hemi(28),hemi12=hemi(12);
const open=(T,p,n,set,reach)=>{const [a,b]=frame(n);let s=0;for(const [x,y,z] of set){const t=T.cast(...p,a[0]*x+b[0]*y+n[0]*z,a[1]*x+b[1]*y+n[1]*z,a[2]*x+b[2]*y+n[2]*z,reach);s+=Math.sqrt(t/reach);}return s/set.length;};
const seen=(T,p,rays)=>{let s=0;for(const d of rays)if(T.cast(...p,...d,400,true)>=400)s++;return s/rays.length;};
const warmth=(T,p,n)=>{let w=0;for(const l of lamps){
  const d=[l.at[0]-p[0],l.at[1]-p[1],l.at[2]-p[2]],q=dot(d,d);if(q>l.power*70+30)continue;const m=Math.sqrt(q)||1e-3,u=d.map(v=>v/m);
  let c=(dot(u,n)+.12)/1.12;if(c<=0)continue;if(l.down)c*=smooth(.18,.72,u[1]);if(l.out)c*=smooth(.05,.85,-dot(u,l.out));if(c<=.001)continue;
  const e=l.power*c/(q+.35);if(e<.004)continue;if(m>.45&&T.cast(...p,...u,m-.28,true)<m-.28)continue;w+=e;}
  return w;};
const enc=w=>Math.round(255*Math.sqrt(clamp(w/2.2))),u8=v=>Math.round(255*clamp(v));

function lightVertices(set,extra){
  const memo=new Map(),n=set.pos.length/3,out=new Uint8Array(n*8);
  for(let i=0;i<n;i++){
    let p=set.pos.slice(i*3,i*3+3);const N=set.nor.slice(i*3,i*3+3),mat=extra?set.mat[i*2]:0;
    if(!extra){let far=1.0,to;for(let q=0;q<3;q++){const j=(i-i%3+q)*3,d=[set.pos[j]-p[0],set.pos[j+1]-p[1],set.pos[j+2]-p[2]],l=Math.hypot(...d);if(l>far){far=l;to=d;}}if(to)p=p.map((v,a)=>v+to[a]/far*.22);}
    const key=p.map(v=>v.toFixed(3)).join()+'|'+N.map(v=>v.toFixed(2)).join()+mat;
    // Ends of long pieces are often buried in a joint: look from a little way along the piece instead.
    let v=memo.get(key);if(!v){v=extra?iceLight(p,N,mat):builtLight(p,N);memo.set(key,v);}
    out.set(v.map(q=>Math.min(255,Math.round(q/12)*12)),i*8); // Coarse steps let neighbouring corners share a vertex.
  }
  return out;
}
const builtLight=(p,n)=>{const o=p.map((v,i)=>v+n[i]*.018);return [u8(open(all,o,n,hemi28,2.6)),u8(dot(n,SUN)>-.1?seen(all,o,sunRays):0),u8(dot(n,PLANET)>-.35?seen(all,o,planetRays):0),enc(warmth(things,o,n)),0,0,0,0];};
const iceLight=(p,n,kind)=>{
  const o=p.map((v,i)=>v+n[i]*.03),into=p.map((v,i)=>v-n[i]*.03),back=n.map(v=>-v);let thick=0;const [a,b]=frame(back);
  for(const [x,y,z] of hemi12)thick+=iceTrace.cast(...into,a[0]*x+b[0]*y+back[0]*z,a[1]*x+b[1]*y+back[1]*z,a[2]*x+b[2]*y+back[2]*z,5);thick/=12*3.2;
  // Light that enters on the sunny side and leaves here.
  let through=0;for(const d of [sunRays[0],sunRays[2],sunRays[5]]){const l=iceTrace.cast(...into,...d,30),q=into.map((v,i)=>v+d[i]*(l+.06));through+=Math.exp(-l*.62)*(all.cast(...q,...d,400,true)>=400?1:.0)/3;}
  return [u8(open(all,o,n,hemi28,5)),u8(dot(n,SUN)>-.2?seen(all,o,sunRays):0),u8(through),u8(thick),u8(seen(all,o,planetRays)),enc(warmth(things,o,n)),kind*255,0];
};
// Whatever turns its back to every place a head can be is never drawn: it only casts light and shade.
const HEAD=[];for(const x of [-3.5,3.5])for(const y of [.5,3])for(const z of [-6,5])HEAD.push([x,y,z]);
const facing=set=>{
  const n=set.pos.length/9,w=set.mat.length/(n*3),out={pos:[],nor:[],col:[],uv:[],mat:[]};
  for(let i=0;i<n;i++){
    const p=set.pos.slice(i*9,i*9+9),m=unit(cross([p[3]-p[0],p[4]-p[1],p[5]-p[2]],[p[6]-p[0],p[7]-p[1],p[8]-p[2]]));
    if(!(set.col&&set.mat[i*3*w]===KIND.flag)&&!HEAD.some(h=>m[0]*(h[0]-p[0])+m[1]*(h[1]-p[1])+m[2]*(h[2]-p[2])>.002))continue;
    for(const [k,s] of [['pos',3],['nor',3],['col',3],['uv',2],['mat',w]])if(set[k])out[k].push(...set[k].slice(i*3*s,i*3*s+3*s));
  }
  if(!set.col){delete out.col;delete out.uv;}
  return out;
};
const [builtSeen,iceSeen]=[k,ice].map(facing);log('facing',builtSeen.pos.length/9,'and',iceSeen.pos.length/9);
const builtA=lightVertices(builtSeen,false);log('built light');const iceA=lightVertices(iceSeen,true);log('ice light');
const dishA=(()=>{const n=dish.pos.length/3,o=new Uint8Array(n*8);const T=new Tracer(dish.pos),memo=new Map();for(let i=0;i<n;i++){const p=dish.pos.slice(i*3,i*3+3),N=dish.nor.slice(i*3,i*3+3),key=[...p,...N].map(v=>v.toFixed(2)).join();let v=memo.get(key);if(v===undefined){v=u8(open(T,p.map((q,j)=>q+N[j]*.02),N,hemi28,2.6));memo.set(key,v);}o.set([v,255,255,0,0,0,0,0],i*8);}return o;})();

// ---- glTF ---------------------------------------------------------------------------------
const doc=new Document();doc.createExtension(KHRMeshQuantization).setRequired(true);
const buffer=doc.createBuffer(),scene=doc.createScene('ringworld'),SECTORS=layout.sectors;let total=0;
function write(name,tris,layers){ // layers: [semantic, size, make(vertex) -> numbers, ArrayType, normalized]
  if(!tris.length)return;
  const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],{pos}=layers;
  for(const t of tris)for(let v=0;v<3;v++)for(let a=0;a<3;a++){const x=pos[(t*3+v)*3+a];lo[a]=Math.min(lo[a],x);hi[a]=Math.max(hi[a],x);}
  const c=lo.map((v,i)=>(v+hi[i])/2),e=Math.max(...lo.map((v,i)=>(hi[i]-v)/2))||1,index=[],seen=new Map(),P=[],data=layers.list.map(()=>[]);
  for(const t of tris)for(let v=0;v<3;v++){
    const i=t*3+v,q=[0,1,2].map(a=>Math.max(-32767,Math.min(32767,Math.round((Math.round(pos[i*3+a]*500)/500-c[a])/e*32767)))),rest=layers.list.map(l=>l.make(i)),key=q.join()+'|'+rest.join('|');
    let id=seen.get(key);if(id===undefined){id=P.length/3;seen.set(key,id);P.push(...q);rest.forEach((r,j)=>data[j].push(...r));}
    index.push(id);
  }
  const acc=(type,array,norm)=>doc.createAccessor().setBuffer(buffer).setType(type).setArray(array).setNormalized(!!norm);
  const prim=doc.createPrimitive().setAttribute('POSITION',acc('VEC3',new Int16Array(P),true));
  layers.list.forEach((l,j)=>prim.setAttribute(l.name,acc(l.type,new l.array(data[j]),l.norm)));
  prim.setIndices(acc('SCALAR',P.length/3<65536?new Uint16Array(index):new Uint32Array(index)));
  scene.addChild(doc.createNode(name).setTranslation(c).setScale([e,e,e]).setMesh(doc.createMesh(name).addPrimitive(prim)));
  total+=tris.length;console.log('  '+name.padEnd(12),String(tris.length).padStart(6),'triangles',P.length/3,'vertices');
}
const bySector=pos=>{const s=Array.from({length:SECTORS},()=>[]);for(let t=0;t<pos.length/9;t++){const x=pos[t*9]+pos[t*9+3]+pos[t*9+6],z=pos[t*9+2]+pos[t*9+5]+pos[t*9+8];s[(Math.round(Math.atan2(x,-z)/(2*Math.PI)*SECTORS)+SECTORS)%SECTORS].push(t);}return s;};
const oct4=(A,o)=>i=>[...A.slice(i*8+o,i*8+o+4)];
const builtLayers=(set,A)=>({pos:set.pos,list:[
  {name:'NORMAL',type:'VEC3',array:Int8Array,norm:true,make:i=>[0,1,2].map(a=>Math.round(set.nor[i*3+a]*31)*4)},
  {name:'_TONE',type:'VEC4',array:Uint8Array,norm:true,make:i=>[...[0,1,2].map(a=>Math.round(255*Math.sqrt(set.col[i*3+a]))),set.mat[i*2]*20]},
  {name:'_LIT',type:'VEC4',array:Uint8Array,norm:true,make:i=>{const v=[...A.slice(i*8,i*8+4)],kind=set.mat[i*2];if(kind===KIND.window||kind===KIND.lamp)v[3]=u8(set.mat[i*2+1]*.8);return v;}},
  {name:'TEXCOORD_0',type:'VEC2',array:Int16Array,norm:true,make:i=>[KIND.window,KIND.solar,KIND.core,KIND.flag,KIND.dish].includes(set.mat[i*2])?[0,1].map(a=>Math.round(clamp(set.uv[i*2+a]/16,-1,1)*32767)):[0,0]}]});
bySector(builtSeen.pos).forEach((t,i)=>write('built-'+i,t,builtLayers(builtSeen,builtA)));
bySector(iceSeen.pos).forEach((t,i)=>write('ice-'+i,t,{pos:iceSeen.pos,list:[
  {name:'NORMAL',type:'VEC3',array:Int8Array,norm:true,make:j=>[0,1,2].map(a=>Math.round(iceSeen.nor[j*3+a]*31)*4)},
  {name:'_LIT',type:'VEC4',array:Uint8Array,norm:true,make:oct4(iceA,0)},
  {name:'_TONE',type:'VEC4',array:Uint8Array,norm:true,make:j=>[iceA[j*8+4],iceA[j*8+5],iceA[j*8+6],Math.round(iceSeen.mat[j*2+1]*255)]}]}));
bySector(land).forEach((t,i)=>write('ground-'+i,t,{pos:land,list:[]}));
write('walk',Array.from({length:plates.length/9},(_,i)=>i),{pos:plates,list:[]});
write('reflector',Array.from({length:dish.pos.length/9},(_,i)=>i),builtLayers(dish,dishA));
{ // Soft halos: four corners on one point, spread by the shader.
  const pos=[],uv=[],pw=[];for(const [p,size,power] of glow)for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]){pos.push(...p);uv.push(a,b);pw.push(size,Math.min(1,power/6+.25));}
  write('halos',Array.from({length:pos.length/9},(_,i)=>i),{pos,list:[{name:'_CARD',type:'VEC4',array:Uint8Array,norm:true,make:i=>[uv[i*2]>0?255:0,uv[i*2+1]>0?255:0,Math.round(pw[i*2]*255),Math.round(pw[i*2+1]*255)]}]});
}
await mkdir('public/models/env/ringworld',{recursive:true});await new NodeIO().registerExtensions([KHRMeshQuantization]).write('public/models/env/ringworld/scenery.glb',doc);
log('glb',total,'triangles');
if(process.argv.includes('--no-map'))process.exit();

// ---- Polar light maps ----------------------------------------------------------------------
const W=DRAFT?1024:2048,H=DRAFT?320:640,{near:R0,far:R1}=layout.ground,relief=new Float32Array(W*H*7);
const soft=(x,y,z,far)=>{ // Sun over the snow itself: ridges, ruts and drifts throw their own shadows.
  let v=1,s=.05;for(let i=0;i<20;i++){const px=x+SUN[0]*s,pz=z+SUN[2]*s,g=y+SUN[1]*s-height(px,pz,s<1.6&&far<34?2:s<9?1:0);v=Math.min(v,.5+g/(s*.030+.004)*.5);if(v<=0)return 0;s*=1.38;}
  return clamp(v);};
for(let j=0;j<H;j++){
  const rad=R0*Math.pow(R1/R0,(j+.5)/H),cell=Math.max(.012,rad*2*Math.PI/W*.7);
  for(let i=0;i<W;i++){
    const a=((i+.5)/W-.5)*2*Math.PI,x=Math.sin(a)*rad,z=-Math.cos(a)*rad,e=inside(x,z),snow=height(x,z,2),track=height.tracks,deck=e>.0&&snow<Y,at=(j*W+i)*7;
    let n=[0,1,0],y=Y,sun=1,ao=1;
    if(!deck){y=snow;const hx=(height(x+cell,z,2)-height(x-cell,z,2))/(2*cell),hz=(height(x,z+cell,2)-height(x,z-cell,2))/(2*cell);n=unit([-hx,1,-hz]);
      sun=soft(x,y+.006,z,rad);
      const d=.16+rad*.004,avg=(height(x+d,z,2)+height(x-d,z,2)+height(x,z+d,2)+height(x,z-d,2))/4;ao=1-clamp((avg-y)/d*1.7,-.12,.45);}
    else sun=clamp(.5+(soft(x,y+.02,z,rad)-.5));
    // Large shapes are traced a hand above the surface, clear of the snow mesh.
    const o=[x+n[0]*.03,y+.02+n[1]*.02,z+n[2]*.03],nn=unit([n[0]*.5,1,n[2]*.5]);
    if(sun>0)sun*=seen(things,o,sunRays);
    ao*=.25+.75*open(things,o,nn,hemi12,rad<30?2.4:4);
    const planet=seen(things,o,planetRays.filter((_,q)=>rad<40||q%2)),warm=warmth(things,o,nn);
    let wear=.5;
    if(deck){let melt=0;for(const [hx,hz] of heaters){const q=Math.hypot((x-hx+Math.sign(hx)*.25)*1.0,(z-hz)*.62)+.20*noise(x*2.1,z*2.1);melt=Math.max(melt,1-smooth(.42,.80,q));wear=Math.min(wear,.5-.5*(1-smooth(.03,.10,Math.abs(q-.83))));}wear=Math.max(wear,.5+.5*melt);}
    else{const bare=smooth(.16,.42,noise(x*.055+80,z*.075+12)+.35*noise(x*.4,z*.9))*smooth(5,12,-e);wear=clamp(.5+.5*bare-.5*track);}
    relief.set([n[0],n[2],sun,ao,planet,warm,wear],at);
  }
  if(j%64===0)log('map row',j);
}
const enc2=v=>Math.round(255*clamp(.5+.5*Math.sign(v)*Math.sqrt(Math.abs(v)))),A=Buffer.alloc(W*H*4);
for(let i=0;i<W*H;i++){const y=(H-1-(i/W|0))*W+i%W,s=i*7;A.set([enc2(relief[s]),enc2(relief[s+1]),u8(relief[s+2]),Math.max(8,u8(relief[s+3]))],y*4);}
const w=W/2,h=H/2,B=Buffer.alloc(w*h*3);
for(let j=0;j<h;j++)for(let i=0;i<w;i++){const v=[0,0,0];for(const [a,b] of [[0,0],[1,0],[0,1],[1,1]])for(let c=0;c<3;c++)v[c]+=relief[((j*2+b)*W+i*2+a)*7+4+c]/4;B.set([u8(v[0]),enc(v[1]),u8(v[2])],((h-1-j)*w+i)*3);}
const out='public/environments/ringworld/';
await sharp(A,{raw:{width:W,height:H,channels:4}}).webp({quality:92,alphaQuality:80,smartSubsample:true,effort:5}).toFile(out+'relief.webp');
await sharp(B,{raw:{width:w,height:h,channels:3}}).webp({nearLossless:true,quality:60,effort:5}).toFile(out+'glow.webp');
log('maps');
