// What the expedition left in the cavern: pit props, ladder, boat, landing, crates, survey lamp, hand line.
// Metres, +Y up, feet on y=0.
import {Kit,paint} from './kit.mjs';

const oak=paint('#6b5138'),pine=paint('#8a6d4a'),dark=paint('#3f3226'),wet=paint('#40362c'),iron=paint('#3c4046','metal'),steel=paint('#7d8086','metal'),brass=paint('#9a7440','metal');
const rope=paint('#97815e','cloth'),canvas=paint('#7b6a4c','cloth'),oil=paint('#4d5a57','cloth');
export const flame=(light,hex='#ffbe72')=>paint(hex,'lamp',light);
const kit=(make,lod=0)=>{const k=new Kit(lod);make(k);return k;},{sin,cos,PI}=Math;

/** Three-piece timber set: two leaning legs, a cap, wedges and dogs. */
export const props=(w,h,lod=0)=>kit(k=>{
  for(const s of [-1,1]){
    k.rod([s*(w+.22),-.3,0],[s*w,h,0],.15,oak,{sides:9,cap:true,r1:.135});
    k.box(.42,.10,.42,[s*(w+.2),.03,0],dark,{bevel:.02});k.box(.34,.09,.20,[s*(w-.02),h+.03,0],pine,{bevel:.01,bottom:true});
    k.rod([s*(w-.05),h-.62,.05],[s*(w-.62),h+.10,.05],.065,pine,{sides:6});
    k.sweep([[s*(w+.02),h-.24,-.17],[s*(w+.02),h-.24,.17]],.31,.05,iron,{lift:-.02,bottom:true});
  }
  k.rod([-w-.42,h+.21,0],[w+.42,h+.21,0],.165,oak,{sides:9,cap:true,r1:.15});
},lod);
/** Lagging boards that lie over the caps between two sets. */
export const lagging=(w,length,seed)=>kit(k=>{
  for(let i=0;i<7;i++){const x=-w+(i+.5)*2*w/7;k.box(2*w/7-.04,.045,length*(.92+.1*sin(i*5+seed)),[x,.02+.03*sin(i*3+seed),.06*sin(i*7+seed)],i%3?pine:oak,{bevel:.008,bottom:true,yaw:.03*sin(i*4+seed)});}
});
export const ladder=h=>kit(k=>{
  for(const s of [-1,1])k.rod([s*.23,0,0],[s*.20,h,0],.034,pine,{sides:7,cap:true});
  for(let i=1;i<h/.31;i++)k.rod([-.25,i*.31,0],[.25,i*.31,0],.019,oak,{sides:6,cap:true});
});
export const crate=(w=.86,h=.52,d=.6,tone=pine)=>kit(k=>{
  k.box(w,h-.05,d,[0,h/2,0],dark,{bevel:0});
  for(const s of [-1,1])for(let i=0;i<3;i++){const y=.09+i*(h-.10)/2.6;k.box(w+.02,(h-.1)/3.1,.022,[0,y,s*d/2],tone,{bevel:.006,bottom:true});k.box(.022,(h-.1)/3.1,d,[s*w/2,y,0],tone,{bevel:.006,bottom:true});}
  for(const s of [-1,1])for(const t of [-1,1])k.box(.07,h,.035,[s*(w/2-.05),h/2,t*(d/2+.022)],oak,{bevel:.008});
  for(let i=0;i<4;i++)k.box(w+.04,.024,d/4-.012,[0,h+.012,-d/2+(i+.5)*d/4],tone,{bevel:.006});
});
export const keg=()=>kit(k=>{
  k.lathe([[.19,0],[.235,.14],[.25,.31],[.235,.48],[.19,.62]],[0,0,0],oak,14);k.lathe([[.185,.60],[.17,.585],[0,.585]],[0,0,0],pine,14);
  for(const y of [.07,.20,.42,.55])k.lathe([[.215+.035*sin(y/.62*PI),y-.02],[.222+.035*sin(y/.62*PI),y+.02]],[0,0,0],iron,14);
});
export const coil=(r=.27,turns=5)=>kit(k=>{
  for(let j=0;j<turns;j++){const n=16,R=r-(j%2)*.035,p=Array.from({length:n+1},(_,i)=>{const a=2*PI*i/n+j;return [R*cos(a),.026+.044*j,R*sin(a)];});k.sweep(p,.05,.05,rope,{sides:5,lift:-.025,cap:false,bottom:true});}
  k.sweep([[r,.2,0],[r+.18,.06,.1],[r+.42,.02,.02],[r+.60,.02,.22]],.045,.045,rope,{sides:5,lift:-.02,bottom:true});
});
/** Tripod with a drum lantern: the warm light of the landing. */
export const surveyLamp=()=>kit(k=>{
  for(let i=0;i<3;i++){const a=i*2*PI/3+.4;k.rod([.46*sin(a),0,.46*cos(a)],[.05*sin(a),1.12,.05*cos(a)],.021,oak,{sides:6,cap:true});}
  k.lathe([[0,1.08],[.09,1.10],[.09,1.15],[.12,1.17],[.12,1.20],[0,1.20]],[0,0,0],brass,12);
  k.lathe([[.085,1.205],[.098,1.27],[.098,1.40],[.085,1.46]],[0,0,0],flame(1),12);
  for(let i=0;i<4;i++){const a=i*PI/2+.3;k.rod([.112*sin(a),1.19,.112*cos(a)],[.112*sin(a),1.48,.112*cos(a)],.007,brass,{sides:4});}
  k.lathe([[.13,1.47],[.125,1.50],[.06,1.57],[.055,1.62],[0,1.63]],[0,0,0],brass,12);
  k.sweep([[-.10,1.52,0],[-.09,1.68,0],[0,1.74,0],[.09,1.68,0],[.10,1.52,0]],.012,.012,iron,{sides:4});
});
export const lantern=(power=.9)=>kit(k=>{
  k.lathe([[.0,0],[.085,.01],[.085,.05],[.06,.07]],[0,0,0],brass,10);k.lathe([[.052,.07],[.062,.12],[.062,.19],[.05,.235]],[0,0,0],flame(power),10);
  k.lathe([[.075,.235],[.07,.26],[.035,.30],[0,.305]],[0,0,0],brass,10);k.sweep([[-.07,.25,0],[-.05,.38,0],[.05,.38,0],[.07,.25,0]],.009,.009,iron,{sides:4});
});
/** Surveyor's level on its legs. */
export const level=()=>kit(k=>{
  for(let i=0;i<3;i++){const a=i*2*PI/3+1;k.rod([.52*sin(a),0,.52*cos(a)],[.06*sin(a),1.30,.06*cos(a)],.022,pine,{sides:6,cap:true});}
  k.lathe([[0,1.28],[.10,1.29],[.10,1.33],[.05,1.35],[.05,1.39],[.08,1.40],[.08,1.43],[0,1.43]],[0,0,0],brass,12);
  k.rod([0,1.49,-.17],[0,1.49,.16],.036,brass,{sides:10,cap:true});k.rod([0,1.49,.14],[0,1.49,.22],.046,iron,{sides:10,cap:true});k.rod([0,1.49,-.22],[0,1.49,-.16],.026,iron,{sides:9,cap:true});
});
/** Rowing boat, bow at +Z, waterline at y=0. */
export const boat=()=>kit(k=>{
  const L=3.9,half=u=>.72*(u<.45?.74+.26*sin(u/.45*PI/2):Math.max(.02,1-((u-.45)/.55)**2.3)),rim=u=>.40+.30*Math.max(0,u-.5)**1.7+.07*(1-u)**2;
  const at=(u,v,s,q=1)=>[s*half(u)*q*(.42+.58*Math.sqrt(v)),-.24+(rim(u)+.24)*v,-L/2+L*u+.34*v*u**5];
  const skin=paint('#5d6f6c'),strake=paint('#a08a63'),inside=paint('#7c6443');
  for(const s of [-1,1]){
    k.sheet((u,v)=>at(u,v*.82,s),11,3,skin,(u,v)=>[u*L,v],[s,0,.05]);k.sheet((u,v)=>at(u,.82+v*.18,s),11,1,strake,(u,v)=>[u*L,v*.2],[s,.1,.05]);
    k.sheet((u,v)=>at(u*.975,.18+v*.82,s,.93),11,2,inside,(u,v)=>[u*L,v],[-s,.3,0]);
    k.sweep(Array.from({length:12},(_,i)=>at(i/11,1,s,.98)),.07,.045,oak,{lift:-.01,cap:false,bottom:true});
    k.sweep([[s*.70,rim(.42)+.02,.0-.30],[s*.70,rim(.42)+.11,-.30]],.05,.05,iron,{sides:5});
  }
  k.quad(at(0,.02,-1),at(0,.02,1),at(0,1,1),at(0,1,-1),skin,undefined,[0,0,-1]);k.quad(at(.012,.1,-1,.93),at(.012,.1,1,.93),at(.012,1,1,.93),at(.012,1,-1,.93),inside,undefined,[0,0,1]);
  k.sheet((u,v)=>{const p=at(.03+u*.86,.16,1,.9);return [p[0]*(1-2*v),-.10,p[2]];},8,3,wet,(u,v)=>[u*L,v*1.2],[0,1,0]);
  for(const u of [.20,.48,.74]){const w=half(u)*1.8,z=-L/2+L*u;k.box(w,.035,.22,[0,.23,z],pine,{bevel:.008,bottom:true});}
  for(const s of [-1,1]){k.rod([s*.30,.30,-1.55],[s*.24,.34,1.05],.022,pine,{sides:6});k.box(.12,.018,.52,[s*.235,.345,1.28],pine,{bevel:.005,bottom:true});}
  k.rod([0,.52,1.95],[0,.78,1.98],.03,oak,{sides:6,cap:true});
});
/** Plank landing on piles, long side along X. */
export const jetty=(L=4.2,w=1.5)=>kit(k=>{
  const n=Math.round(L/.24);for(let i=0;i<n;i++)k.box(.215,.045,w+.10*sin(i*5.1),[-L/2+(i+.5)*L/n,0,.03*sin(i*3.3)],i%4===1?oak:pine,{bevel:.008,yaw:.012*sin(i*7)});
  for(const s of [-1,1]){k.box(L,.12,.10,[0,-.09,s*(w/2-.16)],oak,{bevel:.01,bottom:true});for(let i=0;i<3;i++){const x=-L/2+.2+i*(L-.4)/2,tall=s<0&&i===0?.72:.10;k.rod([x,-1.5,s*(w/2-.04)],[x,tall,s*(w/2-.04)],.085,wet,{sides:8,cap:true});}}
});
/** Iron pin of the hand line, with its eye. */
export const pin=(h=.92,lod=0)=>kit(k=>{
  k.rod([0,-.4,0],[0,h,0],.024,iron,{sides:7,cap:true,r1:.018});
  if(!lod)k.sweep(Array.from({length:7},(_,i)=>{const a=i/6*2*PI;return [0,h+.035+.035*cos(a),.035*sin(a)];}),.013,.013,iron,{sides:4,cap:false});
},lod);
export const line=(points,r=.013,mat=rope,sides=5)=>kit(k=>{k.sweep(points,r*2,r*2,mat,{sides,lift:-r,cap:false,bottom:true});});
export const tarp=()=>kit(k=>{
  k.sheet((u,v)=>{const a=(u-.5)*2,b=(v-.5)*2,e=Math.max(Math.abs(a),Math.abs(b));return [a*.86,.66*(1-smoothstep(.62,1,e))+.03+.035*sin(u*19+v*7)*e,b*.62];},12,9,oil,(u,v)=>[u*1.7,v*1.2],[0,1,0]);
  for(const x of [-.32,.32])k.sweep(Array.from({length:9},(_,i)=>{const b=(i/8-.5)*2,e=Math.abs(b);return [x,.67*(1-smoothstep(.62,1,e))+.05,b*.63];}),.03,.03,rope,{sides:4,cap:false});
});
const smoothstep=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
export const pick=()=>kit(k=>{k.rod([0,0,0],[0,.95,0],.019,pine,{sides:6,cap:true});k.sweep([[-.27,.84,0],[-.12,.92,0],[.12,.92,0],[.28,.83,0]],.045,.04,iron,{sides:4,bottom:true});});
export const cable=(points,r=.03)=>kit(k=>{k.sweep(points,r*2,r*2,paint('#2c2a28','cloth'),{sides:5,lift:-r,cap:false,bottom:true});});
