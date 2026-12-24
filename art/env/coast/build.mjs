// 노을 해안: granite mole, lighthouse, harbour boats and the first houses of the town, placed as
// one world and lit by casting rays through all of it. Run from the repo root:
//   node art/env/coast/build.mjs [--draft]
// Writes public/models/env/coast/scenery.glb and the ground and sea light maps.
import sharp from 'sharp';
import {ambient,disc,Hierarchy,Kit,KIND,lamplight,lerp,light,m,seeded,seen,step,write} from './kit.mjs';
import {coil,crate,float,heap,make,skiff,sloop,trawler} from './boats.mjs';
import {BASTION,bearing,GAPS,GROUND,HEAD,LAMP_Y,LAMPS,LEDGE,MOON,MOORED,PARAPET,QUAY,SEA,SUN,TOWER,WALK,WATER} from '../../../src/environments/coast/plan.ts';

const draft=process.argv.includes('--draft'),random=seeded(4177),pick=list=>list[Math.floor(random()*list.length)];
const between=(a,b)=>a+(b-a)*random();
const GRANITE=['#968d82','#a89f93','#857f79','#b3a99b','#99958f','#8f8478'];
const iron=m('#3b3e3f','iron'),rust=m('#6b4630','iron'),brass=m('#9a7b45','iron'),oak=m('#77614a','wood'),grey=m('#8b7f70','wood'),black=m('#26282a','iron');
const stone=()=>m(pick(GRANITE)),glass=l=>m('#27323a','window',l);
const detail=(x,z)=>{const d=Math.hypot(x,z);return d<14?2:d<46?1:0;};

// ---- Set, split into parts the view can cull ------------------------------------------
const parts={};
const part=(name,d=2)=>{const k=parts[name]??=new Kit(2);k.detail=d;return k;};
const zone=(x,z)=>z<-73?'head':z>58?'town':z>13?'rear':z<-14?'ahead':(x<0?'near-left':'near-right')+(z>-1?'-back':'');
const put=(proto,x,y,z,options={})=>part(options.zone??zone(x,z)).add(proto,{x,y,z,...options});
const protos=new Map();
const proto=(name,make,d,seed=0)=>{const key=name+d+seed;if(!protos.has(key)){const k=new Kit(d);make(k,seed);protos.set(key,k);}return protos.get(key);};

// ---- Mole -----------------------------------------------------------------------------
const inner=z=>z>=BASTION.front&&z<=BASTION.back?BASTION.right:WALK.right;
const edge=z=>z>=BASTION.front&&z<=BASTION.back?BASTION.left:WALK.left;
const inGap=z=>GAPS.some(([c,h])=>Math.abs(z-c)<h);

/** Course of parapet between two bearings on the seaward side: base blocks, cap stones, low bench. */
function parapet(){
  for(const [row,y0,h,over] of [[0,0,.60,0],[1,.60,PARAPET.high-.60,.045]]){
    let z=WALK.back-1.2-row*.7;
    while(z>-74.6){
      const open=GAPS.find(([c,w])=>z<=c+w+.02&&z>c-w+.001);if(open){z=open[0]-open[1];continue;}
      const d=between(1.15,2.0)*(row?1.12:1);let end=z-d;
      const stop=GAPS.find(([c,w])=>z>c+w-.02&&end<c+w+.45);if(stop)end=stop[0]+stop[1];
      for(const turn of [BASTION.back,BASTION.front])if(z>turn+.01&&end<turn+.4)end=turn;
      const mid=(z+end)/2,x=inner(mid)+PARAPET.wide/2,k=part(zone(x,mid),detail(x,mid));
      k.box(PARAPET.wide+over*2+between(-.02,.02),h-.012,z-end-.016,[x+between(-.012,.012),y0+h/2,mid],stone(),{bevel:row?.045:.03,chip:.035,random,yaw:between(-.006,.006)});
      z=end;
    }
  }
  // A rubble core shows through the joints instead of the sea behind them.
  const stops=[WALK.back-1.2,...GAPS.slice().sort((a,b)=>b[0]-a[0]).flatMap(([c,w])=>[c+w,c-w]),-74.6];
  for(let i=0;i<stops.length;i+=2)for(const [a,b] of [[stops[i],BASTION.back],[Math.min(stops[i],BASTION.back),-1],[Math.min(stops[i],-1),BASTION.front],[Math.min(stops[i],BASTION.front),-90]]){
    const z1=a-(a===stops[i]?.24:0),z0=Math.max(b,stops[i+1]+.24);if(z1-z0<.1)continue;const mid=(z0+z1)/2;
    part(zone(inner(mid),mid),0).box(PARAPET.wide-.16,PARAPET.high+.10,z1-z0,[inner(mid)+PARAPET.wide/2,PARAPET.high/2-.09,mid],m('#5d564d','rock'));
  }
  // End stones of every break stand a little proud, with an iron post and a hanging chain across.
  for(const [c,w] of GAPS){
    const x=inner(c)+PARAPET.wide/2,d=detail(x,c),k=part(zone(x,c),d);
    k.box(PARAPET.wide+.5,.10,2*w,[x+.05,-.03,c],stone(),{bevel:.03,chip:.03,random});
    if(d){
      for(const s of [-1,1])k.lathe([[.09,0],[.09,.05],[.045,.09],[.04,.80],[.065,.84],[.065,.90],[0,.94]],[x+.12,.02,c+s*(w-.30)],iron,8);
      for(const y of [.78,.42])k.tube(Array.from({length:9},(_,i)=>{const t=i/8;return [x+.12,y-.17*Math.sin(Math.PI*t),c+(2*t-1)*(w-.30)];}),.021,rust,5);
    }
  }
}
function body(){
  const core=m('#7b766f');
  // Seaward and harbour faces. Block courses are drawn on them in surface metres.
  const wall=(a,b,y0,y1,out,name)=>part(name,1).sheet((u,v)=>[lerp(a[0],b[0],u),lerp(y0,y1,v),lerp(a[1],b[1],u)],Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/5)),3,m('#8d857b','stone',.5),(u,v)=>[u*Math.hypot(b[0]-a[0],b[1]-a[1]),lerp(y0,y1,v)],out);
  const deep=WATER-.9,R=x=>x+PARAPET.wide;
  wall([R(BASTION.right),BASTION.back],[R(BASTION.right),-1],deep,0,[1,0,0],'near-right-back');wall([R(BASTION.right),-1],[R(BASTION.right),BASTION.front],deep,0,[1,0,0],'near-right');
  wall([R(WALK.right),BASTION.front],[R(WALK.right),-75],deep,0,[1,0,0],'ahead');
  wall([R(WALK.right),WALK.back],[R(WALK.right),BASTION.back],deep,0,[1,0,0],'rear');
  wall([WALK.right,BASTION.front],[R(BASTION.right),BASTION.front],deep,.9,[0,0,-1],'near-right');
  wall([WALK.right,BASTION.back],[R(BASTION.right),BASTION.back],deep,.9,[0,0,1],'near-right-back');
  wall([BASTION.left,BASTION.back],[BASTION.left,-1],deep,-.02,[-1,0,0],'near-left-back');wall([BASTION.left,-1],[BASTION.left,BASTION.front],deep,-.02,[-1,0,0],'near-left');
  wall([BASTION.left,BASTION.front],[WALK.left,BASTION.front],deep,-.02,[0,0,-1],'near-left');
  wall([BASTION.left,BASTION.back],[WALK.left,BASTION.back],deep,-.02,[0,0,1],'near-left-back');
  wall([WALK.left,WALK.back],[WALK.left,BASTION.back],deep,-.02,[-1,0,0],'rear');
  wall([WALK.left,BASTION.front],[WALK.left,-75],deep,-.02,[-1,0,0],'ahead');
  wall([LEDGE.left,LEDGE.back],[LEDGE.left,LEDGE.end],deep,LEDGE.y-.02,[-1,0,0],'ahead');
  wall([LEDGE.left,LEDGE.back],[WALK.left,LEDGE.back],deep,LEDGE.y-.02,[0,0,1],'ahead');
  wall([LEDGE.left,LEDGE.end],[WALK.left,LEDGE.end],deep,LEDGE.y-.02,[0,0,-1],'ahead');
  void core;
  // Coping stones along the harbour edge, tied with iron cramps in the shader.
  const run=(x,y,from,to,wide,high)=>{let z=from;while(z>to+.05){
    const end=Math.max(to,z-between(1.25,2.3)),d=detail(x,z);
    part(zone(x,(z+end)/2),d).box(wide,high,z-end-.014,[x+wide/2-.03,y+.045-high/2+between(-.006,.006),(z+end)/2],stone(),{bevel:.05,chip:.03,random});z=end;}};
  run(BASTION.left,0,BASTION.back,BASTION.front,.62,.42);
  run(WALK.left,0,BASTION.front,-73.8,.58,.42);run(WALK.left,0,WALK.back,BASTION.back,.58,.42);
  run(LEDGE.left,LEDGE.y,LEDGE.back,LEDGE.end,.55,.36);
  // Stairs that come down towards the player, one flight on to the landing and one to the water.
  for(const [x,z,top,n] of [[-5.2,-33.5,0,4],[-5.2,-52.5,0,4]])for(let i=0;i<n;i++)
    part('ahead',1).box(1.55,.62-.155*i,.36,[x,top-.155*i-(.62-.155*i)/2-.03,z+.18+.36*i],stone(),{bevel:.03});
  for(let i=0;i<7;i++)part('ahead',1).box(.95,.24,.34,[LEDGE.left-.44,LEDGE.y-.10-.17*i,-21.5-.34*i],stone(),{bevel:.03,bottom:true});
}

/** Quarry blocks tipped against the seaward foot. */
function armour(){
  const tone=['#6f6a65','#7d776f','#5f5d5b','#8a8176'];
  const rock=(x,y,z,s,d)=>part(zone(x,z),d).box(s*between(.9,1.5),s*between(.7,1.05),s*between(.9,1.4),[x,y,z],m(pick(tone),'rock'),
    {bevel:s*.13,chip:s*.24,random,yaw:random()*6.3,pitch:between(-.5,.5),roll:between(-.5,.5),bottom:true});
  for(const [c,w] of GAPS){
    const x0=inner(c)+PARAPET.wide,d=detail(x0,c),reach=d===2?6.5:3.2;
    for(let row=0;row<(d===2?5:3);row++)for(let z=c-w-reach;z<c+w+reach;z+=between(.85,1.35)){
      const x=x0+.55+row*1.12+between(-.3,.3);rock(x,WATER+.72-row*.33+between(-.22,.24),z,between(.85,1.45),d===2?1:0);
    }
  }
  for(let i=0;i<46;i++){ // Skirt of the pier head, where the swell meets it first.
    const a=(-70+i*5.0)*Math.PI/180,r=HEAD.radius+.9+(i%3)*.95;if(Math.sin(a)*r+HEAD.x<-4&&Math.cos(a)>0)continue;
    rock(HEAD.x+Math.sin(a)*r,WATER+.65-(i%3)*.3,HEAD.z+Math.cos(a)*r,between(1.1,1.9),0);
  }
  for(let i=0;i<34;i++){const t=i/33;rock(QUAY.right+between(-2,7)+t*3,WATER+between(.3,1.2),66+t*30,between(1.6,3.2),0);}
}

// ---- Street furniture -----------------------------------------------------------------
function lamp(k){
  const f=!k.detail;
  k.lathe(f?[[.17,0],[.15,.35],[.055,.55],[.045,LAMP_Y-.32]]:[[.20,0],[.20,.07],[.155,.11],[.15,.42],[.175,.45],[.175,.50],[.085,.62],[.062,1.0],[.055,1.7],[.07,1.74],[.07,1.80],[.052,1.86],[.044,LAMP_Y-.46],[.075,LAMP_Y-.42],[.03,LAMP_Y-.36],[.05,LAMP_Y-.29]],[0,0,0],iron,f?6:12);
  if(!f)k.bar([-.30,LAMP_Y-.62,0],[.30,LAMP_Y-.62,0],.017,iron,5);
  // Tapered four-pane lantern in an iron cage.
  const a=.125,b=.205,y0=LAMP_Y-.24,y1=LAMP_Y+.20,g=m('#ffcf8c','lamp',1);
  for(let i=0;i<4;i++){const t=i*Math.PI/2,c=Math.cos(t),s=Math.sin(t),p=(u,y,r)=>[u*c+r*s,y,-u*s+r*c];
    k.flat([p(-a,y0,a),p(a,y0,a),p(b,y1,b),p(-b,y1,b)],g,[s,.1,c],[[-1,-1],[1,-1],[1,1],[-1,1]]);
    if(!f)k.bar(p(a,y0,a),p(b,y1,b),.014,iron,4);}
  k.box(.31,.045,.31,[0,y0-.015,0],iron,{bevel:.012,bottom:true});
  k.lathe([[.30,y1],[.285,y1+.035],[.13,y1+.17],[.12,y1+.24],[.055,y1+.27],[.03,y1+.33],[.045,y1+.36],[0,y1+.42]],[0,0,0],iron,f?6:12,{crease:.5});
}
function bollard(k){k.lathe([[.27,0],[.27,.06],[.20,.10],[.165,.18],[.155,.38],[.21,.44],[.235,.50],[.22,.57],[.12,.615],[0,.625]],[0,0,0],iron,14);}
function ring(k){const n=12;k.tube(Array.from({length:n},(_,i)=>{const a=2*Math.PI*i/n;return [Math.cos(a)*.15,.035+.02*Math.sin(a),Math.sin(a)*.15];}),.021,rust,5,{closed:true});k.box(.10,.05,.10,[.15,.02,0],rust,{bevel:.015});}
function ladder(k){
  for(const s of [-1,1])k.tube([[.42,0,s*.22],[.42,.50,s*.22],[.30,.72,s*.22],[.08,.72,s*.22],[-.09,.52,s*.22],[-.12,0,s*.22],[-.12,-1.9,s*.22]],.024,rust,6);
  for(let i=0;i<7;i++)k.bar([-.12,-.12-.28*i,-.22],[-.12,-.12-.28*i,.22],.016,rust,5);
}
function pot(k){ // Creel: bent hoops under netting on a slatted base.
  const L=.72,W=.44,H=.36,net=m('#4a5a50','rope');
  k.box(L,.05,W,[0,.03,0],oak,{bevel:.01});
  k.sheet((u,v)=>{const a=Math.PI*v;return [(u-.5)*(L-.04),.05+H*Math.sin(a)**.8,-Math.cos(a)*W*.48];},2,k.detail===2?7:4,net,(u,v)=>[u*L,v*.9],(u,v)=>[0,Math.sin(Math.PI*v),-Math.cos(Math.PI*v)]);
  for(const s of [-1,1])k.flat(Array.from({length:7},(_,i)=>{const a=Math.PI*i/6;return [s*(L/2-.02),.05+H*Math.sin(a)**.8,-Math.cos(a)*W*.48];}),net,[s,0,0]);
  if(k.detail===2)for(const x of [-.33,0,.33])k.tube(Array.from({length:7},(_,i)=>{const a=Math.PI*i/6;return [x*L*1.02,.055+(H+.012)*Math.sin(a)**.8,-Math.cos(a)*W*.495];}),.014,oak,4);
}
function rack(k){ // Trestles with nets hung to dry, cork floats along the head rope.
  const L=5.2,H=1.95;
  for(let i=0;i<4;i++){const z=-L/2+L*i/3;for(const s of [-1,1])k.bar([s*.42,0,z],[s*.02,H+.06,z],.038,grey,6);if(k.detail)k.bar([-.24,.85,z],[.24,.85,z],.026,grey,5);}
  k.tube([[0,H,-L/2-.35],[0,H-.03,0],[0,H,L/2+.35]],.045,grey,6);
  const drape=(z0,z1,drop,tone,s,seed)=>{
    const fall=u=>drop*(.72+.28*Math.sin(u*7+seed)*Math.sin(u*3.1+seed*2)),n=k.detail===2?13:7;
    k.sheet((u,v)=>[s*(.055+.10*v+.050*Math.sin(u*19+seed)*v+.03*Math.sin(u*43+seed)),H+.055-fall(u)*v,lerp(z0,z1,u)+.05*Math.sin(v*4+u*9)],n,k.detail===2?4:2,m(tone,'rope'),(u,v)=>[u*Math.abs(z1-z0),v*drop],[s,.1,0]);
  };
  drape(-2.6,-.55,1.55,'#48605a',1,1);drape(-2.55,-.6,1.2,'#48605a',-1,2);drape(-.4,1.15,1.72,'#6a5a40',1,4);drape(-.35,1.1,1.45,'#6a5a40',-1,5);drape(1.35,2.55,1.35,'#3f5560',1,7);drape(1.3,2.6,1.62,'#3f5560',-1,8);
  if(k.detail===2)for(let i=0;i<11;i++)k.lathe([[0,-.05],[.045,-.04],[.045,.04],[0,.05]],[.10*(i%2?1:-1),H+.03,-2.45+i*.48],m(i%5?'#b99a63':'#cfc6b2','paint'),6,{axis:[0,0,1]});
}
function barrel(k){k.lathe([[.24,0],[.29,.22],[.31,.44],[.29,.66],[.24,.88],[.215,.88],[.21,.83],[0,.83]],[0,0,0],m('#7a5c3f','wood'),14,{crease:.7});for(const [y,r] of [[.10,.268],[.30,.306],[.58,.306],[.78,.268]])k.lathe([[r,-.022],[r+.006,0],[r,.022]],[0,y,0],rust,14);}
function anchor(k){ // Old stocked anchor, leaning.
  k.tube([[0,.12,0],[0,1.0,0],[0,1.72,0]],t=>.062-.018*t,rust,8);
  for(const s of [-1,1]){k.tube([[0,.10,0],[s*.26,.14,0],[s*.48,.34,0],[s*.58,.60,0]],t=>.062-.022*t,rust,7);k.box(.22,.28,.045,[s*.54,.52,0],rust,{bevel:.015,roll:-s*.55,bottom:true});}
  k.bar([0,1.52,-.62],[0,1.52,.62],.040,rust,7);
  k.tube(Array.from({length:10},(_,i)=>{const a=2*Math.PI*i/10;return [Math.cos(a)*.12,1.84+Math.sin(a)*.12,0];}),.022,rust,5,{closed:true});
}
function winch(k){
  k.box(1.5,.16,1.05,[0,.08,0],stone(),{bevel:.05});
  for(const x of [-.5,.5]){k.box(.09,.80,.62,[x,.55,0],iron,{bevel:.02,taper:.55});k.lathe([[.13,-.06],[.13,.06]],[x,.80,0],iron,10,{axis:[1,0,0]});}
  k.lathe([[.34,-.46],[.34,-.42],[.17,-.40],[.17,.40],[.34,.42],[.34,.46]],[0,.80,0],iron,16,{axis:[1,0,0]});
  k.lathe(Array.from({length:17},(_,i)=>[i%2?.255:.215,-.38+i*.0475]),[0,.80,0],m('#8f7d5c','rope'),12,{axis:[1,0,0],crease:2});
  const x=.70;k.tube(Array.from({length:18},(_,j)=>{const a=2*Math.PI*j/18;return [x,.80+Math.cos(a)*.42,Math.sin(a)*.42];}),.028,iron,6,{closed:true});
  for(let j=0;j<5;j++){const a=2*Math.PI*j/5;k.bar([x,.80,0],[x,.80+Math.cos(a)*.41,Math.sin(a)*.41],.018,iron,5);}
  k.bar([-.62,.80,0],[.80,.80,0],.04,iron,7);k.bar([x+.02,1.18,.12],[x+.24,1.18,.12],.022,oak,6);
}
function wagon(k){ // Flat quarry wagon on the old rails, loaded with two dressed blocks.
  k.box(1.36,.16,2.6,[0,.62,0],grey,{bevel:.03,bottom:true});
  for(let i=0;i<9;i++)k.box(1.46,.05,.27,[0,.725,-1.2+i*.30],i%3?grey:oak,{bevel:.012});
  for(const z of [-.78,.78]){k.bar([-.60,.33,z],[.60,.33,z],.05,iron,7);for(const x of [-.53,.53]){k.lathe([[0,-.05],[.31,-.05],[.31,.03],[.35,.035],[.35,.055],[.10,.06],[.09,.10],[0,.10]],[x,.33,z],rust,16,{axis:[Math.sign(x)*-1,0,0]});k.box(.12,.28,.34,[x*1.12,.46,z],iron,{bevel:.02,bottom:true});}}
  k.box(.95,.52,1.05,[-.08,1.01,-.52],m('#a89f93'),{bevel:.04,chip:.04,random,yaw:.05});k.box(.82,.44,.90,[.06,.97,.66],m('#8f8478'),{bevel:.04,chip:.04,random,yaw:-.09});
  for(const z of [-1.42,1.42])for(const x of [-.38,.38])k.lathe([[.07,0],[.07,.12],[.11,.13],[.11,.17],[0,.17]],[x,.60,z],iron,8,{axis:[0,0,Math.sign(z)]});
}
function gull(k){
  const white=m('#e8e2d6','paint'),wing=m('#8e959b','paint'),dark=m('#2a2c30','paint');
  k.tube([[-.21,.16,0],[-.12,.17,0],[.02,.185,0],[.12,.21,0],[.155,.265,0],[.175,.30,0],[.215,.30,0]],t=>t<.12?.012:t<.45?.030+.05*Math.sin((t-.1)*4.4):t<.7?.052:t<.95?.036:.006,white,7);
  for(const s of [-1,1]){k.sheet((u,v)=>[-.27+.36*u,.215-.055*v-.02*u*(1-u),s*(.030+.036*Math.sin(Math.PI*v))],4,2,wing,undefined,[0,.4,s]);k.bar([.0,.13,s*.02],[.01,0,s*.02],.006,m('#b98a3a','paint'),3);}
  k.bar([-.27,.185,0],[-.19,.18,0],.014,dark,4);k.bar([.205,.297,0],[.25,.288,0],.009,m('#c79a3e','paint'),4);
}

// ---- Pier head and lighthouse ---------------------------------------------------------
function head(){
  const k=part('head',2),{x,z,radius:R,rise}=HEAD,at=[x,0,z],pave=m('#978e83','stone',.25);
  k.lathe([[R+.25,WATER-.9],[R,-.30],[R+.10,-.24],[R+.10,.03],[R-.55,.05]],at,m('#8d857b','stone',.5),44,{crease:.4});
  let y=.05;
  for(const r of [R-1.5,R-2.0,R-2.5]){k.lathe([[r+.5,y],[r+.02,y]],at,pave,44);k.lathe([[r+.03,y],[r+.03,y+rise-.03],[r,y+rise]],at,m('#b3a99b'),44,{crease:.3});y+=rise;}
  for(const [a,b] of [[R-2.5,8.5],[8.5,0]])k.lathe([[a,y],[b,y]],at,pave,44);
  // Curved breastwork round the seaward half, in separate stones.
  for(let i=0;i<26;i++){const a=(62+i*9.2)*Math.PI/180,r=R-.42;
    k.box(2.18,1.02,.80,[x+Math.sin(a)*r,.55,z+Math.cos(a)*r],stone(),{bevel:.06,yaw:a,chip:.05,random});}
  tower(k,y);house(k,y);mast(k,y);
}
function tower(k,ground){
  const {x,z,lamp}=TOWER,at=[x,ground,z],white=m('#ded8cc','plaster'),band=m('#ded8cc','plaster'),base=m('#a0978b','stone',.5),red=m('#6e2f24','paint'),H=lamp-ground;
  k.lathe([[4.6,0],[4.6,.42],[4.35,.46],[4.35,.86],[4.1,.90],[3.55,.92]],at,m('#aaa195'),28,{crease:.4});
  k.lathe([[3.50,.90],[3.42,3.3],[3.55,3.38],[3.55,3.62],[3.20,3.72]],at,base,28,{crease:.4});
  const r=t=>3.16-1.06*t**.82,shaft=Array.from({length:9},(_,i)=>[r(i/8),3.7+(H-7.2)*i/8]);
  k.lathe(shaft,at,white,28);
  const top=H-3.5;
  k.lathe([[2.08,top],[2.28,top+.10],[2.28,top+.30],[2.12,top+.38],[2.14,top+.95],[2.5,top+1.25],[3.02,top+1.55],[3.12,top+1.62],[3.12,top+1.86],[1.9,top+1.90]],at,band,28,{crease:.35});
  for(let i=0;i<14;i++){const a=2*Math.PI*i/14;k.box(.22,.78,.62,[x+Math.sin(a)*2.55,ground+top+1.10,z+Math.cos(a)*2.55],white,{yaw:a,bevel:.03,bottom:true});}
  const deck=top+1.88,n=20;
  for(let i=0;i<n;i++){const a=2*Math.PI*i/n;k.bar([x+Math.sin(a)*3.0,ground+deck,z+Math.cos(a)*3.0],[x+Math.sin(a)*3.0,ground+deck+1.08,z+Math.cos(a)*3.0],.035,red,4);}
  for(const h of [.40,.74,1.08])k.tube(Array.from({length:30},(_,i)=>{const a=2*Math.PI*i/30;return [x+Math.sin(a)*3.0,ground+deck+h,z+Math.cos(a)*3.0];}),h>1?.045:.026,red,4,{closed:true});
  k.lathe([[1.62,deck],[1.62,deck+.92],[1.72,deck+.96],[1.72,deck+1.06],[1.5,deck+1.08]],at,red,20,{crease:.4});
  k.lathe([[1.45,deck+1.06],[1.45,deck+3.05]],at,m('#ffdc9e','lamp',.9),12,{crease:.1});
  for(let i=0;i<12;i++){const a=2*Math.PI*i/12;k.bar([x+Math.sin(a)*1.5,ground+deck+1.0,z+Math.cos(a)*1.5],[x+Math.sin(a)*1.5,ground+deck+3.1,z+Math.cos(a)*1.5],.05,red,4);}
  k.tube(Array.from({length:18},(_,i)=>{const a=2*Math.PI*i/18;return [x+Math.sin(a)*1.5,ground+deck+2.05,z+Math.cos(a)*1.5];}),.035,red,4,{closed:true});
  k.lathe([[1.82,deck+3.04],[1.86,deck+3.18],[1.70,deck+3.28],[1.25,deck+3.86],[.66,deck+4.24],[.36,deck+4.34],[.34,deck+4.62],[.42,deck+4.68],[.30,deck+4.95],[0,deck+5.08]],at,red,20,{crease:.5});
  k.bar([x,ground+deck+5.0,z],[x,ground+deck+6.7,z],.04,iron,5);
  k.flat([[x-.7,ground+deck+6.05,z],[x+.5,ground+deck+5.9,z],[x+.5,ground+deck+6.2,z]],iron,[0,0,1]);
  // Door towards the walk, up a short flight, and windows that climb with the stair.
  const face=.32,door=[x+Math.sin(face)*3.46,ground,z+Math.cos(face)*3.46];
  k.box(1.75,3.0,.5,[door[0],ground+2.35,door[2]],m('#b3a99b'),{yaw:face,bevel:.07});
  k.box(1.10,2.25,.10,[door[0]+Math.sin(face)*.26,ground+2.05,door[2]+Math.cos(face)*.26],m('#3a4a44','paint'),{yaw:face,bevel:.02});
  for(let i=0;i<6;i++)k.box(2.1,.92-.153*i,.36,[door[0]+Math.sin(face)*(.6+.36*i),ground+(.92-.153*i)/2,door[2]+Math.cos(face)*(.6+.36*i)],stone(),{yaw:face,bevel:.03});
  for(const [t,a] of [[.16,-.55],[.36,.25],[.56,-.25],[.77,.42]]){
    const rr=r(t),y=ground+3.7+(H-7.2)*t,p=(d,u,v)=>[x+Math.sin(a)*d+Math.cos(a)*u,y+v,z+Math.cos(a)*d-Math.sin(a)*u];
    k.box(.98,1.55,.42,p(rr-.06,0,0),m('#b9b1a4'),{yaw:a,bevel:.05,bottom:true});
    k.flat([p(rr+.17,-.30,-.52),p(rr+.17,.30,-.52),p(rr+.17,.30,.52),p(rr+.17,-.30,.52)],glass(.75),[Math.sin(a),0,Math.cos(a)]);
  }
}
function house(k,ground){ // Keeper's store beside the tower.
  const x=-12.4,z=-88.6,w=4.6,d=4.0,h=2.7;
  gabled(k,{x,y:ground,z,w,d,h,rise:1.5,wall:'#cfc7b8',roof:'#565b5e',yaw:.12,windows:[[-1.35,1.25],[1.45,1.25]],door:.05,chimney:1.4,lit:.85});
}
function mast(k,ground){ // Signal mast with yard and stays.
  const x=7.0,z=-90.5,top=ground+12.5;
  k.tube([[x,ground,z],[x,ground+7,z],[x,top,z]],t=>.13-.07*t,m('#d9d3c6','paint'),8);
  k.bar([x-2.6,ground+8.6,z],[x+2.6,ground+8.6,z],.06,m('#d9d3c6','paint'),6);
  for(const [a,b] of [[-3.6,2],[3.6,2],[0,-4]])k.bar([x,ground+10.6,z],[x+a,ground,z+b],.02,iron,3);
  for(const s of [-1,1])k.bar([x,top-.5,z],[x+s*2.5,ground+8.6,z],.016,iron,3);
  k.lathe([[.6,0],[.6,.3],[.2,.35]],[x,ground,z],stone(),8);
}
/** Stone house with a pitched roof, chimneys, framed windows and shutters. Front faces +Z, turned by yaw. */
function gabled(k,{x,y,z,w,d,h,rise,wall,roof,yaw=0,windows=[],door,chimney,lit=.6,hip=false,eave=.32,rubble=false,shutter}){
  const c=Math.cos(yaw),s=Math.sin(yaw),p=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c],n=(a,b,e)=>[a*c+e*s,b,-a*s+e*c],W=m(wall,rubble?'rubble':'plaster');
  const far=!k.detail;
  // Walls carry several rows of vertices, so the shade of the eaves stays at the eaves.
  for(const [out,half,span] of [[[0,0,1],d/2,w],[[1,0,0],w/2,d],[[-1,0,0],w/2,d],...(far?[]:[[[0,0,-1],d/2,w]])]){
    const row=[0,.20,.62,1];
    k.sheet((u,v)=>{const s=(u-.5)*span,t=v*3,i=Math.min(2,Math.floor(t)),q=lerp(row[i],row[i+1],t-i)*h;return out[2]?p(s,q,half*out[2]):p(half*out[0],q,s);},1,3,W,(u,v)=>[u*span,v*h],n(...out));
  }
  if(!far)k.box(w+.10,.42,d+.10,[x,y+.21,z],m('#8f877c','stone',.5),{yaw,bevel:0});
  const E=eave,top=h+rise,R=m(roof,'roof'),in0=hip?Math.min(w/2-.4,d*.42):-E*.6,slope=Math.hypot(d/2+E,rise);
  for(const f of [-1,1]){
    k.flat([p(-w/2-E*.6,h-E*.5,f*(d/2+E)),p(w/2+E*.6,h-E*.5,f*(d/2+E)),p(w/2-in0,top,0),p(-w/2+in0,top,0)],R,n(0,.8,f),[[0,0],[w,0],[w-in0,slope],[in0,slope]]);
    k.flat([p(-w/2-E*.6,h-E*.5-.10,f*(d/2+E)),p(w/2+E*.6,h-E*.5-.10,f*(d/2+E)),p(w/2+E*.6,h-E*.5,f*(d/2+E)),p(-w/2-E*.6,h-E*.5,f*(d/2+E))],m('#6d6558','wood'),n(0,0,f));
    if(hip)k.flat([p(f*(w/2+E*.6),h-E*.5,-d/2-E),p(f*(w/2+E*.6),h-E*.5,d/2+E),p(f*(w/2-in0),top,0)],R,n(f,.8,0),[[0,0],[d,0],[d/2,slope]]);
    else k.flat([p(f*w/2,h,-d/2),p(f*w/2,h,d/2),p(f*w/2,top-.05,0)],W,n(f,0,0));
  }
  if(k.detail)k.tube([p(-w/2+in0,top+.02,0),p(w/2-in0,top+.02,0)],.09,m('#6b625a','stone'),5);
  if(chimney!==undefined)for(const q of [chimney].flat()){k.box(.62,1.25,.55,p(q,top+.12,-.1),m('#a59a8c'),{yaw,bevel:0});if(far)continue;k.box(.76,.10,.68,p(q,top+.76,-.1),m('#8a8074'),{yaw,bevel:0});for(const u of [-.14,.14])k.lathe([[.09,0],[.075,.30]],p(q+u,top+.80,-.1),m('#8b5a43','plaster'),6);}
  const pane=(u,v,hw,hh,on)=>{const f=d/2+.03,fr=m('#a89c88','paint');
    k.flat([p(u-hw-.10,v-hh-.12,f),p(u+hw+.10,v-hh-.12,f),p(u+hw+.10,v+hh+.12,f),p(u-hw-.10,v+hh+.12,f)],fr,n(0,0,1));
    k.flat([p(u-hw,v-hh,f+.045),p(u+hw,v-hh,f+.045),p(u+hw,v+hh,f+.045),p(u-hw,v+hh,f+.045)],glass(on),n(0,0,1),[[-1,-1],[1,-1],[1,1],[-1,1]]);
    if(shutter)for(const q of [-1,1]){const a=u+q*(hw+.12),b=a+q*hw*.95;k.flat([p(a,v-hh-.04,f+.03),p(b,v-hh-.04,f+.03),p(b,v+hh+.04,f+.03),p(a,v+hh+.04,f+.03)],m(shutter,'paint'),n(0,0,1),[[0,0],[hw,0],[hw,1.1],[0,1.1]]);}};
  for(const [u,v,on=random()<.62?lit:.02] of windows)pane(u,v,.36,.52,on);
  if(door!==undefined){k.box(1.25,2.25,.16,p(door,1.12,d/2+.02),m('#b5aa9b'),{yaw,bevel:0});k.box(.94,2.02,.06,p(door,1.02,d/2+.11),m(shutter??'#51463a','paint'),{yaw,bevel:0});k.box(1.5,.16,.5,p(door,.08,d/2+.3),m('#9a9184'),{yaw,bevel:0});}
}

// ---- Harbour town ---------------------------------------------------------------------
function tree(k,x,y,z,h,tone='#3b4a30'){
  k.bar([x,y-.3,z],[x+.1*h*.3,y+h*.5,z],.035*h,m('#4c3f33','wood'),3);
  for(let i=0;i<4;i++){const r=h*between(.19,.30),a=i*2.4+random(),q=[x+Math.cos(a)*h*.17*(i?1:0),y+h*(.56+.13*i*.6),z+Math.sin(a)*h*.17*(i?1:0)],s=random()*9;
    k.sheet((u,v)=>{const t=u*2*Math.PI,f=Math.PI*v,b=r*(1+.20*Math.sin(3*t+s)*Math.sin(2*f)+.15*Math.sin(5*t-s+f*3));return [q[0]+b*Math.sin(f)*Math.cos(t),q[1]-b*.72*Math.cos(f),q[2]+b*Math.sin(f)*Math.sin(t)];},6,3,m(tone,'leaf'),(u,v)=>[u*r*6,v*r*3],(u,v)=>{const t=u*2*Math.PI,f=Math.PI*v;return [Math.sin(f)*Math.cos(t),-Math.cos(f),Math.sin(f)*Math.sin(t)];});}
}
const frontRow=[];
function town(){
  const k=part('town',1);const wallTone=['#a8977d','#96856d','#b3a184','#8d8171','#bfae92','#a08b6e','#a59377'],tile=['#5d5650','#73503e','#645c54','#7b5843','#6a5040','#57534e'],shut=['#41584f','#3f5264','#6a4a38','#5a6052'];
  // Quay: front wall, coping and paved apron.
  k.sheet((u,v)=>[lerp(QUAY.left,WALK.left,u),lerp(WATER-.9,-.02,v),QUAY.front],14,3,m('#8d857b','stone',.5),(u,v)=>[u*70,lerp(WATER-.9,0,v)],[0,0,-1]);
  k.sheet((u,v)=>[lerp(WALK.right+PARAPET.wide,QUAY.right,u),lerp(WATER-.9,-.02,v),QUAY.front],8,3,m('#8d857b','stone',.5),(u,v)=>[u*34,lerp(WATER-.9,0,v)],[0,0,-1]);
  k.sheet((u,v)=>[lerp(QUAY.left,QUAY.right,u),0,lerp(QUAY.front,84,v)],24,5,m('#8f877c','stone',.25),(u,v)=>[u*114,v*21],[0,1,0]);
  for(let x=QUAY.left;x<QUAY.right;x+=3.1)if(x<WALK.left-1||x>WALK.right+.5)k.box(3.04,.40,.62,[x+1.55,-.15,QUAY.front+.28],stone(),{bevel:.04});
  // Hillside with retaining walls between the rows.
  const hill=(x,z)=>step(82,150,z)*24*(1-.35*step(20,70,x))*(1-.25*step(-50,-95,x))+(z>84?1.6:0)+1.1*Math.sin(x*.11+z*.07)*step(84,96,z);
  k.sheet((u,v)=>{const x=lerp(-98,66,u),z=lerp(83.5,152,v);return [x,hill(x,z)-.4,z];},22,9,m('#4e5a3a','leaf'),(u,v)=>[u*160,v*68],[0,1,-.3]);
  for(const [z,y,x0,x1] of [[84,2.4,QUAY.left,-1.6],[84,2.4,3.8,QUAY.right]])k.sheet((u,v)=>[lerp(x0,x1,u),v*y,z],10,1,m('#938a7e','stone',.5),(u,v)=>[u*(x1-x0),v*y],[0,0,-1]);
  for(let i=0;i<16;i++)k.box(4.6,.32,1.0,[1.1,.16+.32*i,81.5+.95*i],stone(),{bevel:.03}); // Steps up the lane, on the axis of the mole.
  let x=-66;const rows=[];
  while(x<36){const w=between(6.2,9.4);if(x+w>-2.6&&x<4.8){x=5.2;continue;}rows.push([x+w/2,w]);x+=w+between(.05,.9)+(random()<.22?2.6:0);}
  for(const [cx,w] of rows){
    const floors=random()<.66?2:random()<.5?3:1,h=floors*2.75+.5,tone=pick(wallTone),slate=pick(tile),n=Math.max(2,Math.round(w/2.6)),door=(Math.floor(random()*n)-(n-1)/2)*w/n;
    const windows=[];for(let f=0;f<floors;f++)for(let i=0;i<n;i++){const u=(i-(n-1)/2)*w/n;if(f||Math.abs(u-door)>.1)windows.push([u,1.55+2.75*f]);}
    frontRow.push([cx,w,h,tone,slate]);
    gabled(k,{x:cx,y:0,z:76.5+between(-.6,.6),w,d:between(7,8.4),h,rise:between(2.1,2.9),wall:tone,roof:slate,yaw:Math.PI+between(-.02,.02),windows,door,rubble:random()<.62,chimney:random()<.5?w*.36:[-w*.36,w*.34],shutter:pick(shut)});
  }
  for(const [cx,z,w,f] of [[-58,96,8,2],[-46,99,7,2],[-35,95,9,2],[-24,100,7.5,2],[-13,96,7,3],[-6,108,7,2],[8,98,7.5,2],[17,95,8,2],[27,101,8,1],[-52,113,8,1],[-30,114,8,2],[-17,112,7,2],[10,114,8,2],[23,116,7,1]]){
    const h=f*2.7+.5,n=3,windows=[];for(let j=0;j<f;j++)for(let i=0;i<n;i++)windows.push([(i-1)*w/n,1.5+2.7*j]);
    k.detail=0;gabled(k,{x:cx,y:hill(cx,z)-1.2,z,w,d:7,h:h+1.2,rise:2.3,wall:pick(wallTone),roof:pick(tile),yaw:Math.PI+between(-.10,.10),rubble:random()<.7,windows:windows.map(([u,v])=>[u,v+1.0]),chimney:w*.34,shutter:pick(shut)});k.detail=1;
  }
  // Dry-stone terraces and scrub across the slope.
  for(const [z,x0,x1] of [[92,-92,-4],[92,6,58],[104,-94,-2],[104,5,60],[121,-92,56]]){
    const n=Math.round((x1-x0)/8);k.sheet((u,v)=>{const x=lerp(x0,x1,u);return [x,hill(x,z)-.9+v*(1.7+.35*Math.sin(x*.7)),z-.3];},n,1,m('#85786a','rubble'),(u,v)=>[u*(x1-x0),v*1.8],[0,0,-1]);
  }
  for(let i=0;i<64;i++){const x=between(-92,60),z=between(86,142);if(Math.abs(x-1.1)<3.4)continue;const r=between(.8,1.9),s=random()*9,y=hill(x,z)-.5;
    k.sheet((u,v)=>{const t=(u-.5)*Math.PI*1.1+Math.PI,f=Math.PI*.5*v,b=r*(1+.20*Math.sin(3*t+s)+.12*Math.sin(7*t-s));return [x+b*Math.cos(f)*Math.sin(t)*1.3,y+b*.95*Math.sin(f),z+b*Math.cos(f)*Math.cos(t)];},5,2,m(pick(['#3b4a30','#4b5634','#54552f','#33432f']),'leaf'),(u,v)=>[u*r*4,v*r*2],(u,v)=>{const t=(u-.5)*Math.PI*1.1+Math.PI,f=Math.PI*.5*v;return [Math.cos(f)*Math.sin(t),Math.sin(f)+.1,Math.cos(f)*Math.cos(t)];});}
  for(let i=0;i<15;i++){ // Cypresses.
    const x=between(-90,58),z=between(88,132),h=between(5,9),y=hill(x,z)-.6;if(Math.abs(x-1.1)<4)continue;
    k.lathe([[.0,0],[h*.10,h*.10],[h*.125,h*.32],[h*.085,h*.66],[0,h]],[x,y,z],m('#2c3a27','leaf'),12,{crease:2});}
  for(let i=0;i<22;i++){const x=between(-92,60),z=between(90,140);if(Math.abs(x-1.1)<4)continue;tree(k,x,hill(x,z)-.6,z,between(4.2,8.5),pick(['#3b4a30','#465434','#33432f','#50583a']));}
  for(const [x,z,h] of [[-3.4,86.5,8],[6.4,87,9],[36.5,72,8],[38.5,78,9.5],[-70,76,8],[-72.5,83,9]])tree(k,x,h>8?1:0,z,h,'#34422d');
  // Boathouse over its slip, timber jetty and a hand crane.
  gabled(k,{x:-30,y:-.2,z:67.2,w:7.2,d:9,h:3.6,rise:2.3,wall:'#6f6452',roof:'#5a5f62',yaw:Math.PI,windows:[[-2.7,2.2,.7],[2.7,2.2,.7]]});
  k.box(3.6,3.1,.12,[-30,1.4,62.62],m('#3f4c49','paint'),{bevel:.02});k.box(.10,3.1,.16,[-30,1.4,62.6],m('#2c3331','paint'),{bevel:0});
  k.sheet((u,v)=>[-32.4+4.8*u,lerp(-.1,WATER-.5,v),lerp(62.8,56.5,v)],2,3,m('#80786d','stone',.25),(u,v)=>[u*4.8,v*6.5],[0,1,-.3]);
  k.box(2.0,.16,22,[-44,-.55,52],grey,{bevel:.03,bottom:true});for(let i=0;i<8;i++)for(const s of [-1,1])k.bar([-44+s*.95,WATER-.6,42+i*2.9],[-44+s*.95,.35,42+i*2.9],.12,oak,6);
  crane(k,-10.5,65.6);
  for(const [x,z,yaw] of [[-18,65,.4],[-17,65.6,.1],[-23.5,64.8,1.2],[14,66,.3],[15.2,65.4,.9]]){k.detail=0;for(let i=0;i<4;i++)crate(k,[x+(i%2)*.7,i>1?.31:0,z+(i%3)*.2],yaw+i*.1,'#85705a');k.detail=1;}
}
function crane(k,x,z){
  const post=m('#5d6664','iron'),tip=[x-5.6,8.6,z-4.4];
  k.lathe([[1.35,0],[1.30,1.1],[1.0,1.2],[0,1.2]],[x,0,z],m('#99907f'),14,{crease:.4});
  k.tube([[x,1.1,z],[x,6.4,z]],.24,post,8);k.box(1.5,1.6,1.3,[x+.7,2.2,z+.6],m('#59655f','paint'),{bevel:.05,yaw:.66,bottom:true});
  for(const s of [-.32,.32])k.bar([x+s*.6,1.7,z-s*.8],[tip[0]+s*.2,tip[1],tip[2]-s*.25],.09,post,5);
  for(let i=1;i<8;i++){const a=i/8,b=(i+.9)/8;k.bar([lerp(x+.2,tip[0],a),lerp(1.7,tip[1],a),lerp(z-.25,tip[2],a)],[lerp(x-.2,tip[0],b),lerp(1.7,tip[1],b),lerp(z+.25,tip[2],b)],.045,post,4);}
  k.bar([x,6.35,z],tip,.035,black,4);k.bar([x,6.35,z],[x+1.4,2.9,z+1.1],.06,post,5);
  k.bar(tip,[tip[0],2.4,tip[2]],.022,black,4);k.lathe([[0,0],[.17,.08],[.17,.34],[0,.42]],[tip[0],2.0,tip[2]],rust,7);
}

// ---- Placement ------------------------------------------------------------------------
parapet();body();armour();head();town();
for(const [x,z] of LAMPS){const y=Math.hypot(x-HEAD.x,z-HEAD.z)<HEAD.radius-1.6?.05+HEAD.rise*(Math.hypot(x-HEAD.x,z-HEAD.z)<HEAD.radius-2.5?3:1):0;put(proto('lamp',lamp,detail(x,z)),x,y,z,{yaw:.2*Math.sin(z)});}
for(const z of [-5.0,-.9,5.4,11.6])put(proto('bollard',bollard,2),BASTION.left+.34,.045,z);
for(const z of [-10.6,-18.4,-28,-40,-52,-64,18,27,38,50])put(proto('bollard',bollard,detail(4,z)),WALK.left+.32,.045,z);
for(const z of [-15,-24.5,-36,-47])put(proto('bollard',bollard,detail(8,z)),LEDGE.left+.36,LEDGE.y+.045,z);
for(const z of [-2.9,3.1,8.2])put(proto('ring',ring,2),BASTION.left+.36,.05,z,{yaw:z});
put(proto('ladder',ladder,2),BASTION.left-.02,.02,-3.9);put(proto('ladder',ladder,1),LEDGE.left-.02,LEDGE.y+.02,-29);
put(proto('rack',rack,2),-6.75,LEDGE.y+.02,-17.2,{yaw:.05});put(proto('rack',rack,1),-6.5,LEDGE.y+.02,-41.5,{yaw:-.04});put(proto('rack',rack,1),-2.95,.0,31,{yaw:.02});
{ // Landing gear on the harbour side, ahead of the player.
  const k=part('near-left',2);
  crate(k,[-4.75,0,-7.55],.16);crate(k,[-4.05,0,-7.75],-.10,'#7d8076');crate(k,[-4.55,.31,-7.62],.32,'#9a8460',m('#5b6b63','rope'));crate(k,[-3.32,0,-7.6],.5,'#8a7352');
  coil(k,[-5.05,.03,-6.1],.34,5);coil(part('near-left-back',2),[-4.9,.03,7.6],.36,4);float(k,[-3.75,.15,-7.05],.15,m('#c08a38','paint'));float(k,[-3.45,.13,-6.86],.13,m('#d3ccbc','paint'));float(part('near-left-back',2),[-5.0,.15,9.2],.15,m('#c08a38','paint'));
  heap(part('near-left-back',2),[-4.75,0,8.9],.74,.42,m('#48605a','rope'),3);put(proto('barrel',barrel,2),-4.7,0,12.4);put(proto('crate',k=>crate(k,[0,0,0],0,'#93805c'),2),-3.7,0,12.6,{yaw:.4});
  const a=part('ahead',2);
  for(const [x,z,yaw,y] of [[-7.0,-13.4,.1,0],[-6.95,-14.2,.0,0],[-7.0,-13.8,.05,.42],[-5.2,-13.2,1.5,0],[-5.15,-14.0,1.55,0],[-6.9,-24.0,.1,0],[-6.9,-24.8,-.1,0],[-6.9,-24.4,.02,.42],[-7.0,-25.7,.3,0]])put(proto('pot',pot,z>-20?2:1),x,LEDGE.y+y,z,{yaw});
  a.detail=1;for(const [x,z,yaw,y] of [[-5.3,-21.4,.1,0],[-5.3,-22.0,-.05,0],[-5.3,-21.7,.05,.31],[-5.35,-29.2,.4,0],[-6.9,-35.5,.2,0],[-6.2,-35.7,.0,0],[-6.6,-35.6,.1,.31]])crate(a,[x,LEDGE.y+y,z],yaw,pick(['#8a7352','#7d8076','#93805c']));
  heap(a,[-6.8,LEDGE.y,-31.5],1.0,.6,m('#6a5a40','rope'),6);coil(a,[-6.8,LEDGE.y,-20.6],.34,4);
}
{ // By the parapet.
  const k=part('near-right-back',2);
  for(const [x,y,z,yaw] of [[5.72,0,1.0,1.5],[5.70,0,1.62,1.62],[5.74,.42,1.3,1.55],[5.55,0,5.2,.3]])put(proto('pot',pot,2),x,y,z,{yaw});
  put(proto('barrel',barrel,2),5.92,0,7.2);crate(k,[5.85,0,8.3],1.5);crate(k,[5.88,.31,8.34],1.42,'#7d8076');
  part('near-right',2).add(proto('anchor',anchor,2),{x:5.66,y:-.02,z:-7.05,yaw:Math.PI/2+.12,pitch:0,roll:-.26});coil(part('near-right',2),[5.35,.0,-6.45],.30,4,m('#5a4a3c','iron'));
  coil(k,[5.75,0,3.3],.33,5);float(k,[5.45,.15,2.35],.15,m('#c08a38','paint'));float(k,[5.72,.12,2.52],.12,m('#d3ccbc','paint'));
  put(proto('winch',winch,1),4.05,0,-24.6,{yaw:-1.35});put(proto('winch',winch,2),4.0,0,17.4,{yaw:1.45});
  put(proto('wagon',wagon,1),3.25,.0,27.5);
  for(const z of [36.8,37.6,38.4])put(proto('pot',pot,1),4.35,0,z,{yaw:1.5});
}
for(const [x,y,z,yaw] of [[6.9,PARAPET.high,-8.0,2.5],[6.72,PARAPET.high,1.9,-2.6],[6.95,PARAPET.high,2.9,1.9],[-5.41,.67,5.4,.7],[5.4,PARAPET.high,-12.4,2.2],[5.5,PARAPET.high,-13.3,-2.8]])put(proto('gull',gull,Math.abs(z)<9?2:1),x,y,z,{yaw});
// Mooring lines from the bollards out to the boats.
const line=(a,b,sag=.35)=>part(zone(a[0],a[2]),1).tube(Array.from({length:8},(_,i)=>{const t=i/7;return [lerp(a[0],b[0],t),lerp(a[1],b[1],t)-sag*4*t*(1-t),lerp(a[2],b[2],t)];}),.017,m('#a08d68','rope'),4);
line([-5.41,.40,-5.0],[-9.3,-.85,-4.2]);line([-5.41,.40,-5.0],[-12.6,-.6,-3.0],.5);line([-5.41,.40,5.4],[-10.6,-1.0,4.6],.4);line([-7.7,-.2,-15],[-9.5,-.7,-12.1],.25);line([-7.7,-.2,-15],[-15.0,-.8,-17.0],.5);line([-4.0,.4,27],[-10.5,-.9,27.2],.4);

// ---- Things afloat: one part, each vertex knows its berth -------------------------------
// Two flotillas, so half of them can leave the picture when the player looks along the walk.
const fleets={'fleet-front':new Kit(2),'fleet-back':new Kit(2)};for(const k of Object.values(fleets))k.owner=[];
const berth=(i,kit,yaw)=>{const [x,z]=MOORED[i],fleet=fleets[z<0?'fleet-front':'fleet-back'],from=fleet.count;console.log('  berth',i,kit.idx.length/3);fleet.add(kit,{x,y:WATER,z,yaw});for(let j=from;j<fleet.count;j++)fleet.owner.push(i+1);};
const T=(d,o)=>make(trawler,d,o),S=(d,o)=>make(skiff,d,o);
berth(0,T(2,{skin:'#24405c',net:'#41584c'}),1.66);
berth(1,T(2,{L:9.4,B:3.2,D:1.05,skin:'#d6cfbf',band:'#2f5a52',house:.30,houseTone:'#5f7a70',roof:'#d2c9b6',mast:5.4,net:'#6d5b3e'}),2.18);
berth(2,S(2,{}),1.35);
berth(3,S(2,{L:3.6,B:1.45,D:.46,skin:'#7a4a34',band:'#e0d8c6',mast:false}),.75);
berth(4,T(1,{L:10.6,B:3.5,D:1.18,skin:'#4c2a24',band:'#d9d2c0',house:.66,houseTone:'#ded6c5',roof:'#3c4a4c',mast:6.0}),.42);
berth(5,T(1,{L:8.8,skin:'#3e5a4e',band:'#d9d2c0',roof:'#7a3a2a'}),-.5);
berth(6,T(1,{L:8.0,skin:'#d9d2c0',band:'#24405c',roof:'#33475a',house:.34}),2.5);
berth(7,S(1,{L:5.6,skin:'#33506a',band:'#e0d8c6'}),1.7);
berth(8,T(1,{L:7.6,skin:'#6a5236',band:'#d9d2c0',roof:'#5b3426'}),1.2);
berth(9,S(1,{L:6.2,skin:'#e0d8c6',band:'#7a3a2a'}),.2);
berth(10,make(sloop,2),2.75);
berth(11,T(0,{L:9.0,skin:'#24405c'}),2.9);
{ // Masts at the jetty and three sails far out; these stay still.
  const k=part('town',0);
  for(const [x,z,yaw] of [[-40.6,45,.2],[-47.4,48,3.3],[-40.8,53,.1],[-47.6,56,3.0],[-22,54,1.4],[-58,57,1.7],[-16,51,1.6]])k.add(random()<.5?T(0,{skin:pick(['#24405c','#d6cfbf','#4c2a24','#3e5a4e']),roof:pick(['#7a3a2a','#3c4a4c']),L:between(7,9)}):S(0,{L:between(5.5,7)}),{x,y:WATER,z,yaw});
  const far=part('sails',0);for(const [x,z,s,yaw] of [[150,-128,2.0,.5],[236,-46,2.2,2.6],[92,-262,2.2,1.1]])far.add(make(sloop,0,{striped:false}),{x,y:WATER,z,yaw,scale:s});
}

// ---- What the harbour gives back --------------------------------------------------------
// Plain copies of whatever stands over calm water. The shader folds them below the waterline.
const mirrors={'mirror-front':new Kit(0),'mirror-back':new Kit(0)};for(const k of Object.values(mirrors))k.owner=[];
{
  const shapes=[[0,{skin:'#24405c'},1.66],[1,{L:9.4,B:3.2,D:1.05,skin:'#d6cfbf',band:'#2f5a52',house:.30,houseTone:'#5f7a70',roof:'#d2c9b6',mast:5.4},2.18],[3,null,.75,{L:3.6,B:1.45,D:.46,skin:'#7a4a34',band:'#e0d8c6',mast:false}],
    [4,{L:10.6,B:3.5,D:1.18,skin:'#4c2a24',band:'#d9d2c0',house:.66,houseTone:'#ded6c5',roof:'#3c4a4c',mast:6.0},.42],[5,{L:8.8,skin:'#3e5a4e',band:'#d9d2c0',roof:'#7a3a2a'},-.5],[9,null,.2,{L:6.2,skin:'#e0d8c6',band:'#7a3a2a'}],
    [2,null,1.35,{}],[6,{L:8.0,skin:'#d9d2c0',band:'#24405c',roof:'#33475a',house:.34},2.5],[7,null,1.7,{L:5.6,skin:'#33506a',band:'#e0d8c6'}],[8,{L:7.6,skin:'#6a5236',band:'#d9d2c0',roof:'#5b3426'},1.2],[11,{L:9.0,skin:'#24405c'},2.9]];
  for(const [i,o,yaw,s] of shapes){const [x,z]=MOORED[i],k=mirrors[z<0?'mirror-front':'mirror-back'],from=k.count;k.add(o?T(0,o):S(0,s),{x,y:WATER,z,yaw});for(let j=from;j<k.count;j++)k.owner.push(i+1);}
  const k=mirrors['mirror-back'],from=k.count;
  k.sheet((u,v)=>[lerp(QUAY.left,WALK.left,u),lerp(WATER,0,v),QUAY.front],10,1,m('#8d857b','stone',.5),(u,v)=>[u*70,lerp(WATER,0,v)],[0,0,-1]);
  for(const [cx,w,h,tone,roof] of frontRow)if(cx<WALK.left+3){
    const z=72.6;k.sheet((u,v)=>[cx+(u-.5)*w,v*h,z],1,2,m(tone,'plaster'),(u,v)=>[u*w,v*h],[0,0,-1]);
    k.flat([[cx-w/2,h,z],[cx+w/2,h,z],[cx+w/2,h+2.4,z+4],[cx-w/2,h+2.4,z+4]],m(roof,'roof'),[0,.8,-1],[[0,0],[w,0],[w,4.6],[0,4.6]]);
    for(let f=0;f*2.75+2.1<h;f++)for(let i=0,n=Math.max(2,Math.round(w/2.6));i<n;i++)if((i*7+f*3+Math.round(cx))%5<3){const u=cx+(i-(n-1)/2)*w/n,y=1.55+2.75*f;k.flat([[u-.4,y-.55,z-.05],[u+.4,y-.55,z-.05],[u+.4,y+.55,z-.05],[u-.4,y+.55,z-.05]],glass(.75),[0,0,-1]);}
  }
  k.box(7.2,5,.2,[-30,2.5,62.6],m('#6f6452','plaster'));
  while(k.owner.length<k.count)k.owner.push(0);void from;
}
// ---- Light ----------------------------------------------------------------------------
const sun=disc(bearing(SUN.azimuth,SUN.elevation+.9),1.15,draft?3:7),moon=disc(bearing(MOON.azimuth,MOON.elevation),1.1,draft?2:5);
const lamps=[...LAMPS.map(([x,z])=>[x,LAMP_Y+(z<-78?.5:0)-.05,z,1]),[-12.4,3.0,-86.2,.5]];
// The walking surface stops rays too. The paving itself is laid at run time.
const floor=new Kit(0);
for(const [x0,x1,z0,z1,y] of [[BASTION.left,BASTION.right+.9,BASTION.front,BASTION.back,0],[WALK.left,WALK.right+.9,-75,BASTION.front,0],[WALK.left,WALK.right+.9,BASTION.back,64,0],[LEDGE.left,WALK.left,LEDGE.end,LEDGE.back,LEDGE.y]])
  floor.flat([[x0,y-.02,z0],[x1,y-.02,z0],[x1,y-.02,z1],[x0,y-.02,z1]],m('#999999'),[0,1,0]);
const fixed=Object.values(parts),started=Date.now();
const afloat=[...Object.values(fleets),...Object.values(mirrors)],world=new Hierarchy([...fixed,floor]),all=new Hierarchy([...fixed,floor,...Object.values(fleets)]);
console.log('world',world.pos.length/9,'triangles');
for(const kit of fixed)light(kit,world,{sun,moon,lamps});
for(const kit of afloat)light(kit,all,{sun,moon,lamps});
for(const [name,k] of protos)console.log('  ',name,k.idx.length/3);
// Lamp glass and lit panes never carry shade.
for(const kit of [...fixed,...afloat]){kit.seed=[];for(let i=0;i<kit.count;i++){if(kit.kind[i]===KIND.lamp)kit.bake[i*4+3]=1;kit.seed.push(0);}}
console.log('traced in',((Date.now()-started)/1000).toFixed(0),'s');
await write('coast',{...parts,...fleets,...mirrors});

async function map(name,[x0,z0,w,d],px,py,sample){
  const day=Buffer.alloc(px*py*3),night=Buffer.alloc(px*py*3);
  for(let j=0;j<py;j++)for(let i=0;i<px;i++){
    const v=sample(x0+(i+.5)/px*w,z0+(j+.5)/py*d),o=(j*px+i)*3;if(!v)continue;
    const u8=t=>Math.round(255*Math.min(1,Math.max(0,t)));
    day[o]=u8(v[0]);day[o+1]=u8(v[2]);day[o+2]=u8(Math.sqrt(v[3]*.5));night[o]=u8(v[1]);night[o+1]=u8(v[2]);night[o+2]=day[o+2];
  }
  const raw={raw:{width:px,height:py,channels:3}},dir='public/environments/coast/';
  for(const [data,suffix] of [[day,''],[night,'-night']])await sharp(data,raw).blur(.6).webp({quality:93,smartSubsample:true}).toFile(dir+name+suffix+'.webp');
  console.log(name,px+'x'+py,((Date.now()-started)/1000).toFixed(0),'s');
}
const up=[0,1,0],few=Array.from({length:draft?8:14},(_,i)=>{const u=(i+.5)/(draft?8:14),a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
const div=draft?2:1;
await map('ground',GROUND,512/div,1536/div,(x,z)=>{
  const ledge=x<WALK.left&&x>LEDGE.left&&z<LEDGE.back&&z>LEDGE.end;
  if(z<-75||z>64||!ledge&&(x<edge(z)-.1||x>inner(z)+.3))return [1,1,1,0];
  const p=[x,(ledge?LEDGE.y:0)+.012,z];
  return [seen(world,p,sun),seen(world,p,moon),ambient(world,p,up,1.35,few),lamplight(world,p,up,lamps)];
});
// Distance to the nearest solid at the waterline drives foam and shallows; then sun and moon on the water.
const boxes=[[BASTION.left,BASTION.right+.95,BASTION.front,BASTION.back],[WALK.left,WALK.right+.95,-76,64],[LEDGE.left,WALK.left,LEDGE.end,LEDGE.back],[QUAY.left,QUAY.right,QUAY.front,90],[LEDGE.left-.95,LEDGE.left,-23.9,-21.3],[-32.4,-27.6,58,63]];
for(const [c,w] of GAPS){const d=detail(inner(c),c),r=d===2?6.5:3.2,x=inner(c)+.9;boxes.push([x,x+(d===2?5.2:3.0),c-w-r,c+w+r]);}
await map('sea',SEA,432/div,558/div,(x,z)=>{
  let s=Math.hypot(x-HEAD.x,z-HEAD.z)-HEAD.radius-(z>HEAD.z+2&&x<-4?.2:2.4);
  for(const [x0,x1,z0,z1] of boxes){const a=Math.max(x0-x,x-x1),b=Math.max(z0-z,z-z1);s=Math.min(s,Math.hypot(Math.max(a,0),Math.max(b,0))+Math.min(0,Math.max(a,b)));}
  const p=[x,WATER+.03,z];
  return [seen(world,p,sun),seen(world,p,moon),Math.sqrt(Math.max(0,s)/16),0];
});
