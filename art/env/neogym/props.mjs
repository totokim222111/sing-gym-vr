// Equipment and furniture of the training hall. Every piece stands on y=0 at its own origin and
// thins itself out by kit.detail (2 at arm's length, 1 middle ground, 0 distant).
import {lerp,m,seeded,unit} from './kit.mjs';

export const C={petrol:'#1d4a50',deep:'#17343a',graphite:'#2b3033',ochre:'#b9822f',cream:'#d8d0bf',oak:'#b48a5c',pale:'#c9a779',walnut:'#6f4c33',rust:'#8a4b2c'};
export const steel=m('#2a3436','steel'),frame=m(C.deep,'steel'),petrol=m(C.petrol,'steel'),chrome=m('#c9ccce','chrome'),black=m('#1b1d1f','steel'),iron=m('#33373a','steel');
export const rubber=m('#1d2022','rubber'),oak=m(C.oak,'oak'),pale=m(C.pale,'oak'),walnut=m(C.walnut,'oak'),cream=m(C.cream,'plaster');
export const hide=hex=>m(hex,'leather'),felt=(hex,through=0)=>m(hex,'cloth',through);
const X=[1,0,0],Z=[0,0,1];
/** Tube with softly rounded corners through a list of points. */
export function bent(k,points,r,mat,sides=7,radius=.07){
  if(!k.detail)return k.tube(points,r,mat,3);
  const path=[points[0]],n=k.detail>1?3:1;
  for(let i=1;i+1<points.length;i++){
    const p=points[i],a=points[i-1],b=points[i+1],back=unit(a.map((v,j)=>v-p[j])),on=unit(b.map((v,j)=>v-p[j]));
    for(let j=0;j<=n;j++){const t=j/n;path.push(p.map((v,q)=>v+back[q]*radius*(1-t)**2+on[q]*radius*t*t));}
  }
  return k.tube([...path,points.at(-1)],r,mat,sides);
}
/** Upholstered pad: full edges, slightly crowned top. */
export function pad(k,w,h,d,at,mat,options={}){return k.box(w,h,d,at,mat,{bevel:Math.min(h*.42,.035),bottom:true,...options});}

export function heavyBag(k,tone=C.walnut,band=C.graphite){
  // Hangs from its own origin; the swivel is at y=0.
  const top=-.86,L=1.12,r=.185,skin=m(tone,'bag'),dark=m(band,'bag');
  k.lathe([[0,top-L-.03],[r*.62,top-L-.015],[r*.93,top-L+.05],[r,top-L+.13],[r,top-L+.19]],[0,0,0],dark,18,{crease:1.2});
  k.lathe([[r+.002,top-L+.19],[r*1.03,top-L*.6],[r*1.02,top-L*.3],[r+.002,top-.17]],[0,0,0],skin,18,{crease:1.2});
  k.lathe([[r,top-.17],[r,top-.05],[r*.9,top-.008],[r*.72,top],[0,top+.004]],[0,0,0],dark,18,{crease:1.2});
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2+.78,s=Math.sin(a),c=Math.cos(a);
    k.tube([[s*r*.99,top-.12,c*r*.99],[s*r*.93,top+.05,c*r*.93],[s*.03,-.36,c*.03]],i%2?.013:.012,m('#2a2624','rubber'),4);
  }
  k.lathe([[0,-.40],[.034,-.385],[.034,-.33],[0,-.315]],[0,0,0],chrome,8);
  if(k.detail)for(let i=0;i<6;i++)k.tube(Array.from({length:7},(_,j)=>{const a=j/6*2*Math.PI,x=.017*Math.sin(a),y=-.03-.05*i+.032*Math.cos(a);return i%2?[x,y,0]:[0,y,x];}),.0055,chrome,4);
  else k.bar([0,-.33,0],[0,0,0],.012,chrome,3);
}
/** Free-standing gantry along z with cross arms for the bags. */
export function gantry(k,z0,z1,hooks,h=2.98){
  const posts=Math.round((z0-z1)/5.2),at=i=>lerp(z0,z1,i/posts);
  for(let i=0;i<=posts;i++)for(const x of [-1.05,1.05]){
    k.box(.10,h,.10,[x,h/2,at(i)],petrol,{bevel:.012,along:1});k.box(.30,.018,.30,[x,.009,at(i)],steel,{bevel:.004});
    if(k.detail>1)for(const [a,b] of [[-.11,-.11],[.11,-.11],[-.11,.11],[.11,.11]])k.lathe([[.014,.018],[.014,.032],[0,.034]],[x+a,0,at(i)+b],chrome,6);
    k.bar([x,h-.55,at(i)],[x-Math.sign(x)*.5,h-.02,at(i)],.028,petrol,5);
  }
  for(const x of [-1.05,1.05])k.box(.10,.12,z0-z1+.10,[x,h+.05,(z0+z1)/2],petrol,{bevel:.012,bottom:true});
  for(const z of hooks){k.box(2.2,.09,.09,[0,h+.05,z],petrol,{bevel:.01,bottom:true});k.box(.12,.05,.12,[0,h-.01,z],chrome,{bevel:.008,bottom:true});}
}
export function rower(k){
  // Flywheel towards -z.
  for(const z of [-1.02,1.18]){k.bar([-.30,.045,z],[.30,.045,z],.032,steel,6);for(const s of [-1,1])k.lathe([[.045,-.03],[.052,0],[.045,.03]],[s*.30,.05,z],rubber,8,{axis:X});}
  k.box(.075,.10,2.2,[0,.30,.10],m('#9da2a4','chrome'),{bevel:.012,bottom:true});k.box(.022,.018,2.0,[0,.358,.14],chrome,{bevel:.004});
  k.bar([0,.28,1.16],[0,.05,1.18],.03,steel,6);bent(k,[[-.16,.05,-1.02],[-.10,.42,-.92],[.10,.42,-.92],[.16,.05,-1.02]],.026,steel,6);
  pad(k,.30,.055,.25,[0,.425,.42],hide('#26282a'));k.box(.15,.05,.17,[0,.38,.42],steel,{bevel:.01});
  for(const s of [-1,1]){k.box(.115,.022,.31,[s*.14,.31,-.36],rubber,{pitch:-.72,bevel:.008,bottom:true});k.box(.12,.03,.05,[s*.14,.37,-.41],felt(C.ochre),{pitch:-.72,bevel:.008,bottom:true});}
  k.lathe([[.0,-.10],[.24,-.10],[.285,-.07],[.285,.07],[.24,.10],[0,.10]],[0,.50,-.88],m('#24292b','steel'),20,{axis:X,crease:.5});
  for(const s of [-1,1]){
    k.lathe([[.20,.104],[.225,.108],[.235,.100]].map(([r,y])=>[r,y*s]),[0,.50,-.88],m(C.ochre,'steel'),20,{axis:X});
    if(k.detail>1)for(let i=0;i<9;i++){const a=i*.698;k.bar([s*.108,.50+.05*Math.cos(a),-.88+.05*Math.sin(a)],[s*.108,.50+.2*Math.cos(a),-.88+.2*Math.sin(a)],.004,chrome,3);}
  }
  k.bar([-.23,.545,-.52],[.23,.545,-.52],.015,rubber,6);k.bar([0,.545,-.53],[0,.545,-.62],.007,chrome,3);
  bent(k,[[0,.70,-.80],[.02,.98,-.74],[.02,1.05,-.60]],.018,steel,5);k.box(.17,.12,.028,[.02,1.10,-.585],m('#151719','glass'),{pitch:-.35,bevel:.01,bottom:true});
}
export function bike(k){
  // Rider faces -z.
  for(const z of [-.52,.52]){k.bar([-.27,.05,z],[.27,.05,z],.030,steel,6);for(const s of [-1,1])k.lathe([[.036,-.03],[.042,0],[.036,.03]],[s*.27,.05,z],rubber,8,{axis:X});}
  bent(k,[[0,.06,.50],[0,.26,.30],[0,.34,-.18],[0,.10,-.50]],.036,petrol,7,.12);
  k.box(.052,.52,.085,[0,.56,.24],petrol,{pitch:-.22,bevel:.012});k.box(.038,.30,.05,[0,.86,.305],chrome,{pitch:-.22,bevel:.006});
  k.box(.052,.56,.085,[0,.60,-.30],petrol,{pitch:.20,bevel:.012});k.box(.038,.30,.05,[0,.93,-.37],chrome,{pitch:.20,bevel:.006});
  k.lathe([[0,-.028],[.20,-.028],[.215,-.034],[.245,-.034],[.245,.034],[.215,.034],[.20,.028],[0,.028]],[0,.31,-.36],m('#b7bbbd','chrome'),24,{axis:X,crease:.5});
  k.lathe([[0,.05],[.115,.05],[.125,.062],[.115,.075],[0,.075]],[0,.33,.04],m('#212527','steel'),16,{axis:X});k.box(.024,.09,.48,[.062,.33,-.16],m('#212527','steel'),{bevel:.01,bottom:true});
  for(const s of [-1,1]){const a=s>0?.9:-2.24;k.bar([s*.09,.33,.04],[s*.10,.33+.17*Math.sin(a),.04+.17*Math.cos(a)],.013,chrome,5);k.box(.10,.022,.08,[s*.155,.33+.17*Math.sin(a),.04+.17*Math.cos(a)],rubber,{bevel:.006,bottom:true});}
  // Saddle: a broad back and a narrow nose.
  pad(k,.17,.05,.13,[0,1.035,.40],hide('#222426'));pad(k,.07,.045,.17,[0,1.03,.27],hide('#222426'));
  bent(k,[[-.20,1.10,-.62],[-.20,1.10,-.42],[.20,1.10,-.42],[.20,1.10,-.62]],.016,rubber,6,.06);bent(k,[[-.20,1.10,-.44],[-.21,1.20,-.56]],.016,rubber,6);bent(k,[[.20,1.10,-.44],[.21,1.20,-.56]],.016,rubber,6);
  k.box(.14,.10,.022,[0,1.19,-.50],m('#151719','glass'),{pitch:-.5,bevel:.008,bottom:true});
}
const DUMB=[C.graphite,'#25292b'];
export function dumbbell(k,at,r,l,yaw=0){
  const mat=m(DUMB[0],'rubber'),axis=[Math.cos(yaw),0,-Math.sin(yaw)],n=k.detail>1?9:6;
  for(const s of [-1,1]){
    const c=[at[0]+axis[0]*s*l*.5,at[1],at[2]+axis[2]*s*l*.5],w=l*.21;
    k.lathe(k.detail>1?[[0,-w],[r*.80,-w],[r,-w*.62],[r,w*.62],[r*.80,w],[0,w]]:[[0,-w],[r,-w*.7],[r,w*.7],[0,w]],c,mat,n,{axis,crease:.5});
    if(k.detail>1)k.lathe([[r*.44,w+.001],[0,w+.003]],[c[0],c[1],c[2]],m(s>0?C.ochre:C.ochre,'steel'),8,{axis:axis.map(v=>v*s)});
  }
  k.bar([at[0]-axis[0]*l*.32,at[1],at[2]-axis[2]*l*.32],[at[0]+axis[0]*l*.32,at[1],at[2]+axis[2]*l*.32],.016,chrome,5);
}
/** Three tilted trays; open side towards +z. */
export function dumbbellRack(k,w=2.5,per=9){
  for(const s of [-1,1]){
    k.box(.075,1.02,.09,[s*(w/2-.06),.53,-.06],petrol,{pitch:-.16,bevel:.012,along:1});k.box(.085,.05,.66,[s*(w/2-.06),.025,.05],petrol,{bevel:.012});
  }
  [[.30,.24,.082,.30],[.64,.10,.070,.27],[.98,-.04,.058,.24]].forEach(([y,z,r,l],t)=>{
    for(const d of [-.10,.10])k.box(w,.028,.06,[0,y+d*-.28,z+d],m('#8d9294','chrome'),{pitch:.28,bevel:.006,bottom:true});
    k.box(w,.055,.012,[0,y-.055,z+.145],petrol,{bevel:.003,bottom:true});
    for(let i=0;i<per;i++)dumbbell(k,[(i-(per-1)/2)*(w-.26)/(per-1),y+r+.012,z],r*(1-.018*(i%3)),l,Math.PI/2);
    if(k.detail>1&&t===0)k.box(w-.2,.05,.05,[0,.09,-.02],petrol,{bevel:.01,bottom:true});
  });
}
export function kettlebell(k,at,s,band,yaw=0){
  const body=m('#25282a','rubber');
  k.lathe([[0,0],[.075*s,0],[.105*s,.035*s],[.118*s,.10*s],[.098*s,.165*s],[.055*s,.20*s],[0,.205*s]],at,body,12,{crease:1.2});
  if(k.detail>1)k.lathe([[.0555*s,.2005*s],[.045*s,.206*s],[.0,.207*s]],at,m(band,'rubber'),10);
  const c=Math.cos(yaw),q=Math.sin(yaw),p=(x,y)=>[at[0]+x*c*s,at[1]+y*s,at[2]-x*q*s];
  bent(k,[p(-.052,.165),p(-.078,.29),p(.078,.29),p(.052,.165)],.017*s,m('#4a4e50','chrome'),6,.05);
}
export function kettleRack(k,w=1.7){
  for(const s of [-1,1])for(const z of [-.19,.19])k.box(.06,.80,.06,[s*(w/2-.03),.40,z],petrol,{bevel:.008,along:1});
  const tone=[C.ochre,C.petrol,C.cream,C.rust];
  for(const [y,n,a,b] of [[.14,5,1.18,1.32],[.47,6,1.0,1.12],[.80,7,.80,.94]]){
    k.box(w,.035,.46,[0,y,0],oak,{bevel:.008,bottom:true});k.box(w,.05,.025,[0,y+.01,.235],petrol,{bevel:.005,bottom:true});
    for(let i=0;i<n;i++)kettlebell(k,[(i-(n-1)/2)*(w-.28)/(n-1),y+.018,.02*((i*7)%3-1)],lerp(b,a,i/(n-1)),tone[(i>>1)%4],.35*((i*5)%3-1));
  }
}
const plate=(k,at,r,w,axis,tone='#26292b',ring)=>{
  k.lathe(k.detail>1?[[.028,-w/2],[r*.42,-w/2],[r*.46,-w*.3],[r*.80,-w*.3],[r*.86,-w/2],[r*.97,-w/2],[r,-w*.3],[r,w*.3],[r*.97,w/2],[r*.86,w/2],[r*.80,w*.3],[r*.46,w*.3],[r*.42,w/2],[.028,w/2]]:[[0,-w/2],[r*.96,-w/2],[r,0],[r*.96,w/2],[0,w/2]],at,m(tone,'rubber'),k.detail>1?20:12,{axis,crease:.7});
  if(ring&&k.detail)for(const s of [-1,1])k.lathe([[.0,s*(w/2+.004)],[.045,s*(w/2+.004)],[.055,s*w*.42]],at,chrome,10,{axis});
};
export function barbell(k,at,plates,length=2.1){
  k.bar([at[0]-length/2,at[1],at[2]],[at[0]+length/2,at[1],at[2]],.0145,chrome,6);
  for(const s of [-1,1]){k.bar([at[0]+s*.66,at[1],at[2]],[at[0]+s*length/2,at[1],at[2]],.024,chrome,8);let x=.70;for(const [r,w,t] of plates){plate(k,[at[0]+s*(x+w/2),at[1],at[2]],r,w,X,t,true);x+=w+.004;}k.lathe([[.04,-.02],[.046,0],[.04,.02]],[at[0]+s*(x+.03),at[1],at[2]],black,8,{axis:X});}
}
/** Four uprights with a loaded bar; opens towards +z. */
export function powerRack(k){
  const H=2.32;
  for(const x of [-.62,.62]){
    for(const z of [-.62,.62])k.box(.075,H,.075,[x,H/2,z],petrol,{bevel:.010,along:1});
    k.box(.075,.075,1.32,[x,.04,0],petrol,{bevel:.010});k.box(.075,.075,1.17,[x,H-.04,0],petrol,{bevel:.010,bottom:true});
    k.box(.05,.09,1.30,[x,.78,0],m('#a8792f','steel'),{bevel:.010,bottom:true});
    if(k.detail>1)for(let i=0;i<9;i++)k.lathe([[.012,.0385],[0,.039]],[x,.50+i*.18,.62],black,6,{axis:Z});
    k.box(.05,.13,.12,[x,1.26,.70],m('#a8792f','steel'),{bevel:.012,bottom:true});
  }
  for(const z of [-.62,.62])k.box(1.17,.075,.075,[0,H-.04,z],petrol,{bevel:.010,bottom:true});
  bent(k,[[-.62,H-.02,.62],[-.42,H-.02,.70],[.42,H-.02,.70],[.62,H-.02,.62]],.018,chrome,6,.05);
  barbell(k,[0,1.345,.72],[[.225,.055,'#24484d'],[.225,.045,'#26292b'],[.17,.035,'#8f6528']]);
  for(const [x,y,r] of [[-.72,.62,.225],[.72,.62,.225],[-.72,1.02,.18],[.72,1.02,.18]]){k.bar([x*.92,y,-.62],[x*1.28,y,-.62],.022,chrome,5);plate(k,[x*1.10,y,-.62],r,.05,X,'#26292b');plate(k,[x*1.18,y,-.62],r,.045,X,r>.2?'#24484d':'#26292b');}
  weightBench(k,0,.35);
}
export function weightBench(k,z=0,s=0){
  pad(k,.29,.075,.92,[0,.445,z+.28],hide('#33291f'));pad(k,.29,.075,.30,[0,.445,z-.36],hide('#33291f'));
  k.box(.06,.06,1.16,[0,.37,z+.05],steel,{bevel:.01,bottom:true});for(const d of [-.46,.60]){k.box(.055,.33,.055,[0,.20,z+d],steel,{bevel:.008});k.box(.46,.05,.06,[0,.03,z+d],steel,{bevel:.01});}
  void s;
}
export function plateTree(k){
  k.box(.09,1.16,.09,[0,.60,0],petrol,{bevel:.012,along:1});for(const a of [.6,-.6])k.box(.72,.05,.07,[0,.025,0],petrol,{yaw:a+.0,bevel:.01});
  for(const [y,r] of [[.32,.225],[.70,.19],[1.05,.15]])for(const s of [-1,1]){k.bar([s*.04,y,0],[s*.34,y,0],.022,chrome,5);for(let i=0;i<3;i++)plate(k,[s*(.09+i*.062),y,0],r*(1-.04*i),.05,X,i===1?'#24484d':'#26292b');}
}
/** Three plyo boxes, screwed oak ply with hand holes. */
export function plyo(k,sizes=[[.76,.61,.51]]){
  let z=0;for(const [w,h,d] of sizes){const at=[0,h/2,z-d/2];k.box(w,h,d,at,pale,{bevel:.008});
    if(k.detail){k.box(.13,.045,.004,[0,h*.68,z+.0015],m('#2a2119','plaster'),{bevel:.001});for(const s of [-1,1])for(const u of [-1,1])k.box(.018,.018,.003,[s*(w/2-.05),h/2+u*(h/2-.05),z+.001],iron,{bevel:0});}
    z-=d+.14;}
}
export function matRoll(k,at,r,l,tone,axis=X){k.lathe([[0,-l/2],[r*.94,-l/2],[r,-l/2+.02],[r,l/2-.02],[r*.94,l/2],[0,l/2]],at,m(tone,'rubber'),14,{axis,crease:.6});if(k.detail>1)for(const s of [-1,1])k.lathe([[r*1.01,s*l*.28-.02],[r*1.02,s*l*.28],[r*1.01,s*l*.28+.02]],at,m(C.cream,'cloth'),14,{axis});}
/** Folding exercise mat of three panels, one of them lifted. */
export function gymMat(k,at,w,d,tone,yaw=0){const mat=m(tone,'leather',.5);for(let i=0;i<3;i++){const z=(i-1)*d/3,c=Math.cos(yaw),s=Math.sin(yaw);k.box(w,.045,d/3-.004,[at[0]+z*s,at[1]+.022,at[2]+z*c],mat,{yaw,bevel:.014});}}
export function ball(k,at,r,tone){k.lathe(Array.from({length:9},(_,i)=>{const a=-Math.PI/2+Math.PI*i/8;return [Math.max(0,r*Math.cos(a)),r+r*Math.sin(a)];}),at,m(tone,'leather',.8),16,{crease:3});}
export function ballRack(k){
  for(const s of [-1,1]){k.box(.05,1.12,.05,[s*.62,.56,0],petrol,{bevel:.008,along:1});k.box(.05,.04,.44,[s*.62,.02,0],petrol,{bevel:.008});}
  const tone=[C.walnut,'#33383a',C.petrol,C.rust];
  for(const [i,y] of [.18,.52,.86].entries()){for(const z of [-.10,.10])k.bar([-.62,y,z],[.62,y,z],.014,chrome,5);for(let j=0;j<4;j++)ball(k,[-.45+j*.30,y-.028,0],.128,tone[(i+j)%4]);}
}
export function towels(k,at,n=5,yaw=0){
  const tone=['#ded8ca','#cfc6b3','#5b7d80','#ded8ca','#c4954a'];
  for(let i=0;i<n;i++){const row=i<3?0:1,x=(row?i-3.5:i-1)*.145;k.lathe([[0,-.17],[.052,-.17],[.066,-.15],[.066,.15],[.052,.17],[0,.17]],[at[0]+x*Math.cos(yaw),at[1]+.066+row*.112,at[2]-x*Math.sin(yaw)],m(tone[(i*2+n)%5],'cloth'),9,{axis:[Math.sin(yaw),0,Math.cos(yaw)],crease:.6});}
}
export function towelStack(k,at,n=5,tone='#d9d2c3'){for(let i=0;i<n;i++)k.box(.34,.05,.26,[at[0]+.006*((i*5)%3-1),at[1]+.026+i*.052,at[2]],m(i%4===2?'#5b7d80':tone,'cloth'),{bevel:.022});}
export function bottle(k,at,tone='#7fa0a6',h=.24){k.lathe([[0,0],[.032,0],[.036,.02],[.036,h*.66],[.018,h*.82],[.018,h*.9],[.022,h*.9],[.022,h],[0,h]],at,m(tone,'steel',.5),9);}
/** Bench of thick oak on steel hoops. */
export function bench(k,l=1.8,tone=oak){
  for(const z of [-.13,.0,.13])k.box(l,.05,.115,[0,.435,z],tone,{bevel:.010,bottom:true});
  for(const s of [-1,1])bent(k,[[s*(l/2-.22),.41,-.17],[s*(l/2-.22),.02,-.17],[s*(l/2-.22),.02,.17],[s*(l/2-.22),.41,.17]],.016,black,5,.03);
}
/** Sports bag: soft barrel, end panels, zip and two handles. */
export function duffel(k,tone=C.petrol,l=.58){
  const r=.145,mat=m(tone,'cloth'),end=m('#24282a','cloth');
  k.lathe([[.0,-l/2],[r*.70,-l/2],[r*.93,-l/2+.02],[r,-l/2+.07],[r*1.03,0],[r,l/2-.07],[r*.93,l/2-.02],[r*.70,l/2],[0,l/2]],[0,r*.93,0],mat,12,{axis:X,crease:1.1,squash:1.12});
  for(const x of [-l*.24,l*.24])k.lathe([[r*1.045,-.018],[r*1.05,.0],[r*1.045,.018]],[x,r*.93,0],end,12,{axis:X,squash:1.12});
  k.box(l*.72,.012,.018,[0,r*1.95,0],m('#8e9294','chrome'),{bevel:.003});
  for(const s of [-1,1])bent(k,[[-l*.24,r*1.62,s*.115],[-l*.17,r*2.5,s*.05],[l*.17,r*2.5,s*.05],[l*.24,r*1.62,s*.115]],.010,end,5,.06);
}
/** Potted plant: ribbed pot and arching leaves with a fold along the middle. */
export function plant(k,{h=1.1,leaves=16,tone=['#3f5e3c','#54713f','#2f4d38'],pot='#8d8779',r=.24,wide=.10,arch=.62,seed=1}={}){
  const random=seeded(seed*91+7);
  k.lathe([[r*.72,0],[r*.78,.02],[r,.40],[r*1.04,.42],[r*1.04,.46],[r*.92,.46],[r*.90,.40],[0,.40]],[0,0,0],m(pot,'concrete',.05),14,{crease:.5});
  const n=k.detail>1?leaves:Math.round(leaves*.55),seg=k.detail>1?4:2;
  for(let i=0;i<n;i++){
    const a=i*2.399+random()*.5,L=h*(.55+.55*random()),lean=arch*(.35+.9*random()),w=wide*(.7+.5*random())*(k.detail>1?1:1.5),c=Math.cos(a),s=Math.sin(a),mat=m(tone[i%3],'leaf',.3);
    k.sheet((u,v)=>{const t=v,q=(u-.5)*2,ww=w*Math.sin(Math.PI*Math.min(1,.08+t*.92))**.7*.5,out=L*lean*t*t+.04,y=.40+L*(t-.38*lean*t*t*t),y2=y+Math.abs(q)*ww*.35;return [s*out+c*q*ww,y2,c*out-s*q*ww];},k.detail>1?2:1,seg,mat,(u,v)=>[u*.1,v],(u,v)=>[s*-.6,1,c*-.6],true);
  }
}
/** Dune grass in a long planter: thin blades, bent by the sea wind. */
export function grasses(k,l,d,n,seed=1){
  const random=seeded(seed*37+5),tones=['#8c8a55','#a39a63','#6f7d4c','#b8a873'];
  for(let i=0;i<n;i++){
    const x=(random()-.5)*l,z=(random()-.5)*d,a=random()*6.28,h=.45+.5*random(),w=.022+.02*random(),b=.16+.25*random(),mat=m(tones[i%4],'leaf',.7),c=Math.cos(a),s=Math.sin(a);
    const p=t=>[x+s*b*t*t+.18*t*t*h,h*t,z+c*b*t*t];
    const q=[[-1,0],[1,0],[1,.55],[-1,.55]].map(([e,t])=>{const o=p(t);return [o[0]+c*e*w*(1-.4*t),o[1],o[2]-s*e*w*(1-.4*t)];}),tip=p(1),up=[c*.2,.9,.3];
    k.flat([q[0],q[1],q[2],tip,q[3]],mat,[s,.4,c],[[0,0],[1,0],[1,.55],[.5,1],[0,.55]]);void up;
  }
}
export function stool(k){k.lathe([[0,.70],[.165,.70],[.18,.715],[.18,.745],[.165,.76],[0,.762]],[0,0,0],oak,14,{crease:.5});for(let i=0;i<4;i++){const a=i*Math.PI/2+.78,s=Math.sin(a),c=Math.cos(a);k.bar([s*.12,.71,c*.12],[s*.20,0,c*.20],.013,black,5);}k.lathe([[.168,.24],[.174,.25],[.168,.26]],[0,0,0],chrome,14);}
/** Column water point with a basin and a bottle filler. */
export function waterPoint(k){
  k.box(.44,.98,.40,[0,.49,0],m('#c3c6c5','chrome'),{bevel:.03});k.box(.50,.05,.46,[0,1.0,0],steel,{bevel:.014});k.lathe([[.15,1.028],[.17,1.03],[.165,1.04],[.13,1.03],[.02,1.0]],[0,0,.02],chrome,16);
  bent(k,[[0,1.02,-.14],[0,1.32,-.14],[0,1.32,.0],[0,1.26,.02]],.015,chrome,7,.06);k.box(.44,.56,.10,[0,1.30,-.19],petrol,{bevel:.02});k.box(.14,.05,.10,[0,1.44,-.11],chrome,{bevel:.01,bottom:true});
  bottle(k,[.16,1.03,.12],'#c08a3a',.23);bottle(k,[-.15,1.03,.10],'#5b8287',.22);
}
/** Gym lockers with oak doors: w metres wide, two rows. */
export function lockers(k,w=2.6,h=2.0){
  const n=Math.round(w/.42),s=w/n;k.box(w,h,.52,[0,h/2+.08,0],steel,{bevel:.012});k.box(w-.06,.08,.46,[0,.04,0],black,{bevel:0});
  for(let i=0;i<n;i++)for(let j=0;j<2;j++){const x=(i-(n-1)/2)*s,y=.08+h*(j+.5)/2,t=(i*5+j*3)%7;
    k.box(s-.014,h/2-.016,.022,[x,y,.268],t===2?m(C.petrol,'steel'):t===5?m('#a77c50','oak'):oak,{bevel:.005,along:1});
    if(k.detail)k.box(.018,.12,.02,[x+s*.32,y,.288],black,{bevel:.004,bottom:true});}
}
/** Swedish ladder: oak uprights and round rungs, against a wall behind it. */
export function wallBars(k,w=2.4,h=2.5){
  const n=Math.round(w/.85);for(let i=0;i<=n;i++)k.box(.045,h,.13,[(i/n-.5)*w,h/2,0],oak,{bevel:.008,along:1});
  for(let j=0;j<13;j++)k.bar([-w/2,.18+j*(h-.3)/12,j===12?.10:.03],[w/2,.18+j*(h-.3)/12,j===12?.10:.03],.019,pale,k.detail>1?6:4);
}
/** One shallow bronze-age simple figure in stride, made of tapered limbs: for the wall relief. */
export function runner(k,{x,y,s=1,flip=1,phase=0,mat}){
  const P=(u,v)=>[x+u*s*flip,y+v*s,0];
  const limb=(a,b,ra,rb)=>{const n=7,out=[],d=Math.atan2(b[1]-a[1],b[0]-a[0]);
    for(let i=0;i<=n;i++){const t=d+Math.PI/2+Math.PI*i/n;out.push([a[0]+ra*Math.cos(t),a[1]+ra*Math.sin(t)]);}
    for(let i=0;i<=n;i++){const t=d-Math.PI/2+Math.PI*i/n;out.push([b[0]+rb*Math.cos(t),b[1]+rb*Math.sin(t)]);}
    // Domed like a cushion: a flat crown and a sloping rim.
    const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],crown=out.map(([u,v],i)=>{const c=i<=n?a:b;return [c[0]+(u-c[0])*.45,c[1]+(v-c[1])*.45];});void mid;
    const at=(p,z)=>{const q=P(p[0],p[1]);return [q[0],q[1],z*s];},ids=(ring,z,f)=>ring.map((p,i)=>{const c=i<=n?a:b,l=Math.hypot(p[0]-c[0],p[1]-c[1])||1;return k.vertex(at(p,z),unit([flip*(p[0]-c[0])/l*f,(p[1]-c[1])/l*f,-1]),mat,[p[0]*s,p[1]*s]);});
    const lo=ids(out,0,1.3),hi=ids(crown,-.075,.35),N=out.length;
    for(let i=0;i<N;i++){const j=(i+1)%N,o=[0,1,2].map(q=>k.nor[lo[i]*3+q]+k.nor[hi[j]*3+q]);k.face(lo[i],lo[j],hi[j],o);k.face(lo[i],hi[j],hi[i],o);}
    for(let i=1;i+1<N;i++)k.face(hi[0],hi[i],hi[i+1],[0,0,-1]);};
  const w=phase;
  const hip=[0,.95],neck=[.17,1.50];
  limb(hip,neck,.13,.165);limb([.27,1.77],[.29,1.79],.115,.115);
  limb([.02,.93],[.42,.80-.10*w],.105,.075);limb([.42,.80-.10*w],[.36-.10*w,.36],.072,.045);limb([.36-.10*w,.36],[.50-.10*w,.33],.045,.035);
  limb([-.02,.92],[-.24,.52],.10,.07);limb([-.24,.52],[-.66,.42+.16*w],.068,.042);limb([-.66,.42+.16*w],[-.72,.56+.14*w],.042,.032);
  limb([.18,1.46],[-.10,1.22],.062,.052);limb([-.10,1.22],[-.32,1.42-.1*w],.05,.036);
  limb([.18,1.46],[.46,1.24],.062,.052);limb([.46,1.24],[.70,1.44+.06*w],.05,.036);
}
