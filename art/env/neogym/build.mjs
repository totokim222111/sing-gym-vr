// 미래 체육관: the harbour training hall, placed as one room and lit by casting rays through all of it.
// Run from the repo root:  node art/env/neogym/build.mjs [--draft] [--no-map]
// Writes public/models/env/neogym/scenery.glb and the floor light maps.
import sharp from 'sharp';
import {Kit,KIND,lerp,m,seeded,soup,write} from './kit.mjs';
import {Lights,Tracer} from './trace.mjs';
import * as P from './props.mjs';
import {BAG_PIVOT,BAGS,BAY,bearing,CANOPY,FIRST,FLOOR,FRAMES,GALLERY,GROUND,HALL,MATS,PANES,PENDANT,SUN,TERRACE,TRACK} from '../../../src/environments/neogym/plan.ts';

const draft=process.argv.includes('--draft'),random=seeded(907),pick=list=>list[Math.floor(random()*list.length)],between=(a,b)=>a+(b-a)*random();
const {C,oak,pale,walnut,steel,petrol,chrome,black,rubber}=P,frame=i=>FIRST-i*BAY;
const glulam=m('#d2ba98','oak'),beam=m('#c8ad88','oak'),deep=m('#223034','steel'),white=m('#cfc9bc','plaster'),concrete=m('#8f8b83','concrete',.25),board=m('#97928a','concrete',.55),slat=m('#ceb18a','slats');
const lampOn=m('#ffdcb0','lamp',1),lampOff=m('#ffdcb0','lamp',.35);

// ---- Set, split into parts the view can cull ------------------------------------------
const parts={};
const part=(name,d=2)=>{const k=parts[name]??=new Kit(2);k.detail=d;return k;};
const detail=(x,z)=>{const d=Math.hypot(x,z);return d<13.5?2:d<33?1:0;};
const zone=(x,z)=>z>5?'rear':z<-27.5?'ahead':x<0?'left':'right';
const roofZone=z=>z>5?'rear-roof':z<-27.5?'ahead':'roof';
const at=(x,z)=>part(zone(x,z),detail(x,z)),roof=z=>part(roofZone(z),Math.min(1,detail(0,z)));
const put=(x,z,make,{yaw=0,y=FLOOR,d=detail(x,z),scale=1}={})=>{const k=new Kit(d);make(k);part(zone(x,z)).add(k,{x,y,z,yaw,scale});return k;};
const facade=new Set(),front=new Kit(1); // A second copy of the sea side casts the light mask of the floor.
const sea=(z,make)=>{make(part(zone(-11,z),Math.min(1,detail(-11,z))));front.detail=0;make(front);};
void facade;

// ---- Sea side ---------------------------------------------------------------------------
const L=HALL.left;
for(let i=0;i<FRAMES;i++){
  const z=frame(i),end=Math.max(z-BAY,HALL.end),mid=(z+end)/2,len=z-end;
  // Glulam post on a steel shoe, with a steel web let into it.
  sea(z,k=>{k.box(.62,9.1,.24,[L+.02,FLOOR+4.55,z],glulam,{bevel:.025,along:1});k.box(.68,.34,.30,[L+.02,FLOOR+.17,z],deep,{bevel:.012});});
  if(i&&i<5){const k=at(L,z);for(const y of [3.0,6.0])for(const s of [-1,1])k.lathe([[.026,-.004],[.026,.012],[0,.014]],[L+.335,y+s*.09,z],chrome,7,{axis:[1,0,0]});}
  if(z-BAY<HALL.end-1)continue;
  sea(mid,k=>{
    k.box(.42,.50,len-.02,[L-.04,FLOOR+.25,mid],m('#8d8a83','concrete',.05),{bevel:.02}); // Sill wall with an oak seat.
    k.box(.56,.055,len-.26,[L+.10,FLOOR+.53,mid],oak,{bevel:.014});
    k.box(.10,.07,len-.2,[L-.06,PANES[0][1]+.04,mid],deep,{bevel:.010,bottom:true});
    k.box(.34,PANES[2][0]-PANES[1][1],len,[L-.02,(PANES[2][0]+PANES[1][1])/2,mid],beam,{bevel:.02,bottom:true});
    k.box(.34,.42,len,[L-.02,PANES[2][1]+.21,mid],beam,{bevel:.02,bottom:true});
    for(let j=1;j<4;j++)k.box(.20,PANES[2][1]-.3,.052,[L-.04,(PANES[2][1]+.34)/2,z-j*len/4],deep,{bevel:.008,along:1});
  });
  // Oak blades of the canopy over the terrace; the traced copy is one closed sheet.
  { const k=part(zone(L,mid),0);
    for(const s of [0])k.box(CANOPY.out,.20,.09,[L-CANOPY.out/2,CANOPY.y-.03,z],deep,{bottom:true});
    const n=mid>-30?11:6;for(let j=0;j<n;j++)k.box(mid>-30?.055:.10,.17,len-.1,[L-.35-j*(CANOPY.out-.4)/(n-1),CANOPY.y+.12,mid],glulam,{bottom:true});
    k.box(.10,.24,len,[L-CANOPY.out,CANOPY.y+.06,mid],deep,{bottom:true});
    front.box(CANOPY.out,.02,len,[L-CANOPY.out/2,CANOPY.y+.10,mid],glulam,{bottom:true}); }
}
for(const k of [part('rear',1),front])k.box(.62,9.3,2.1,[L-.02,FLOOR+4.6,16.05],board,{bevel:.02}); // Return wall beside the entrance.
{ // A steady hood keeps the lane between two fields of sun.
  front.box(.4,.6,120,[L,CANOPY.y+.10,-36],beam,{bottom:true});
}

// ---- Roof -------------------------------------------------------------------------------
const SKY=1.75,pitch=x=>HALL.ridge-(HALL.ridge-HALL.eave)*Math.min(1,Math.max(0,Math.abs(x)-SKY)/(11-SKY));
for(let i=0;i<FRAMES;i++){
  const z=frame(i),end=Math.max(z-BAY,HALL.end),mid=(z+end)/2,len=z-end,k=roof(z-.1),d=k.detail;
  for(const s of [-1,1]){
    const X=s<0?HALL.left:HALL.right,x0=s*SKY,x1=X,y0=pitch(x0),y1=pitch(Math.min(11,Math.abs(x1))*s),l=Math.hypot(x1-x0,y1-y0);
    for(const o of [-.10,.10])k.box(l,.52,.13,[(x0+x1)/2,(y0+y1)/2-.10,z+o],glulam,{bevel:.018,bottom:true,roll:Math.atan2(y1-y0,x1-x0)*(1)+(s<0?Math.PI:0)*0});
    // Steel queen posts and the tension rod below the rafters.
    const post=[s*4.6,7.62,z],r=d?.024:.034;
    k.bar([X,y1-.30,z],post,r,deep,5);k.bar(post,[0,7.62,z],r,deep,5);
    for(const u of [-1.25,1.25])k.bar(post,[post[0]+u,pitch(post[0]+u)-.36,z],.036,deep,5);
    k.lathe([[0,-.06],[.075,-.05],[.075,.05],[0,.06]],post,deep,8,{axis:[0,0,1]});
  }
  if(end>=z-1)continue;
  // Deck of oak battens over black felt, purlins, and the curbs of the rooflight.
  const deckSheet=(k,xa,xb)=>k.sheet((u,v)=>{const x=lerp(xa,xb,u);return [x,pitch(x)+.20,lerp(z,end,v)];},Math.max(1,Math.round(Math.abs(xb-xa)/2.4)),2,slat,(u,v)=>[v*len,lerp(xa,xb,u)],[0,-1,0]);
  const kk=roof(mid);deckSheet(kk,-SKY,HALL.left-.2);deckSheet(kk,SKY,HALL.right+.2);
  if(!i){ // The strip between the last truss and the entrance wall.
    for(const s of [-1,1]){const X=s<0?HALL.left-.2:HALL.right+.2;kk.sheet((u,v)=>{const x=lerp(s*SKY,X,u);return [x,pitch(x)+.20,lerp(HALL.back+.05,z,v)];},4,1,slat,(u,v)=>[v*2,lerp(SKY,X,u)],[0,-1,0]);
      kk.sheet((u,v)=>[s*SKY,lerp(HALL.ridge-.40,HALL.ridge+1.25,v),lerp(HALL.back,z,u)],1,1,white,(u,v)=>[u*2,v*1.6],[-s,0,0]);}
    kk.sheet((u,v)=>[lerp(-SKY,SKY,u),HALL.ridge+1.2,lerp(HALL.back,z,v)],1,1,white,undefined,[0,-1,0]);
  }
  for(const x of [-9.0,-6.7,-4.3,4.3,6.7,9.0,11.2])kk.box(.10,.24,len-.26,[x,pitch(x)+.06,mid],beam,{bevel:.012,bottom:true});
  for(const s of [-1,1])kk.sheet((u,v)=>[s*SKY,lerp(HALL.ridge-.40,HALL.ridge+1.25,v),lerp(z,end,u)],2,2,white,(u,v)=>[u*len,v*1.6],[-s,0,0]);
  for(const s of [-1,1])kk.box(.14,.34,len,[s*(SKY+.02),HALL.ridge-.26,mid],beam,{bevel:.015,bottom:true});
  kk.box(SKY*2,1.3,.16,[0,HALL.ridge+.62,z],white,{bottom:true});
  kk.sheet((u,v)=>[lerp(-SKY,SKY,u),HALL.ridge+1.25,lerp(z,end,v)],2,2,m('#ffffff','sky'),(u,v)=>[(u-.5)*2*SKY,v*len],[0,-1,0]);
  for(const x of [-.58,.58])kk.box(.05,.09,len-.2,[x,HALL.ridge+1.20,mid],deep,{bottom:true});
  // Linen blinds drawn part of the way, more of them farther along the lane.
  const drawn=mid<-34?.92:[.35,.0,.62,.45,.8,.2,.62][i%7];
  if(drawn)kk.sheet((u,v)=>[lerp(-SKY+.05,SKY-.05,u),HALL.ridge+.92-.045*Math.abs(Math.sin(v*drawn*len*2.6)),z-.12-v*drawn*(len-.24)],1,Math.max(2,Math.round(drawn*8)),m('#d8ccb4','cloth',.34),(u,v)=>[u*3.4,v*drawn*len],[0,-1,0]);
  // Slim pendants on two wires.
  const lit=i%2===0;
  for(const s of [-1,1]){
    const x=s*PENDANT.x,h=PENDANT.half,q=roof(mid);
    q.box(.085,.075,h*2,[x,PENDANT.y+.05,mid],black,{bevel:.010,bottom:false});
    q.box(.062,.030,h*2-.03,[x,PENDANT.y+.006,mid],lit?lampOn:lampOff,{bevel:.006,bottom:true});
    if(mid>-46)for(const e of [-1,1])q.bar([x,PENDANT.y+.08,mid+e*(h-.35)],[x,pitch(x)-.02,mid+e*(h-.35)],.0075,black,3);
  }
  // Fresh-air ducts with a joint every third metre, and hung felt baffles.
  for(const [x,y,r] of [[-8.0,7.35,.27],[9.6,7.55,.30]]){
    kk.tube([[x,y,z],[x,y,end]],r,m('#a4a7a6','steel',.3),d?12:8);for(const e of [.02,.5])kk.lathe([[r+.004,-.03],[r+.022,-.02],[r+.022,.02],[r+.004,.03]],[x,y,lerp(z,end,e)],m('#8c9090','steel'),d?12:8,{axis:[0,0,1]});
    kk.bar([x,y+r,z-1],[x,pitch(x),z-1],.014,black,3);
    if(i%2)kk.lathe([[r*.55,-.02],[r*.62,.0],[r*.40,.03],[0,.02]],[x-Math.sign(x)*r*.9,y-.02,mid],deep,9,{axis:[-Math.sign(x),-.25,0]});
  }
  if(mid>-64)for(let j=0;j<3;j++)for(const s of [-1,1]){const x=s*(2.75+.62*j);kk.box(.045,.42,2.5,[x,pitch(x)-.62,mid],m([C.cream,'#8d8a7e',C.petrol][(j+i)%3],'cloth'),{bevel:.012,bottom:true});}
}

// ---- Land side: timber-lined bays under a running gallery -----------------------------------
const R=HALL.right,G=GALLERY,edge=G.edge;
const bays=Math.round((FIRST-G.end)/BAY);
function wall(x,z0,z1,y0,y1,mat,nz,ny,out,name){part(name??zone(x,(z0+z1)/2),1).sheet((u,v)=>[x,lerp(y0,y1,v),lerp(z0,z1,u)],nz,ny,mat,(u,v)=>[(z0-z1)*u,lerp(y0,y1,v)],[out,0,0]);}
for(let i=0;i<=bays;i++){
  const z=frame(i),d=detail(8,z),k=at(8,z);
  // Post from floor to rafter; an oak fin closes each bay.
  k.box(.26,G.soffit-FLOOR,.26,[HALL.column+.10,(G.soffit+FLOOR)/2,z],glulam,{bevel:.022,along:1});k.box(.31,.26,.31,[HALL.column+.10,FLOOR+.13,z],deep,{bevel:.010});
  k.box(.13,HALL.eave-G.floor+.1,.13,[HALL.column+.10,(HALL.eave+G.floor)/2,z],deep,{bevel:.012,along:1});
  k.box(4.9,G.soffit-FLOOR,.10,[10.55,(G.soffit+FLOOR)/2,z],i%2?glulam:oak,{bevel:.01,along:0});
  k.box(5.6,.34,.20,[10.2,G.soffit+.03,z],beam,{bevel:.015,bottom:true});void d;
}
for(let i=-1;i<bays;i++){
  const z=i<0?HALL.back:frame(i),end=i<0?FIRST:z-BAY,mid=(z+end)/2,len=z-end,k=at(8,mid);
  // Back wall, slab edge, soffit with a slim light, and the gallery floor.
  wall(R-.02,z,end,FLOOR,G.soffit,[1,2,4,7,10].includes(i)?white:slat,i<5?12:4,i<5?7:2,-1);
  const name=zone(8,mid);
  part(name,1).sheet((u,v)=>[lerp(edge+.05,R,u),G.soffit,lerp(z,end,v)],3,3,slat,(u,v)=>[v*len,lerp(edge,R,u)],[0,-1,0]);
  k.box(.10,.52,len,[edge+.02,G.soffit+.21,mid],oak,{bevel:.014,bottom:true});k.box(.055,.05,len,[edge-.045,G.soffit+.02,mid],deep,{bevel:.006,bottom:true});
  k.box(.06,.022,len-1.0,[8.9,G.soffit-.012,mid],i%2||i<6?lampOn:lampOff,{bottom:true});
  part(name,1).sheet((u,v)=>[lerp(edge+.07,R,u),G.floor,lerp(z,end,v)],2,2,m('#6d5a49','rubber',.4),(u,v)=>[v*len,lerp(edge,R,u)],[0,1,0]);
  // Balustrade: oak rail, slender posts; the glass itself is drawn with the other panes.
  const n=Math.round(len/1.5);for(let j=0;j<n;j++)k.box(.022,1.06,.055,[edge+.09,G.floor+.53,z-(j+.5)*len/n],deep,{bevel:.004,along:1});
  k.box(.085,.05,len,[edge+.09,G.floor+1.08,mid],oak,{bevel:.016,bottom:true});
  // Gallery wall: battens below, plaster above, sconces and doors.
  wall(R-.02,z,end,G.floor,6.35,slat,i<5?10:4,i<5?4:2,-1);wall(R-.02,z,end,6.35,9.3,white,i<5?10:4,i<5?4:2,-1);
  // Felt panels take the echo out of the upper wall.
  if(i>=0)for(let j=0;j<4;j++)part(name,mid>-28?1:0).box(.05,1.15+.45*((i+j)%2),1.22,[R-.06,7.42,mid+(j-1.5)*1.40],m([C.petrol,'#b9a98c',C.ochre,'#6f7f7c',C.cream][(i*2+j*3)%5],'cloth'),{bevel:.015,bottom:true});
  k.box(.08,.10,len,[R-.05,6.37,mid],beam,{bevel:.01,bottom:true});
  if(i>=0&&i%2===0){k.box(.10,.52,.12,[R-.08,5.95,mid],black,{bevel:.012,bottom:true});k.box(.03,.42,.07,[R-.15,5.95,mid],lampOn,{bevel:.006,bottom:true});}
  if(i%4===2){k.box(.06,2.2,1.0,[R-.05,G.floor+1.1,mid+1.7],m(C.petrol,'steel'),{bevel:.012});k.box(.03,.9,.03,[R-.12,G.floor+1.1,mid+2.05],chrome,{bevel:.005});}
  if(i>=0&&i%2)trough(name,mid,z);
}
/** Planter hung on the gallery edge with trailing leaves. */
function trough(name,mid,z){
  const d=detail(8,z);part(name,d).box(.24,.24,1.9,[edge-.13,G.floor+.05,mid],m('#2c3b3b','steel'),{bevel:.02,bottom:true});
  const k=part(name,d),n=d>1?34:d?20:10;
  for(let i=0;i<n;i++){
    const at0=mid+between(-.9,.9),L0=between(.35,1.05),w=d>1?.05:.085,o=between(.06,.26),mat=m(pick(['#4d6b3f','#5f7a48','#3a5638','#728a55']),'leaf',.4),s=between(-.25,.25);
    k.sheet((u,v)=>[edge-.16-o*Math.sin(Math.min(1,v*1.7)*1.4),G.floor+.17+.13*Math.sin(Math.min(1,v*2.6)*2.2)-L0*v*v,at0+s*v+(u-.5)*w*(1.2-Math.abs(v-.4))],1,d>1?4:2,mat,(u,v)=>[u,v],[-1,.4,0]);
  }
}
{ // The gallery ends in an open stair landing; its end wall closes the slab.
  const k=part('ahead',0);k.box(5.8,.55,.14,[10.1,G.soffit+.22,G.end],oak);k.box(5.7,.05,.06,[10.1,G.floor+1.08,G.end],oak);
}
const bayMid=i=>frame(i)-BAY/2;
{ // [15..9] lockers and towels. ----------------------------------------------------------
  let z=bayMid(0);
  put(12.45,z,k=>P.lockers(k,4.6,2.1),{yaw:-Math.PI/2});put(9.6,z+.3,k=>P.bench(k,2.2),{yaw:Math.PI/2});
  put(9.5,z+.9,k=>P.duffel(k,'#7a4a2c',.5),{y:FLOOR+.46,yaw:1.2});put(9.6,z-.4,k=>P.towelStack(k,[0,0,0],4),{y:FLOOR+.46,yaw:.2});
  put(8.35,z-1.9,k=>P.plant(k,{h:1.35,seed:3,leaves:20}),{});
}
{ // [9..3] juice counter. ----------------------------------------------------------------
  const z=bayMid(1),k=part('right',2),r=part(zone(9,z),2),q=r;void k;
  q.box(.62,1.02,4.2,[9.15,FLOOR+.51,z],m('#a87c50','slats'),{bevel:.012,along:1});q.box(.82,.06,4.4,[9.12,FLOOR+1.05,z],m('#cdc7ba','concrete',.02),{bevel:.018,bottom:true});
  q.box(.03,.05,4.2,[8.80,FLOOR+.09,z],black,{bottom:true});
  for(const [y,n] of [[1.05,9],[1.55,8],[2.05,9]]){q.box(.32,.04,4.3,[12.75,FLOOR+y,z],oak,{bevel:.008,bottom:true});for(let i=0;i<n;i++)if((i*7+n)%5){const zz=z+(i-(n-1)/2)*.45,t=(i*3+n)%4;
    if(t===0)for(const o of [-.09,.06])q.lathe([[.045,0],[.05,.01],[.05,.09],[.045,.09],[.04,.02],[0,.02]],[12.74,FLOOR+y+.02,zz+o],m('#d9d2c2','plaster'),8);
    else if(t===1)P.bottle(q,[12.74,FLOOR+y+.02,zz],pick(['#8a5a2c','#3f6a64','#b98a3c']),.30);
    else if(t===2)q.lathe([[.07,0],[.085,.02],[.085,.17],[.06,.21],[0,.21]],[12.74,FLOOR+y+.02,zz],m(pick(['#c9bda4','#7e9a86','#c08c3f']),'steel',.5),9);
    else {P.bottle(q,[12.74,FLOOR+y+.02,zz-.06],'#c9c2b2',.26);P.bottle(q,[12.74,FLOOR+y+.02,zz+.07],'#4f7a78',.26);}}}
  q.box(.50,.90,3.6,[12.6,FLOOR+.45,z],steel,{bevel:.012});q.box(.54,.04,3.7,[12.6,FLOOR+.92,z],m('#c9c3b6','concrete',.02),{bevel:.01});
  q.box(.40,.42,.52,[9.15,FLOOR+1.29,z-1.35],m('#b9bcbc','chrome'),{bevel:.03});q.box(.12,.10,.30,[8.96,FLOOR+1.33,z-1.35],black,{bevel:.012,bottom:true}); // Blender station.
  q.lathe([[.07,0],[.075,.01],[.11,.10],[.10,.10],[.06,.03],[0,.03]],[9.05,FLOOR+1.08,z+.2],m('#8a6a44','oak'),14);for(let i=0;i<6;i++)P.ball(q,[9.05+.045*Math.cos(i*1.05),FLOOR+1.12+.02*(i%2),z+.2+.045*Math.sin(i*1.05)],.034,i%2?'#c9842e':'#8d9a3e');
  for(let i=0;i<4;i++)q.lathe([[.026,0],[.034,.10],[.031,.10],[.024,.012],[0,.012]],[9.0+.09*(i%2),FLOOR+1.08,z+1.0+.1*i],m('#c9d2d0','chrome'),8);
  for(let i=0;i<4;i++)put(8.40,z-1.45+i*.95,k=>P.stool(k),{yaw:i});
  for(const o of [-1.2,0,1.2]){q.lathe([[.012,.0],[.02,-.02],[.13,-.16],[.125,-.17],[0,-.10]],[9.1,2.62,z+o],m(C.petrol,'steel'),12);q.lathe([[0,-.158],[.10,-.160],[.05,-.185],[0,-.19]],[9.1,2.62,z+o],lampOn,9);q.bar([9.1,2.62,z+o],[9.1,G.soffit,z+o],.007,black,3);}
}
{ // [3..-3] coaching desk with a dark screen, a sofa and plants. ------------------------------
  const z=bayMid(2),q=part('right',2);
  q.box(.72,.05,2.3,[9.35,FLOOR+.74,z-.5],oak,{bevel:.012,bottom:true});for(const s of [-1,1])q.box(.60,.72,.05,[9.35,FLOOR+.36,z-.5+s*1.06],petrol,{bevel:.010,along:1});q.box(.03,.44,2.0,[9.62,FLOOR+.48,z-.5],m('#a87c50','slats'),{bevel:.005});
  q.box(.035,.36,.62,[9.42,FLOOR+1.10,z-.6],m('#0f1315','glass'),{bevel:.008,bottom:true});q.box(.05,.16,.10,[9.47,FLOOR+.86,z-.6],black,{bevel:.008});q.box(.20,.012,.24,[9.46,FLOOR+.772,z-.6],black,{bevel:.003});
  q.box(.22,.025,.30,[9.22,FLOOR+.778,z+.16],m('#c4954a','leather'),{bevel:.005,yaw:.2});P.bottle(q,[9.18,FLOOR+.765,z-1.25],'#4f7a78',.25);
  q.box(.06,1.42,2.5,[R-.08,FLOOR+1.95,z-.2],m('#0c1012','glass'),{bevel:.012});q.box(.05,1.52,2.6,[R-.05,FLOOR+1.95,z-.2],black,{bevel:.01});
  for(const s of [-1,1])for(const [w,h,y,dd,x] of [[2.0,.20,.32,.80,0]]){if(s>0)continue;P.pad(q,dd,h,w,[12.2,FLOOR+y,z+1.5-.9],m('#4f6a68','leather'),{bevel:.06});P.pad(q,.20,.42,w,[12.62,FLOOR+.60,z+1.5-.9],m('#4f6a68','leather'),{bevel:.07});void x;}
  put(8.45,z+2.2,k=>P.plant(k,{h:1.6,seed:5,leaves:22,wide:.12}),{});put(8.5,z-2.35,k=>P.plant(k,{h:1.0,seed:8,leaves:18,pot:'#6b5a49'}),{});
  put(10.2,z-.5,k=>P.stool(k),{});
}
{ // [-3..-9] dumbbells before a mirror. -----------------------------------------------------
  const z=bayMid(3),q=part('right',1);
  q.box(.03,2.35,5.4,[R-.06,FLOOR+1.42,z],m('#9fb0b2','mirror'),{bevel:.006});
  put(8.75,z+1.42,k=>P.dumbbellRack(k,2.55,9),{yaw:-Math.PI/2});put(8.75,z-1.42,k=>P.dumbbellRack(k,2.55,8),{yaw:-Math.PI/2,d:1});
  put(5.75,-6.3,k=>P.weightBench(k),{yaw:.12});
}
put(5.95,-2.9,k=>{P.gymMat(k,[0,0,0],1.1,2.0,'#8a6636',.0);for(const s of [-1,1])P.kettlebell(k,[.95,0,s*.24-.3],s>0?.9:1.05);P.matRoll(k,[-.1,.105,.55],.075,.5,'#33393b',[1,0,0]);},{yaw:-.22});
{ // [-9..-15] racks and plates. ----------------------------------------------------------------
  const z=bayMid(4);
  put(5.85,-11.3,k=>P.powerRack(k),{yaw:-Math.PI/2+.0,d:2});
  put(9.0,z+1.7,k=>P.plateTree(k),{yaw:1.3});put(9.0,z-.2,k=>P.plateTree(k),{yaw:1.7});
  put(12.5,z,k=>{for(let i=0;i<5;i++)P.barbell(k,[0,.55+i*.36,.05],[],2.15);for(const s of [-1,1])k.box(.08,2.2,.12,[s*.58,1.1,-.04],petrol,{bevel:.01,along:1});},{yaw:-Math.PI/2});
  put(4.35,-15.6,k=>P.plyo(k,[[.76,.61,.51],[.61,.45,.45]]),{yaw:.32});put(5.45,-16.1,k=>P.plyo(k,[[.61,.76,.51]]),{yaw:-.2});
}
{ // [-15..-21] wall bars and mats; [-21..-27] bikes in a row; then the same again, simpler. -----
  let z=bayMid(5);
  for(const o of [-1.4,1.4])put(12.75,z+o,k=>P.wallBars(k,2.5,2.7),{yaw:-Math.PI/2,d:1});
  put(9.6,z+.2,k=>{for(let i=0;i<3;i++)P.gymMat(k,[0,0,-1.7+i*1.7],1.2,2.2,[C.petrol,'#a97a32',C.petrol][i],Math.PI/2);},{d:1});
  put(8.3,z-2.2,k=>P.ballRack(k),{yaw:-Math.PI/2,d:1});
  z=bayMid(6);for(let i=0;i<4;i++)put(8.9,z-2.1+i*1.4,k=>P.bike(k),{yaw:Math.PI/2,d:1});
  put(5.6,-20.4,k=>P.weightBench(k),{yaw:-.1,d:1});put(5.6,-22.9,k=>P.weightBench(k),{yaw:.05,d:1});put(4.8,-26.4,k=>P.plant(k,{h:1.3,seed:12,leaves:16}),{});
  z=bayMid(7);put(8.8,z,k=>P.dumbbellRack(k,2.6,7),{yaw:-Math.PI/2,d:0});part('ahead',0).box(.03,2.3,5.2,[R-.06,FLOOR+1.4,z],m('#9fb0b2','mirror'));
  z=bayMid(8);put(12.45,z,k=>P.lockers(k,4.6,2.1),{yaw:-Math.PI/2});put(5.9,-34.5,k=>P.powerRack(k),{yaw:-Math.PI/2,d:0});
  z=bayMid(9);for(const o of [-1.4,1.4])put(12.75,z+o,k=>P.wallBars(k,2.5,2.7),{yaw:-Math.PI/2,d:0});put(5.4,-41,k=>P.plyo(k,[[.76,.61,.51],[.61,.45,.45]]),{yaw:.2});
  z=bayMid(10);for(let i=0;i<4;i++)put(8.9,z-2.1+i*1.4,k=>P.bike(k),{yaw:Math.PI/2,d:0});put(5.3,-47.5,k=>P.plant(k,{h:1.7,seed:15,leaves:18}),{d:1});
  z=bayMid(11);put(8.8,z,k=>P.dumbbellRack(k,2.6,6),{yaw:-Math.PI/2,d:0});put(5.9,-53.5,k=>P.powerRack(k),{yaw:-Math.PI/2,d:0});
}

// ---- Left floor: bags in the sun, rowers, bikes at the glass ------------------------------------
put(-6.6,-14.1,k=>P.gantry(k,7.6,-7.6,BAGS.map(([,z])=>z+14.1),BAG_PIVOT+.0-FLOOR+.03),{d:2});
{ const k=parts.bags=new Kit(2);
  BAGS.forEach(([x,z],i)=>{const b=new Kit(z>-12?2:1);P.heavyBag(b,[C.walnut,'#2c4a4e','#5e3f2b','#8a642e',C.walnut,'#2c4a4e'][i],['#24282a','#1c2729'][i%2]);k.owner=i+1;k.add(b,{x,y:BAG_PIVOT,z,yaw:i*.7});}); }
for(const [x,z,yaw] of [[-3.95,-9.2,.10],[-4.05,-12.6,.02],[-4.0,-16.0,-.06],[-4.05,-19.4,.04]])put(x-.15,z,k=>P.rower(k),{yaw,d:z>-10?2:1});
for(const [z,d] of [[-1.6,2],[-3.4,2],[-5.2,2],[-7.0,1],[-8.8,1],[-10.6,1]])put(-9.45,z,k=>P.bike(k),{yaw:Math.PI/2-.12,d});
put(-9.95,1.5,k=>P.waterPoint(k),{yaw:Math.PI/2,d:2});
put(-9.75,4.4,k=>P.kettleRack(k),{yaw:Math.PI/2,d:2});
{ const k=part('rear',2);P.gymMat(k,[-7.35,FLOOR+.01,4.1],1.25,2.4,'#2c5a60',.12);P.gymMat(k,[-7.6,FLOOR+.01,7.0],1.25,2.4,'#a97a32',-.08);
  P.matRoll(k,[-6.25,FLOOR+.075,3.2],.075,.62,'#33393b',[0,0,1]);P.towels(k,[-9.9,FLOOR+.56,7.9],5,Math.PI/2);P.towelStack(k,[-10.7,FLOOR+.56,6.6],4);
  P.ball(k,[-9.6,FLOOR,9.7],.34,'#37595c');P.ball(k,[-8.8,FLOOR,10.4],.29,'#9a7440'); }
put(-9.8,-13.4,k=>P.ballRack(k),{yaw:Math.PI/2,d:1});put(-9.7,-16.2,k=>P.plant(k,{h:1.5,seed:21,leaves:18}),{});
put(-9.6,-19.8,k=>P.kettleRack(k),{yaw:Math.PI/2,d:0});put(-9.7,-24.2,k=>P.plyo(k,[[.76,.61,.51],[.61,.45,.45]]),{yaw:1.2,d:1});
{ const k=part('left',2);P.towelStack(k,[-10.72,FLOOR+.56,-2.6],3);P.bottle(k,[-10.7,FLOOR+.56,-4.4],'#b9842f',.25);P.bottle(k,[-4.72,FLOOR,-7.9],'#4f7a78',.25); }
// Farther on: a second rig, rows of rowers and bikes, benches, a corner of plants.
put(-6.6,-41,k=>P.gantry(k,7.6,-7.6,[-6,-3,0,3,6],BAG_PIVOT-FLOOR+.03),{d:0});
for(let i=0;i<5;i++){const b=new Kit(0);P.heavyBag(b,[C.walnut,'#2c4a4e','#8a642e','#5e3f2b','#2c4a4e'][i]);part('ahead',0).add(b,{x:-6.6,y:BAG_PIVOT,z:-47+i*3});}
for(let i=0;i<5;i++)put(-4.1,-26.4-i*3.1,k=>P.rower(k),{yaw:.03*i-.05,d:i?0:1});
for(let i=0;i<7;i++)put(-9.45,-28.6-i*2.1,k=>P.bike(k),{yaw:Math.PI/2-.12,d:0});
for(const [x,z,s] of [[-9.6,-46.5,31],[-4.9,-51.5,33],[-9.5,-60,35]])put(x,z,k=>P.plant(k,{h:1.8,seed:s,leaves:18}),{d:0,scale:1.1});
for(let i=0;i<4;i++)put(-4.6,-55-i*3,k=>P.weightBench(k),{yaw:.1*(i%2),d:0});

// ---- The far end: ropes, climbing wall, tribune, end window --------------------------------------
{ const k=part('ahead',0);
  for(let i=0;i<5;i++){const x=-9.6+i*1.05,z=-66.5+(i%2)*1.2;k.owner=9;k.tube(Array.from({length:6},(_,j)=>[x,lerp(7.6,.35,j/5),z]),.045,m('#c0a173','rope'),5);k.lathe([[.0,0],[.09,.03],[.09,.16],[0,.2]],[x,.2,z],m('#3a3126','rope'),6);k.owner=0;}
  k.box(5.4,.16,.16,[-7.5,7.66,-66],deep,{bottom:true});
  // Climbing wall: folded plywood facets, a petrol band and ochre holds.
  const W=[[7.7,-75.8],[7.45,-71.4],[8.1,-68.2],[7.5,-64.4],[9.6,-63.6],[11.2,-64.3],[13,-63.8]],lean=[.0,.55,.15,.75,.35,.8,.2],tone=['#cbb48f','#2f5a5e','#c3a87e','#d0c6b2','#b8893f','#c9b089'];
  for(let i=0;i+1<W.length;i++){
    const [xa,za]=W[i],[xb,zb]=W[i+1],nx=-(za-zb),nz=(xb-xa),l=Math.hypot(nx,nz),o=[nx/l*1,0,nz/l*1],side=o[2]>0||o[0]<0?1:-1;
    for(let j=0;j<4;j++){const h0=j*2.25,h1=h0+2.25,f=t=>.55*Math.sin(t*1.9+i)*.5+lean[i]*t/9,p=(x,z,h)=>[x+o[0]*side*f(h),FLOOR+h,z+o[2]*side*f(h)];
      k.flat([p(xa,za,h0),p(xb,zb,h0),p(xb,zb,h1),p(xa,za,h1)],m(tone[(i+j*2)%6],'panel'),[o[0]*side,0,o[2]*side],[[0,h0],[l,h0],[l,h1],[0,h1]]);
      for(let q=0;q<4;q++){const u=.15+.7*random(),h=lerp(h0,h1,random()),a=p(lerp(xa,xb,u),lerp(za,zb,u),h);k.box(between(.16,.34),between(.12,.24),between(.16,.3),[a[0]+o[0]*side*.06,a[1],a[2]+o[2]*side*.06],m(pick(['#c08a35','#24464b','#e0d8c6','#8a4b2c']),'rubber'),{roll:random(),yaw:random(),bottom:true});}
    }
  }
  k.box(5.6,.40,6,[10.2,FLOOR+.2,-61.0],m('#2b4d52','leather',.5),{bevel:.05});
  // Tribune: eight oak tiers, a stair up the middle, cushions left lying about.
  const T0=TRACK.end-1.2,run=1.02,rise=.44,half=7.15;
  for(let i=0;i<8;i++){
    const z=T0-i*run,y=FLOOR+(i+1)*rise;
    for(const s of [-1,1]){k.box(half-1.15,.09,run+.06,[s*(half+1.15)/2,y-.045,z-run/2],i%2?oak:glulam,{bottom:true});k.box(half-1.15,rise,.05,[s*(half+1.15)/2,y-rise/2,z-.05],m('#7a5534','oak'));}
    for(let j=0;j<2;j++)k.box(2.26,rise/2,run/2,[0,y-rise*(.75-.5*j),z-run*(.25+.5*j)],pale);
    k.box(2*half-.2,.03,.03,[0,y-.11,z-.012],i%2?lampOff:lampOn,{bottom:true});
    for(const s of [-1,1])if((i*3+s+5)%4)k.box(.62,.11,.5,[s*between(1.8,half-1),y+.055,z-.5],m(pick([C.petrol,C.ochre,C.cream]),'cloth'),{bevel:.03,yaw:between(-.2,.2)});
  }
  const topY=FLOOR+8*rise,zt=T0-8*run;
  k.box(2*half,.12,zt-HALL.end,[0,topY-.06,(zt+HALL.end)/2],oak);
  for(const s of [-1,1]){k.box(.20,topY-FLOOR+.95,9.2,[s*(half+.1),(topY+FLOOR)/2-.2,T0-4.6],walnut,{along:2});k.box(.08,.06,9.4,[s*(half+.1),topY+.98,T0-4.7],oak,{pitch:0});}
  // End wall with a tall window; slender oak fins every metre stand before the panes.
  const E=HALL.end,wx=7.0,w0=topY+.35,w1=9.35;
  for(const [a,b] of [[HALL.left-.2,-wx],[wx,HALL.right+.2]])k.sheet((u,v)=>[lerp(a,b,u),lerp(FLOOR,11.8,v),E],3,4,board,(u,v)=>[lerp(a,b,u),lerp(0,12,v)],[0,0,1]);
  k.sheet((u,v)=>[lerp(-wx,wx,u),lerp(w1,11.8,v),E],4,1,board,(u,v)=>[lerp(-wx,wx,u),v*2.4],[0,0,1]);k.sheet((u,v)=>[lerp(-wx,wx,u),lerp(FLOOR,w0,v),E],4,1,board,(u,v)=>[lerp(-wx,wx,u),v*3],[0,0,1]);
  for(let i=0;i<=14;i++)k.box(i%7?.07:.16,w1-w0,.34,[-wx+i,(w0+w1)/2,E+.05],i%7?beam:deep,{along:1});
  for(const y of [w0,6.5,w1])k.box(2*wx+.2,.14,.30,[0,y,E+.02],beam,{bottom:true});
  k.box(2*wx+.6,.05,.9,[0,w0-.10,E+.5],oak,{bottom:true});
  for(const s of [-1,1])k.add((()=>{const q=new Kit(0);P.plant(q,{h:2.2,seed:40+s,leaves:18,r:.4,wide:.2});return q;})(),{x:s*6.2,y:topY,z:E+1.6,scale:1.2});
}

// ---- Entrance behind the player ------------------------------------------------------------------
{ const k=part('rear',2),z=HALL.back;
  const dw=1.75,dh=4.35;
  // Board-marked concrete around a timber door, tessellated so the light can fall off across it.
  k.detail=1;
  k.sheet((u,v)=>[lerp(HALL.left-.2,-dw-.2,u),lerp(FLOOR,11.8,v),z],6,7,board,(u,v)=>[lerp(-11,-2,u),lerp(0,12,v)],[0,0,-1]);
  k.sheet((u,v)=>[lerp(dw+.2,HALL.right+.2,u),lerp(FLOOR,11.8,v),z],7,7,board,(u,v)=>[lerp(2,13,u),lerp(0,12,v)],[0,0,-1]);
  k.sheet((u,v)=>[lerp(-dw-.2,dw+.2,u),lerp(FLOOR+dh+.1,11.8,v),z],3,4,board,(u,v)=>[lerp(-2,2,u),lerp(4.4,12,v)],[0,0,-1]);k.detail=2;
  for(const s of [-1,1]){k.box(.24,dh+.24,.62,[s*(dw+.10),FLOOR+(dh+.24)/2,z-.05],deep,{bevel:.02,along:1});}
  k.box(2*dw+.44,.26,.62,[0,FLOOR+dh+.12,z-.05],deep,{bevel:.02,bottom:true});
  k.box(4.6,.10,1.7,[0,FLOOR+dh+.52,z-.85],deep,{bevel:.02,bottom:true});k.box(4.3,.02,1.4,[0,FLOOR+dh+.465,z-.85],oak,{bottom:true});for(const s of [-1,1])k.bar([s*2.0,FLOOR+dh+.55,z-1.55],[s*2.0,FLOOR+dh+1.9,z],.02,deep,5);
  for(const x of [-1.2,0,1.2])k.lathe([[0,-.012],[.065,-.012],[.075,0]],[x,FLOOR+dh+.465,z-.85],lampOn,10);
  for(const s of [-1,1]){ // Two leaves of upright oak planks with long pulls.
    for(let i=0;i<5;i++)k.box(dw/5-.012,dh-.04,.075,[s*(i+.5)*dw/5,FLOOR+dh/2,z-.10-(i%2)*.012],m(['#9b6d43','#a67a4c','#8f623b','#b08455','#996b40'][(i*2+(s>0?1:0))%5],'oak'),{bevel:.012,along:1});
    k.box(.05,2.3,.05,[s*.17,FLOOR+1.55,z-.27],m('#9a7640','chrome'),{bevel:.014,along:1});for(const y of [.7,2.4])k.bar([s*.17,FLOOR+y,z-.13],[s*.17,FLOOR+y,z-.27],.012,chrome,6);
    k.box(dw-.06,.22,.02,[s*dw/2,FLOOR+.13,z-.15],m('#8d8f8e','chrome'),{bevel:.004});
  }
  // Relief: four runners in shallow concrete, over a long bench with bags and hooks.
  for(const [x,y,s,ph] of [[-3.55,3.3,1.42,.2],[-5.55,3.36,1.40,-.6],[-7.5,3.34,1.42,.9],[-9.35,3.38,1.36,-.1]]){const r=new Kit(2);P.runner(r,{x:0,y:0,s,flip:1,phase:ph,mat:m('#a39d93','concrete',.02)});for(let i=2;i<r.pos.length;i+=3){r.pos[i]*=.42;r.nor[i]*=1.6;const l=Math.hypot(r.nor[i-2],r.nor[i-1],r.nor[i]);for(const o of [2,1,0])r.nor[i-o]/=l;}k.add(r,{x,y,z});}
  k.box(7.6,.05,.07,[-6.4,3.22,z-.03],m('#a39d93','concrete',.02),{bevel:.02,bottom:true});
  put(-6.4,16.35,k=>P.bench(k,5.4),{d:2});k.box(5.6,.12,.05,[-6.4,FLOOR+1.72,z-.03],oak,{bevel:.012,bottom:true});for(let i=0;i<9;i++)k.lathe([[.012,0],[.012,.10],[.024,.11],[.024,.125],[0,.13]],[-8.9+i*.62,FLOOR+1.72,z-.05],black,7,{axis:[0,0,-1]});
  put(-7.9,16.3,k=>P.duffel(k,C.petrol,.62),{y:FLOOR+.46,yaw:.1});put(-6.9,16.32,k=>P.duffel(k,'#a4752f',.52),{y:FLOOR+.46,yaw:-.12});put(-4.9,15.75,k=>P.duffel(k,'#4b4f50',.60),{yaw:.5});P.towelStack(k,[-5.7,FLOOR+.46,16.35],3);
  // Towels on the hooks.
  for(const [i,t] of [[1,'#d8d0bf'],[4,'#5b7d80'],[7,'#c4954a']])k.sheet((u,v)=>[-8.9+i*.62+(u-.5)*(.10+.16*v),FLOOR+1.70-.62*v,z-.14-.03*Math.cos(u*9)*v],6,3,m(t,'cloth'),(u,v)=>[u*.4,v*.6],[0,0,-1]);
  // Clock without digits.
  const cx=4.6,cy=5.6,f=z-.10;k.lathe([[0,.0],[.80,.0],[.86,.03],[.86,.10],[.80,.12],[.78,.06],[0,.06]],[cx,cy,z-.0],m('#24302f','steel'),40,{axis:[0,0,-1],crease:.5});k.lathe([[.775,.0],[0,.0]],[cx,cy,z-.063],m('#ddd6c7','plaster'),40,{axis:[0,0,-1]});
  for(let i=0;i<12;i++){const a=i*Math.PI/6,l=i%3?.09:.17;k.box(i%3?.022:.036,l,.012,[cx+Math.sin(a)*(.70-l/2),cy+Math.cos(a)*(.70-l/2),z-.070],black,{roll:a,bevel:.002,bottom:true});}
  for(const [a,l,w] of [[-1.02,.40,.040],[.52,.60,.028]])k.box(w,l,.012,[cx+Math.sin(a)*l*.42,cy+Math.cos(a)*l*.42,z-.080],black,{roll:-(-a),bevel:.003,bottom:true});k.lathe([[.045,0],[.045,.02],[0,.022]],[cx,cy,z-.08],m(C.ochre,'steel'),12,{axis:[0,0,-1]});void f;
  put(3.1,15.9,k=>P.plant(k,{h:1.9,seed:51,leaves:24,wide:.13,r:.3}),{d:2});put(5.3,15.6,k=>P.bench(k,1.8,walnut),{d:2,yaw:0});
  // Two quiet ring lamps over the entrance.
  for(const [x,y,zz,r] of [[-4.9,6.5,11.6,1.05],[4.4,6.8,12.0,1.05]]){const q=part('rear-roof',2);q.lathe([[r-.05,-.03],[r+.05,-.03],[r+.055,.05],[r-.055,.05],[r-.05,-.03]],[x,y,zz],black,40,{crease:.4});q.lathe([[r-.035,-.034],[r+.035,-.034]],[x,y,zz],m('#ffdcb0','lamp',.8),40);for(let i=0;i<3;i++){const a=i*2.094;q.bar([x+r*Math.sin(a),y+.04,zz+r*Math.cos(a)],[x,y+1.6,zz],.007,black,3);}q.bar([x,y+1.6,zz],[x,pitch(x),zz],.01,black,3);}
}
{ // Pennants sag across the entrance hall.
  const k=part('pennants',2),a=[-10.7,7.3,8.2],b=[7.2,7.0,12.6],N=26,on=t=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)-1.15*4*t*(1-t),lerp(a[2],b[2],t)];
  k.tube(Array.from({length:25},(_,i)=>on(i/24)),.009,m('#c9bfa9','rope'),3);const d=[b[0]-a[0],b[2]-a[2]],l=Math.hypot(...d),ux=d[0]/l,uz=d[1]/l;
  for(let i=0;i<N;i++){const c=on((i+.5)/N),w=.21,mat=m([C.petrol,C.cream,C.ochre,'#7b9494','#8a4b2c'][i%5],'flag');for(const s of [1,-1]){const p=(e,h)=>[c[0]+ux*e*w,c[1]-h,c[2]+uz*e*w];
    k.flat([p(-1,.02),p(1,.02),p(.5,.30),p(0,.56),p(-.5,.30)],mat,[uz*s,0,-ux*s],[[-1,0],[1,0],[.5,.5],[0,1],[-.5,.5]]);}}
}

// ---- Terrace over the water ----------------------------------------------------------------------
{ const deckMat=m('#9a8c79','oak'),x0=HALL.left-.25,x1=TERRACE.edge;
  for(const [z0,z1,n,name] of [[17,5,3,'rear'],[5,-27.5,8,'left'],[-27.5,-90,8,'ahead']]){
    part(name,1).sheet((u,v)=>[lerp(x0,x1,u),TERRACE.y,lerp(z0,z1,v)],3,n*2,deckMat,(u,v)=>[(z0-z1)*v,lerp(x0,x1,u)],[0,1,0]);
    const k=part(name,1);k.box(.22,.34,z0-z1,[x1-.02,TERRACE.y-.05,(z0+z1)/2],m('#8b877e','concrete',.02),{bevel:.02});
    k.box(.10,.055,z0-z1,[x1,TERRACE.y+1.16,(z0+z1)/2],m('#b18a5e','oak'),{bevel:.016,bottom:true});
  }
  for(let z=16;z>-88;z-=2){const k=part(zone(-16,z),0);k.box(.05,1.15,.05,[x1,TERRACE.y+.58,z],deep,{along:1});}
  let i=0;for(let z=12.6;z>-80;z-=7.4,i++){
    const d=detail(-15,z);put(-15.35,z,k=>{k.box(3.3,.50,.70,[0,.25,0],m('#a29d94','concrete',.05),{bevel:.03});const g=new Kit(d);P.grasses(g,3.0,.46,d>1?64:d?44:22,i+1);k.add(g,{y:.46});},{yaw:Math.PI/2,y:TERRACE.y,d:Math.min(1,d)});
    if(z-3.7>-60)put(-14.95,z-3.7,k=>P.bench(k,2.3,m('#a58a67','oak')),{yaw:Math.PI/2,y:TERRACE.y,d:Math.min(1,d)});
    put(-12.15,z-1.9,k=>{k.box(.11,1.06,.11,[0,.53,0],deep,{bevel:.012});k.box(.116,.16,.116,[0,.93,0],lampOn,{});},{y:TERRACE.y,d:Math.min(1,d)});
  }
}

// ---- What the sun meets on the floor ---------------------------------------------------------------
// A tessellated floor carries bounced light while tracing; the visible one is laid at run time.
const floorKit=new Kit(0);
for(const [x0,x1,hex,kind] of [[HALL.left,-TRACK.half,'#a7a298','concrete'],[-TRACK.half,TRACK.half,'#2c3336','rubber'],[TRACK.half,7.7,'#a7a298','concrete'],[7.7,R,'#3a3d3d','rubber']])
  floorKit.sheet((u,v)=>[lerp(x0,x1,u),FLOOR,lerp(HALL.back,HALL.end,v)],Math.round((x1-x0)/1.1),96,m(hex,kind),undefined,[0,1,0]);
// Everything beyond the walls that must stop light but is never drawn.
const hull=new Kit(0);hull.box(26,.1,108,[1,11.75,-36],white,{bottom:true});hull.box(.1,13,108,[R+.12,5.5,-36],white);hull.box(26,.1,108,[1,-.6,-36],black);hull.box(26,13,.1,[1,5.5,HALL.back+.12],white);
hull.box(CANOPY.out,.02,106,[L-CANOPY.out/2,CANOPY.y+.24,-36],glulam,{bottom:true});
for(const s of [-1,1])hull.sheet((u,v)=>[lerp(s*SKY,s<0?L-.4:R+.4,u),pitch(lerp(s*SKY,s<0?L-.4:R+.4,u))+.34,lerp(18,-90,v)],4,1,white,undefined,[0,1,0]);

const kits=[...Object.values(parts),floorKit,hull],scene=soup(kits),frontSoup=(()=>{front.detail=0;for(const s of [-1])front.sheet((u,v)=>[lerp(s*SKY,L-.4,u),pitch(lerp(s*SKY,L-.4,u))+.3,lerp(18,-90,v)],3,1,white,undefined,[0,1,0]);front.box(26,.1,108,[1,11.75,-36],white,{bottom:true});return soup([front]).tri;})();
const started=Date.now(),clock=()=>((Date.now()-started)/1000).toFixed(0)+' s';
console.log('placed',Object.entries(parts).map(([n,k])=>n+' '+k.idx.length/3).join(', '),'world',scene.tri.length/9);

// ---- Faces nobody can see ---------------------------------------------------------------------------
{ const world=new Tracer(scene.tri),eyes=[[0,1.62,0],[-2.3,1.5,.9],[2.3,1.5,.9],[-1.5,1.8,-2],[1.5,1.8,-2],[0,2.3,.8],[0,.75,-.6],[-2.6,1.2,2.6],[2.6,1.2,2.6],[0,1.6,3]];
  let kept=0,all=0;
  for(const [name,k] of Object.entries(parts)){
    if(name==='bags'||name==='pennants')continue;const out=[];all+=k.idx.length/3;
    for(let t=0;t<k.idx.length;t+=3){
      const v=[0,1,2].map(j=>k.point(k.idx[t+j])),[a,b,c]=v,e=b.map((x,j)=>x-a[j]),f=c.map((x,j)=>x-a[j]),n=[e[1]*f[2]-e[2]*f[1],e[2]*f[0]-e[0]*f[2],e[0]*f[1]-e[1]*f[0]],l=Math.hypot(...n);if(l<1e-9)continue;
      // Walls behind panels show through slivers too thin to sample, so plaster always stays.
      if([KIND.leaf,KIND.plaster].includes(k.kind[k.idx[t]])||k.own[k.idx[t]]){out.push(...k.idx.slice(t,t+3));kept++;continue;}
      const near=Math.min(...v.map(p=>Math.hypot(p[0],p[1]-1.6,p[2]))),size=Math.max(Math.hypot(...e),Math.hypot(...f),Math.hypot(...c.map((x,j)=>x-b[j]))),q=Math.max(2,Math.min(12,Math.ceil(size/near/.02)));let seen=false;
      search:for(const o of eyes){
        if(n[0]*(o[0]-a[0])+n[1]*(o[1]-a[1])+n[2]*(o[2]-a[2])<=0)continue;
        for(let u=0;u<q;u++)for(let w=0;u+w<q;w++){const s=(u+1/3)/q,g=(w+1/3)/q,p=[0,1,2].map(j=>a[j]+e[j]*s+f[j]*g+n[j]/l*.004),d=o.map((x,j)=>x-p[j]),r=Math.hypot(...d);
          if(world.cast(p[0],p[1],p[2],d[0]/r,d[1]/r,d[2]/r,r-.01,true)>=r-.01){seen=true;break search;}}
      }
      if(seen){out.push(...k.idx.slice(t,t+3));kept++;}
    }
    k.shown=out;
  }
  console.log('visible',kept,'of',all,clock());
}

// ---- Light ------------------------------------------------------------------------------------------
const lamps=[],WARM=[1,.70,.40],GLOW=[1,.62,.30];
for(let i=0;i<FRAMES-1;i++){
  const mid=bayMid(i),lit=i%2===0;if(mid<HALL.end)continue;
  if(lit)for(const s of [-1,1])for(const e of [-.72,0,.72])lamps.push({at:[s*PENDANT.x,PENDANT.y-.03,mid+e*PENDANT.half],power:12.5*(mid<-60?.6:1),reach:16,aim:[0,-1,0],spread:.05,focus:3,tint:WARM,clear:.05});
}
for(let i=-1;i<bays;i++)if(i%2||i<6)for(const e of [-1.6,0,1.6]){const mid=i<0?16:bayMid(i);lamps.push({at:[8.9,G.soffit-.05,mid+e],power:1.45,reach:8,aim:[0,-1,0],spread:.25,tint:WARM,clear:.06});}
for(let i=0;i<bays;i+=2)lamps.push({at:[R-.40,5.95,bayMid(i)],power:1.5,reach:9,tint:GLOW,clear:.06});
for(const o of [-1.2,0,1.2])lamps.push({at:[9.1,2.38,bayMid(1)+o],power:.55,reach:6,tint:GLOW,clear:.05});
for(const x of [-1.2,0,1.2])lamps.push({at:[x,FLOOR+4.78,HALL.back-.85],power:.95,reach:9,aim:[0,-1,0],spread:.12,tint:GLOW,clear:.05});
for(const [x,y,z] of [[-4.9,6.5,11.6],[4.4,6.8,12]])for(let i=0;i<4;i++)lamps.push({at:[x+1.05*Math.sin(i*1.57),y-.09,z+1.05*Math.cos(i*1.57)],power:1.5,reach:14,aim:[0,-1,0],spread:.35,tint:WARM,clear:.06});
for(let i=0;i<8;i+=2)for(const x of [-5,-1.6,1.6,5])lamps.push({at:[x,FLOOR+(i+1)*.44-.14,TRACK.end-1.2-i*1.02+.12],power:.16,reach:5,tint:GLOW,clear:.02});
for(let z=12.6;z>-80;z-=7.4)lamps.push({at:[-12.15,TERRACE.y+.93,z-1.9],power:.45,reach:6,tint:GLOW,clear:.12});
for(const x of [-8,8.5])lamps.push({at:[x,7.4,-72],power:7,reach:20,aim:[x<0?-.2:.3,-.8,0],spread:.3,tint:WARM,clear:.05});

const sun=bearing(SUN.azimuth,SUN.elevation),rest=soup([...Object.entries(parts).map(([,k])=>k),floorKit]).tri;
// Props alone, without the sea side: its mullions come sharper from the mask.
const inner=new Float32Array(rest.length);let ni=0;
for(let i=0;i<rest.length;i+=9){const far=Math.min(rest[i],rest[i+3],rest[i+6]);if(far<HALL.left+.55&&Math.max(rest[i],rest[i+3],rest[i+6])<HALL.left+.75)continue;inner.set(rest.subarray(i,i+9),ni);ni+=9;}
const lights=new Lights(scene,frontSoup,inner.slice(0,ni),{sun,lamps,SUNLIGHT:[3.35,2.62,1.78],sunRays:draft?4:9});
// Equal corners share one point.
const memo=new Map(),unique=[],owner=new Int32Array(scene.pos.length/3).fill(-1),shown=new Uint8Array(owner.length);
for(const k of kits)for(const i of k.shown??k.idx)shown[k.base+i]=1;
for(let i=0;i<owner.length;i++){const key=[0,1,2].map(j=>scene.pos[i*3+j].toFixed(3)+scene.nor[i*3+j].toFixed(2)).join();let v=memo.get(key);if(v===undefined){v=memo.size;memo.set(key,v);unique.push(scene.pos[i*3],scene.pos[i*3+1],scene.pos[i*3+2],scene.nor[i*3],scene.nor[i*3+1],scene.nor[i*3+2]);}owner[i]=v;}
const points=Float32Array.from(unique);console.log('points',points.length/6,'lamps',lamps.length,clock());
const spread=from=>{const all=Lights.block(owner.length*8);for(let i=0;i<owner.length;i++)for(let k=0;k<8;k++)all[i*8+k]=from[owner[i]*8+k];return all;};
let last=Lights.block(owner.length*8);
last=spread(await lights.run(points,last,{rays:draft?16:40}));console.log('first bounce',clock());
last=spread(await lights.run(points,last,{rays:draft?16:64,wantSun:true}));console.log('second bounce',clock());
last=spread(await lights.run(points,last,{rays:draft?24:128,wantSun:true}));console.log('third bounce',clock());
for(const k of kits)if(k.shown)k.idx=k.shown;
await write('neogym',parts,last);

if(!process.argv.includes('--no-map')){
  const [x0,z0,w,d]=GROUND,PX=512,PZ=2048,div=draft?2:1,gx=128*2/div,gz=1024/div;
  const grid=(nx,nz)=>{const p=new Float32Array(nx*nz*6);for(let j=0;j<nz;j++)for(let i=0;i<nx;i++)p.set([x0+(i+.5)/nx*w,FLOOR+.004,z0+(j+.5)/nz*d,0,1,0],(j*nx+i)*6);return p;};
  const fine=grid(PX/div,PZ/div),mask=await lights.run(fine,last,{rays:16,mask:true}),clear=await lights.run(fine,last,{rays:16,wantSun:true});console.log('sun on the floor',clock());
  const soft=await lights.run(grid(gx,gz),last,{rays:draft?24:96});console.log('light on the floor',clock());
  const u8=v=>Math.round(255*Math.min(1,Math.max(0,v))),n=fine.length/6,sunny=Buffer.alloc(n*3),day=Buffer.alloc(gx*gz*3),night=Buffer.alloc(gx*gz*3);
  for(let i=0;i<n;i++){sunny[i*3]=u8(mask[i*8+3]);sunny[i*3+1]=u8(clear[i*8+3]);}
  for(let i=0;i<gx*gz;i++){for(let k=0;k<3;k++){day[i*3+k]=u8(Math.sqrt(soft[i*8+k]/2));night[i*3+k]=u8(Math.sqrt(soft[i*8+4+k]/2));}}
  const big=async(b,blur)=>sharp(b,{raw:{width:gx,height:gz,channels:3}}).blur(blur).resize(PX,PZ,{kernel:'cubic'}).raw().toBuffer();
  const D=await big(day,.8),N=await big(night,.8),S=await sharp(sunny,{raw:{width:PX/div,height:PZ/div,channels:3}}).resize(PX,PZ,{kernel:'cubic'}).raw().toBuffer();
  // Day: sun through the panes, sun past the equipment, bounced light. Night: lamplight in colour.
  const out=Buffer.alloc(PX*PZ*3);for(let i=0;i<PX*PZ;i++){out[i*3]=S[i*3];out[i*3+1]=S[i*3+1];out[i*3+2]=u8(Math.sqrt((D[i*3+1]/255)**2+.75*(N[i*3+1]/255)**2));}
  const raw={raw:{width:PX,height:PZ,channels:3}},dir='public/environments/neogym/';
  // Three unrelated channels: chroma subsampling would print the mullions into the bounced light.
  await sharp(out,raw).webp({lossless:true,effort:5}).toFile(dir+'floor.webp');await sharp(N,raw).webp({quality:92,smartSubsample:true}).toFile(dir+'floor-night.webp');
  console.log('maps',clock());
}
lights.close();
