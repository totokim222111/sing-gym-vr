// 챔피언 아레나: rigging, ring, walk-out portal, broadcast crane and the people in the front rows.
// Run from the repo root: node art/env/arena/build.mjs
import {writeLibrary} from '../palace/masonry.mjs';

// Surface kinds read by src/environments/arena/finish.ts. 4 and 7 emit, so they carry no baked shade.
const m=(hex,kind,light=0)=>({hex,kind,light});
const alloy=m('#7f868e',8),steel=m('#4a5059',0),dark=m('#2b3038',0),bare=m('#8d949c',8),rubber=m('#23262c',1),panel=m('#343a45',1);
const glow=(light,hex='#ffd9a3')=>m(hex,4,light),lens=light=>m('#ffe6c4',7,light);
const lerp=(a,b,t)=>a+(b-a)*t;

/** Straight bar between two points. */
const bar=(k,a,b,r,mat,sides)=>k.sweep([a,b],r,r,mat,{sides:sides??(k.far?3:4),cap:false,bottom:true,lift:-r/2});
/** Sweeps lose their frame when they run straight up, so posts are turned instead. */
const post=(k,at,r,h,mat,sides=6)=>k.lathe([[r,0],[r,h]],at,mat,sides);

/** Square lighting truss: four chords, end frames and a lacing that alternates from bay to bay. */
function truss(k){
  const L=3,s=.36,n=k.far?2:4;
  for(const x of [-s,s])for(const y of [-s,s])bar(k,[x,y,-L/2],[x,y,L/2],.075,alloy,k.far?3:5);
  for(let i=0;i<n;i++){
    const z0=-L/2+L*i/n,z1=z0+L/n,f=i%2?1:-1;
    for(const x of [-s,s])bar(k,[x,-s*f,z0],[x,s*f,z1],.042,dark);
    bar(k,[-s*f,-s,z0],[s*f,-s,z1],.042,dark);
    if(!k.far)bar(k,[-s*f,s,z0],[s*f,s,z1],.042,dark);
  }
  if(k.far)return;
  for(const z of [-L/2+.03,L/2-.03]){
    for(const y of [-s,s])bar(k,[-s,y,z],[s,y,z],.06,steel);
    for(const x of [-s,s])post(k,[x,-s,z],.03,2*s,steel,4);
  }
  // Multicore cable strapped along the upper chord.
  k.sweep([[-.24,s+.03,-L/2],[-.20,s+.05,0],[-.24,s+.03,L/2]],.15,.06,rubber,{cap:false});
}

/** Moving head on its clamp. The yoke leans the lamp out over the stands. */
function mover(k){
  k.box(.36,.15,.30,[0,-.50,0],rubber,{bevel:.025,bottom:true});
  for(const x of [-.19,.19])k.box(.07,.38,.13,[x,-.74,0],panel,{bevel:.018,bottom:true});
  const c=Math.cos(.62),s=Math.sin(.62),head=[[.09,-.25],[.155,-.20],[.165,.08],[.18,.10],[.18,.25],[.155,.27]],n=k.far?6:12;
  for(let j=0;j+1<head.length;j++)for(let i=0;i<n;i++){
    const p=(J,I)=>{const a=2*Math.PI*I/n,[r,t]=head[J],x=r*Math.cos(a),q=r*Math.sin(a);return [x,-.80-t*c+q*s,t*s+q*c];};
    const a=2*Math.PI*(i+.5)/n;
    k.quad(p(j,i),p(j,i+1),p(j+1,i+1),p(j+1,i),j===2?bare:rubber,undefined,[Math.cos(a),Math.sin(a)*s,Math.sin(a)*c]);
  }
  const at=(i,r)=>{const a=2*Math.PI*i/n;return [r*Math.cos(a),-.80-.262*c+r*Math.sin(a)*s,.262*s+r*Math.sin(a)*c];};
  for(let i=1;i+1<n;i++)k.tri(at(0,.15),at(i,.15),at(i+1,.15),lens(.8),undefined,[0,-c,s]);
  if(!k.far)k.box(.06,.16,.06,[0,-.38,0],bare,{bevel:.01,bottom:true});
}

/** Curved line array under its flying frame, with grille faces and side plates. */
function lineArray(k){
  let y=0,z=0,pitch=0;const n=11;
  k.box(1.20,.12,.80,[0,.16,-.05],steel,{bevel:.02,bottom:true});
  for(const x of [-.42,.42])post(k,[x,.2,-.05],.025,14,rubber,3);
  for(let i=0;i<n;i++){
    const h=.40;pitch=.012*i*i*.5;
    y-=h*Math.cos(pitch)*.5;z-=h*Math.sin(pitch)*.5;
    k.box(1.28,h-.035,.62,[0,y,z],rubber,{bevel:.035,pitch,bottom:true});
    const co=Math.cos(pitch),si=Math.sin(pitch),q=(x,v)=>[x,y+v*co-.318*si,z+v*si+.318*co];
    k.quad(q(-.56,-.15),q(.56,-.15),q(.56,.15),q(-.56,.15),m('#3b414b',11),[[-.56,-.15],[.56,-.15],[.56,.15],[-.56,.15]],[0,-si,co]);
    y-=h*Math.cos(pitch)*.5;z-=h*Math.sin(pitch)*.5;
  }
}

/** Crowd barrier: tube frame, uprights and a pressed foot plate. */
function barrier(k){
  const W=2.02;
  k.box(W,.055,.055,[0,1.10,0],bare,{bevel:.016,bottom:true});
  k.box(W,.045,.045,[0,.16,0],steel,{bevel:.012});
  k.box(W-.10,.42,.02,[0,.86,0],panel,{bevel:0});
  for(let i=0;i<(k.far?2:9);i++){const x=k.far?(i-.5)*(W-.06):lerp(-W/2+.03,W/2-.03,i/8);k.box(i%8&&!k.far?.022:.05,1.1,.03,[x,.55,0],steel,{bevel:0});}
  k.box(W,.02,.62,[0,.012,.28],steel,{bevel:0});
  if(!k.far)for(const x of [-.8,.8])bar(k,[x,.06,.55],[x,.80,.03],.04,steel);
}

/** Road case with aluminium edges, ball corners, latches and castors. */
function roadCase(k){
  const w=1.2,h=.72,d=.62;
  k.box(w-.03,h-.03,d-.03,[0,.14+h/2,0],panel,{bevel:.012});
  for(const x of [-1,1])for(const z of [-1,1])k.box(.045,h,.045,[x*(w/2-.02),.14+h/2,z*(d/2-.02)],bare,{bevel:.012});
  for(const y of [.17,.62,.665,.14+h-.02])for(const z of [-1,1])k.box(w-.07,.03,.03,[0,y,z*(d/2-.012)],bare,{bevel:.008,bottom:true});
  for(const y of [.17,.14+h-.02])for(const x of [-1,1])k.box(.03,.03,d-.07,[x*(w/2-.012),y,0],bare,{bevel:.008,bottom:true});
  for(const x of [-.34,.34])k.box(.12,.14,.02,[x,.645,d/2+.004],bare,{bevel:.006,bottom:true});
  for(const x of [-.46,.46])for(const z of [-.2,.2])k.lathe([[.0,0],[.055,.01],[.055,.10],[0,.12]],[x,.01,z],rubber,8);
}

/** Broadcast crane: weighted base, column, laced arm with tension rods, tail weights and camera head. */
function jib(k){
  for(const a of [0,2.094,4.189]){const x=Math.sin(a),z=Math.cos(a);
    k.box(.16,.14,1.15,[x*.62,.14,z*.62],steel,{bevel:.025,yaw:a});
    k.lathe([[0,0],[.09,.02],[.09,.14],[0,.16]],[x*1.15,0,z*1.15],rubber,8);
    k.box(.34,.12,.34,[x*.52,.27,z*.52],rubber,{bevel:.02,yaw:a});}
  k.lathe([[.17,.10],[.17,.30],[.10,.36],[.095,1.55],[.15,1.60],[.15,1.72],[.07,1.76],[.07,1.95]],[0,0,0],steel,10);
  k.box(.30,.34,.34,[0,2.02,0],panel,{bevel:.04,bottom:true});
  const at=(t,x=0,y=0)=>[x,2.06+t*.52+y,-t]; // Arm rises along -Z.
  const s=.13;
  for(const x of [-s,s])for(const y of [-s,s])bar(k,at(-2.6,x,y),at(9,x,y),.045,steel,4);
  for(let i=0;i<16;i++){const t0=-2.6+11.6*i/16,t1=t0+11.6/16,f=i%2?1:-1;
    for(const x of [-s,s])bar(k,at(t0,x,-s*f),at(t1,x,s*f),.024,dark);
    bar(k,at(t0,-s*f,s),at(t1,s*f,s),.024,dark);}
  bar(k,at(0,0,.18),at(0,0,1.02),.06,steel,4);
  for(const t of [-2.4,4.4,8.7])bar(k,at(0,0,1.0),at(t,0,.12),.022,bare,3);
  for(let i=0;i<4;i++)k.box(.52,.44,.11,[0,2.06-2.6*.52-.12,2.36+i*.13],rubber,{bevel:.025,bottom:true});
  const [hx,hy,hz]=at(9.05);
  k.box(.10,.62,.10,[hx,hy-.34,hz],steel,{bevel:.02,bottom:true});
  k.box(.24,.30,.52,[hx,hy-.74,hz-.05],rubber,{bevel:.04,bottom:true});
  k.box(.15,.15,.26,[hx,hy-.74,hz-.42],panel,{bevel:.03,bottom:true});
  k.box(.19,.17,.05,[hx,hy-.74,hz-.57],rubber,{bevel:.015,bottom:true});
  k.box(.02,.02,.02,[hx+.09,hy-.55,hz+.21],glow(.5),{bevel:0});
}

/** LED wall cabinet, its side returns, flying bar and rear bracing. The picture is drawn by show.ts. */
export const SCREEN={w:11.6,h:6.5};
function screenFrame(k){
  const {w,h}=SCREEN,e=.24;
  for(const y of [-1,1])k.box(w+2*e,e,.62,[0,y*(h/2+e/2),-.12],rubber,{bevel:.05,bottom:true});
  for(const x of [-1,1])k.box(e,h,.62,[x*(w/2+e/2),0,-.12],rubber,{bevel:.05,bottom:true});
  k.quad([-w/2,-h/2,-.40],[w/2,-h/2,-.40],[w/2,h/2,-.40],[-w/2,h/2,-.40],dark,undefined,[0,0,-1]);
  // Lit reveal: the picture spills onto the splayed inner lip.
  for(const y of [-1,1])k.quad([-w/2,y*h/2,.20],[w/2,y*h/2,.20],[w/2-.06,y*(h/2-.06),.02],[-w/2+.06,y*(h/2-.06),.02],m('#6d6250',1,.16),undefined,[0,-y,.4]);
  const y=h/2+e+.55;
  for(const [dy,dz] of [[-.3,-.3],[-.3,.3],[.3,-.3],[.3,.3]])k.sweep([[-w/2-.5,y+dy,dz-.12],[w/2+.5,y+dy,dz-.12]],.09,.09,steel,{sides:4,cap:false,bottom:true});
  for(let i=0;i<10;i++){const x0=lerp(-w/2-.5,w/2+.5,i/10),x1=lerp(-w/2-.5,w/2+.5,(i+1)/10),f=i%2?.3:-.3;
    for(const z of [-.42,.18])bar(k,[x0,y-f,z],[x1,y+f,z],.045,dark,3);}
  for(const x of [-w*.36,w*.36]){k.box(.5,.42,.36,[x,y+.62,-.12],rubber,{bevel:.05,bottom:true});post(k,[x,y+.8,-.12],.03,13,rubber,3);}
}

// ---- Ring and rig --------------------------------------------------------------------

/** Title ring. The canvas sits on y=0; the podium runs down to the arena floor. */
export const RING={canvas:1.05,half:6.6};
function ring(k){
  const a=RING.half,o=a+1.0,H=RING.canvas+1.3;
  const navy=m('#1c2433',3),canvas=m('#a89f90',12),amber=glow(.55,'#ffb45e');
  k.box(2*o,.16,2*o,[0,-.08,0],panel,{bevel:.05});
  k.quad([-a-.7,.004,a+.7],[a+.7,.004,a+.7],[a+.7,.004,-a-.7],[-a-.7,.004,-a-.7],canvas,[[-a,-a],[a,-a],[a,a],[-a,a]],[0,1,0]);
  for(const [x,z,yaw] of [[0,1,0],[1,0,Math.PI/2],[-1,0,-Math.PI/2],[0,-1,Math.PI]]){
    const c=Math.cos(yaw),s=Math.sin(yaw),p=(u,y,d=0)=>[u*c+(o-.12+d)*s,y,-u*s+(o-.12+d)*c];
    k.quad(p(-o+.12,-H),p(o-.12,-H),p(o-.12,-.16),p(-o+.12,-.16),navy,[[-o,-H],[o,-H],[o,0],[-o,0]],[x,0,z]);
    k.quad(p(-o+.3,-.42,.03),p(o-.3,-.42,.03),p(o-.3,-.36,.03),p(-o+.3,-.36,.03),amber,undefined,[x,0,z]);
    k.quad(p(-o+.12,-H+.05,.02),p(o-.12,-H+.05,.02),p(o-.12,-H+.22,.02),p(-o+.12,-H+.22,.02),steel,undefined,[x,0,z]);
    for(let i=0;i<4;i++){ // Ropes, with two spacer straps on every side.
      const y=.42+.34*i;
      k.sweep([[-a,y,a],[0,y-.02,a],[a,y,a]].map(([u,h,d])=>[u*c+d*s,h,-u*s+d*c]),.075,.075,i===3?m('#d8d2c4',9):m('#7d879a',9),{sides:4,cap:false,bottom:true});
    }
    for(const u of [-a/3,a/3])k.box(.07,1.10,.03,[u*c+a*s,.93,-u*s+a*c],m('#9fa6b0',9),{bevel:0,yaw});
  }
  for(const x of [-1,1])for(const z of [-1,1]){
    k.lathe([[.13,-.1],[.13,1.66],[.16,1.68],[.16,1.78],[0,1.80]],[x*(a+.36),0,z*(a+.36)],bare,8);
    k.box(.34,1.32,.24,[x*(a+.03),.93,z*(a+.03)],x*z>0?m('#8a6a34',3):m('#46607c',3),{bevel:.06,yaw:x*z>0?Math.PI/4:-Math.PI/4});
    k.box(.7,.9,.7,[x*(a+2.6),-H+.45,z*(a+2.6)],rubber,{bevel:.06}); // Corner camera plinths.
  }
  // Steps from the runway up to the canvas.
  for(let i=0;i<6;i++)k.box(3.4,.20,.44,[0,-.30-.19*i,o+.18+.42*i],i%2?panel:steel,{bevel:.03});
  for(const x of [-1.85,1.85]){k.box(.08,1.15,2.7,[x,-.72,o+1.2],dark,{bevel:.02});
    for(const z of [.2,1.3,2.4])k.lathe([[.035,-.3],[.035,.55]],[x,-.12-.45*z,o+z],bare,5);
    bar(k,[x,.42,o+.1],[x,-.68,o+2.5],.06,bare,4);}
  // Press tables with small dimmed reading lights.
  for(const s of [-1,1])for(const f of [-1,1]){
    k.box(4.4,.09,.85,[s*4.6,-H+.86,f*(o+2.0)],panel,{bevel:.02});
    k.box(4.4,.80,.06,[s*4.6,-H+.44,f*(o+2.4)],navy,{bevel:0});
    for(let i=0;i<4;i++)k.box(.36,.24,.04,[s*4.6-1.6+i*1.06,-H+1.06,f*(o+2.05)],m('#5a6472',4,.10),{bevel:0});
  }
}

/** Great square truss over the ring: double box chords, cross beams, light banks and motors. */
export const RIG={half:12,size:1.5};
function rig(k){
  const a=RIG.half,s=RIG.size/2;
  const run=(from,to,size,step,mat)=>{
    const d=[to[0]-from[0],to[2]-from[2]],L=Math.hypot(...d),[ux,uz]=d.map(v=>v/L),n=Math.round(L/step);
    const p=(t,x,y)=>[from[0]+ux*t-uz*x,from[1]+y,from[2]+uz*t+ux*x];
    for(const x of [-size,size])for(const y of [-size,size])k.sweep([p(0,x,y),p(L,x,y)],.15,.15,mat,{sides:4,cap:false,bottom:true,lift:-.075});
    for(let i=0;i<n;i++){const t0=L*i/n,t1=L*(i+1)/n,f=i%2?1:-1;
      for(const x of [-size,size])bar(k,p(t0,x,-size*f),p(t1,x,size*f),.09,dark,3);
      bar(k,p(t0,-size*f,-size),p(t1,size*f,-size),.09,dark,3);}
  };
  for(const z of [-a,a])run([-a-s,0,z],[a+s,0,z],s,1.7,steel);
  for(const x of [-a,a])run([x,0,-a],[x,0,a],s,1.7,steel);
  for(const x of [-4.4,4.4])run([x,.1,-a+s],[x,.1,a-s],.42,1.5,steel);
  run([-a+s,.1,0],[a-s,.1,0],.42,1.5,steel);
  // Diffused banks pointing down at the canvas.
  for(const x of [-2.2,2.2])for(const z of [-3.6,3.6]){
    k.box(3.0,.38,5.2,[x,-.74,z],rubber,{bevel:.08,bottom:true});
    k.quad([x-1.36,-.945,z-2.45],[x+1.36,-.945,z-2.45],[x+1.36,-.945,z+2.45],[x-1.36,-.945,z+2.45],glow(.36,'#ffd3a0'),undefined,[0,-1,0]);
  }
  for(const f of [-1,1])for(let i=0;i<9;i++){ // Rows of small lamps on the near and far faces.
    const x=lerp(-a+1,a-1,i/8),z=f*(a+s+.10);
    k.box(.62,.62,.34,[x,-s-.42,z],rubber,{bevel:.08,bottom:true});
    k.quad([x-.21,-s-.63,z+f*.176],[x+.21,-s-.63,z+f*.176],[x+.21,-s-.27,z+f*.176],[x-.21,-s-.27,z+f*.176],lens(.34),undefined,[0,0,f]);
  }
  for(const x of [-1,1])for(const z of [-1,1]){
    k.box(.85,.9,.85,[x*a,s+.75,z*a],rubber,{bevel:.12,bottom:true});
    post(k,[x*a,s+1.1,z*a],.07,16,rubber,4);
    for(const t of [-1,1])bar(k,[x*a+t*.6,s+.02,z*a],[x*a,s+1.2,z*a],.06,bare,3);
  }
}

// ---- Building ------------------------------------------------------------------------

/** One roof frame: bowed lower chord, purlin seats and heavy lacing over an 84 m span. */
export const SPAN=42;
function roofFrame(k){
  const n=14,low=u=>30.2+5.4*(1-u*u),high=u=>35.4+4.4*(1-u*u),x=i=>SPAN*(2*i/n-1),u=i=>2*i/n-1;
  const lower=Array.from({length:n+1},(_,i)=>[x(i),low(u(i)),0]),upper=lower.map((p,i)=>[p[0],high(u(i)),0]);
  k.sweep(lower,.55,.42,steel,{sides:4,cap:false,bottom:true});
  k.sweep(upper,.60,.46,dark,{sides:4,cap:false});
  for(let i=0;i<n;i++){
    const up=i%2===0;
    bar(k,up?lower[i]:upper[i],up?upper[i+1]:lower[i+1],.30,dark,4);
    if(i)k.box(.24,high(u(i))-low(u(i)),.24,[x(i),(high(u(i))+low(u(i)))/2,0],dark,{bevel:0});
  }
  for(let i=1;i<n;i+=2)k.box(.32,.40,13.1,[x(i),high(u(i))+.62,-6.5],dark,{bevel:0,bottom:true}); // Purlins to the next frame.
}

/** Technicians' catwalk: grating, toe boards, two rails, hangers, a round duct and a work light. */
function catwalk(k){
  const L=13;
  k.box(1.5,.10,L,[0,0,0],m('#3a4049',13),{bevel:0,bottom:true});
  for(const x of [-.78,.78]){
    k.box(.07,.24,L,[x,.10,0],steel,{bevel:0,bottom:true});
    for(const y of [.62,1.15])k.box(.07,.07,L,[x,y,0],steel,{bevel:0,bottom:true});
    for(let i=0;i<4;i++)k.box(.07,1.15,.07,[x,.58,-L/2+L*(i+.5)/4],steel,{bevel:0});
  }
  for(const z of [-L/2+.1,0])for(const x of [-.78,.78])post(k,[x,1.1,z],.035,7,dark,3);
  k.sweep([[2.35,.6,-L/2],[2.35,.6,L/2]],1.15,1.15,m('#59616b',14),{sides:10,cap:false});
  for(const z of [-3,3.5])k.sweep([[2.35,.55,z-.08],[2.35,.55,z+.08]],1.25,1.25,dark,{sides:10,cap:false});
  k.box(.10,.07,1.1,[-.70,-.10,2.2],glow(.42,'#ffcf94'),{bevel:0,bottom:true});
}

/** Stand entrance: splayed concrete mouth, warm passage and a hand rail. Mouth faces +Z. */
function vomitory(k){
  const w=1.45,h=2.45,D=2.6,wall=m('#565b63',2),warm=m('#7a6a55',2,.34);
  k.box(.30,h+.9,D,[-w-.15,(h+.9)/2-.3,-D/2],wall,{bevel:.04});k.box(.30,h+.9,D,[w+.15,(h+.9)/2-.3,-D/2],wall,{bevel:.04});
  k.box(2*w+.6,.34,D,[0,h+.17,-D/2],wall,{bevel:.05,bottom:true});
  k.quad([-w,0,-D],[w,0,-D],[w,h,-D],[-w,h,-D],m('#8d6b45',2,.42),undefined,[0,0,1]);
  // A half-open door and a rail break up the end wall of the passage.
  k.box(.95,2.05,.05,[-.45,1.02,-D+.04],m('#3a3f48',1),{bevel:0});k.box(2*w,.05,.05,[0,.95,-D+.08],bare,{bevel:0});
  k.quad([-w+.2,h-.16,-D+.02],[w-.2,h-.16,-D+.02],[w-.2,h-.08,-D+.02],[-w+.2,h-.08,-D+.02],m('#ffcf94',4,.55),undefined,[0,0,1]);
  for(const s of [-1,1])k.quad([s*(w-.03),0,-.04],[s*(w-.03),0,-D],[s*(w-.03),h,-D],[s*(w-.03),h,-.04],warm,undefined,[-s,0,0]);
  k.quad([-w,h-.03,-.04],[w,h-.03,-.04],[w,h-.03,-D],[-w,h-.03,-D],warm,undefined,[0,-1,0]);
  k.box(.9,.16,.05,[0,h+.52,.02],m('#ffcf94',4,.38),{bevel:0,bottom:true});
  for(const s of [-1,1]){post(k,[s*(w+.15),h+.3,-.12],.03,.85,bare,5);k.box(.06,.06,D,[s*(w+.15),h+1.12,-D/2],bare,{bevel:0,bottom:true});}
}

/** Walk-out set behind the player: raked wings with light blades, deep lintel and a lit tunnel. */
function portal(k){
  const w=2.75,h=4.5,top=8.3,skin=m('#262c37',1),edge=m('#525b69',0),blade=glow(.72,'#ffe3bd');
  // Front faces -Z. Every wing leaf steps forward and outward.
  k.box(2*w+3.0,.62,1.5,[0,h+.31,.35],edge,{bevel:.08,bottom:true});
  k.box(2*w+2.4,top-h-.62,1.0,[0,(top+h+.62)/2,.55],skin,{bevel:.06,bottom:true});
  // Header: slim ribs over a dark field, closed by one low line of light.
  for(let i=0;i<13;i++)k.box(.09,top-h-1.1,.16,[lerp(-w-.95,w+.95,i/12),(top+h+.74)/2,-.02],edge,{bevel:.02,bottom:true});
  k.quad([-w-1.05,h+.70,-.055],[w+1.05,h+.70,-.055],[w+1.05,h+.75,-.055],[-w-1.05,h+.75,-.055],blade,undefined,[0,0,-1]);
  k.quad([-w,h-.012,-.402],[w,h-.012,-.402],[w,h+.03,-.402],[-w,h+.03,-.402],blade,undefined,[0,0,-1]);
  for(const s of [-1,1]){
    k.box(1.1,h+.05,1.5,[s*(w+.55),h/2,.35],edge,{bevel:.08});
    for(let i=0;i<4;i++){
      const x=s*(w+2.15+1.62*i),z=.35-.62*i,H=top-.75*i,yaw=s*.36;
      k.box(1.50,H,.34,[x,H/2,z],skin,{bevel:.05,yaw});
      const at=(u,y,d)=>[x+u*Math.cos(yaw)+d*Math.sin(yaw),y,z-u*Math.sin(yaw)+d*Math.cos(yaw)];
      // Recessed blade of light with a black surround, then two relief ribs.
      k.box(.20,H-1.1,.05,at(s*.58,H/2+.1,-.185),rubber,{bevel:0,yaw});
      const p=(u,y)=>at(s*.58+u,y,-.215);
      k.quad(p(-.035,.75),p(.035,.75),p(.035,H-.65),p(-.035,H-.65),blade,undefined,[-Math.sin(yaw),0,-Math.cos(yaw)]);
      for(const u of [-.12,-.42])k.box(.10,H-.9,.07,at(s*u,H/2+.1,-.19),edge,{bevel:.02,yaw});
    }
  }
  // Tunnel: ribbed walls and three softer frames receding into the dark.
  for(const s of [-1,1])k.quad([s*w,0,0],[s*w,0,8.6],[s*w,h,8.6],[s*w,h,0],m('#2f3541',1,.05),undefined,[-s,0,0]);
  k.quad([-w,h,0],[w,h,0],[w,h,8.6],[-w,h,8.6],m('#2a303b',1,.04),undefined,[0,-1,0]);
  k.quad([-w,0,8.6],[w,0,8.6],[w,h,8.6],[-w,h,8.6],m('#141922',1,.02),undefined,[0,0,-1]);
  for(let i=0;i<4;i++){
    const z=1.4+2.0*i,t=.42-.08*i,o=w-.16,l=h-.16;
    for(const s of [-1,1]){k.box(.16,h,.34,[s*(w-.08),h/2,z],edge,{bevel:.03});
      k.quad([s*(o-.004),.1,z-.05],[s*(o-.004),.1,z+.05],[s*(o-.004),l,z+.05],[s*(o-.004),l,z-.05],glow(t,'#ffc988'),undefined,[-s,0,0]);}
    k.box(2*w,.16,.34,[0,h-.08,z],edge,{bevel:.03,bottom:true});
    // The leading edge of every frame carries its own thread of light.
    for(const s of [-1,1])k.quad([s*(o+.015),.05,z-.172],[s*(o+.05),.05,z-.172],[s*(o+.05),l+.05,z-.172],[s*(o+.015),l+.05,z-.172],glow(t*1.1,'#ffc988'),undefined,[0,0,-1]);
    k.quad([-o-.05,l+.015,z-.172],[o+.05,l+.015,z-.172],[o+.05,l+.05,z-.172],[-o-.05,l+.05,z-.172],glow(t*1.1,'#ffc988'),undefined,[0,0,-1]);
    k.quad([-o,l-.004,z-.05],[o,l-.004,z-.05],[o,l-.004,z+.05],[-o,l-.004,z+.05],glow(t,'#ffc988'),undefined,[0,-1,0]);
  }
  // Header truss with lamps and a low plinth that grounds the wings.
  for(const [y,z] of [[top+.55,-.1],[top+.55,.7],[top+1.25,-.1],[top+1.25,.7]])k.sweep([[-9.6,y,z],[9.6,y,z]],.09,.09,steel,{sides:4,cap:false,bottom:true});
  for(let i=0;i<20;i++){const x0=-9.6+.96*i,f=i%2?.35:-.35;for(const z of [-.1,.7])bar(k,[x0,top+.9-f,z],[x0+.96,top+.9+f,z],.05,dark,3);}
  for(const s of [-1,1])k.box(6.6,.30,1.0,[s*(w+4.5),.15,-.95],rubber,{bevel:.05,yaw:s*.36});
}

// ---- People --------------------------------------------------------------------------

/** Spectators from the hips up: barriers, chairs and the row in front hide the rest.
 * 6 cloth, 10 hair, 15 skin. Colours are neutral; every person draws a pair of tones in the shader. */
const cloth=m('#b8b8b8',6),trim=m('#b0a49a',6),hair=m('#a0a0a0',10),skin=m('#c0c0c0',15);
function person(k,{lean=0,long=false,arms='down'}){
  const f=k.far,n=f?5:8,at=[0,0,lean];
  k.lathe(f?[[.17,-.02],[.225,.34],[.205,.48],[.05,.575]]:[[.170,-.05],[.205,.40],[.170,.515],[.066,.59]],at,cloth,n,{squash:.62});
  // Head: face towards +Z, hair shell over the crown and the back.
  if(f)k.lathe([[.055,.565],[.100,.66],[.093,.785],[0,.862]],[0,0,lean+.015],{...hair,light:1},6);
  else{
    k.lathe([[.054,.57],[.062,.64],[.086,.71],[.055,.82]],[0,0,lean+.036],skin,7,{squash:1.05});
    k.lathe(long?[[.12,.52],[.108,.72],[.088,.82],[0,.868]]:[[.066,.665],[.101,.75],[.080,.83],[0,.862]],[0,0,lean-.014],hair,7);
  }
  const limb=(a,b,c,w)=>{if(f)k.sweep([a,c],w*.92,w*.92,trim,{sides:3,cap:false,lift:-w/2});else k.sweep([a,b,c],t=>w*(1-.25*t),t=>w*(1-.25*t),trim,{sides:4,cap:true,lift:-w/2});};
  if(arms==='down'){for(const s of [-1,1])limb([s*.205,.44,lean],[s*.262,.22,lean+.03],[s*.16,.10,lean+.15],.10);}
  else if(arms==='phone'){
    limb([-.205,.44,lean],[-.262,.20,lean+.05],[-.17,.06,lean+.24],.10);
    limb([.205,.45,lean],[.30,.52,lean+.17],[.255,.80,lean+.24],.095);
    k.box(.080,.155,.014,[.25,.90,lean+.25],rubber,{bevel:.004,bottom:true});
    k.quad([.216,.832,lean+.242],[.284,.832,lean+.242],[.284,.968,lean+.242],[.216,.968,lean+.242],m('#a9c4d8',4,.32),undefined,[0,0,-1]);
  }else for(const s of [-1,1])limb([s*.205,.45,lean],[s*.33,.70,lean+.03],[s*.27,1.02,lean+.06],.095);
}

/** Overhead pieces keep a single copy. Their origin sits 60 m along local -X, so the route's
 * near and far split always reads them as distant (see `aloft` in arena/index.ts). */
const aloft=make=>k=>{make(k);for(let i=0;i<k.pos.length;i+=3)k.pos[i]+=60;};

await writeLibrary('arena',{
  truss:{make:truss,reach:.7,floor:-99,depth:.6},
  mover:{make:mover,reach:.4,floor:-99,depth:.7},
  lineArray:{make:aloft(lineArray),reach:.8,floor:-99,depth:.7,only:'far'},
  barrier:{make:barrier,reach:.6},
  roadCase:{make:roadCase,reach:.5,only:'near'},
  jib:{make:jib,reach:.6,only:'near'},
  screenFrame:{make:screenFrame,reach:1.6,floor:-99,only:'far'},
  ring:{make:ring,reach:1.8,floor:-2.35,only:'far'},
  rig:{make:rig,reach:1.6,floor:-99,depth:.6,only:'far'},
  roofFrame:{make:aloft(roofFrame),reach:2.4,floor:-99,depth:.6,only:'far'},
  catwalk:{make:aloft(catwalk),reach:1.2,floor:-99,depth:.7,only:'far'},
  vomitory:{make:vomitory,reach:1.8,only:'far'},
  portal:{make:portal,reach:1.6,depth:.9,only:'near'},
  sitter:{make:k=>person(k,{lean:.02}),reach:.4,floor:-99},
  watcher:{make:k=>person(k,{lean:.05,long:true,arms:'phone'}),reach:.4,floor:-99},
  cheerer:{make:k=>person(k,{lean:0,arms:'up'}),reach:.4,floor:-99},
});
