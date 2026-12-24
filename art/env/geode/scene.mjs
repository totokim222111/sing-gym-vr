// The hall itself: causeway, island and heart, dark shore on the left, bright shore on the right, the way in behind.
import {Soup,Crystals,add,boulder,cavities,cells,clamp,cluster,crystal,flag,grow,hash,lerp,linear,mix,noise,scallops,sheet,smooth,stone,unit} from './mineral.mjs';
import * as G from './gear.mjs';

// ---- Pigments -----------------------------------------------------------------------
const AMETHYST=['#57347a','#674584','#432868','#7b5a96','#50386f'].map(linear),SMOKE=['#5d5350','#6d625c','#4a4346','#776a5f'].map(linear);
const HONEY=['#c08a3e','#d29c4b','#b07632','#d8ab66'].map(linear),CLEAR=['#b6b0b4','#c6bfbb','#a59fa8','#d0c9c2'].map(linear),NIGHTV=['#352a40','#3d3246','#2e2537'].map(linear);
const pickOf=(list,r)=>list[Math.floor(clamp(r,0,.999)*list.length)];
export const amethyst=(i,r)=>pickOf(r>.86?CLEAR:AMETHYST,(r*7.3)%1),smoke=(i,r)=>pickOf(SMOKE,r),honey=(i,r)=>pickOf(r>.8?CLEAR:HONEY,(r*5.1)%1),clear=(i,r)=>pickOf(r>.55?SMOKE:CLEAR,(r*3.7)%1),shade=(i,r)=>pickOf(r>.5?NIGHTV:SMOKE,(r*3.3)%1);
/** Mineral by place: honey on the bright shore, violet in the dark, plain smoke near the lane. */
const local=(p,r)=>{const near=Math.abs(p[0])<8&&p[1]<4;return near?shade(0,r):p[0]>6&&p[2]<9?(r<.62?honey(0,r/.62):amethyst(0,(r-.62)/.38)):amethyst(0,r);};
const rockAt=p=>stone(noise(p[0]*.31+p[1]*.2,p[2]*.31,5),.55*smooth(4,24,p[0])*smooth(8,-4,p[2])+.12);

// ---- Ground -------------------------------------------------------------------------
export const deckHalf=z=>z>8?lerp(3.9,8.6,smooth(8,13.5,z)):3.45+.55*(noise(z*.23,1.5,2)-.5)+.5*(noise(z*.9,4,3)-.5)+(z<-74?1.6*smooth(-74,-80,z):0);
const leftShore=z=>-7.4-1.3*Math.sin(z*.23+.6)-1.4*(noise(z*.35,2,4)-.5)-14*smooth(-31,-42,z)-3*smooth(5,10,z),rightShore=z=>9.6+1.5*Math.sin(z*.19+1)+1.6*(noise(z*.33,7,4)-.5)+14*smooth(-37,-46,z);
// Growth layers weather into low steps.
const terrace=h=>{const s=h/.36,f=Math.floor(s);return lerp(h,(f+smooth(.52,.98,s-f))*.36,.72);};
export function terrain(plan){
  const W=plan.water,[HX,HZ]=plan.heart;
  const ground=(x,z)=>{
    const bed=W-1.0,bump=.34*(noise(x*.34,z*.34,1)-.5)+.20*(noise(x*.9,z*.9,2)-.5)+.08*(noise(x*2.3,z*2.3,3)-.5);
    let y=bed+bump;
    const l=leftShore(z)-x,r=x-rightShore(z);
    if(l>-3)y=Math.max(y,W+terrace(-.55+.34*Math.max(-2,l)*(l>0?1:.6)-.26*Math.max(0,l-2.6)+bump*(1.6+.20*Math.max(0,l))));
    if(r>-3)y=Math.max(y,W+terrace(-.55+.31*Math.max(-2,r)*(r>0?1:.6)-.20*Math.max(0,r-4)+bump*(1.6+.18*Math.max(0,r))));
    const e=Math.abs(x)-deckHalf(z);
    if(z>-79)y=Math.max(y,lerp(plan.lane-.30,bed,smooth(-.35,2.0,e+.8*(noise(x*.7,z*.7,9)-.5)))+bump*.5*smooth(-.2,.5,e));
    if(z>8)y=Math.max(y,lerp(bed,plan.lane-.26,smooth(8.2,11.5,z+.7*bump))*1);
    const q=Math.hypot((x-HX)/15,(z-HZ)/11.5);if(q<1.6)y=Math.max(y,bed+bump);
    return y;
  };
  return ground;
}

export function build(plan){
  const S=new Soup(),C=new Crystals(),W=plan.water,L=plan.lane,ground=terrain(plan),[HX,HZ]=plan.heart;
  const lift=(x,z,h=0)=>[x,ground(x,z)+h,z],put=(k,x,z,yaw=0,o={})=>S.place(k,{at:[x,(o.y??ground(x,z))+(o.lift??0),z],yaw,...o});
  const clearLane=o=>{const t=add(o.p,unit(o.dir),o.h);return Math.min(Math.abs(o.p[0]),Math.abs(t[0]))-o.r>2.75&&o.p[0]*t[0]>0;};

  // ---- Causeway: worn flags on a natural dyke ------------------------------------------
  for(const c of cells({s:1.42,jitter:.25,gap:.036,seed:17,stretch:1.12,box:[-9.5,9.5,-79,17.5],mask:(x,z)=>Math.abs(x)<deckHalf(z)-.25})){
    const out=Math.max(...c.poly.map(p=>Math.hypot(c.x+p[0],c.z+p[1]-1.5)));if(out<4.9)continue;
    const a=Math.abs(c.x),edge=smooth(2.6,3.5,a)*(c.z>9?.3:1),r=c.r(1),far=Math.hypot(c.x,c.z);
    const y=L+(c.r(2)-.5)*.020*(1-edge)-edge*(r<.3?.02:r<.72?.05+.08*c.r(3):.16+.16*c.r(3)),agate=c.r(4)<(a<1.2?.12:.26);
    const rgb=agate?mix(linear('#7d747a'),linear('#968a80'),c.r(6)):stone(c.r(6),.22*c.r(7)).map(v=>v*(1.25+.55*c.r(8)));
    flag(S,c,{y,foot:far>32?.12:.34,bevel:far>46?0:far>26?.03:.045,tilt:[(c.r(8)-.5)*lerp(.012,.10,edge),(c.r(9)-.5)*lerp(.012,.10,edge)],rgb,agate:agate?.45+.5*c.r(5):0});
  }
  // Land: dyke, shores and the landing, in rings that widen with distance.
  const pits=cavities([{c:[-12.6,-.4,-7],r:1.9},{c:[-10.4,-.5,-16.4],r:1.7,s:[1,1,1.5]},{c:[-15.5,.7,.5],r:2.2},{c:[-13.5,.2,-25],r:2.4},{c:[13.6,-.2,-6.6],r:1.6},{c:[17.5,.4,-20.5],r:2.6,s:[1,1,1.4]},{c:[14.6,0,-31],r:1.9},{c:[13,.2,3.2],r:1.7}],{warp:1.0,seed:3});
  const nr=84,na=216,R=k=>4.2*Math.pow(60/4.2,k/nr),polar=(u,v)=>{const a=u*2*Math.PI,r=R(v*nr);return [r*Math.sin(a),1.5-r*Math.cos(a)];};
  const floor=scallops({cell:3.6,seed:4,fill:.50,lip:1.1,bias:.42,flat:[1.2,2.4,1.2]});
  const land=sheet(S,{nu:na,nv:nr,base:(u,v)=>{const [x,z]=polar(u,v),e=.3,n=unit([ground(x-e,z)-ground(x+e,z),2*e,ground(x,z-e)-ground(x,z+e)]);return [[x,ground(x,z),z],n];},
    field:p=>Math.abs(p[0])<5.2||p[2]>8?2:Math.min(pits(p),floor(p)),shape:{rough:.42,deep:.35,seed:2,lip:.10,step:.05},tint:rockAt,ground:true,
    keep:t=>t.some(p=>p[1]>W-.22)&&!(t.every(p=>Math.abs(p[0])<deckHalf(p[2])-.9)&&t.every(p=>p[2]>-78&&p[2]<16))&&t.every(p=>p[2]<21.5)});
  grow(C,land,{seed:11,density:1.0,r:.10,tint:local,reach:2.4,limit:clearLane});

  // ---- The heart ------------------------------------------------------------------------
  island(S,C,plan);

  // ---- Left: the dark shore, tall columns, the wall and its side cave ----------------------
  const leftPath=[[-17,13],[-20.5,4],[-22,-5],[-23,-13],[-22,-22],[-23.5,-31],[-28,-41],[-36,-50]];
  const caves=cavities([{c:[-23,1.6,-13.6],r:3.1,s:[1.4,1,1]},{c:[-22,8.6,-2.5],r:3.0},{c:[-23,9.5,-23],r:3.4,s:[1,1,1.25]},{c:[-21,3.2,2.8],r:2.0},{c:[-24,3.4,-29],r:2.4},{c:[-17,13.5,-13],r:3.6,s:[1.2,1,1.2]},{c:[-31,6.5,-44],r:3.6},{c:[-19,6,10],r:2.6}],{warp:1.5,seed:21});
  const vein=scallops({cell:4.8,seed:21,fill:.80,lip:1.15,warp:.9}),leftField=p=>Math.min(vein(p),caves(p));
  const wallL=wall(S,{path:leftPath,high:t=>12.2+1.8*Math.sin(t*9+1)+2.2*(noise(t*13,2,6)-.5)-8.5*smooth(.52,1,t),brow:t=>4.6*smooth(.05,.25,t)*(1-smooth(.32,.62,t)),nu:112,nv:42,keep:t=>!t.some(p=>Math.hypot((p[2]-CAVE.z)/2.6,(p[1]-1.0)/3.1)<1&&p[0]<-14),field:p=>Math.max(leftField(p),(1.5-Math.hypot((p[2]-CAVE.z)/2.6,(p[1]-1.0)/3.1))*3),shape:{rough:1.5,deep:1.5,seed:5,lip:.55}});
  sideCave(S,C,ground);
  grow(C,wallL,{seed:21,density:9,r:.085,tint:amethyst0,reach:2.4});
  // Behind the cave mouth the hollow goes on; a cool gleam comes out of it.
  for(const [x,z,h,r,s] of [[-12.4,-10.8,7.6,.98,1],[-9.9,-19.6,5.2,.74,2],[-15.6,-3.2,8.6,1.18,3],[-13.6,-27.5,7.4,1.0,4],[-11.8,4.6,5.0,.74,5],[-19.3,-19.6,8.2,1.05,6]]){
    matrix(S,x,z,1.7+h*.13,s*7,rockAt);cluster(C,lift(x,z,-.2),{n:h>7?9:7,r,h,spread:r*2.1,splay:.62,seed:30+s,tint:amethyst,milk:.55,lean:[-.10,0,.04*(s-3)],chips:2});
    tuft(C,ground,x,z,2.6,16,.13,.62,40+s,amethyst,clearLane);
  }
  // ---- Right: honey terraces under the opening, the cut agate wall -------------------------
  const rightPath=[[18,14],[24,7],[27.5,-3],[28.5,-13],[27,-23],[25.5,-33],[28,-43],[36,-52]];
  const palace=cavities([{c:[28,4.6,-9],r:3.9,s:[1,.86,1.25]},{c:[27.5,3.2,-19.5],r:2.6},{c:[27.5,8.4,-24.5],r:3.6,s:[1,1,1.2]},{c:[26.5,4.0,-32.5],r:2.9},{c:[26.5,6.2,1.5],r:3.0},{c:[23.5,3.2,8],r:2.1},{c:[31,5.4,-46],r:3.4}],{warp:1.1,seed:33});
  const palaceVein=scallops({cell:5.2,seed:33,fill:.74,lip:.80,warp:.8,flat:[1.35,.86,1.35]}),rightField=p=>Math.min(palaceVein(p),palace(p));
  const wallR=wall(S,{path:rightPath,high:t=>8.6+1.5*Math.sin(t*10)+2.8*(noise(t*13,5,6)-.5)-5.2*smooth(.55,1,t),brow:()=>.9,nu:116,nv:36,field:rightField,shape:{rough:1.1,deep:1.1,seed:7,lip:.45},warm:.55});
  grow(C,wallR,{seed:41,density:8,r:.085,tint:(p,r)=>r<.5?honey(0,r*2):r<.72?clear(0,(r-.5)/.22):amethyst(0,(r-.72)/.28),reach:2.2});
  for(const [x,z,h,r,s] of [[12.4,-8.4,3.1,.60,1],[16.8,-15.2,5.4,.92,2],[20.4,-24.6,6.8,1.12,3],[13.8,-27.2,4.2,.70,4],[11.4,2.6,2.5,.50,5],[17.2,-36,4.8,.82,6],[21.6,-5.2,4.4,.78,7]]){
    matrix(S,x,z,1.3+h*.16,s*11+60,rockAt);cluster(C,lift(x,z,-.15),{n:h>4?9:7,r,h,spread:r*2.2,splay:.7,seed:60+s,tint:honey,milk:.5,lean:[.10,0,.03*(s-3)],chips:2});
    tuft(C,ground,x,z,2.4,14,.11,.5,80+s,honey,clearLane);
  }
  // Flowstone and calcite cushions where the light falls.
  for(let i=0;i<22;i++){const z=-3-36*hash(i,1,50),x=rightShore(z)+2.2+8*hash(i,2,50)**1.3,s=.3+.7*hash(i,3,50)**2;boulder(S,lift(x,z,-s*.05),s*1.1,500+i,mix(linear('#b59a78'),linear('#cdbfa8'),hash(i,4,50)),{squash:.78,cuts:16,kind:6});}

  // ---- Islets that lead the eye to the heart ---------------------------------------------
  for(const [x,z,s,h,tint,k] of [[-9.6,-37,1.8,4.6,smoke,1],[8.8,-45,1.7,4.2,clear,2],[-11.6,-55,2.2,6.8,clear,3],[12.4,-62,2.3,6.4,honey,4],[-9.2,-71,1.8,5.6,smoke,5],[9.6,-76,1.7,5.2,clear,6],[-22,-62,3.2,8.5,amethyst,7],[24,-66,3.2,8,honey,8]]){
    for(let i=0;i<7;i++){const a=i*2.4+k,d=s*(i?.55+.75*hash(i,k,60):0),q=s*(i?.42+.4*hash(i,k,61):1);boulder(S,[x+d*Math.cos(a),W+q*(i?.02:.16),z+d*Math.sin(a)],q,700+k*10+i,rockAt([x+i,0,z]),{squash:.62,cuts:10,band:2});}
    const g=Math.sign(x);cluster(C,[x,W+s*.35,z],{n:h>6?9:8,r:h*.135,h,spread:s*.62,splay:.62,seed:100+k,tint,milk:.5,lean:[.12*g,0,-.05],chips:2,keep:clearLane});
  }
  edges(S,C,ground,plan,clearLane);
  gateway(S,C,plan,ground,put,lift);
  return {S,C,ground};
}

/** A wall along a path. It stands, then leans over the hall by `brow` metres near its crest. */
function wall(S,{path,high,brow,nu,nv,field,shape,warm=.1,keep}){
  const n=path.length-1,spot=t=>{const k=Math.min(n-1e-6,t*n),i=Math.floor(k),f=k-i,q=j=>path[clamp(j,0,n)],a=q(i-1),b=q(i),c=q(i+1),d=q(i+2);
    return [0,1].map(j=>.5*(2*b[j]+(c[j]-a[j])*f+(2*a[j]-5*b[j]+4*c[j]-d[j])*f*f+(3*b[j]-a[j]-3*c[j]+d[j])*f*f*f));};
  const at=(u,v)=>{const [x,z]=spot(u),e=.004,a=spot(Math.max(0,u-e)),b=spot(Math.min(1,u+e));let m=unit([b[1]-a[1],0,a[0]-b[0]]);if(m[0]*-x+m[2]*(-20-z)*.2<0)m=m.map(q=>-q);
    const h=high(u),o=brow(u)*smooth(.55,1.02,v)**1.4,foot=1.2*(1-smooth(0,.22,v)),y=-1.7+(h+1.7)*(v<.6?v:.6+(v-.6)*(1-.35*smooth(.6,1,v)*(brow(u)>3?1:0)));
    return [[x+m[0]*(o+foot),y,z+m[2]*(o+foot)],m];};
  return sheet(S,{nu,nv,base:(u,v)=>{const e=.01,[p,m]=at(u,v),q=at(u,Math.min(1,v+e))[0],r=at(u,Math.max(0,v-e))[0],up=unit([q[0]-r[0],q[1]-r[1],q[2]-r[2]]),d=up[0]*m[0]+up[1]*m[1]+up[2]*m[2];return [p,unit(add(m,up,-d))];},
    field,shape,tint:p=>stone(noise(p[0]*.21+p[1]*.33,p[2]*.21,8),warm*.7+.3*noise(p[1]*.5,p[2]*.2,9)),keep});
}
const CAVE={x:-20.6,z:-9.2};
/** A narrow hollow in the dark wall. It bends away after a few metres, so only its cold light gets out. */
function sideCave(S,C,ground){
  const mid=t=>[CAVE.x+1.6-11*t,CAVE.z-3.4*t*t],wide=t=>3.0*(1-.25*smooth(0,.4,t))*(1-.97*smooth(.72,1,t));
  const druse=sheet(S,{nu:22,nv:26,base:(u,v)=>{const [x,z]=mid(u),a=-.75+v*(Math.PI+1.5),w=wide(u);return [[x,1.0+w*1.16*Math.sin(a),z+w*Math.cos(a)],unit([.12,-Math.sin(a),-Math.cos(a)])];},
    field:scallops({cell:2.6,seed:61,fill:.72,lip:1.3}),shape:{rough:.6,deep:.4,seed:14,lip:.1},tint:p=>stone(noise(p[0],p[1],62),.1)});
  grow(C,druse,{seed:61,density:3,r:.12,tint:amethyst0,reach:2.4});
  for(const [x,z,h,k] of [[-23.6,-8.0,1.7,1],[-25.4,-11.6,2.6,2],[-22.2,-11.7,1.2,3]])cluster(C,[x,Math.max(-.9,ground(x,z))-.1,z],{n:7,r:h*.15,h,spread:h*.36,splay:.7,seed:160+k,tint:clear,milk:.4,chips:1});
}
const amethyst0=(p,r)=>amethyst(0,r*.9);
/** Broken host rock at the foot of a cluster. */
function matrix(S,x,z,s,seed,tint){for(let i=0;i<8;i++){const a=i*2.399+seed,d=i?s*(.45+.55*hash(seed,i,1)):0,q=s*(i?.24+.34*hash(seed,i,2):.62);boulder(S,[x+d*Math.cos(a),G0(x+d*Math.cos(a),z+d*Math.sin(a))+q*.12,z+d*Math.sin(a)],q,seed*31+i,tint([x+i*.7,0,z]),{squash:.66,cuts:9});}}
let G0=()=>0;export const setGround=g=>{G0=g;};
function tuft(C,ground,x,z,R,n,r,h,seed,tint,keep){for(let i=0;i<n;i++){const a=hash(seed,i,1)*6.283,d=R*Math.sqrt(.25+.75*hash(seed,i,2)),px=x+d*Math.cos(a),pz=z+d*Math.sin(a),q=.5+hash(seed,i,3),o={p:[px,ground(px,pz)-.03,pz],dir:[Math.cos(a)*.35+(hash(seed,i,4)-.5)*.6,1,Math.sin(a)*.35+(hash(seed,i,5)-.5)*.6],r:r*q,h:h*q*(.7+.6*hash(seed,i,6)),seed:seed*77+i,rgb:tint(i,hash(seed,i,7)),chips:0,milk:.55};if(o.p[1]>-1.25&&keep(o))crystal(C,o);}}

/** Agate island: growth bands cut into terraces, and columns that lean on each other. */
function island(S,C,plan){
  const [HX,HZ]=plan.heart,W=plan.water,top=(x,z)=>{const q=Math.hypot((x-HX)/14.5,(z-HZ)/10.5)+(noise(x*.16,z*.16,31)-.5)*.42+(noise(x*.6,z*.6,32)-.5)*.10;return q;};
  const height=(x,z)=>{const q=top(x,z);if(q>1.12)return W-1.2;const s=(1.02-q)*7,f=Math.floor(s),y=W+.05+(f+smooth(.62,1,s-f))*.68;return Math.max(W-1.2,q>1.0?lerp(y,W-1.2,smooth(1,1.1,q)):y);};
  const nu=84,nv=56;
  const druse=sheet(S,{nu,nv,base:(u,v)=>{const x=HX+(u-.5)*36,z=HZ+12.5-v*20,e=.25,n=unit([height(x-e,z)-height(x+e,z),2*e,height(x,z-e)-height(x,z+e)]);return [[x,height(x,z),z],[0,1,0].map((k,i)=>i===1?1:0)];},
    field:p=>{const q=top(p[0],p[2]);return clamp((q-1.0)*4.4,-1.15,2);},shape:{rough:0,deep:0,seed:3,lip:0},tint:p=>stone(noise(p[0]*.3,p[2]*.3,8),.2),keep:t=>t.some(p=>p[1]>W-.2)});
  void druse;
  const y=(x,z)=>height(x,z)-.4,big=(x,z,r,h,dir,seed,rgb,milk=.45)=>crystal(C,{p:[HX+x,y(HX+x,HZ+z),HZ+z],dir,r,h,seed,rgb,milk,chips:2,flat:.72});
  const c=i=>CLEAR[i%4],s=i=>SMOKE[i%4];
  big(1.6,-.6,2.75,27.5,[.045,1,-.02],1,mix(c(0),s(1),.35));big(-3.4,.6,2.15,21,[-.20,1,.02],2,mix(c(1),s(0),.55));big(6.2,.2,2.2,19.5,[.30,1,.0],3,c(2));
  big(-1.6,-3.6,2.3,24,[-.09,1,-.04],4,s(1));big(4.6,-3.4,2.0,23,[.17,1,-.05],5,mix(c(3),s(2),.3));big(-7.6,.4,1.65,14.5,[-.46,1,.03],6,s(3));big(10.2,-.4,1.6,13.5,[.56,1,.02],7,mix(c(1),s(1),.4));
  big(9.4,-2.6,1.35,18.5,[-.26,1,-.02],8,c(0));big(-9.8,-2,1.2,16,[.30,1,.0],9,mix(c(2),s(3),.6));big(-11,1.2,1.15,8.6,[-.62,1,.1],10,s(0));big(12.8,.8,1.05,8.2,[.72,1,.08],11,c(3));
  for(let i=0;i<46;i++){
    const a=i*2.399963,q=Math.sqrt((i+.5)/46),x=13*q*Math.cos(a),z=1.4+7.4*q*Math.sin(a);if(Math.abs(x)<2.9&&z>2.6)continue;
    const h=(2.2+6.4*hash(i,3,71)**1.6)*(1.12-.5*q),p=[HX+x,y(HX+x,HZ+z),HZ+z];if(p[1]<W-.5)continue;
    crystal(C,{p,dir:[x*.055+(hash(i,1,71)-.5)*.35,1,.02+z*.03+(hash(i,2,71)-.5)*.3],r:h*(.10+.05*hash(i,4,71)),h,seed:900+i,rgb:clear(i,hash(i,5,71)),milk:.5,chips:1});
  }
  // The causeway climbs to the terrace in three broad steps.
  for(let k=0;k<3;k++){const z=-79.6-1.5*k,yy=plan.lane+.20*(k+1);for(let i=0;i<5;i++){const x=(i-2)*1.62+.2*(hash(i,k,72)-.5);const poly=[[-.78,-.95],[.78,-.95],[.76,.72],[-.76,.74]];flag(S,{x,z,poly,seed:(i*7+k*3)%32},{y:yy+.02*hash(i,k,73),foot:.5,bevel:.05,rgb:stone(hash(i,k,74),.2)});}}
}

/** Both margins of the causeway: tumbled blocks, small quartz in the cracks, the hand line. */
function edges(S,C,ground,plan,clearLane){
  const L=plan.lane;
  for(let i=0;i<190;i++){
    const s=i%2?1:-1,z=7-80*hash(i,1,81)**1.25,x=s*(deckHalf(z)+.05+1.25*hash(i,2,81)),q=(.14+.46*hash(i,3,81)**2.4)*(1+.010*Math.abs(z));
    if(Math.abs(x)-q<2.8||Math.hypot(x,z-1.5)<5+q)continue;boulder(S,[x,Math.max(ground(x,z),plan.water-.2)+q*.18,z],q,8000+i,stone(hash(i,4,81),.25*hash(i,5,81)),{cuts:Math.hypot(x,z)<22?9:5,squash:.6+.3*hash(i,6,81)});
  }
  for(let k=0;k<44;k++){
    const s=k%2?1:-1,z=4-72*hash(k,1,82)**1.2,x=s*(deckHalf(z)-.25+.7*hash(k,2,82)),n=4+Math.floor(5*hash(k,3,82)),big=1+.02*Math.abs(z);if(Math.hypot(x,z-1.5)<4.8)continue;
    for(let i=0;i<n;i++){const a=hash(k,i,83)*6.283,d=.34*Math.sqrt(hash(k,i,84))*big,px=x+d*Math.cos(a),pz=z+d*Math.sin(a),h=(.13+.42*hash(k,i,85)**1.8)*big;
      const o={p:[px,Math.max(ground(px,pz),L-.32)-.02,pz],dir:[Math.cos(a)*.5+s*.25,1,Math.sin(a)*.5],r:h*(.15+.08*hash(k,i,86)),h,seed:k*50+i+5000,rgb:shade(i,hash(k,i,87)),milk:.6,chips:0};if(clearLane(o))crystal(C,o);}
  }
  for(const s of [-1,1]){ // Hand line on iron pins.
    const pins=[];for(let i=0;i<10;i++){const z=-4.6-3.7*i,x=s*(Math.min(3.5,deckHalf(z)-.1)+.05*Math.sin(i*2.1));pins.push([x,z]);S.place(G.pin(.92,i>3?1:0),{at:[x,L,z],roll:-s*.04*Math.sin(i*3)});}
    for(let i=0;i+1<pins.length;i++){const [a,b]=[pins[i],pins[i+1]],m=i>4?5:8;S.place(G.line(Array.from({length:m+1},(_,j)=>{const t=j/m;return [lerp(a[0],b[0],t),L+.955-.26*4*t*(1-t)*(.8+.3*hash(i,s+3,88)),lerp(a[1],b[1],t)];}),.0135+.0006*i,undefined,i>4?3:5));}
  }
}

/** Behind the player: brow, portal, timbered tunnel, landing with a boat. */
function gateway(S,C,plan,ground,put,lift){
  const L=plan.lane,A=2.95,H=4.5,arch=(x,y)=>Math.max(Math.abs(x)/A,y>1.6?Math.hypot(x/A,(y-1.6)/(H-1.6)):0);
  const field=cavities([{c:[-8.5,6.6,16.5],r:2.7},{c:[8.4,7.4,15.5],r:3.0,s:[1.2,1,1]},{c:[0,11.4,11],r:3.8,s:[1.5,1,1.1]},{c:[-13,3.0,14],r:2.2},{c:[13.6,3.4,13],r:2.2},{c:[1.5,7.4,18.6],r:1.4,s:[1.7,1,1]}],{warp:1.2,seed:44});
  const vein=scallops({cell:4.6,seed:44,fill:.80,lip:1.15,warp:.9});
  const druse=wall(S,{path:[[-22,8],[-14.5,14.5],[-7,18],[0,19],[7,18],[14.5,14],[23,8]],high:t=>lerp(7.4,13.2,smooth(.0,.17,Math.min(t,1-t)))+1.2*(noise(t*17,3,46)-.5),brow:t=>13.5*Math.sin(Math.PI*clamp((t-.06)/.88))**.8,nu:104,nv:54,field:p=>{const e=arch(p[0]-0,p[1]),d=Math.min(field(p),vein(p));return p[2]>13&&e<1.6?Math.max(d,(1.6-e)*2):d;},
    shape:{rough:1.25,deep:1.9,seed:9,lip:.4},warm:.2,keep:t=>!t.every(p=>p[2]>14&&arch(p[0],p[1])<1.02)});
  grow(C,druse,{seed:51,density:10,r:.08,tint:(p,r)=>r<.18?smoke(0,r/.18):amethyst(0,(r-.18)*1.08),reach:2.8,limit:o=>o.p[1]>2.2});
  // Curtain of long points under the brow, well above any raised hand.
  for(let i=0;i<26;i++){const a=i*2.399963,q=Math.sqrt((i+.5)/26),x=6.2*q*Math.cos(a),z=10.2+3.0*q*Math.sin(a),h=(1.1+1.9*hash(i,1,91))*(1.1-.5*q);crystal(C,{p:[x,12.4-1.2*q*q,z],dir:[(hash(i,2,91)-.5)*.4,-1,(hash(i,3,91)-.5)*.4],r:h*.13,h,seed:1500+i,rgb:amethyst(i,hash(i,4,91)),milk:.4,chips:1});}
  // Tunnel: rough bore, ten metres straight, then a bend.
  const bore=t=>[ -3.2*smooth(.45,1,t)*t,17.2+22*t],ring=12;
  sheet(S,{nu:18,nv:ring*2,base:(u,v)=>{const [cx,cz]=bore(u),a=-.62+v*(Math.PI+1.24),w=3.05+.5*(noise(u*9,v*5,95)-.5),x=cx+w*Math.cos(a),y=1.55+(a>0&&a<Math.PI?H-1.35:2.2)*Math.sin(a)+.5*(noise(u*11,v*7,96)-.5);return [[x,Math.max(y,L-.45),cz],unit([-Math.cos(a),-Math.sin(a),0])];},shape:{rough:.55,seed:12,lip:0},tint:p=>stone(noise(p[0],p[2]*.6,97),.4)});
  for(let i=0;i<12;i++){const c=[-3.2,1.4,39.1],q=a=>[c[0]+3.7*Math.cos(a),c[1]+3.4*Math.sin(a),39];S.flat(c,q(i*Math.PI/6),q((i+1)*Math.PI/6),[0,0,-1],{rgb:stone(.4,.4)});}
  S.flat([-5.5,L-.24,16.6],[5.5,L-.24,16.6],[1.6,L-.24,40],[0,1,0],{rgb:stone(.4,.5),ground:false});S.flat([-5.5,L-.24,16.6],[1.6,L-.24,40],[-6.5,L-.24,40],[0,1,0],{rgb:stone(.4,.5)});
  for(const [z,w,h,lod] of [[17.1,2.55,3.75,0],[20.4,2.45,3.6,0],[24,2.4,3.5,1],[27.8,2.4,3.5,1],[31.8,2.35,3.4,1]]){const x=bore((z-17.2)/22)[0];S.place(G.props(w,h,lod),{at:[x,L-.05,z],yaw:.02*Math.sin(z)});}
  S.place(G.lagging(2.5,3.4,1),{at:[0,L+3.98,18.75]});S.place(G.lagging(2.4,3.6,2),{at:[0,L+3.85,22.2]});
  put(G.lantern(1),1.9,24.4,.3,{y:L+2.28});S.place(G.line([[1.9,L+3.5,24.05],[1.9,L+2.66,24.4]],.008),{});
  // Boulders packed round the mouth.
  for(let i=0;i<26;i++){const s=i%2?1:-1,x=s*(3.2+1.9*hash(i,1,98)),z=14.8+2.6*hash(i,2,98),q=.25+.7*hash(i,3,98)**2;boulder(S,[x,L+q*.15,z],q,9200+i,stone(hash(i,4,98),.3),{cuts:9});}
  // Quartz frames the way in.
  for(const [x,z,h,r,s] of [[-5.4,15.6,5.0,.62,1],[5.6,15.2,5.6,.70,2],[-9.6,13.2,3.4,.5,3],[10.4,12.4,3.8,.55,4]]){cluster(C,[x,L-.25,z],{n:8,r,h,spread:r*2.3,splay:.7,seed:120+s,tint:(i,q)=>q>.6?smoke(i,q):amethyst(i,q),milk:.55,lean:[.16*Math.sign(x),0,-.05],chips:2});}
  // Landing on the left, boat alongside; stores and instruments on the right.
  S.place(G.jetty(4.4,1.5),{at:[-7.6,L-.06,8.3],yaw:.06});S.place(G.boat(),{at:[-8.3,plan.water+.10,5.9],yaw:1.38,roll:.03});
  S.place(G.line([[-9.6,L+.55,7.7],[-9.9,L+.05,7.1],[-10.15,L-.28,6.4]],.014));put(G.lantern(.8),-7.9,7.75,0,{y:L-.03});put(G.coil(),-6.3,8.8,1,{y:L-.02});
  put(G.crate(),4.9,11.2,.35,{y:L});put(G.crate(.8,.46,.56),4.95,11.15,.62,{y:L+.55});put(G.crate(.7,.44,.52),6.0,10.4,-.4,{y:L});put(G.tarp(),6.6,12.2,.5,{y:L,scale:1.35});put(G.keg(),3.9,12.0,0,{y:L});put(G.keg(),4.35,12.55,1,{y:L});
  put(G.surveyLamp(),4.35,9.6,0,{y:L-.02});put(G.level(),-4.6,10.4,.5,{y:L-.02});put(G.coil(.24,4),3.75,10.6,2,{y:L});put(G.coil(.3,5),-3.9,13.6,2,{y:L});
  S.place(G.ladder(6.2),{at:[7.9,L-.05,13.6],pitch:.24,yaw:-.35+Math.PI*0});S.place(G.pick(),{at:[5.25,L,11.75],pitch:-.3,yaw:.4});
  S.place(G.cable([[4.35,L+.02,9.7],[4.0,L+.03,10.9],[3.2,L+.03,12.4],[2.9,L+.03,14.6],[2.5,L+.03,17.4],[2.35,L+.03,21]],.02));
}
