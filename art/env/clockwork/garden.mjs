// Garden pieces of the terrace: fountain, clipped green, stone furniture, glass and iron.
import {band,circle,cross,dot,lerp,m,seeded,slab,step,unit} from './kit.mjs';
import {FOUNTAIN,LAMP_Y,PENDULUM} from '../../../src/environments/clockwork/plan.ts';

export const STONE=['#d8ccb3','#cdbfa3','#dfd4bd','#c6b99d','#d2c8b4'];
const trim=m('#e0d5bf'),plain=m('#d3c7ae'),aged=m('#bcae92'),iron=m('#2e3231','iron'),brass=m('#b98f45','brass',.3),bright=m('#d6aa58','brass',1),dull=m('#96763d','brass',.05);
const BOX=['#2f4a22','#38552a','#2a4320'],YEW=['#24391f','#2b4224'];

// ---- Clipped green ----------------------------------------------------------------------
/** Skin of a clipped plant: a closed surface with a slightly restless outline and shoots that catch the light. */
function clipped(k,fn,nu,nv,tone,{shoots=0,size=.07,random,area=1,out}){
  const mat=m(tone,'leaf'),s=random()*20;
  k.sheet((u,v)=>{const p=fn(u,v),n=out(u,v),w=.022*Math.sin(p[0]*9+s)*Math.sin(p[1]*11+s*2)+.018*Math.sin(p[2]*13+s*3+p[0]*5);return p.map((x,i)=>x+n[i]*w);},nu,nv,mat,(u,v)=>{const p=fn(u,v),n=out(u,v);return Math.abs(n[1])>.75?[p[0],p[2]]:Math.abs(n[0])>Math.abs(n[2])?[p[2],p[1]]:[p[0],p[1]];},out);
  for(let i=0;i<shoots;i++){
    const u=random(),v=random(),p=fn(u,v),n=out(u,v),a=random()*6.28,t=unit(cross(n,[Math.cos(a),.3,Math.sin(a)])),b=cross(n,t),l=size*(.7+.8*random()),w=l*.42;
    const at=(x,y,z)=>[0,1,2].map(q=>p[q]+t[q]*x+b[q]*y+n[q]*z),shade={...mat,light:.35+.65*random()};
    const N=unit(n.map((x,q)=>x*1.3+t[q]*.5)),q=[at(0,-.0,-.01),at(l*.55,w,l*.45),at(l*1.05,0,l*.75),at(l*.5,-w,l*.42)].map((c,j)=>k.vertex(c,N,shade,[p[0]+j*.03,p[1]+(j>1?.04:0)]));
    k.face(q[0],q[1],q[2],N);k.face(q[0],q[2],q[3],N);
  }
}
const D=(k,a,b,c)=>[c,b,a][k.detail];
export function cone(k,{h=3,r=.72,seed=1,tone=YEW[0]}={}){
  const random=seeded(seed),shape=v=>r*(1-v)**.86*(1+.05*Math.sin(v*9))+.015,fn=(u,v)=>{const a=u*6.2832;return [shape(v)*Math.cos(a),.12+v*h,shape(v)*Math.sin(a)];};
  k.lathe([[.09,0],[.08,.2]],[0,0,0],m('#4b3b2b','wood'),6);
  clipped(k,fn,D(k,18,10,7),D(k,9,5,3),tone,{shoots:D(k,240,62,0),size:D(k,.065,.115,.2),random,out:(u,v)=>{const a=u*6.2832;return unit([Math.cos(a),r/h*1.1+.15*v,Math.sin(a)]);}});
}
export function ball(k,{r=.42,y=0,seed=1,tone=BOX[1]}={}){
  const random=seeded(seed),dir=(u,v)=>{const a=u*6.2832,f=.12+v*3.02;return [Math.sin(f)*Math.cos(a),-Math.cos(f),Math.sin(f)*Math.sin(a)];};
  clipped(k,(u,v)=>{const d=dir(u,v);return [d[0]*r,y+r*.94+d[1]*r*.96,d[2]*r];},D(k,16,9,6),D(k,9,6,4),tone,{shoots:D(k,110,24,0),size:D(k,.075,.13,.15),random,out:dir});
}
/** Low clipped hedge along a path on the ground. */
export function hedge(k,path,{w=.34,h=.36,seed=1,tone=BOX[0],closed=false,shoots=1}={}){
  const random=seeded(seed),P=closed?[...path,path[0]]:path,run=[0];for(let i=1;i<P.length;i++)run.push(run[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
  const L=run.at(-1),at=u=>{const s=u*L;let i=1;while(i<P.length-1&&run[i]<s)i++;const t=(s-run[i-1])/(run[i]-run[i-1]||1);return [lerp(P[i-1][0],P[i][0],t),lerp(P[i-1][1],P[i][1],t)];};
  const side=u=>{const e=.004,a=at(Math.max(0,u-e)),b=at(Math.min(1,u+e)),d=unit([b[0]-a[0],0,b[1]-a[1]]);return [-d[2],0,d[0]];};
  const S=[[-1,0],[-1.03,.45],[-.97,.88],[-.72,1],[.72,1],[.97,.88],[1.03,.45],[1,0]],S1=[[-1,0],[-1,.9],[-.7,1],[.7,1],[1,.9],[1,0]],sec=k.detail===2?S:S1;
  const point=(u,v)=>{const q=v*(sec.length-1),i=Math.min(sec.length-2,Math.floor(q)),t=q-i;return [lerp(sec[i][0],sec[i+1][0],t),lerp(sec[i][1],sec[i+1][1],t)];};
  const fn=(u,v)=>{const c=at(u),s=side(u),q=point(u,v);return [c[0]+s[0]*q[0]*w/2,q[1]*h,c[1]+s[2]*q[0]*w/2];};
  const out=(u,v)=>{const s=side(u),q=point(u,v),up=q[1]>.95?1:q[1]>.8?.75:.12,o=q[1]>.95?q[0]*.3:Math.sign(q[0]);return unit([s[0]*o,up,s[2]*o]);};
  clipped(k,fn,Math.max(2,Math.round(L/(k.detail===2?.42:k.detail?.85:2.2))),sec.length-1,tone,{shoots:Math.round(L*D(k,44,9,0)*shoots),size:D(k,.042,.066,.2),random,out});
}
/** Tall cypress or hornbeam flame: overlapping sprays over a dark core. */
export function cypress(k,{h=9,r=1.1,seed=1}={}){
  const random=seeded(seed),shape=v=>r*Math.sin(Math.PI*Math.min(1,.16+.84*v))**.62*(1-.25*v)+.02;
  k.lathe([[.16,0],[.12,.7]],[0,0,0],m('#4b3b2b','wood'),6);
  const nu=D(k,12,9,6),nv=D(k,9,6,4);
  k.sheet((u,v)=>{const a=u*6.2832,q=shape(v)*(1+.13*Math.sin(a*3+v*14+seed)+.08*Math.sin(a*5-v*23));return [q*Math.cos(a),.4+v*h,q*Math.sin(a)];},nu,nv,m('#24381f','leaf'),(u,v)=>[u*r*6,v*h],(u,v)=>{const a=u*6.2832;return [Math.cos(a),.18,Math.sin(a)];});
  for(let i=0,n=D(k,220,125,50);i<n;i++){const v=random()**.9*.99,a=random()*6.2832,q=shape(v)*1.02,l=h*D(k,.040,.052,.08)*(.6+.7*random()),w=l*.13,c=Math.cos(a),s=Math.sin(a),N=unit([c,.30,s]),mat={...m(random()<.35?'#294022':'#24381f','leaf'),light:.12*random()};
    const y=.3+v*h,out=1.03+.05*random(),p=[[q*c*.95,y,q*s*.95],[q*c*out-s*w,y+l*.55,q*s*out+c*w],[q*c*(out-.02),y+l*1.25,q*s*(out-.02)],[q*c*out+s*w,y+l*.55,q*s*out-c*w]].map((x,j)=>k.vertex(x,N,mat,[x[0]+x[2],x[1]]));k.face(p[0],p[1],p[2],N);k.face(p[0],p[2],p[3],N);}
}

// ---- Stone ------------------------------------------------------------------------------
export function urn(k,{flowers=true,seed=3,s=1}={}){
  const random=seeded(seed);
  k.box(.86*s,.14*s,.86*s,[0,.07*s,0],trim,{bevel:.02});k.box(.66*s,.62*s,.66*s,[0,.45*s,0],plain,{bevel:.02});k.box(.84*s,.11*s,.84*s,[0,.81*s,0],trim,{bevel:.03,bottom:true});
  k.lathe([[.24,.86],[.24,.90],[.12,.97],[.09,1.06],[.14,1.12],[.16,1.15],[.30,1.24],[.40,1.40],[.38,1.56],[.33,1.64],[.44,1.70],[.45,1.75],[.40,1.77],[.34,1.72],[0,1.68]].map(([r,h])=>[r*s,h*s]),[0,0,0],trim,22,{crease:.45});
  if(k.detail)for(let i=0;i<(k.detail===2?16:10);i++){const a=i/(k.detail===2?16:10)*6.2832;k.tube([[.18,1.17],[.33,1.27],[.415,1.41]].map(([r,h])=>[Math.sin(a)*r*s,h*s,Math.cos(a)*r*s]),.026*s,trim,4);}
  if(!flowers)return;
  const n=D(k,64,30,14);for(let i=0;i<n;i++){const u=1-(i+.5)/n*1.05,a=i*2.39996,c=Math.sqrt(Math.max(0,1-u*u)),d=[c*Math.cos(a),u,c*Math.sin(a)],r=.36*(1+.2*random())*s,p=[d[0]*r*1.15,1.76*s+Math.max(-.05,d[1])*r*.85,d[2]*r*1.15],bloom=random()<.46,l=(bloom?.075:.12)*s*D(k,1,1.4,2);
    const t=unit(cross(d,[.3,1,.2])),b=cross(d,t),at=(x,y,z)=>[0,1,2].map(q=>p[q]+t[q]*x+b[q]*y+d[q]*z),mat=bloom?m(random()<.6?'#f0e6cc':'#e3b45c','petal'):{...m('#3d5a2a','leaf'),light:random()};
    if(bloom)for(let j=0;j<(k.detail===2?5:3);j++){const f=j*2*Math.PI/(k.detail===2?5:3),x=Math.cos(f),y=Math.sin(f);k.flat([at(0,0,.05*s),at((x-y*.5)*l*.8,(y+x*.5)*l*.8,.075*s),at(x*l*1.25,y*l*1.25,.06*s),at((x+y*.5)*l*.8,(y-x*.5)*l*.8,.075*s)],mat,d);}
    else k.flat([at(-l*.2,0,0),at(l*.4,l*.36,.06*s),at(l*1.3,0,.03*s),at(l*.4,-l*.36,.06*s)],mat,d);}
}
export function lamp(k){
  const f=k.detail<2;
  k.box(.62,.16,.62,[0,.08,0],trim,{bevel:.025});k.box(.46,.34,.46,[0,.33,0],plain,{bevel:.02,taper:.9});
  k.lathe(f?[[.17,.48],[.06,.75],[.045,LAMP_Y-.32]]:[[.19,.49],[.19,.54],[.10,.62],[.075,.74],[.10,.80],[.10,.86],[.058,.95],[.05,1.9],[.075,1.94],[.075,2.0],[.048,2.06],[.040,LAMP_Y-.46],[.07,LAMP_Y-.42],[.03,LAMP_Y-.36],[.05,LAMP_Y-.29]],[0,0,0],iron,f?6:12);
  const a=.125,b=.20,y0=LAMP_Y-.24,y1=LAMP_Y+.20,g=m('#ffcf8c','lamp',1);
  for(let i=0;i<4;i++){const t=i*Math.PI/2,c=Math.cos(t),s=Math.sin(t),p=(u,y,r)=>[u*c+r*s,y,-u*s+r*c];
    k.flat([p(-a,y0,a),p(a,y0,a),p(b,y1,b),p(-b,y1,b)],g,[s,.1,c],[[-1,-1],[1,-1],[1,1],[-1,1]]);if(!f)k.bar(p(a,y0,a),p(b,y1,b),.013,dull,4);
    if(!f)k.tube(Array.from({length:7},(_,j)=>{const q=j/6*4.4;return p(.05+.16*Math.sin(q)*(1-q/7),2.05+.30*(j/6)+.07*Math.cos(q),0);}),.011,dull,4);}
  k.box(.30,.045,.30,[0,y0-.015,0],dull,{bevel:.012,bottom:true});
  k.lathe([[.30,y1],[.285,y1+.035],[.13,y1+.17],[.12,y1+.24],[.055,y1+.27],[.03,y1+.33],[.045,y1+.36],[0,y1+.42]],[0,0,0],f?iron:dull,f?6:12,{crease:.5});
}
/** Balustrade between two points on the ground, with a pier at the start. */
export function balustrade(k,a,b,{pier=true,pitch=.44,ends=0}={}){
  const L=Math.hypot(b[0]-a[0],b[1]-a[1]),yaw=Math.atan2(-(b[1]-a[1]),b[0]-a[0]),at=(u,y)=>[lerp(a[0],b[0],u/L),y,lerp(a[1],b[1],u/L)],d=k.detail;
  k.box(L,.20,.50,at(L/2,.10),aged,{yaw,bevel:d?.02:0});k.box(L,.10,.36,at(L/2,.25),trim,{yaw,bevel:0});k.box(L,.16,.46,at(L/2,1.02),trim,{yaw,bevel:d?.03:0,bottom:true});
  const n=Math.max(1,Math.round((L-.8)/pitch)),prof=d===2?[[.085,.30],[.085,.35],[.05,.39],[.105,.52],[.11,.58],[.05,.80],[.045,.84],[.085,.89],[.085,.94]]:d?[[.08,.30],[.11,.55],[.045,.82],[.08,.94]]:[[.105,.30],[.09,.60],[.055,.94]];
  for(let i=0;i<n;i++)k.lathe(prof,at(.4+(L-.8)*(i+.5)/n,0),plain,d===2?9:d?7:8,{crease:2,turn:yaw});
  for(const u of pier?(ends?[0,L]:[0]):[])pierAt(k,at(u,0),yaw);
}
export function pierAt(k,p,yaw,cap=true){k.box(.74,.22,.74,[p[0],.11,p[2]],aged,{yaw,bevel:.02});k.box(.60,.80,.60,[p[0],.60,p[2]],plain,{yaw,bevel:.02});k.box(.80,.15,.80,[p[0],1.06,p[2]],trim,{yaw,bevel:.03,bottom:true});if(cap)k.lathe([[.20,1.13],[.12,1.20],[.12,1.24],[.27,1.38],[.30,1.52],[.24,1.68],[.10,1.79],[0,1.81]],[p[0],0,p[2]],trim,12,{crease:.6});}

export function bench(k){ // Wrought iron with scrolled ends and timber slats.
  for(const s of [-1,1]){
    k.tube([[s*.82,0,.24],[s*.82,.12,.26],[s*.82,.30,.17],[s*.82,.43,.24],[s*.82,.60,.29],[s*.82,.66,.18],[s*.82,.60,.0],[s*.82,.60,-.16]],.017,iron,5);
    k.tube([[s*.82,0,-.30],[s*.82,.20,-.24],[s*.82,.43,-.18],[s*.82,.70,-.23],[s*.82,.96,-.33]],.018,iron,5);
    k.tube(Array.from({length:12},(_,i)=>{const a=i*.62;return [s*.82,.22+Math.sin(a)*(.10-.006*i),.02+Math.cos(a)*(.12-.008*i)];}),.010,iron,4);
  }
  for(let i=0;i<5;i++)k.box(1.74,.028,.072,[0,.445-.004*i,.20-.095*i],m('#6d5138','wood'),{bevel:.008,bottom:true});
  for(let i=0;i<4;i++)k.box(1.74,.070,.024,[0,.58+.115*i,-.215-.038*i],m('#6d5138','wood'),{bevel:.008,bottom:true,pitch:-.28});
}
export function sundial(k){
  for(const [w,y] of [[1.7,.09],[1.25,.27]])k.box(w,.18,w,[0,y,0],m(STONE[y>.1?0:3]),{bevel:.03});
  k.lathe([[.34,.36],[.34,.42],[.22,.50],[.17,.66],[.20,.80],[.16,.98],[.24,1.08],[.40,1.14],[.42,1.20],[.40,1.24],[0,1.24]],[0,0,0],trim,20,{crease:.5});
  k.lathe([[.33,1.24],[.33,1.262],[0,1.262]],[0,0,0],m('#7f9b72','copper'),24);k.lathe([[.30,1.263],[.27,1.263]],[0,0,0],brass,24);
  slab(k,[[-.02,0],[.27,0],[.27,.03],[.02,.27],[-.02,.27]].map(([x,y])=>[x-.1,y]),.014,[0,1.262,.007],bright,{back:true,yaw:Math.PI/2});
}
export function rosearch(k,seed=5){ // Iron hoops across a path that runs along x, roses held in mid-fall.
  const random=seeded(seed),W=1.75,H=2.15,post=(z,y0,y1,x)=>k.bar([x,y0,z],[x,y1,z],.024,iron,6),hoop=x=>[[x,0,-W],...circle(W,k.detail===2?13:9,{from:Math.PI,to:0}).map(([z,y])=>[x,H+y*.86,z]),[x,0,W]];
  for(const x of [-.62,.62])k.tube(hoop(x),.026,iron,6);
  for(const s of [-1,1])for(let i=0;i<5;i++)k.bar([-.62,.35+.42*i,s*W],[.62,.35+.42*i,s*W],.012,iron,4);
  for(let i=1;i<6;i++){const a=Math.PI*i/6;k.bar([-.62,H+Math.sin(a)*W*.86,Math.cos(a)*W],[.62,H+Math.sin(a)*W*.86,Math.cos(a)*W],.012,iron,4);}
  // Climbing stems wind round the hoops; leaves and flowers sit on them in clusters, thinner towards the crown.
  const curve=t=>{if(t<.27)return [H*t/.27,-W,0,-1];if(t>.73)return [H*(1-t)/.27,W,0,1];const a=Math.PI*(1-(t-.27)/.46);return [H+Math.sin(a)*W*.86,Math.cos(a)*W,Math.sin(a),Math.cos(a)];};
  const stem=m('#4d3d28','wood');for(let j=0;j<5;j++)k.tube(Array.from({length:12},(_,i)=>{const t=i/11*(.36+.05*j),q=curve(j%2?1-t:t),w=.10*Math.sin(i*1.3+j);return [-.5+.25*j+w,q[0],q[1]+q[3]*(.03+.05*Math.sin(i*1.7+j))];}),t=>.022*(1-.6*t),stem,4);
  for(const x of [-.42,.42])for(const s of [-1,1])k.tube(Array.from({length:k.detail===2?17:11},(_,i)=>{const t=.5*i/(k.detail===2?16:10)*.93,q=curve(s<0?t:1-t);return [x+.10*Math.sin(i*1.9+x*9),q[0]+q[2]*.05,q[1]+q[3]*.05];}),t=>(.17-.10*t)*(1+.35*Math.sin(t*23+x*7+s)*Math.sin(t*41)),m('#22361c','leaf'),k.detail===2?8:6);
  const N=k.detail===2?1180:560;
  for(let i=0;i<N;i++){
    const node=Math.floor(random()*46),r0=Math.sin(node*91.7)*.5+.5,t=(node+.5)/46,bare=Math.abs(t-.5)*2;if(random()>.42+.58*bare)continue;
    const [y,z,ny,nz]=curve(t),R=.20+.11*r0+.09*bare,u=random()*2-1,a=random()*6.283,c=Math.sqrt(1-u*u),d=[c*Math.cos(a),u,c*Math.sin(a)],rr=R*(.55+.5*random());
    const x=(Math.sin(node*47.3))*.55,p=[x+d[0]*rr*1.5,Math.max(.03,y+ny*.06+d[1]*rr*1.15),z+nz*.06+d[2]*rr];
    const n=unit([d[0]+(random()-.5)*.6,d[1]+.35,d[2]+(random()-.5)*.6]),bloom=random()<.17&&rr>R*.75;
    const tan=unit(cross(n,[random()-.5,.4,random()-.5])),b=cross(n,tan),l=(bloom?.075:.098)*(k.detail===2?1:1.35)*(.75+.5*random()),at=(u,v,w)=>[0,1,2].map(j=>p[j]+tan[j]*u+b[j]*v+n[j]*w);
    if(bloom){const mat=m(random()<.7?'#f3ead6':'#e9c37a','petal');for(let j=0;j<4;j++){const f=j*Math.PI/2+.3,c=Math.cos(f),s=Math.sin(f);k.flat([at(0,0,.03),at((c-s*.7)*l,(s+c*.7)*l,.05),at(c*l*1.3,s*l*1.3,.03),at((c+s*.7)*l,(s-c*.7)*l,.05)],mat,n);}}
    else k.flat([at(-l*.6,0,0),at(l*.2,l*.5,.02),at(l*1.2,0,0),at(l*.2,-l*.5,.02)],{...m(random()<.5?'#36542a':'#456330','leaf'),light:.25+.6*random()},n);
  }
}
/** Round temple of eight columns under a copper dome. */
export function pavilion(k){
  for(const [r,y] of [[5.2,0],[4.8,.16],[4.4,.32]])k.lathe([[r,y],[r,y+.16],[r-.45,y+.16]],[0,0,0],m(STONE[y?0:3]),36,{crease:.3});
  k.lathe([[4.0,.48],[0,.48]],[0,0,0],m('#cdbfa3','stone',.25),32);
  for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4,x=Math.sin(a)*3.45,z=Math.cos(a)*3.45;k.box(.72,.16,.72,[x,.56,z],trim,{yaw:a,bevel:.02});k.lathe([[.32,.64],[.32,.70],[.25,.76],[.27,.82],[.235,.86],[.24,2.2],[.20,4.0],[.235,4.04],[.21,4.08],[.33,4.28]],[x,0,z],plain,14,{crease:.6});k.box(.74,.14,.74,[x,4.35,z],trim,{yaw:a,bevel:.02,bottom:true});}
  k.lathe([[3.12,4.42],[3.12,4.92]],[0,0,0],plain,32);k.lathe([[0,4.60],[3.12,4.42]],[0,0,0],aged,24);
  k.lathe([[3.78,4.42],[3.78,4.68],[3.84,4.72],[3.84,4.92],[4.02,5.02],[4.12,5.18],[4.05,5.24],[3.6,5.28],[3.55,5.62],[3.42,5.68]],[0,0,0],trim,40,{crease:.4});
  k.lathe([[3.78,4.42],[3.12,4.42]].reverse(),[0,0,0],aged,32);
  const dome=Array.from({length:9},(_,i)=>{const a=i/8*1.50;return [3.42*Math.cos(a)**.92,5.68+2.55*Math.sin(a)];});k.lathe(dome,[0,0,0],m('#5f8f7c','copper'),32,{crease:2});
  for(let i=0;i<16;i++){const a=i*Math.PI/8;k.tube(dome.filter((_,j)=>j%2===0).map(([r,y])=>[Math.sin(a)*(r+.02),y,Math.cos(a)*(r+.02)]),.045,m('#7ea892','copper'),4);}
  k.lathe([[.42,8.18],[.42,8.32],[.22,8.40],[.18,8.62],[.32,8.80],[.22,9.02],[.05,9.2],[.03,9.9],[0,9.95]],[0,0,0],brass,12,{crease:.6});
  // A small armillary clock on a stand inside, still going.
  k.lathe([[.62,.48],[.62,.66],[.30,.76],[.22,1.3],[.34,1.42],[0,1.44]],[0,0,0],trim,16,{crease:.5});
}
export function armillary(k){
  for(const [w,y] of [[2.1,.10],[1.6,.30]])k.box(w,.2,w,[0,y,0],m(STONE[y>.2?0:3]),{bevel:.03});
  k.lathe([[.55,.4],[.55,.5],[.36,.62],[.30,.95],[.42,1.25],[.62,1.35],[.62,1.45],[0,1.45]],[0,0,0],trim,18,{crease:.5});
  const c=2.75,R=1.12,hoop=(r,w,t,ax,ay,mat)=>{const n=40,a=unit(ax),b=unit(cross(a,ay)),e=cross(b,a);for(let i=0;i<n;i++){const f=j=>{const q=j/n*6.2832;return [0,1,2].map(x=>a[x]*Math.cos(q)+b[x]*Math.sin(q));},A=f(i),B=f(i+1),p=(d,rr,s)=>[d[0]*rr+e[0]*s,c+d[1]*rr+e[1]*s,d[2]*rr+e[2]*s];
    for(const [r0,r1,s0,s1,o] of [[r,r,-w,w,1],[r-t,r-t,-w,w,-1]])k.flat([p(A,r0,s0),p(B,r0,s0),p(B,r1,s1),p(A,r1,s1)],mat,A.map(v=>v*o));for(const s of [-1,1])k.flat([p(A,r-t,s*w),p(B,r-t,s*w),p(B,r,s*w),p(A,r,s*w)],mat,e.map(v=>v*s));}};
  hoop(R,.06,.05,[0,0,1],[0,1,0],brass);hoop(R*.96,.045,.04,[1,0,0],[0,.92,.39],bright);hoop(R*1.12,.075,.05,[0,0,1],[1,0,.0],brass);hoop(R*.90,.035,.03,[.7,0,.7],[0,1,0],brass);hoop(R*.62,.03,.03,[1,0,0],[.2,.9,-.3],bright);
  k.bar([0,c-R*1.2,-.48],[0,c+R*1.2,.48],.022,bright,6);k.lathe([[0,-.2],[.14,-.14],[.2,0],[.14,.14],[0,.2]],[0,c,0],bright,14,{crease:2});
  for(let i=0;i<4;i++){const a=i*Math.PI/2+.4;k.tube([[Math.cos(a)*.20,1.45,Math.sin(a)*.20],[Math.cos(a)*.75,1.62,Math.sin(a)*.75],[Math.cos(a)*1.18,2.2,Math.sin(a)*1.18],[Math.cos(a)*1.26,2.74,Math.sin(a)*1.26]],.035,brass,6);}
}

// ---- Fountain and its stopped water -------------------------------------------------------
export function fountain(k,g){
  const R=FOUNTAIN.radius,n=48,wave=a=>1+.055*Math.cos(8*a),at=(r,a,y)=>[Math.sin(a)*r*wave(a),y,Math.cos(a)*r*wave(a)];
  const prof=[[R+.62,0],[R+.62,.14],[R+.40,.16],[R+.34,.22],[R+.12,.30],[R+.16,.44],[R+.30,.52],[R+.34,.60],[R+.30,.66],[R-.10,.68],[R-.16,.62],[R-.18,.10]];
  const run=[0];for(let i=1;i<prof.length;i++)run.push(run[i-1]+Math.hypot(prof[i][0]-prof[i-1][0],prof[i][1]-prof[i-1][1]));
  for(let j=0;j+1<prof.length;j++){const [r0,y0]=prof[j],[r1,y1]=prof[j+1],o=[y1-y0,r0-r1];
    for(let i=0;i<n;i++){const a=i/n*6.2832,b=(i+1)/n*6.2832,mid=(a+b)/2;k.flat([at(r0,a,y0),at(r0,b,y0),at(r1,b,y1),at(r1,a,y1)],j%5===0?aged:trim,[Math.sin(mid)*o[0],o[1],Math.cos(mid)*o[0]],[[a*r0,run[j]],[b*r0,run[j]],[b*r0,run[j+1]],[a*r0,run[j+1]]]);}}
  k.lathe([[R,.12],[0,.12]],[0,0,0],m('#6f7a68'),24);
  k.lathe([[.95,.1],[.95,.62],[.80,.70],[.52,.78],[.36,1.0],[.30,1.3],[.42,1.62],[.34,1.80],[.52,1.92],[.95,2.06],[1.28,2.24],[1.36,2.34],[1.32,2.40],[1.18,2.38],[.6,2.26],[.24,2.24]],[0,0,0],trim,32,{crease:.5});
  for(let i=0;i<16;i++){const a=i*Math.PI/8;k.tube([[.50,1.93],[.95,2.045],[1.30,2.27]].map(([r,y])=>[Math.sin(a)*r,y,Math.cos(a)*r]),.05,plain,4);}
  k.lathe([[.24,2.22],[.20,2.5],[.30,2.66],[.18,2.78],[.10,2.86],[.14,2.95],[0,3.0]],[0,0,0],plain,14,{crease:.6});
  for(let i=0;i<8;i++){const a=i*Math.PI/4;k.lathe([[.10,.6],[.12,.72],[.06,.78],[.045,.90],[.03,.92]],at(R*.80,a,0).map((v,j)=>j===1?0:v),brass,8,{crease:.5});}
  // Water. Everything below is glass: a pool, a torn bell, eight ropes, two crowns and a plume.
  const w=m('#cfe4e2','water'),random=seeded(41);
  g.sheet((u,v)=>{const a=u*6.2832,r=lerp(.96,(R-.17)*wave(a),v);return [Math.sin(a)*r,FOUNTAIN.water+.016*Math.sin(r*9-1)*Math.sin(a*8+r*2)*step(0,.3,v)*step(1,.8,v),Math.cos(a)*r];},40,5,m('#4f6a62','water',0),(u,v)=>[u*18,v*3],[0,1,0]);
  g.sheet((u,v)=>{const a=u*6.2832,r=.24+v*.98;return [Math.sin(a)*r,2.36+.006*Math.sin(a*5+v*8),Math.cos(a)*r];},24,2,m('#5c7a70','water',0),(u,v)=>[u*5,v],[0,1,0]);
  // Bell falling from the lip, broken into tongues of different length.
  const tongue=u=>.52+.30*Math.sin(u*6.2832*5+.7)+.20*Math.sin(u*6.2832*11+2)+.10*Math.sin(u*6.2832*23);
  g.sheet((u,v)=>{const a=u*6.2832,t=v*Math.max(.10,Math.min(1,tongue(u))),r=1.33+.62*t+.02*Math.sin(u*150),y=2.41+.10*t-1.98*t*t;return [Math.sin(a)*r,y,Math.cos(a)*r];},80,6,{...w,light:.55},(u,v)=>[u*9,v*2],(u)=>{const a=u*6.2832;return [Math.sin(a),.3,Math.cos(a)];});
  const flight=(a,r0,y0,r1,y1,top,seed,rad)=>{const p=t=>{const r=lerp(r0,r1,t),y=lerp(y0,y1,t)+4*(top-(y0+y1)/2)*t*(1-t);return [Math.sin(a)*r,y,Math.cos(a)*r];};
    const cut=.80+.1*random(),path=Array.from({length:11},(_,i)=>p(i/10*cut));g.tube(path,t=>rad*(.75+.55*t+.22*Math.sin(t*31+seed)*t+.16*Math.sin(t*57+seed*2)*t)*(t>.96?.35:1),{...w,light:.85},6);
    for(let i=0;i<7;i++){const t=cut+(1-cut)*(i+.4)/7,c=p(t);drops.push([c[0]+(random()-.5)*.05,c[1]+(random()-.5)*.05,c[2]+(random()-.5)*.05,.016+.020*random()]);}
    return p(1);};
  const drops=[];
  for(let i=0;i<8;i++){const a=i*Math.PI/4,b=flight(a,R*.80*wave(a),.92,.98,2.38,3.05+.12*Math.sin(i*2.1),i,.026);crown(g,w,b,.13,.17,random,drops,7);}
  // Plume: a rising column that has just begun to fold over.
  g.tube(Array.from({length:15},(_,i)=>{const t=i/14;return [.035*Math.sin(t*9),2.98+1.72*t,.03*Math.cos(t*7)];}),t=>.060+.055*Math.sin(t*3.1)**2+.03*Math.sin(t*26)*t,{...w,light:1},9);
  for(let i=0;i<9;i++){const a=i*.698+.2,reach=.42+.34*random(),up=4.55+.35*random();g.tube(Array.from({length:8},(_,j)=>{const t=j/7,r=.05+reach*t;return [Math.sin(a+t*.25)*r,lerp(4.45,up,Math.sin(Math.min(1,t*1.5)*Math.PI/2))-.95*Math.max(0,t-.35)**1.6*1.8,Math.cos(a+t*.25)*r];}),t=>.050*(1-t)**.8+.010+.012*Math.sin(t*22+i),{...w,light:1},5);
    for(let j=0;j<8;j++){const r=reach+.10+random()*.55,b=a+(random()-.5)*.7;drops.push([Math.sin(b)*r,up-.2-random()*1.7,Math.cos(b)*r,.012+.030*random()**2]);}}
  // Crowns where the tongues strike the pool, and the spray over everything.
  for(let i=0;i<9;i++){const a=i*.698+.35,r=1.98+.25*random();crown(g,w,[Math.sin(a)*r,FOUNTAIN.water,Math.cos(a)*r],.20,.26,random,drops,9);}
  for(let i=0;i<150;i++){const a=random()*6.2832,r=1.35+random()**.7*2.0,t=(r-1.35)/2;drops.push([Math.sin(a)*r,Math.max(.62,2.7-1.9*t*t+(random()-.45)*1.3),Math.cos(a)*r,.008+.026*random()**2.4]);}
  return drops;
}
function crown(g,w,[x,y,z],r,h,random,drops,n){
  const s=random()*6;g.sheet((u,v)=>{const a=u*6.2832,spike=.55+.45*Math.sin(a*n+s),R=r*(.62+.55*v+.10*v*spike);return [x+Math.sin(a)*R,y+h*v*(.45+.65*spike),z+Math.cos(a)*R];},n*4,2,{...w,light:.8},(u,v)=>[u*2,v],u=>{const a=u*6.2832;return [Math.sin(a),.2,Math.cos(a)];});
  for(let i=0;i<n;i++){const a=(i+.25)/n*6.2832-s/n,q=r*(1.35+.5*random());drops.push([x+Math.sin(a)*q,y+h*(1.2+.7*random()),z+Math.cos(a)*q,.012+.014*random()]);}
}

// ---- Hourglass --------------------------------------------------------------------------
export function hourglass(k,g){
  const y0=1.05,H=5.6,mid=y0+H/2+.1;
  for(const [r,y,h] of [[2.35,0,.22],[1.95,.22,.22]])k.lathe([[r,y],[r,y+h-.04],[r-.05,y+h],[r-.5,y+h]],[0,0,0],m(STONE[y?0:3]),36,{crease:.3});
  k.lathe([[1.5,.44],[1.5,.62],[1.38,.70],[1.38,.88],[1.5,.95],[1.5,1.05],[0,1.05]],[0,0,0],trim,32,{crease:.4});
  k.lathe([[1.38,y0],[1.38,y0+.10],[1.28,y0+.16],[1.28,y0+.24],[1.12,y0+.26],[.9,y0+.26]],[0,0,0],brass,36,{crease:.4});
  k.lathe([[1.12,y0+H-.26],[1.28,y0+H-.24],[1.28,y0+H-.14],[1.42,y0+H-.08],[1.42,y0+H+.06],[1.2,y0+H+.14],[.5,y0+H+.34],[.22,y0+H+.42],[.16,y0+H+.6],[.26,y0+H+.78],[.16,y0+H+.95],[0,y0+H+1.0]],[0,0,0],brass,36,{crease:.4});
  k.lathe([[.9,y0+H-.26],[1.12,y0+H-.26]],[0,0,0],dull,30);
  for(let i=0;i<6;i++){const a=(i+.5)*Math.PI/3,x=Math.sin(a)*1.24,z=Math.cos(a)*1.24;k.lathe([[.085,y0+.2],[.085,y0+.34],[.055,y0+.42],[.055,mid-.36],[.10,mid-.24],[.12,mid],[.10,mid+.24],[.055,mid+.36],[.055,y0+H-.42],[.085,y0+H-.34],[.085,y0+H-.2]],[x,0,z],i%2?brass:bright,9,{crease:.6});}
  k.lathe([[1.24,mid-.06],[1.30,mid],[1.24,mid+.06],[1.16,mid+.03],[1.16,mid-.03],[1.24,mid-.06]],[0,0,0],brass,36,{crease:.8});
  for(let i=0;i<6;i++){const a=i*Math.PI/3;k.bar([Math.sin(a)*1.16,mid,Math.cos(a)*1.16],[Math.sin(a)*.22,mid,Math.cos(a)*.22],.028,brass,5);}
  k.lathe([[.17,mid-.10],[.21,mid],[.17,mid+.10]],[0,0,0],bright,14,{crease:2});
  const bulb=t=>{const s=Math.abs(t);return .085+.93*Math.sin(Math.min(1,s*1.02)**.95*Math.PI*.5)**1.25*(s>.86?Math.sqrt(Math.max(0,1-((s-.86)/.15)**2*.42)):1);},hh=H/2-.36;
  g.lathe(Array.from({length:23},(_,i)=>{const t=-1+2*i/22;return [bulb(t),mid+t*hh];}),[0,0,0],m('#dfe8e2','glass',.2),32,{crease:2});
  // Sand: a hollow above, a hill below and a thread that has stopped between them.
  const sand=m('#c39a58','sand'),fill=.46;
  const up=Array.from({length:9},(_,i)=>{const t=.03+(fill-.03)*i/8;return [bulb(t)*.965,mid+t*hh];});k.lathe([...up,[bulb(fill)*.55,mid+fill*hh-.10],[.06,mid+fill*hh-.52]],[0,0,0],sand,28,{crease:.8});
  const low=.60,base=Array.from({length:7},(_,i)=>{const t=-1+(1-low)*i/6*1.0;return [bulb(t)*.965,mid+t*hh];});k.lathe([...base,[bulb(-low)*.62,mid-low*hh+.24],[.20,mid-low*hh+.62],[.03,mid-low*hh+.78]],[0,0,0],sand,28,{crease:.7});
  k.tube([[0,mid+.1,0],[.004,mid-.5,0],[-.004,mid-.9,.003],[0,mid-low*hh+.75,0]],t=>.020-.006*t,sand,6);
  const random=seeded(8);for(let i=0;i<26;i++){const t=random();k.box(.02,.02,.02,[(random()-.5)*.16,mid-.25-t*.85,(random()-.5)*.16],sand,{bevel:0,yaw:random()*3,bottom:true});}
}

// ---- Pendulum ---------------------------------------------------------------------------
/** Open frame of stone posts and brass ties; the works sit behind the bridge. Swings along x. */
export function pendulumFrame(k){
  const P=PENDULUM.pivot,W=2.65;
  k.box(2*W+1.9,.30,3.0,[0,.15,0],aged,{bevel:.04});k.box(2*W+1.3,.24,2.4,[0,.42,0],trim,{bevel:.04});
  for(const s of [-1,1]){
    k.box(1.02,.5,1.3,[s*W,.78,0],trim,{bevel:.04});k.box(.80,P-1.7,1.02,[s*W,1.0+(P-1.7)/2,0],plain,{bevel:.04});for(const y of [2.6,4.6,6.2])k.box(.92,.16,1.14,[s*W,y,0],trim,{bevel:.03,bottom:true});
    slab(k,[[-.24,1.7],[.24,1.7],[.24,5.6],[-.24,5.6]],.02,[s*W,0,.53],aged);
    k.box(1.06,.22,1.28,[s*W,P-.60,0],trim,{bevel:.04,bottom:true});
    band(k,Array.from({length:9},(_,i)=>{const a=i/8*Math.PI/2;return [s*(W-.4-1.3*(1-Math.cos(a))),P-1.9+1.3*Math.sin(a)];}),.17,-.12,.12,brass);
  }
  k.box(2*W+1.7,.62,1.34,[0,P-.18,0],plain,{bevel:.04,bottom:true});k.box(2*W+2.2,.20,1.72,[0,P+.22,0],trim,{bevel:.05,bottom:true});
  const top=circle(4.2,13,{y:P-2.9,from:Math.PI/2+.72,to:Math.PI/2-.72}).map(([x,y])=>[x,Math.max(P+.32,y)]);slab(k,[...top,[top.at(-1)[0],P+.30],[top[0][0],P+.30]],.7,[0,0,.35],plain);band(k,top,.22,-.42,.44,trim);
  k.lathe([[0,.10],[.32,.08],[.42,.13],[.52,.05],[.54,0]].reverse(),[0,P+.78,.36],brass,18,{axis:[0,0,1],crease:.6});
  for(const s of [-1,1])k.lathe([[.22,0],[.13,.08],[.13,.13],[.28,.26],[.32,.42],[.24,.60],[.08,.72],[0,.74]],[s*(W+.3),P+.32,0],trim,14,{crease:.6});
  // Bridge with the bearing of the rod.
  k.box(1.3,.30,.34,[0,P-.62,.52],dull,{bevel:.03,bottom:true});k.lathe([[.26,-.24],[.26,.22],[.20,.27],[.20,.31],[.10,.34],[0,.35]],[0,P-.02-.6,.62],bright,16,{axis:[0,0,1],crease:.5});
  // Scale of plain marks under the bob.
  band(k,circle(P-1.05,25,{y:P-.6,from:-Math.PI/2-.25,to:-Math.PI/2+.25}),.26,-.05,.05,brass);
  for(let i=-6;i<=6;i++){const a=-Math.PI/2+i*.038,r=P-1.05,c=Math.cos(a),s=Math.sin(a),h=i%3?.05:.10,p=(u,v)=>[c*(r+u)-s*v,P-.6+s*(r+u)+c*v,.056];k.flat([p(-h,-.018),p(-h,.018),p(h,.018),p(h,-.018)],iron,[0,0,1]);}
}
/** Rod and bob about their own pivot. */
export function swing(k){
  const L=PENDULUM.pivot-2.55;
  k.lathe([[.17,-.1],[.17,.42],[.12,.46],[0,.47]],[0,0,.3],bright,16,{axis:[0,0,1],crease:.5});
  for(const x of [-.16,0,.16])k.bar([x,-.1,.36],[x,-L+.5,.36],x?.030:.044,x?dull:bright,8);
  for(const y of [-1.0,-2.7,-4.4])k.box(.52,.12,.13,[0,y,.36],brass,{bevel:.02,bottom:true});
  k.lathe([[0,-.20],[.55,-.17],[.86,-.07],[.92,0],[.86,.07],[.80,.09],[.76,.075],[.56,.15],[.50,.145],[.46,.17],[.16,.20],[.12,.24],[0,.25]],[0,-L,.36],bright,44,{axis:[0,0,1],crease:.5});
  k.lathe([[.06,0],[.06,.3],[.13,.34],[.13,.42],[.04,.52],[0,.7]].map(([r,y])=>[r,-y]).reverse(),[0,-L-.88,.36],brass,12,{crease:.5});
}
export {trim,plain,aged,iron,brass,bright,dull,D,dot};
