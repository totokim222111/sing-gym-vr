// Where everything on the salt lake stands. +X right, -Z ahead, still water at y = WATER.
import {KIND,Soup,fbm,lerp,mul,noise,pose,rng,smooth} from './kit.mjs';
import * as P from './pieces.mjs';

export const WATER=-.30;
const arc=(azimuth,elevation)=>{const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];};
/** Shaping light of both moods. Keep in step with src/environments/mirror/light.ts. */
export const SUN=arc(-70,12),MOON=arc(-38,48);

/** Lamps along the lane and at the landing: x, y, z, power, reach. */
export const LAMPS=[];
const PAIRS=[-7.5,-14,-20.5,-27,-34,-41,-49,-57,-66,-76];
for(const [i,z] of PAIRS.entries())if(i%2===0)for(const s of [-1,1])LAMPS.push([s*3.55,WATER+1.13,z,1.2,6]);
const SHORE_LAMPS=[[-2.9,13.1],[2.9,13.1],[-3.4,24],[3.0,30],[-3.2,37],[2.6,46],[-2.4,57]];
for(const [x,z] of SHORE_LAMPS)LAMPS.push([x,shore(x,z)+1.5,z,1.6,7]);
LAMPS.push([-6.6,1.75,17.4,3,8]);

/** Height of the low bank behind the landing; below the water elsewhere. */
export function shore(x,z){
  const edge=17+.0042*x*x+3.2*(noise(x*.09+4,1)-.5)+1.2*(noise(x*.31,7)-.5),t=z-edge;
  return WATER-.5+.62*smooth(-3.5,1.2,t)+.75*smooth(0,16,t)+1.5*smooth(14,75,t)*(.35+1.1*noise(x*.022+3,z*.022))+.16*(fbm(x*.35,z*.35)-.45)*smooth(0,3,t);
}

/** The road into the clouds. G is one gate: place, scale of the opening, height above the stair. */
const ROAD=[[0,-.1,-93],[2.2,1.8,-98],[9,6,-106],[25,11.5,-113],[44,25,-129],[54,46,-151],[50,66,-172],[38,82,-189]];

const CRUMBLE=(from,to)=>(i,n)=>i/n<from||i/n>to;
export function build(mirrored=false){
  const k=new Soup(),random=rng(2024),W=WATER,near=mirrored?2:0,mid=mirrored?2:1;
  const put=(x,z,yaw,make,{y=W,pitch=0,roll=0,scale=1}={})=>{
    k.wear=Math.hypot(x,z)>62?0:1; // Farther off a worn edge is thinner than a pixel.
    k.at(pose([x,y,z],yaw,pitch,roll,scale),make);k.wear=1;};

  // ---- The first gate, and the road that climbs behind it ----------------------------
  put(0,-90,0,b=>P.gate(b,{style:'round',w:6.5,h:11.2,ringDepth:2.3,thick:4.6,pier:4.3,wall:3.2,seed:3,lod:mirrored?2:1,torn:.30,course:.72}));
  // Its wings: a triumphal front, one side fallen to the springing.
  put(-16.1,-89.4,0,b=>P.gate(b,{style:'round',w:2.7,h:6.6,ringDepth:1.15,thick:3.2,pier:2.2,wall:1.1,seed:51,lod:mirrored?2:1,torn:.22}));
  put(16.3,-89.4,0,b=>P.gate(b,{style:'round',w:2.7,h:6.6,ringDepth:1.15,thick:3.2,pier:2.2,seed:53,lod:mirrored?2:1,stump:3.2,keep:CRUMBLE(.40,2)}));
  if(!mirrored)for(let i=0;i<9;i++)put(9.4+random()*5.5,-90+(random()-.5)*4,random()*360,b=>P.rubble(b,{s:.5+.9*random(),seed:80+i,fresh:i%3>0}),{y:24+random()*5.5});
  const gap=t=>(t>.075&&t<.115)||(t>.335&&t<.375)||(t>.52&&t<.575)||(t>.71&&t<.76)||(t>.90&&t<.93);
  P.stair(k,ROAD,{wide:7.4,rise:.56,seed:4,lod:mirrored?1:0,gap});
  put(25,-113,-31,b=>P.gate(b,{style:'trefoil',w:4.3,h:6.0,ringDepth:1.25,thick:2.6,pier:2.0,seed:12,lod:mirrored?2:1,lift:true,wall:0}),{y:11.7});
  put(44,-129,-24,b=>P.gate(b,{style:'horseshoe',w:4.4,h:7.0,ringDepth:1.35,thick:2.7,pier:2.1,seed:21,lod:mid,lift:true}),{y:25.4});
  put(54,-151,-6,b=>P.gate(b,{style:'round',w:4.8,h:8.0,ringDepth:1.5,thick:2.8,pier:2.3,wall:1.3,torn:.25,seed:31,lod:mid,lift:true}),{y:46.5});
  put(38,-189,14,b=>P.gate(b,{style:'pointed',w:5.4,h:9.5,ringDepth:1.8,thick:3.2,pier:2.6,wall:1.2,seed:41,lod:mid,lift:true}),{y:82.5});

  // ---- Lane --------------------------------------------------------------------------
  PAIRS.forEach((z,i)=>{for(const s of [-1,1])put(s*3.55,z,random()*8-4,b=>P.post(b,{seed:i*2+s+3,lod:mirrored?2:i<3?0:1,lamp:i%2===0,broken:i%2&&(i*3+s)%5===0?.55:0}),{roll:i%2?(random()-.5)*7:0,pitch:i%2?(random()-.5)*7:0});});

  // ---- Gates to look at, both sides --------------------------------------------------
  put(-9.8,-9.6,42,b=>P.gate(b,{style:'horseshoe',w:1.55,h:2.75,ringDepth:.70,thick:1.35,pier:1.15,seed:5,lod:near}));
  put(10.6,-8.0,-50,b=>P.gate(b,{style:'round',w:1.75,h:3.25,ringDepth:.74,thick:1.45,pier:1.25,seed:8,lod:near,stump:1.75,keep:CRUMBLE(.47,2)}));
  if(!mirrored){ // What fell from it lies in the salt.
    for(const [x,z,y,yaw,p,r,a,b,c,s] of [[8.0,-6.3,-.06,30,8,14,.72,.62,1.40,1],[9.2,-4.4,-.12,-20,-10,-24,.70,.62,1.35,2],[7.35,-3.2,-.17,70,4,9,.62,.55,.95,3],[12.6,-4.6,-.05,110,14,-6,.72,.60,1.42,4]])
      k.at(pose([x,y,z],yaw,p,r),q=>q.block(a,b,c,[0,0,0],P.stone(random,.35),{wear:.07,seed:s,bottom:true,chip:12}));
    for(let i=0;i<12;i++)put(7.0+random()*6.5,-6.8+random()*4.2,random()*360,b=>P.rubble(b,{s:.10+.20*random()**2,seed:140+i}),{y:W+.05});
    // A capital sunk to its shoulders, close enough to study.
    put(7.6,2.6,24,b=>{b.turned([[-.5,.40],[.10,.40],[.14,.47],[.20,.47],[.24,.41],[.62,.66],[.66,.68]],18,{...P.stone(random,.1,1.02),crease:.7},{cap:false});b.block(1.42,.24,1.42,[0,.78,0],P.stone(random,.1),{wear:.05,seed:4,bottom:true,cells:[3,1,3]});},{roll:-13,pitch:7});
    put(9.6,4.6,-32,b=>b.turned([[-.55,.50],[.55,.50],[.62,.45]],18,{...P.stone(random,.4),crease:.7},{base:true}),{y:W+.36,roll:88,pitch:0});
  }
  put(-11.6,-24,30,b=>P.gate(b,{style:'trefoil',w:1.95,h:3.7,ringDepth:.62,thick:1.5,pier:1.35,wall:.55,seed:14,lod:near,torn:.18}));
  put(16.5,-30.5,-24,b=>P.gate(b,{style:'lintel',w:1.8,h:4.7,ringDepth:.95,thick:1.6,pier:1.35,seed:17,lod:mid}));
  put(-19,-45,25,b=>P.arcade(b,{w:1.9,h:4.1,thick:1.5,pier:1.4,seed:19,lod:mid,keep:CRUMBLE(.42,2)}));
  put(27,-55,-25,b=>P.gate(b,{style:'pointed',w:2.7,h:5.6,ringDepth:1.0,thick:2.0,pier:1.8,wall:.5,seed:23,lod:mirrored?2:1,torn:.35}));
  put(-33,-74,22,b=>P.gate(b,{style:'round',w:3.0,h:5.2,ringDepth:1.1,thick:2.1,pier:1.8,seed:27,lod:mirrored?2:1,lift:true}),{y:4.6,roll:4});
  put(-52,-28,62,b=>P.gate(b,{style:'round',w:3.2,h:6.4,ringDepth:1.2,thick:2.3,pier:2.0,wall:.8,seed:33,lod:mid,torn:.3}));
  put(58,-14,-76,b=>P.gate(b,{style:'horseshoe',w:3.0,h:6.4,ringDepth:1.1,thick:2.2,pier:2.0,seed:35,lod:mid}));
  put(66,-30,-62,b=>P.gate(b,{style:'round',w:2.6,h:4.2,ringDepth:1.0,thick:2.0,pier:1.7,seed:37,lod:mid,lift:true}),{y:12,roll:-7});

  // ---- Left: harvest -----------------------------------------------------------------
  const cone=(x,z,r,h,seed,o={})=>put(x,z,seed*47,b=>P.saltCone(b,{r,h,seed,...o}));
  cone(-7.7,-1.9,.98,1.06,1,{cut:true});cone(-10.4,-3.7,1.12,1.18,2);cone(-13.6,-2.6,1.05,1.12,3);cone(-12.4,.5,1.0,1.05,4);
  const rows=mirrored?[[-19,-7],[-22,-3.5],[-18.6,1.5],[-24,2.6]]:[];
  if(!mirrored)for(let i=0;i<30;i++){const a=i%6,b=i/6|0;rows.push([-17-b*5.2-a*.9+random()*.7,-9+a*4.4+b*1.3+random()*.8]);}
  rows.forEach(([x,z],i)=>{if(Math.hypot(x+15.4,z-5.6)>3.4)cone(x,z,.95+.2*random(),1.0+.2*random(),i+6,{sides:Math.hypot(x,z)<26?14:9});});
  if(!mirrored){
    put(-7.15,-2.75,20,b=>b.at(pose([0,.08,0],0,-24,6),q=>P.rake(q,{seed:3})));
    put(-8.35,-1.1,205,b=>b.at(pose([0,.10,0],0,-20,-5),q=>P.rake(q,{seed:4,l:1.9})));
    put(-7.9,2.4,118,b=>P.cart(b,{seed:2}),{y:W+.02});
    put(-15.4,5.6,64,b=>P.punt(b,{seed:3}),{y:W-.03,roll:5});
    const S=[[-10.6,5.0,1.25,4],[-12.9,8.3,1.35,-5],[-17.8,8.9,1.2,3],[-20.4,5.2,1.3,-6],[-21.4,.2,1.25,5]];
    S.forEach(([x,z,h,t],i)=>put(x,z,0,b=>P.stake(b,{h,seed:i+2,tilt:t})));
    for(let i=0;i+1<S.length;i++)P.line(k,[S[i][0],W+S[i][2]*.74,S[i][1]],[S[i+1][0],W+S[i+1][2]*.74,S[i+1][1]],.34+.1*i,.014);
    P.line(k,[-13.6,W+.40,6.9],[-12.9,W+.95,8.3],.22,.014);
  }

  // ---- Behind: the landing -----------------------------------------------------------
  const top=.36; // Quay
  if(!mirrored){
    // Causeway from the platform, then three steps up.
    for(let i=0;i<5;i++)for(const s of [-1,1])k.at(pose([s*(.86+random()*.03),W+.02+random()*.03,7.05+i*1.12],random()*3-1.5,random()*2-1,random()*2-1),b=>b.block(1.62,.34,1.04,[0,0,0],P.stone(random,.4),{wear:.05,seed:i*2+s,chip:10}));
    for(let j=0;j<3;j++)for(let i=0;i<6;i++)k.block(1.13,.24,.46,[-2.9+i*1.16,W+.13+j*.205,12.55+j*.40],P.stone(random,.3),{wear:.045,seed:i+j*9,chip:10});
    for(let i=0;i<10;i++){const x=-8.6+i*1.9;if(Math.abs(x)<3.2)continue;for(let j=0;j<2;j++)k.block(1.88,.36,.8,[x+(j?.4:0),W+.02+j*.36-.02,13.0+(random()-.5)*.05],P.stone(random,.4),{wear:.06,seed:i*3+j,chip:10});}
    for(let j=0;j<5;j++)for(let i=0;i<9;i++){const w=2.1,x=-8.4+i*2.1+(j%2?.9:0);k.block(w-.02,.30,1.33,[x,top-.15+(random()-.5)*.025,14.35+j*1.35],P.stone(random,.35),{wear:.04,seed:i+j*11,chip:8});}
  }
  put(4.9,15.6,180+16,b=>P.bellFrame(b,{seed:2,lod:near}),{y:mirrored?top:top});
  if(!mirrored)put(-6.4,17.4,180-20,b=>P.lampHouse(b,{seed:3}),{y:top-.05});
  SHORE_LAMPS.forEach(([x,z],i)=>{if(mirrored&&i>1)return;const y=i<2?top:shore(x,z);
    put(x,z,random()*20,b=>P.post(b,{h:1.28,seed:50+i,lod:mirrored?2:i<4?0:1,lamp:true}),{y:y});});
  if(!mirrored)put(-.4,39,180,b=>P.gate(b,{style:'lintel',w:2.5,h:4.3,ringDepth:.85,thick:1.3,pier:1.1,seed:44,lod:1}),{y:shore(0,39)-.1});
  if(!mirrored){
    put(12.6,12.6,-104,b=>P.punt(b,{seed:8}),{y:W-.04,roll:-7});put(-14.5,15.5,-70,b=>P.punt(b,{seed:9,l:4.2}),{y:W-.02,roll:4});
    for(const [x,z,i] of [[15.5,17.5,61],[17.6,18.6,62],[16.4,20.2,63],[19.6,20.4,64]])cone(x,z,1,1.05,i,{sides:14});
  }
  if(!mirrored){ // Reeds along the water's edge.
    const g=rng(77);for(let i=0;i<300;i++){const x=(g()-.5)*84,z=17+.0042*x*x+(g()-.5)*7+2;if(Math.abs(x)<10&&z<24)continue;const y=shore(x,z);if(y<W-.12)continue;
      const h=.5+.75*g(),a=g()*6.28,c=mul([.36,.30,.19],.7+.6*g());
      for(let j=0;j<3;j++){const b=a+j*2.1,w=.05+.03*g(),lean=.25*h,p=[x+.1*Math.cos(b),y-.03,z+.1*Math.sin(b)],d=[Math.cos(b+1.57)*w,0,Math.sin(b+1.57)*w];
        k.tri([p[0]-d[0],p[1],p[2]-d[2]],[p[0]+d[0],p[1],p[2]+d[2]],[p[0]+Math.cos(b)*lean,y+h,p[2]+Math.sin(b)*lean],{col:c,kind:KIND.grass},[[0,0],[0,0],[1,0]]);}}
  }

  // ---- Right: the birds --------------------------------------------------------------
  put(25.5,-3.5,-62,b=>P.wader(b,{id:1,feed:false}),{scale:1.15});
  put(28.5,.8,-140,b=>P.wader(b,{id:2,feed:true}),{scale:1.1});
  put(23.6,3.6,20,b=>P.wader(b,{id:3,feed:false}),{scale:1.05});
  return k;
}
