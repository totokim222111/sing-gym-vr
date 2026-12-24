// Where everything in the desert city stands. +X right, -Z ahead, the road top is y = BASE.
import {KIND,Soup,add,clamp,fbm,lerp,mix,mul,noise,pigment,pose,rng,smooth,FRESH} from './kit.mjs';
import * as P from './pieces.mjs';

export const BASE=-.19;
const arc=(azimuth,elevation)=>{const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];};
/** Shaping light of both moods. Keep in step with src/environments/ruins/light.ts. */
export const SUN=arc(-68,15.5),MOON=arc(-56,36);

/** Bowls along the road: x, z, size. Keep in step with light.ts. */
export const FIRES=[[-5.75,-8.6,1],[5.75,-8.6,1],[-5.0,-17.6,1],[5.0,-17.6,1],[-5.2,-33.4,1],[5.2,-33.4,1],[-5.2,-51.6,1],[5.2,-51.6,1],[-7.8,-84.5,2.1],[7.8,-84.5,2.1],[-5.5,10.4,1],[5.5,10.4,1]];
export const LANTERNS=[[9.35,1.72,-.75,1],[17.6,3.2,1.9,.8],[13.9,3.15,-6.7,.6]];

// ---- Ground --------------------------------------------------------------------------
const ROAD=4.35,STAGE=1.50;                      // terrace level behind the retaining wall
const mounds=[];
/** Sand blown against something: a rounded pile with a tail in its lee. */
const pile=(x,z,r,h,tail=1.7)=>mounds.push({x,z,r,h,tail});
const WX=.92,WZ=-.39;                            // downwind
function drifted(x,z){
  let s=0;
  for(const m of mounds){const dx=x-m.x,dz=z-m.z,a=dx*WX+dz*WZ,b=-dx*WZ+dz*WX,q=(a>0?a/(m.r*m.tail):a/m.r)**2+(b/m.r)**2;if(q<1)s=Math.max(s,m.h*(1-q)**1.6)+Math.min(s,m.h*(1-q)**1.6)*.35;}
  return s;
}
const terrace=(x,z)=>smooth(12.35,12.75,x)*smooth(14.2,13.6,z)*smooth(-34.4,-33.6,z);
const rise=(x,z)=>{const u=x*.92-z*.39,v=x*.39+z*.92;return .5+.5*Math.sin(u*.105+2.1*Math.sin(v*.041)+.9*Math.sin(u*.031+1.3));};
/** Sand over the road slabs, metres. Negative: bare stone. */
function overRoad(x,z){
  const a=Math.abs(x),n=fbm(x*.34+3,z*.17+9)-.5,m=noise(x*1.3,z*.62+4)-.5;
  let t=-.045+n*.36+m*.045+.13*smooth(1.7,4.0,a);
  t+=.05*smooth(-24,-60,z)*smooth(.8,3,a);
  if(a<2.4)t=Math.min(t,.028);
  return t;
}
/** Height of sand and the bare road under it. `cover` is what the shader paints as sand. */
export function ground(x,z){
  const a=Math.abs(x),road=1-smooth(ROAD-.35,ROAD+.65+.4*Math.max(0,z-17),a);
  const w=smooth(16,44,a)*.8+smooth(20,48,z)+smooth(30,70,a)*smooth(-30,-80,z);
  const swell=.34*(fbm(x*.11+7,z*.09+2)-.42)*smooth(ROAD,ROAD+3,a);
  const crest=rise(x,z),far=clamp(w)*(.35+4.1*crest**2.2)*(1-.72*smooth(70,115,-z)*smooth(60,20,a));
  // The bearing of the sunset stays low, and so does the dune country's rim.
  const low=1-.75*smooth(22,60,-x)*smooth(-8,-30,z)*smooth(-95,-60,z);
  const pilehere=drifted(x,z)*lerp(1,.42,road)*(a<2.6?.0:smooth(2.6,3.6,a));
  const over=overRoad(x,z),sand=pilehere+(1-road)*(.05+.10*smooth(ROAD,ROAD+2.4,a)+swell+far*low)+Math.max(0,over)*road;
  const t=terrace(x,z),deck=STAGE+.10*(fbm(x*.4,z*.4)-.45)+pilehere*.8;
  const y=lerp(BASE+sand,BASE+deck,t);
  const cover=lerp(Math.max(over*road+pilehere,(1-road)*.30-.12*road),lerp(-.07,.10,smooth(.40,.62,fbm(x*.33+11,z*.33)))+pilehere,t);
  return {y,cover:clamp(.5+cover*3.2)};
}

// ---- Set -----------------------------------------------------------------------------
export function build(){
  const k=new Soup(),random=rng(2024),B=BASE;
  const put=(x,z,yaw,make,{y=B,pitch=0,roll=0,scale=1}={})=>k.at(pose([x,y,z],yaw,pitch,roll,scale),make);
  const col=(x,z,o)=>{put(x,z,o.yaw??0,b=>P.column(b,o));pile(x-.5,z+.2,(o.r??1.05)*2.5,Math.abs(z)<8?.20:.42+(o.seed%3)*.10);};

  // Colonnade along the road.
  col(-6.95,-5.1,{state:'stump',h:2.9,seed:3,sides:34});
  col(6.95,-5.1,{state:'eaten',h:9.6,seed:12,sides:34});
  col(-6.95,4.6,{state:'whole',h:9.4,seed:5,sides:30});
  col(6.95,4.6,{state:'snapped',h:5.6,seed:8,sides:30});
  col(-6.95,14.2,{state:'snapped',h:6.9,seed:17,sides:24});
  col(6.95,14.2,{state:'whole',h:9.4,seed:14,sides:24});
  const line=[[-26.6,'eaten',9.4,'snapped',7.2],[-44.6,'snapped',5.4,'whole',9.4],[-62.4,'whole',9.4,'eaten',9.4],[-71.2,'stump',2.6,'snapped',6.4]];
  line.forEach(([z,a,h,b,g],i)=>{
    col(-6.95,z,{state:a,h,seed:21+i,sides:i?14:20,lite:i>0});col(6.95,z,{state:b,h:g,seed:31+i,sides:i?14:20,lite:i>0});});

  // Guardians face the road and the people who walk it.
  put(-7.75,-12.6,22,b=>P.guardian(b,{seed:4,tail:1}));
  put(7.75,-12.6,-24,b=>P.guardian(b,{seed:11,tail:-1,ears:[0,1],
    wounds:[[[-.74,4.78,.3],[-1,.75,.12]],[[.34,3.74,1.36],.30],[[1.05,1.9,-1.3],[.8,.25,-.7]]],amount:1.35}));
  [[-35.6,1,[0,1]],[-53.6,2,[1,1]]].forEach(([z,s,ears],i)=>{
    put(-7.6,z,14,b=>P.guardian(b,{seed:41+s,target:1250,cell:.08,fine:false,ears}));
    put(7.6,z,-14,b=>P.guardian(b,{seed:51+s,target:1250,cell:.08,fine:false,tail:-1,ears:[ears[1],ears[0]],wounds:i?[[[0,3.3,.4],[.25,1,.35]]]:[],amount:1.3}));});
  for(const [x,z] of [[-7.75,-12.6],[7.75,-12.6],[-7.6,-35.6],[7.6,-35.6],[-7.6,-53.6],[7.6,-53.6]]){pile(x-.6,z+.6,3.4,.50);pile(x+.4,z-1.6,3.0,.62);}

  put(0,-20.4,0,b=>P.greatArch(b));pile(-6.3,-20,3.0,.75);pile(6.1,-19.6,2.8,.55);
  put(0,-94,0,b=>P.gatehouse(b),{y:B});pile(-15,-92,8,1.2);pile(14,-91.5,8,1.5);pile(-28,-93,9,2.2);pile(27,-93,10,2.4);
  for(const s of [-1,1])put(s*11.4,-86.6,-s*6,b=>P.guardian(b,{seed:60+s,target:1100,cell:.08,fine:false,tail:-s}),{scale:1.45});

  // Left: the fallen hall. Its back wall still carries the frieze.
  const wallTop=u=>[7.4,7.6,6.2,3.4,2.2,5.2,7.6,8.6,8.4,7.2,6.0,5.2,2.4,3.0,4.8,3.6,1.6][clamp(Math.floor(u/2.5),0,16)|0]+.4*noise(u*1.1,3);
  const A=[-22.6,13.5],Z=[-20.2,-27];
  k.masonry(Z,A,1.15,u=>wallTop(41-u),{y0:-1,block:[1.75,.74],seed:4,wear:.055,gap:(u,y)=>Math.abs(u-20.2)<1.5&&y<3.2});
  const L=Math.hypot(A[0]-Z[0],A[1]-Z[1]),ux=(A[0]-Z[0])/L,uz=(A[1]-Z[1])/L;
  for(let i=0;i<20;i++){ // Carved course, one slab at a time.
    const u=1.0+i*2.05,m=u+1;if(m>L||wallTop(41-u)<4.5||wallTop(41-u-2)<4.5)continue;
    k.at(pose([Z[0]+ux*m+.62,B+3.35,Z[1]+uz*m],90-Math.atan2(ux,uz)*0-3.4,0,0),b=>{
      b.block(2.0,1.30,.16,[0,0,0],P.stone(random,.1),{wear:.03,seed:i,bottom:true,hide:'z+'});
      for(let j=0;j<2;j++)for(let v=0;v<2;v++)b.quad([-.98+j*.98,-.63+v*.63,.082],[j*.98,-.63+v*.63,.082],[j*.98,v*.63,.082],[-.98+j*.98,v*.63,.082],{col:pigment(random,.1),kind:KIND.relief},[[i*1.55+j*.77,v*.5],[i*1.55+j*.77+.77,v*.5],[i*1.55+j*.77+.77,v*.5+.5],[i*1.55+j*.77,v*.5+.5]]);
    });
  }
  // A second, nearer wall stub returns towards the road.
  k.masonry([-20.6,-26.6],[-10.6,-28.2],1.1,u=>[5.8,4.6,3.2,1.9,1.0][clamp(Math.floor(u/2),0,4)|0],{y0:-1,block:[1.6,.70],seed:6,wear:.06});
  // Hall floor: a low platform whose steps run out into the sand.
  for(let i=0;i<5;i++)for(let j=0;j<4;j++){const x=-11.3-i*.46+.03*random(),z=2.6+j*1.56;k.at(pose([x-.25,B-.10+.185*i,z+(random()-.5)*.04],(random()-.5)*1.5),b=>b.block(.62,.22,1.52,[0,0,0],P.stone(random),{wear:.055,seed:i*4+j,cells:[1,1,2]}));}
  for(let i=0;i<4;i++)for(let j=0;j<5;j++)if(random()>.10)k.at(pose([-14.4-i*1.72,B+.70,1.6+j*1.72],(random()-.5)*2),b=>b.block(1.69,.34,1.69,[0,0,0],P.stone(random),{wear:.05,seed:i*5+j+30}));
  pile(-11.0,1.5,2.4,.42);pile(-13.4,-1.6,3.4,.8);pile(-14,9.8,4,.95);
  const hall=[[-14.6,8.2,'snapped',4.4],[-15.0,-.9,'stump',1.7],[-14.2,-8.6,'whole',6.3],[-14.0,-14.4,'whole',6.3],[-13.6,-20.4,'snapped',3.6],[-18.6,-18.8,'whole',6.3],[-18.9,-10.2,'snapped',2.4]];
  hall.forEach(([x,z,state,h],i)=>{put(x,z,0,b=>P.column(b,{state,h,r:.74,seed:61+i,sides:22,lite:false}));pile(x-.3,z,2.1,.5);});
  const beam=(from,to,seed,s=.86)=>{const d=[to[0]-from[0],to[1]-from[1],to[2]-from[2]],l=Math.hypot(...d);
    k.at(pose(mul(add(from,to),.5),Math.atan2(-d[2],d[0])*180/Math.PI,0,Math.asin(d[1]/l)*180/Math.PI),b=>b.block(l,s,s*1.05,[0,0,0],P.stone(random,.15),{wear:.075,seed,bottom:true,cells:[4,1,1]}));};
  beam([-14.35,B+6.72,-7.6],[-13.9,B+6.72,-15.4],5);
  beam([-13.9,B+6.60,-14.6],[-12.1,B+.35,-19.6],7);       // One end still leans on its capital.
  beam([-18.6,B+6.70,-18.0],[-14.4,B+6.70,-14.4],9,.80);
  // Drums in the order they fell.
  for(let i=0;i<7;i++){const near=i<4,x=(near?-9.2-i*.95:-6-i*1.15)+(random()-.5)*.3,z=(near?-.5+i*.95:-5.9-i*.42)+(random()-.5)*.4,r=.76-.02*i;
    k.at(pose([x,B+r*.52+(i%3)*.04,z],70+random()*22,88+random()*8,random()*360),b=>{
      const m=P.stone(random),n=20;b.turned([[-.56,.86],[-.52,.97],[0,1],[.52,.97],[.56,.86]],n,m,{base:true,shape:(t,y,q)=>{const e=.13*Math.max(0,noise(Math.sin(t)*2+i*5,y*3,Math.cos(t)*2)-.5);return [r*(q-e-(Math.round(t/6.2832*n)%2)*.05)*Math.sin(t),y,r*(q-e-(Math.round(t/6.2832*n)%2)*.05)*Math.cos(t)];}});});
    pile(x-.2,z,1.5,.34);}
  // The colossal head.
  k.at(pose([-10.9,B+1.85,-3.3],68,-10,17,1.95),b=>b.at(([x,y,z])=>[x,y-4.1,z-.3],c=>P.head(c)));pile(-12.4,-3.4,4.2,.85);pile(-10.4,-1.7,2.2,.50);

  // Right: retaining wall, stair, obelisks and the hall that still stands.
  k.masonry([12.55,-33.6],[12.55,-5.2],.9,()=>1.42,{y0:-.7,block:[1.65,.60],seed:9,wear:.05});
  k.masonry([12.55,-.6],[12.55,13.4],.9,()=>1.42,{y0:-.7,block:[1.65,.60],seed:10,wear:.05});
  for(let z=-33;z<13;z+=1.9)if((z<-5.9||z>-.2)&&random()>.12)k.at(pose([12.45+(random()-.5)*.06,B+1.56,z],(random()-.5)*2.5),b=>b.block(1.26,.26,1.86,[0,0,0],P.stone(random,.1),{wear:.055,seed:z*3|0,bottom:true}));
  for(let i=0;i<7;i++)for(let j=0;j<3;j++)k.at(pose([10.55+i*.40,B+.12+.215*i,-4.4+j*1.52],(random()-.5)*1.2),b=>b.block(.52,.24,1.50,[0,0,0],P.stone(random),{wear:.05,seed:i*3+j,cells:[1,1,2]}));
  for(const z of [-5.55,-.25])k.at(pose([11.4,B+.55,z]),b=>b.block(2.7,1.75,.66,[0,0,0],P.stone(random),{wear:.09,seed:z*7|0,cells:[3,2,1]}));
  put(16.2,-10.6,0,b=>P.obelisk(b,{h:10.2,w:1.55,seed:5}),{y:B+STAGE});
  put(16.4,5.4,0,b=>P.obelisk(b,{h:9.4,w:1.5,seed:7,broken:true}),{y:B+STAGE});
  put(17.6,-21.6,0,b=>P.obelisk(b,{h:9.8,w:1.5,seed:8}),{y:B+STAGE});
  k.at(pose([18.4,B+STAGE+.42,8.6],38,0,90),b=>P.obelisk(b,{h:4.6,w:1.05,seed:19}));
  const row=[-30,-24.2,-18.4,-12.6,-6.8,-1.0,4.8];
  row.forEach((z,i)=>{
    const cut=i===5?3.4:i===6?1.8:0;
    put(22.2,z,0,b=>P.column(b,{h:cut||6.5,state:cut?'snapped':i%3===1?'eaten':'whole',r:.78,seed:81+i,sides:18,lite:i<2}),{y:B+STAGE});
    if(i<6&&i!==3)put(28.2,z,0,b=>P.column(b,{h:6.5,state:'whole',r:.78,seed:91+i,sides:12,lite:true}),{y:B+STAGE});
    pile(21.8,z,2,.4);
  });
  for(let i=0;i<4;i++){beam([22.2,B+STAGE+6.92,row[i]+.05],[22.2,B+STAGE+6.92,row[i+1]-.05],20+i);if(i!==2&&i!==3)beam([28.2,B+STAGE+6.92,row[i]],[28.2,B+STAGE+6.92,row[i+1]],30+i);}
  for(let i=0;i<9;i++){const z=-29.6+i*2.05;if(i===5)continue;k.at(pose([25.2,B+STAGE+7.62,z],(random()-.5)*2),b=>b.block(7.6,.52,.78,[0,0,0],P.stone(random,.15),{wear:.07,seed:i+50,bottom:true,cells:[4,1,1]}));} // Roof beams.
  // Camp.
  k.at(pose([16.2,B+STAGE,-10.0],-4),b=>P.scaffold(b,{w:3.1,d:3.5,h:6.6}));
  put(10.9,3.4,-64,b=>P.tent(b,{seed:3}),{y:B+.14});put(18.0,-1.6,-78,b=>P.tent(b,{w:2.9,l:3.6,h:2.2,seed:5,col:[.50,.43,.33]}),{y:B+STAGE});
  put(LANTERNS[0][0]-.40,LANTERNS[0][2],0,b=>P.lantern(b,{h:1.95}),{y:B+.08});put(LANTERNS[1][0]-.4,LANTERNS[1][2],0,b=>P.lantern(b,{h:1.85}),{y:B+STAGE});
  put(LANTERNS[2][0]-.4,LANTERNS[2][2],0,b=>P.lantern(b,{h:1.8}),{y:B+STAGE});
  put(8.9,.75,24,b=>P.crate(b,{seed:3}),{y:B+.08});put(9.0,.72,40,b=>P.crate(b,{w:.7,h:.42,d:.5,seed:5}),{y:B+.72});put(9.75,1.3,-12,b=>P.crate(b,{w:.8,h:.56,seed:8}),{y:B+.08});
  [[9.0,-2.9,1.0,0],[9.95,-2.2,.80,0],[9.85,-3.45,.66,0],[8.15,-4.0,.62,1],[8.7,-1.75,.58,0]].forEach(([x,z,h,broken],i)=>put(x,z,i*70,b=>P.jar(b,{h,seed:i+2,broken}),{y:B-.02,roll:i===2?74:0}));
  put(7.75,-2.75,30,b=>P.jar(b,{h:.8,seed:9}),{y:B+.22,pitch:82});
  for(let i=0;i<5;i++)k.turned([[0,.92],[.05,1],[.09,.92]].map(([y,r])=>[B+STAGE+.02+i*.07+y,r*(.36-.012*i)]),14,{col:[.34,.25,.14],kind:KIND.wood},{shape:(t,y,r)=>[14.0+r*Math.sin(t),y,-8.4+r*Math.cos(t)]});
  pile(10.6,-7.2,3.0,.55);pile(11.7,7.6,2.6,.95);pile(11.9,-14,3.2,1.1);pile(11.8,-24,4,1.0);pile(9,-2.6,1.6,.16,1.2);

  // Behind: the broken outer gate.
  for(const s of [-1,1]){
    const h=s<0?8.2:6.4;
    k.masonry(s<0?[-10.4,23.4]:[4.5,23.4],s<0?[-4.5,23.4]:[11.6,23.4],2.6,u=>s<0?h-(u<1.6?2.2:0)-(u>4.6?.6:0):h-u*.62,{y0:-.6,block:[1.7,.78],seed:12+s,wear:.07});
    pile(s*8.4,21.4,3.6,.9);pile(s*6.2,26.2,2.6,.45);
  }
  for(let i=0;i<4;i++)k.at(pose([-7.45+(i-1.5)*1.46+.1,B+8.25+(i===0?-2.2:0),23.4],(random()-.5)*4),b=>b.block(1.44,.6,3.1,[0,0,0],P.stone(random,.1),{wear:.12,seed:i+63,bottom:true}));
  beam([3.7,B+.30,20.4],[8.4,B+1.7,17.2],41,1.0);
  k.masonry([-26,24.4],[-10.4,23.8],1.3,u=>[.9,1.7,2.8,2.2,3.4,4.6,4.0][clamp(Math.floor(u/2.3),0,6)|0],{y0:-1,block:[1.8,.78],seed:18,wear:.07});
  k.masonry([11.6,23.8],[25,25.4],1.3,u=>[2.6,3.3,1.5,.8,1.9,1.1][clamp(Math.floor(u/2.3),0,5)|0],{y0:-1,block:[1.8,.78],seed:19,wear:.07});

  // Rubble gathers under what broke. Nothing lies on the road.
  const heaps=[[-9.2,-6.4,1.6,7,.34],[-9.9,-17.6,2.2,8,.42],[9.6,-7.6,1.3,5,.28],[9.4,-17.4,2.0,8,.40],[-19.4,-4,3.4,12,.58],[-19,6.6,2.8,8,.50],[-12.2,-24.5,3.0,10,.50],[-17.8,12.4,3,7,.55],[8.4,18.8,2.2,9,.50],[-8.9,18.6,1.8,6,.42],
    [9.3,8.9,1.6,6,.34],[-9.4,8.4,1.6,6,.32],[20.5,8,2.4,6,.45],[-9.4,-31,2.4,6,.5],[9.6,-31,2.4,6,.5],[-10,-48,3,6,.7],[10,-46,3,6,.7],[14,-79,5,9,1.2],[-15,-80,5,8,1.0],[22,-84,5,7,1.5],[-24,-84,5,7,1.4]];
  heaps.forEach(([x,z,r,n,s],h)=>{pile(x-.2,z,r*1.1,s*.55,1.3);for(let i=0;i<n;i++){const a=i*2.4+h,d=r*Math.sqrt((i+.4)/n),q=s*(i<2?1.5:.55+random()*.7),X=x+d*Math.sin(a),Z0=z+d*Math.cos(a);
    if(Math.abs(X)<4.7)continue;put(X,Z0,0,b=>P.rubble(b,{s:q,seed:h*20+i}),{y:ground(X,Z0).y+q*.12});}});
  for(let i=0;i<44;i++){const s=i%2?1:-1,z=-3.4-i*.62-random(),x=s*(4.75+random()*1.9);put(x,z,0,b=>P.rubble(b,{s:.07+.17*random()**2,seed:900+i}),{y:ground(x,z).y+.01});}
  // Thorn bushes.
  [[8.15,-6.7,.75],[9.9,-9.4,.95],[-8.9,-2.3,.60],[-9.7,1.2,.85],[-12.9,-10.9,.8],[11.5,-8.2,1.0],[15.0,2.1,.8],[9.7,6.1,.7],[-9.5,11.4,1.0],[-17.2,3.8,.9],[13.7,-15.8,.95],[9.1,11.8,.9],[-8.6,-25.2,1.0],[-24.5,-8,1.2],[19.6,-7.4,.9],[8.6,-24,1.0],[-13,19,1.2]].forEach(([x,z,h],i)=>
    put(x,z,i*50,b=>P.shrub(b,{h,seed:i,n:Math.hypot(x,z)<14?24:14}),{y:ground(x,z).y-.04}));
  FIRES.forEach(([x,z,s],i)=>put(x,z,i*40,b=>P.brazier(b,{s,lite:Math.hypot(x,z)>20}),{y:B-.02}));
  for(const [x,z] of FIRES)if(Math.abs(z)<60)pile(x,z,.95,.10,1.2);
  return k;
}
