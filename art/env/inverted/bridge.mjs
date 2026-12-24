// The bridge and everything people use on it, the round station at its head, and the lines beside it.
import {chamfer,circle,clamp,lerp,paint,rect,seeded} from './kit.mjs';
import {plan} from './city.mjs';
import {copper,dark,pale,shrub,steel} from './towers.mjs';

export const concrete=paint('#b4b0a6','concrete'),warm=paint('#cbc5b7','concrete'),shade=paint('#7d7c79','concrete'),timber=paint('#8a5f3c','timber'),
  rope=paint('#a9afb3','cable'),glow=paint('#ffd9a0','lamp',1),dim=paint('#ffcf92','lamp',.45),glass=paint('#8fa4b2','glass'),bark=paint('#6a5140','bark');
const greens=['#49692f','#6c8740','#36542e'].map(c=>paint(c,'leaf',0,.35));
export const EDGE=7.25,BALCONY=10.8;
/** Edge of the deck on one side, from behind the player to the station. deck.ts holds the same outline. */
export const OUT=[[EDGE,58],[EDGE,5.2],[BALCONY,3.2],[BALCONY,-5.2],[EDGE,-7.2],[EDGE,-77]];

// ---- Masts and cables ----------------------------------------------------------------
export const MAST={foot:9.55,head:8.75,top:56};
export const mastX=y=>lerp(MAST.foot,MAST.head,clamp((y+2)/58));
/** One pair of masts. `gate` adds the low portal beam that the player has just walked under. */
export function masts(gate){return k=>{
  const half=y=>[lerp(1.12,.58,clamp((y+4)/60)),lerp(1.65,.80,clamp((y+4)/60))];
  for(const s of [-1,1]){
    const ring=(y,g=0)=>{const [a,b]=half(y);return [y,chamfer(2*(a+g),2*(b+g),.34+g*.4,s*mastX(y))];},ys=[-38,-16,-1.5,3,8,14,20,26,32,38,44,50,55];
    k.loft(ys.map(y=>ring(y)),warm);
    for(const y of [2.6,14,26,38,50])k.loft([ring(y-.22,.07),ring(y+.22,.07)],steel);                     // Splice bands
    k.loft([ring(-.3,.45),ring(.35,.45),ring(.62,.12)],shade);                                            // Foot
    k.loft([ring(55,.14),ring(55.9,.14)],copper);const top=ring(55.9,.14);k.cap(top[1],55.9,copper);
    k.loft([ring(55.9,-.2),[58.6,chamfer(.5,.6,.1,s*mastX(58))]],pale);k.box(.16,2.6,.16,[s*mastX(58),59.8,0],dark,{bevel:0});
    // Cable saddles: steel boxes let into the face, with copper cheeks.
    for(let i=0;i<6;i++){const y=26+4.6*i,[a,b]=half(y);k.box(a*1.05,1.35,2*b+.55,[s*mastX(y),y,0],dark,{bevel:.04,bottom:true});k.box(a*1.25,.16,2*b+.62,[s*mastX(y),y-.76,0],copper,{bevel:0,bottom:true});}
    // A service door, its step and lamp, on the walkway side.
    const x=s*(MAST.foot-1.14);k.box(.10,2.25,1.05,[x,1.12,0],steel,{bevel:.02});k.box(.12,1.95,.80,[x-s*.03,1.0,0],dark,{bevel:.01});k.box(.16,.10,.34,[x-s*.08,2.45,0],glow,{bevel:0,bottom:true});k.box(.05,.24,.05,[x-s*.09,1.05,.26],copper,{bevel:0});
  }
  k.box(2*mastX(47)-1.4,1.5,1.0,[0,47,0],warm,{bevel:.12,bottom:true});k.box(2*mastX(47)-1.2,.18,1.12,[0,46.15,0],copper,{bevel:0,bottom:true});
  k.box(22,2.4,3.4,[0,-2.6,0],shade,{bevel:0});
  if(gate){
    const w=mastX(10)-.7;
    k.slab([[-w,8.6],[-w+1.6,9.7],[w-1.6,9.7],[w,8.6],[w,11.0],[-w,11.0]],1.5,[0,0,0],warm,{bevel:.10});
    k.box(2*w-3.4,.10,.30,[0,9.66,-.2],glow,{bevel:0,bottom:true});k.box(2*w,.20,1.72,[0,11.1,0],copper,{bevel:0,bottom:true});
    for(const x of [-4,0,4])k.box(.24,.9,1.62,[x,10.35,0],steel,{bevel:.02,bottom:true});
  }
};}
/** Stays of one pair of masts. `reach` lists the distances of the anchors; positive runs towards the player's back. */
export function stays(z,reach,lit=[]){return k=>{
  for(const s of [-1,1])for(const d of reach){
    const i=[7,11.6,16.2,20.8,25.4,30].indexOf(Math.abs(d)),y=26+4.6*i,top=[s*mastX(y),y,z+Math.sign(d)*.9],foot=[s*(EDGE+.30),.12,z+d];
    const at=t=>[0,1,2].map(q=>foot[q]+(top[q]-foot[q])*t),l=Math.hypot(...top.map((v,q)=>v-foot[q]));
    const near=Math.abs(z+d)<30;
    k.sweep([at(2.2/l),at(.5),at(1)],.145,.145,rope,{sides:near?6:4,cap:false,lift:-.0725,round:near});
    k.sweep([at(.2/l),at(2.4/l)],.28,.28,steel,{sides:near?8:5,lift:-.14});                               // Guide pipe
    k.sweep([at(2.35/l),at(2.62/l)],.37,.37,dark,{sides:near?8:5,lift:-.185});k.sweep([at(2.62/l),at(2.72/l)],.32,.32,copper,{sides:near?8:5,lift:-.16}); // Damper
    k.box(.62,.42,.95,[foot[0],.05,foot[2]],steel,{bevel:near?.04:0});k.box(.12,.5,1.15,[foot[0]-s*.22,.12,foot[2]],dark,{bevel:0});k.box(.12,.5,1.15,[foot[0]+s*.22,.12,foot[2]],dark,{bevel:0});
  }
};}

// ---- Edge ----------------------------------------------------------------------------
/** Kerb, posts and handrail from a to b along the edge of side s. The glass between them is drawn by deck.ts. */
export function railing(k,a,b,s,{step=2.05,open=false}={}){
  const A=[s*a[0],a[1]],B=[s*b[0],b[1]],dx=B[0]-A[0],dz=B[1]-A[1],l=Math.hypot(dx,dz),n=Math.max(1,Math.round(l/step)),yaw=Math.atan2(-dz,dx),fine=Math.min(Math.hypot(...A),Math.hypot(...B))<26;
  const P=(t,y,off=0)=>[A[0]+dx*t,y,A[1]+dz*t].map((v,i)=>v+(i===0?-dz/l*off:i===2?dx/l*off:0));
  k.box(l,.95,.42,P(.5,-.36,0),steel,{yaw,bevel:.04});k.box(l,.09,.30,P(.5,.155),pale,{yaw,bevel:.015});
  if(open)return;
  k.sweep([P(0,1.10),P(1,1.10)],.075,.06,copper,{sides:fine?6:4,cap:false});
  k.box(l,.035,.05,P(.5,1.085),dark,{yaw,bevel:0});
  for(let i=0;i<=n;i++){
    const p=P(i/n,0),t=.075;
    k.box(t,.93,.13,[p[0],.64,p[2]],steel,{yaw,bevel:fine?.012:0});if(fine){k.box(.17,.06,.24,[p[0],.225,p[2]],dark,{yaw,bevel:.012});for(const y of [.42,.88])k.box(.13,.07,.05,[p[0],y,p[2]],pale,{yaw,bevel:0});}
  }
}

// ---- Furniture. Fronts face +z; the ground is y=0 -------------------------------------
export function lamp(k){
  k.lathe([[.17,0],[.17,.07],[.10,.10],[.088,.9],[.062,4.3]],[0,0,0],steel,k.far?6:10);k.lathe([[.10,.98],[.112,1.03],[.10,1.10]],[0,0,0],copper,k.far?6:10);
  k.sweep([[0,4.25,0],[0,4.62,.10],[0,4.86,.42],[0,4.93,1.25]],.085,.055,steel,{sides:k.far?4:6});
  k.box(.24,.07,.92,[0,4.93,1.15],dark,{bevel:.02,bottom:true});k.box(.17,.025,.80,[0,4.885,1.15],glow,{bevel:0,bottom:true});
}
export function bench(k){
  for(const x of [-.78,.78]){k.box(.14,.40,.46,[x,.20,0],warm,{bevel:.02});k.box(.05,.52,.06,[x,.66,-.235],steel,{bevel:.01,pitch:-.18});}
  const n=k.far?2:5;for(let i=0;i<n;i++)k.box(2.05,.045,.44/n-.018,[0,.425,-.18+(i+.5)*.44/n-.03],timber,{bevel:.010});
  for(const [y,z] of k.far?[[.74,-.26]]:[[.60,-.235],[.72,-.255],[.84,-.275]])k.box(2.05,k.far?.3:.085,.035,[0,y,z],timber,{bevel:.010,pitch:-.18});
  if(!k.far)for(const x of [-.78,.78])k.box(.05,.05,.5,[x,.395,0],steel,{bevel:0});
}
/** Loose leaf blades over the rounded masses break their outline. */
function foliage(k,at,r,n,random,tone){
  for(let i=0;i<n;i++){
    const h=1-(i+.5)/n*1.62,a=i*2.39996+random()*.5,c=Math.sqrt(Math.max(0,1-h*h)),o=[c*Math.cos(a),h,c*Math.sin(a)],w=(k.far?.25:.17)*(.8+.6*random())*(.6+.5*r),b=o.map((v,q)=>at[q]+v*r*(.80+.14*random())*(q===1?.86:1)),t=random()*6.28;
    const u=[Math.cos(t),-.25-.5*random(),Math.sin(t)],s=[-u[2],.25*(random()-.5),u[0]],tip=b.map((v,q)=>v+u[q]*w*1.5+o[q]*w*.7),L=b.map((v,q)=>v+u[q]*w*.7+s[q]*w*.55+o[q]*w*.5),R=b.map((v,q)=>v+u[q]*w*.7-s[q]*w*.55+o[q]*w*.5);
    const m={...tone,seed:random()};
    const e=[0,1,2].map(q=>L[q]-b[q]),f=[0,1,2].map(q=>tip[q]-b[q]),out=(e[1]*f[2]-e[2]*f[1])*o[0]+(e[2]*f[0]-e[0]*f[2])*o[1]+(e[0]*f[1]-e[1]*f[0])*o[2],tint=(.62+.30*(h*.5+.5))*(.80+.45*random());
    for(const v of out>0?[b,L,tip,b,tip,R]:[b,tip,L,b,R,tip])k.vertex(v,[o[0],o[1]*.8+.25,o[2]],m,[0,0],tint);
  }
}
export function planter(tall,seed=1){return k=>{
  const random=seeded(300+seed);
  k.loft([[0,chamfer(2.1,1.0,.10)],[.56,chamfer(2.3,1.16,.12)]],warm);k.cap(chamfer(2.3,1.16,.12),.56,warm,{inner:chamfer(2.06,.92,.10)});k.cap(chamfer(2.06,.92,.10),.50,paint('#3b3027','bark'));
  if(!k.far)k.loft([[.07,chamfer(2.16,1.05,.10)],[.11,chamfer(2.17,1.06,.10)]],copper);
  for(const x of [-.72,.74]){shrub(k,[x,.66,.04],.31,greens[2],random,.8,k.far?5:7,3);foliage(k,[x,.68,.04],.40,k.far?9:52,random,greens[1]);}
  if(!tall){shrub(k,[0,.70,-.05],.36,greens[2],random,.8,k.far?5:7,3);foliage(k,[0,.72,-.05],.48,k.far?10:58,random,greens[0]);return;}
  k.sweep([[0,.45,0],[.05,1.2,.03],[-.03,1.9,0],[.04,2.5,0]],t=>.14-.05*t,t=>.14-.05*t,bark,{sides:k.far?4:7,cap:false});
  if(!k.far)for(const [x,y,z] of [[.55,2.7,.1],[-.5,2.6,-.2]])k.sweep([[0,1.75,0],[x*.55,2.2,z*.5],[x,y,z]],.06,.06,bark,{sides:5,cap:false});
  for(const [x,y,z,r] of [[0,3.25,0,.86],[.62,2.78,.14,.62],[-.60,2.72,-.18,.66],[.05,2.75,.55,.55],[0,2.82,-.55,.56]].slice(0,k.far?3:5)){shrub(k,[x,y,z],r*(k.far?.86:.76),greens[2],random,.86,k.far?6:9,k.far?3:5);foliage(k,[x,y,z],r*1.06,Math.round((k.far?34:118)*r),random,greens[(y>3)?1:0]);}
};}
export function viewer(k){ // A coin-less telescope for two eyes.
  k.lathe([[.24,0],[.24,.05],[.09,.10],[.07,1.05],[.11,1.12]],[0,0,0],steel,10);k.box(.34,.22,.40,[0,1.30,0],pale,{bevel:.05,bottom:true,pitch:.08});
  for(const x of [-.085,.085]){k.sweep([[x,1.27,.18],[x,1.22,.44]],.12,.12,dark,{sides:8});k.sweep([[x,1.30,-.18],[x,1.33,-.27]],.07,.07,copper,{sides:8});}
  for(const x of [-.21,.21])k.box(.05,.26,.05,[x,1.24,-.10],copper,{bevel:.01});k.box(.75,.09,.45,[0,.045,-.40],shade,{bevel:.02});
}
/** Coffee stand under an awning. The counter faces +z. */
export function kiosk(k){
  const cream=paint('#d9d2c2','steel'),slate=paint('#46525c','steel'),stripe=[paint('#e3ddcf','cloth'),paint('#51626e','cloth')];
  k.box(2.9,.12,2.3,[0,.06,0],shade,{bevel:.03});
  for(const x of [-1.32,1.32])for(const z of [-1.0,1.0])k.box(.12,2.55,.12,[x,1.38,z],slate,{bevel:.015});
  k.box(2.62,2.4,.08,[0,1.32,-1.0],slate,{bevel:0});for(const x of [-1.32,1.32]){k.box(.06,1.0,1.9,[x,.62,0],slate,{bevel:0});k.box(.05,1.2,1.9,[x,1.90,0],glass,{bevel:0});}
  k.box(2.62,.95,.10,[0,.60,1.0],cream,{bevel:.02});for(let i=0;i<9;i++)k.box(.05,.80,.03,[-1.16+i*.29,.60,1.06],timber,{bevel:0});
  k.box(2.86,.06,.62,[0,1.10,1.02],timber,{bevel:.012});
  k.box(3.2,.14,2.7,[0,2.72,.05],slate,{bevel:.03,bottom:true});k.box(3.24,.05,2.74,[0,2.66,.05],copper,{bevel:0,bottom:true});k.box(2.2,.03,.10,[0,2.62,.72],glow,{bevel:0,bottom:true});
  for(let i=0;i<8;i++){const x=-1.4+i*.35,m=stripe[i%2];k.quad([x,2.62,1.36],[x+.35,2.62,1.36],[x+.35,2.26,2.12],[x,2.26,2.12],m,undefined,[0,1,.5]);k.quad([x,2.26,2.12],[x+.35,2.26,2.12],[x+.35,2.10,2.12],[x,2.10,2.12],m,undefined,[0,0,1]);k.quad([x,2.61,1.36],[x+.35,2.61,1.36],[x+.35,2.25,2.11],[x,2.25,2.11],{...m,light:.12},undefined,[0,-1,-.5]);}
  for(const y of [1.45,1.85,2.2])k.box(2.4,.035,.26,[0,y,-.82],timber,{bevel:0,bottom:true});
  const random=seeded(9);for(const y of [1.47,1.87,2.22])for(let i=0;i<9;i++)if(random()<.8){const h=.10+.13*random();k.box(.12+.06*random(),h,.12,[-1.08+i*.27,y+h/2,-.80],[cream,copper,dark,warm][Math.floor(random()*4)],{bevel:0});}
  k.box(.60,.42,.40,[-.72,1.35,.55],pale,{bevel:.04});k.box(.52,.05,.12,[-.72,1.40,.78],dark,{bevel:0});k.lathe([[.08,0],[.10,.24],[0,.26]],[.35,1.13,.95],copper,8);for(let i=0;i<4;i++)k.lathe([[.035,0],[.045,.09]],[.62+i*.12,1.13,.98],warm,6);
  k.box(2.62,2.4,.02,[0,1.32,-.95],{...timber,light:.10},{bevel:0});
}
export function stools(k){for(const [x,z] of [[0,0],[.75,.3]]){k.lathe([[.22,0],[.20,.03],[.03,.05],[.03,.66]],[x,0,z],steel,8);k.lathe([[.17,.66],[.18,.72],[0,.74]],[x,0,z],timber,10);}}
export function windsock(k){
  k.lathe([[.14,0],[.14,.06],[.05,.10],[.032,4.6]],[0,0,0],pale,8);k.box(.05,.05,.5,[0,4.55,.2],steel,{bevel:0});
  const m=[paint('#e8e4da','cloth',0,.8),paint('#a5673c','cloth',0,.8)],n=10,P=(u,v)=>{const a=v/n*6.2832,r=.24-.12*u;return [Math.cos(a)*r,4.50-.50*u*u+Math.sin(a)*r,.45+u*2.0];};
  for(let i=0;i<5;i++)for(let j=0;j<n;j++){const q=[P(i/5,j),P(i/5,j+1),P((i+1)/5,j+1),P((i+1)/5,j)],a=(j+.5)/n*6.2832,o=[Math.cos(a),Math.sin(a),.1];k.quad(...q,{...m[i%2],sway:i/5*.8},[[i/5,j/n],[i/5,(j+1)/n],[(i+1)/5,(j+1)/n],[(i+1)/5,j/n]],o);k.quad(...q,{...m[i%2],sway:i/5*.8},[[i/5,j/n],[i/5,(j+1)/n],[(i+1)/5,(j+1)/n],[(i+1)/5,j/n]],o.map(v=>-v));}
}
/** The painters' cradle hangs outside the edge from two davits. Local x runs along the bridge, +z points outwards. */
export function cradle(k){
  for(const x of [-1.6,1.6]){k.sweep([[x,0,-.55],[x,2.3,-.50],[x,2.75,-.1],[x,2.8,1.15]],.13,.13,steel,{sides:6});k.box(.42,.14,.75,[x,.07,-.55],dark,{bevel:.02});k.lathe([[.10,-.06],[.13,0],[.10,.06]],[x,2.68,1.10],copper,8);k.sweep([[x,2.65,1.12],[x,.62,1.12]],.03,.03,dark,{sides:4,cap:false});}
  k.box(3.9,.08,.95,[0,-.42,1.12],pale,{bevel:.02});for(const y of [.06,.55])for(const z of [.66,1.58])k.box(3.9,.05,.05,[0,y,z],copper,{bevel:0,bottom:true});
  for(const x of [-1.93,-.65,.65,1.93])for(const z of [.66,1.58])k.box(.05,1.0,.05,[x,.08,z],copper,{bevel:0});for(const x of [-1.93,1.93])k.box(.05,.05,.95,[x,.55,1.12],copper,{bevel:0});
  k.box(3.8,.20,.03,[0,-.28,.68],pale,{bevel:0});k.box(.62,.34,.36,[-.9,-.20,1.12],paint('#7b4a2c','steel'),{bevel:.03});for(const x of [.4,.75])k.lathe([[.13,0],[.15,.30],[.12,.31]],[x,-.38,1.2],pale,8);k.box(.35,.42,.25,[1.5,.2,1.12],steel,{bevel:.03});
}
export function cabinet(k){k.box(.72,1.15,.42,[0,.60,0],steel,{bevel:.03});k.box(.62,1.0,.02,[0,.61,.215],pale,{bevel:0});k.box(.04,.18,.03,[.22,.65,.235],copper,{bevel:0});for(let i=0;i<4;i++)k.box(.4,.025,.02,[-.05,.24+i*.06,.232],dark,{bevel:0});}

// ---- The station where both worlds meet ------------------------------------------------
export const STATION={z:-92,r:12.2};
export function station(k){
  const R=STATION.r,z=STATION.z,ang=i=>i/32*Math.PI*2,front=i=>{const a=((i%32)+32)%32;return a<2||a>=30;},back=i=>Math.abs(((i%32)+32)%32-16)<2;
  // Three round steps lift the hall off the deck.
  k.lathe([[17.0,-.02],[17.0,.14],[16.5,.14],[16.5,.30],[16.0,.30],[16.0,.46],[13.4,.46]],[0,0,z],warm,56,{facet:true});
  k.cap(circle(16.0,40,0,z),.455,shade);
  // Hall: columns, tall panes between them, and a deep round roof.
  for(let i=0;i<32;i+=2)if(!front(i)&&!front(i-1)){const a=ang(i);k.lathe([[.34,0],[.34,.3],[.24,.42],[.20,7.2],[.40,7.8]],[Math.sin(a)*R,.46,z+Math.cos(a)*R],warm,8);}
  for(let i=0;i<32;i++){
    if(front(i)||back(i))continue;const a=ang(i),b=ang(i+1),r=R-.9,p=[Math.sin(a)*r,z+Math.cos(a)*r],q=[Math.sin(b)*r,z+Math.cos(b)*r],o=[Math.sin((a+b)/2),0,Math.cos((a+b)/2)];
    k.quad([p[0],.5,p[1]],[q[0],.5,q[1]],[q[0],8.2,q[1]],[p[0],8.2,p[1]],glass,[[0,0],[2.2,0],[2.2,7.7],[0,7.7]],o);
    k.box(.10,7.7,.20,[p[0],4.35,p[1]],steel,{yaw:a,bevel:0});for(const y of [2.9,5.6])k.box(2.2,.09,.16,[(p[0]+q[0])/2,y,(p[1]+q[1])/2],steel,{yaw:(a+b)/2,bevel:0});
  }
  k.lathe([[11.0,8.2],[14.4,8.25],[14.9,8.5],[14.9,9.35],[14.4,9.6],[9.0,10.9]],[0,0,z],pale,56,{facet:false});k.lathe([[14.92,8.78],[15.02,8.9],[14.92,9.02]],[0,0,z],copper,56);
  k.lathe([[11.2,8.18],[11.6,8.16],[11.8,8.19]],[0,0,z],dim,40);k.cap(circle(14.4,40,0,z),8.24,warm,{up:-1,inner:circle(10.6,40,0,z)});
  // Lantern storey, then the collar that takes the tip of the tower.
  for(let i=0;i<24;i++){const a=i/24*6.2832,b=(i+1)/24*6.2832,r=8.4,p=[Math.sin(a)*r,z+Math.cos(a)*r],q=[Math.sin(b)*r,z+Math.cos(b)*r];k.quad([p[0],10.9,p[1]],[q[0],10.9,q[1]],[q[0],12.9,q[1]],[p[0],12.9,p[1]],{...dim,light:.30},undefined,[Math.sin((a+b)/2),0,Math.cos((a+b)/2)]);k.box(.14,2.1,.24,[p[0],11.9,p[1]],steel,{yaw:a,bevel:0});}
  k.lathe([[8.2,12.8],[9.4,12.9],[9.5,13.35],[8.8,13.6],[6.2,14.4]],[0,0,z],pale,40);k.lathe([[9.52,13.0],[9.62,13.12],[9.52,13.24]],[0,0,z],copper,40);
  // Portal: a thick frame with stepped copper reveals. It stays open.
  const pz=z+R+.25;
  for(const s of [-1,1]){k.box(1.25,7.3,2.3,[s*4.35,4.1,pz],warm,{bevel:.10});k.box(.22,6.6,2.0,[s*3.62,3.75,pz],copper,{bevel:.02});k.box(.30,2.6,.12,[s*4.35,3.3,pz+1.16],{...glow,light:.42},{bevel:0});k.box(1.5,.5,2.6,[s*4.35,.62,pz],shade,{bevel:.05});}
  k.box(10.6,1.5,2.5,[0,8.45,pz],warm,{bevel:.12,bottom:true});k.box(7.0,.22,2.0,[0,7.62,pz],copper,{bevel:.02,bottom:true});
  // Inside: a core with lift doors, benches, a light cove.
  k.lathe([[3.5,.46],[3.5,8.2]],[0,0,z],paint('#8d8a83','concrete'),24);for(const x of [-.95,.95]){k.box(1.25,2.7,.12,[x,1.85,z+3.46],pale,{bevel:.02});k.box(.03,2.6,.14,[x,1.85,z+3.48],dark,{bevel:0});}
  k.box(3.6,.22,.2,[0,3.45,z+3.44],copper,{bevel:.02});k.lathe([[3.56,7.3],[3.7,7.5],[3.56,7.7]],[0,0,z],dim,24);
  k.cap(circle(10.9,32,0,z),8.05,paint('#6f706e','concrete'),{up:-1});
  for(const s of [-1,1]){k.box(2.4,.42,.6,[s*7.2,.68,z+5.6],timber,{bevel:.03,yaw:s*.5});}
}
/** Low lamps along the foot of the station steps. */
export function bollard(k){k.lathe([[.13,0],[.13,.72],[.10,.80]],[0,0,0],steel,8);k.lathe([[.135,.55],[.135,.68]],[0,0,0],glow,8);}

// ---- Behind: the landing ---------------------------------------------------------------
export const LANDING={z:72,r:14};
export function landing(k){
  const {z,r}=LANDING;
  k.lathe([[1.5,-34],[3.2,-14],[9.5,-3.4],[r,-1.4],[r+.3,-1.2],[r+.3,.05]],[0,0,z],warm,32);k.cap(circle(r+.3,40,0,z),.03,shade);
  for(let i=0;i<32;i++){const a=(i+.5)/32*6.2832;if(Math.cos(a)<-.84)continue;k.box(.09,1.1,.12,[Math.sin(a)*r,.55,z+Math.cos(a)*r],steel,{yaw:a,bevel:0});const b=(i+1.5)/32*6.2832;k.sweep([[Math.sin(a)*r,1.1,z+Math.cos(a)*r],[Math.sin(b)*r,1.1,z+Math.cos(b)*r]],.08,.07,copper,{sides:4,cap:false});}
  // Waiting hall: a disc of a roof on slim posts, glass behind.
  for(let i=0;i<10;i++){const a=(i+.5)/10*6.2832;k.box(.18,3.6,.18,[Math.sin(a)*5.2,1.8,z+2+Math.cos(a)*5.2],steel,{yaw:a,bevel:0});}
  for(let i=5;i<16;i++){const a=i/20*6.2832-1.57,b=a+.314;k.quad([Math.sin(a)*4.9,.2,z+2+Math.cos(a)*4.9],[Math.sin(b)*4.9,.2,z+2+Math.cos(b)*4.9],[Math.sin(b)*4.9,3.5,z+2+Math.cos(b)*4.9],[Math.sin(a)*4.9,3.5,z+2+Math.cos(a)*4.9],glass,[[0,0],[1.5,0],[1.5,3.3],[0,3.3]],[-Math.sin((a+b)/2),0,-Math.cos((a+b)/2)]);}
  k.lathe([[4.4,3.6],[6.6,3.62],[6.8,3.8],[6.7,4.05],[2.2,4.6],[0,4.7]],[0,0,z+2],pale,28);k.lathe([[6.82,3.76],[6.9,3.84],[6.82,3.92]],[0,0,z+2],copper,28);k.lathe([[4.3,3.58],[4.7,3.56],[5,3.6]],[0,0,z+2],glow,20);
  // Mooring mast with its cross trees.
  const mx=-8.5,mz=z+4;k.lathe([[1.0,0],[.95,.6],[.42,1.2],[.26,15]],[mx,0,mz],pale,10);for(const y of [5,10,14.2])k.lathe([[.55,y],[.62,y+.2],[.5,y+.4]],[mx,0,mz],copper,10);
  for(const a of [.6,2.7,4.8])k.sweep([[mx,11,mz],[mx+Math.sin(a)*4.4,.1,mz+Math.cos(a)*4.4]],.06,.06,dark,{sides:4,cap:false});
}
export function airship(k){
  const hull=paint('#d8d6cd','cloth'),belly=paint('#5e6d79','steel'),L=19,R=4.7,prof=t=>R*Math.pow(Math.sin(Math.PI*Math.pow(t,.80)),.62),nu=k.far?9:12,nv=k.far?12:18;
  const P=(i,j)=>{const t=i/nu,a=j/nv*6.2832,r=i===0||i===nu?0:prof(t);return [[Math.sin(a)*r,Math.cos(a)*r,-L+2*L*t],[Math.sin(a),Math.cos(a),(prof(Math.max(0,t-.02))-prof(Math.min(1,t+.02)))/(.04*2*L)]];};
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){const q=[P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1)],low=Math.cos((j+.5)/nv*6.2832)<-.42,m=low?belly:hull,uv=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]].map(([a,b])=>[a*1.6,b/nv*12]);
    for(const o of [[0,1,2],[0,2,3]]){if(i===0&&o[1]===1&&false)continue;const a=q[o[0]][0],b=q[o[1]][0],c=q[o[2]][0],n=[0,1,2].map(e=>a[e]+b[e]+c[e]);const x=[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2])];if(Math.hypot(...x)<1e-6&&(i===0||i===nu-1))continue;const flip=x[0]*n[0]+x[1]*n[1]<0;for(const e of flip?[o[0],o[2],o[1]]:o)k.vertex(q[e][0],q[e][1],m,uv[e]);}}
  for(const [x,y] of [[1,0],[-1,0],[0,1],[0,-1]]){const T=(r,z)=>[x*r,y*r,z];for(const s of [-1,1])k.quad(...[T(1.6,L-1.2),T(3.0,L-6.4),T(6.4,L-3.6),T(6.2,L-.6)].map(p=>[p[0]+(y?s*.10:0),p[1]+(x?s*.10:0),p[2]]),belly,undefined,[y?s:0,x?s:0,0]);}
  k.box(1.9,1.5,7.6,[0,-R-.55,-3.2],belly,{bevel:.3,bottom:true});k.box(1.94,.55,6.8,[0,-R-.38,-3.2],dim,{bevel:0});k.box(1.3,.3,7.0,[0,-R-1.35,-3.2],copper,{bevel:0,bottom:true});
  for(const s of [-1,1]){k.lathe([[0,-1.1],[.5,-.7],[.55,.6],[.3,1.2]],[s*2.7,-R+.1,2.5],copper,8);k.box(1.6,.12,.5,[s*1.8,-R+.2,2.5],belly,{bevel:0,bottom:true});}
}

// ---- Left: the cable car ---------------------------------------------------------------
export const LINE=plan.line;
/** Place on the rope: t from 0 to 1, with a little sag between the supports. world.ts moves the cabins by the same rule. */
export function onLine(t,side){
  const P=LINE.points,l=P.slice(1).map((p,i)=>Math.hypot(...p.map((v,k)=>v-P[i][k]))),sum=l.reduce((a,b)=>a+b);let d=clamp(t)*sum,i=0;while(i<l.length-1&&d>l[i]){d-=l[i];i++;}
  const u=d/l[i],a=P[i],b=P[i+1],dx=b[0]-a[0],dz=b[2]-a[2],n=Math.hypot(dx,dz);return {at:[a[0]+dx*u-dz/n*side,a[1]+(b[1]-a[1])*u-4*u*(1-u)*l[i]*.028,a[2]+dz*u+dx/n*side],yaw:Math.atan2(-dx,-dz),i,u};
}
export function ropeway(k){
  for(const side of LINE.tracks){const path=Array.from({length:41},(_,i)=>onLine(i/40,side).at);k.sweep(path,.11,.11,dark,{sides:4,cap:false});}
  LINE.points.slice(0,-1).forEach(([x,y,z],i)=>{
    const near=i===1||i===2;
    k.loft([-40,-16,-4,4,y+.4].map(h=>[h,circle(lerp(1.7,.55,clamp((h+40)/(y+40))),near?10:7,x,z)]),pale,{smooth:true});
    for(const h of [-4,4,y-2.2])k.lathe([[lerp(1.7,.55,clamp((h+40)/(y+40)))+.05,h-.2],[lerp(1.7,.55,clamp((h+40)/(y+40)))+.12,h],[lerp(1.7,.55,clamp((h+40)/(y+40)))+.05,h+.2]],[x,0,z],copper,near?10:7);
    const yaw=onLine([.0,.21,.42,.70][i],0).yaw;k.box(5.6,.55,.8,[x,y+.25,z],steel,{yaw,bevel:.06,bottom:true});for(const s of LINE.tracks)k.box(.34,.42,3.2,[x+s*Math.cos(yaw),y-.05,z-s*Math.sin(yaw)],dark,{yaw,bevel:0,bottom:true});
    if(near){k.box(1.7,.12,1.7,[x,y-2.4,z],steel,{bevel:0,bottom:true});for(const [a,b] of [[-.8,-.8],[.8,-.8],[-.8,.8],[.8,.8]])k.box(.06,1.0,.06,[x+a,y-1.9,z+b],copper,{bevel:0});for(const s of [-1,1]){k.box(1.7,.05,.05,[x,y-1.45,z+s*.8],copper,{bevel:0});k.box(.05,.05,1.7,[x+s*.8,y-1.45,z],copper,{bevel:0});}}
  });
}
export function cabin(k){ // Hangs from the rope at the origin.
  k.box(.22,.32,1.5,[0,-.18,0],dark,{bevel:.03,bottom:true});k.sweep([[0,-.3,0],[.34,-1.0,0],[.30,-1.8,0],[0,-2.2,0]],.12,.12,steel,{sides:4});
  k.box(2.1,.16,2.9,[0,-2.28,0],copper,{bevel:.05,bottom:true});k.box(2.2,1.35,3.0,[0,-3.05,0],glass,{bevel:.22,bottom:true});k.box(2.24,.72,3.04,[0,-4.02,0],pale,{bevel:.18,bottom:true});
  for(const x of [-1.12,1.12])for(const z of [-.98,0,.98])k.box(.05,1.35,.08,[x,-3.05,z],steel,{bevel:0});for(const z of [-1.52,1.52])k.box(.08,1.35,.05,[0,-3.05,z],steel,{bevel:0});
  k.box(2.0,.06,2.8,[0,-2.42,0],dim,{bevel:0,bottom:true});k.box(2.28,.09,3.08,[0,-3.72,0],copper,{bevel:0});
}

/** Lift car beside the great tower: a lit glass box in a steel frame, its floor at the origin. */
export function lift(k){
  k.box(1.7,2.5,1.7,[0,1.35,0],{...dim,light:.30},{bevel:0,bottom:true});for(const x of [-.9,.9])for(const z of [-.9,.9])k.box(.14,2.8,.14,[x,1.35,z],steel,{bevel:0});
  for(const y of [-.05,2.75])k.box(2.1,.22,2.1,[0,y,0],copper,{bevel:0,bottom:true});
}

// ---- Right: the hanging footbridge and its garden ----------------------------------------
export const LINK={garden:[37,13.5,-13],a:[58,22,-84],b:[47,18,46]};
export function link(k){
  const {garden:G,a,b}=LINK,random=seeded(41);
  const span=(p,q)=>{
    const dx=q[0]-p[0],dz=q[2]-p[2],l=Math.hypot(dx,dz),n=Math.round(l/4.6),yaw=Math.atan2(-dz,dx),s=[-dz/l,dx/l],at=(t,o,y)=>[p[0]+dx*t+s[0]*o,p[1]+(q[1]-p[1])*t-Math.sin(Math.PI*t)*1.3+y,p[2]+dz*t+s[1]*o];
    for(const o of [-1.25,1.25]){const path=y=>Array.from({length:9},(_,i)=>at(i/8,o,y));k.sweep(path(0),.26,.34,pale,{cap:false,bottom:true});k.sweep(path(2.7),.20,.20,copper,{cap:false,bottom:true});k.sweep(path(1.1),.07,.07,steel,{cap:false,bottom:true});}
    k.sweep(Array.from({length:9},(_,i)=>at(i/8,0,.05)),2.5,.12,timber,{cap:false,bottom:true});k.sweep(Array.from({length:9},(_,i)=>at(i/8,0,2.72)),2.7,.09,glass,{cap:false,bottom:true});
    for(let i=0;i<=n;i++){for(const o of [-1.25,1.25]){k.sweep([at(i/n,o,.2),at(i/n,o,2.8)],.11,.11,steel,{cap:false});if(i<n)k.sweep([at(i/n,o,.2),at((i+1)/n,o,2.75)],.06,.06,steel,{cap:false});}
      if(i%3===1){const h=at(i/n,0,2.8);for(const o of [-1.25,1.25])k.sweep([at(i/n,o,2.8),[h[0],h[1]+26,h[2]]],.05,.05,dark,{cap:false});k.sweep([[h[0],h[1]+26,h[2]],[h[0],185,h[2]]],.09,.09,dark,{cap:false});}}
  };
  const edge=(q)=>{const d=Math.hypot(q[0]-G[0],q[2]-G[2]);return [G[0]+(q[0]-G[0])/d*7,G[1]+.1,G[2]+(q[2]-G[2])/d*7];};
  span(edge(a),a);span(edge(b),b);
  // A round garden, hung on four rods under a ring.
  k.lathe([[0,-5.2],[.7,-4.8],[3.4,-2.2],[6.6,-.7],[7.3,-.5],[7.3,.35],[6.9,.42],[6.9,.1],[0,.12]],G,warm,24);k.lathe([[7.32,-.2],[7.42,-.08],[7.32,.04]],G,copper,24);k.lathe([[.4,-5.3],[.3,-6.4],[0,-7.4]],G,copper,8);
  for(let i=0;i<16;i++){const c=i/16*6.2832,d=(i+1)/16*6.2832,p=[G[0]+Math.sin(c)*7.0,G[1]+1.35,G[2]+Math.cos(c)*7.0],q=[G[0]+Math.sin(d)*7.0,G[1]+1.35,G[2]+Math.cos(d)*7.0];k.box(.07,1.0,.10,[p[0],G[1]+.85,p[2]],steel,{yaw:c,bevel:0});k.sweep([p,q],.07,.07,copper,{cap:false});}
  for(let i=0;i<4;i++){const c=.5+i*1.5708,p=[G[0]+Math.sin(c)*6.7,G[1]+.3,G[2]+Math.cos(c)*6.7];k.sweep([p,[G[0]+Math.sin(c)*2.2,G[1]+24,G[2]+Math.cos(c)*2.2],[G[0]+Math.sin(c)*2.2,185,G[2]+Math.cos(c)*2.2]],.13,.13,rope,{cap:false});}
  k.lathe([[2.2,23.8],[2.45,24],[2.2,24.2]],G,copper,16);
  const tree=[[-3.6,.3,-2.2,1.1],[3.4,.3,-3.0,1.25],[-2.6,.3,3.6,1.0],[4.4,.3,1.6,.95]];
  for(const [x,y,z,s] of tree){k.sweep([[G[0]+x,G[1]+y,G[2]+z],[G[0]+x+.2,G[1]+y+2.2*s,G[2]+z]],.24,.24,bark,{sides:5,cap:false});for(const [u,v,w,r] of [[0,3.4,0,1.5],[1.0,2.7,.4,1.05],[-1.0,2.6,-.3,1.1]])shrub(k,[G[0]+x+u*s,G[1]+y+v*s,G[2]+z+w*s],r*s,greens[(u>0)+(w>0)],random,.85,8,4);}
  for(let i=0;i<9;i++){const c=i*.7+.2;shrub(k,[G[0]+Math.sin(c)*5.7,G[1]+.5,G[2]+Math.cos(c)*5.7],.8+.3*random(),greens[i%3],random,.7,6,3);}
  k.lathe([[1.9,.12],[1.9,.5],[1.6,.55],[1.5,.42],[0,.42]],G,shade,14);k.lathe([[.18,.4],[.14,2.7]],G,steel,6);k.lathe([[2.6,2.7],[2.7,2.85],[0,3.6]],G,pale,14);k.lathe([[.4,2.55],[.55,2.62],[.4,2.68]],G,glow,8);
}
