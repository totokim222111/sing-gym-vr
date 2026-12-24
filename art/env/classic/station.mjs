// Railings, lanterns, station house, second tower, mooring masts and the gear on the launch deck.
import {lerp,m,mix,OWNER,step,sub,unit} from './kit.mjs';
import {disc,pane,PIGMENT} from './balloons.mjs';

export const white=m('#ded7c6','paint'),brass=m('#b08a4c','metal'),iron=m('#3b3f42','metal'),rope=m('#b9a06f','rope'),oak=m('#7c6044','wood'),teak=m('#8d7152','wood'),grey=m('#8a7d6b','wood');
const steel=m('#5d6467','metal'),leather=m('#5a3b28','canvas'),glass=l=>m('#27323a','window',l);
const cloth=(hex,owner=0)=>m(hex,'canvas',0,{owner});

/** Painted railing with brass caps, a timber top rail and two slack ropes. */
export function rail(put,points,{gap=1.55,ends=true}={}){
  for(let i=0;i+1<points.length;i++){
    const a=points[i],b=points[i+1],l=Math.hypot(b[0]-a[0],b[2]-a[2]),n=Math.max(1,Math.round(l/gap)),yaw=Math.atan2(b[0]-a[0],b[2]-a[2]);
    for(let j=0;j<n+(ends&&i===points.length-2?1:0);j++){
      const p=mix(a,b,j/n),k=put(p[0],p[2]),near=k.detail===2;
      k.box(.10,near?.98:1.02,.10,[p[0],p[1]+.49,p[2]],white,{yaw,bevel:near?.014:0});
      if(near)k.box(.155,.07,.155,[p[0],p[1]+.035,p[2]],white,{yaw,bevel:.012});
      k.lathe(near?[[.040,1.055],[.052,1.075],[.030,1.095],[.056,1.135],[.060,1.165],[.040,1.20],[0,1.215]]:[[.05,1.05],[.06,1.14],[0,1.21]],p,brass,near?9:5,{crease:2});
    }
    for(let j=0;j<n;j++){
      const p=mix(a,b,j/n),q=mix(a,b,(j+1)/n),mid=mix(p,q,.5),k=put(mid[0],mid[2]),d=l/n;
      k.box(.115,.062,d+.004,[mid[0],mid[1]+1.03+(q[1]-p[1])*0,mid[2]],white,{yaw,pitch:-Math.atan2(q[1]-p[1],d)*-1,bevel:k.detail===2?.018:0,bottom:true});
      k.box(.045,.13,d-.10,[mid[0],mid[1]+.115,mid[2]],white,{yaw,bevel:0});
      for(const h of [.40,.71]){const seg=k.detail===2?6:3;k.tube(Array.from({length:seg+1},(_,s)=>{const t=s/seg,c=mix(p,q,t);return [c[0],c[1]+h-.10*4*t*(1-t),c[2]];}),.0165,rope,k.detail===2?5:3);}
    }
  }
}
/** Brass lantern with four panes; `y` is the light centre. */
export function lantern(k,[x,y,z],s=1){
  const g=m('#ffcf8c','lamp',1),a=.10*s,b=.135*s,h=.17*s,near=k.detail===2;
  for(let i=0;i<4;i++){const t=i*Math.PI/2+.0,c=Math.cos(t),q=Math.sin(t),p=(u,v,r)=>[x+u*c+r*q,y+v,z-u*q+r*c];
    k.flat([p(-a,-h,a),p(a,-h,a),p(b,h,b),p(-b,h,b)],g,[q,.1,c],[[-1,-1],[1,-1],[1,1],[-1,1]]);
    if(near)k.bar(p(a,-h,a),p(b,h,b),.011*s,brass,4);}
  k.box(a*2.5,.035*s,a*2.5,[x,y-h-.01,z],brass,{bevel:.008,bottom:true});
  k.lathe([[b*1.55,h],[b*1.45,h+.03*s],[b*.7,h+.13*s],[b*.65,h+.18*s],[b*.28,h+.21*s],[.02*s,h+.27*s],[0,h+.29*s]],[x,y,z],brass,near?10:5,{crease:.5});
  if(near)k.tube(Array.from({length:9},(_,i)=>{const t=i/8*2*Math.PI;return [x+Math.sin(t)*.05*s,y+h+.33*s+Math.cos(t)*.05*s,z];}),.009*s,brass,4,{closed:true});
}
/** Turned lamp post; the lantern hangs from a small gallows towards (dx,dz). */
export function lampPost(k,[x,y,z],base,dx=0,dz=0){
  const near=k.detail===2,top=y+.62,px=x-dx,pz=z-dz;
  k.box(.17,1.05,.17,[px,base+.52,pz],white,{bevel:.02});
  k.lathe([[.085,1.05],[.10,1.08],[.10,1.14],[.062,1.22],[.052,top-base-.12],[.075,top-base-.08],[.075,top-base],[.03,top-base+.05],[.055,top-base+.11],[0,top-base+.17]],[px,base,pz],white,near?10:5,{crease:.7});
  const at=[x,y+.50,z];k.bar([px,top-.10,pz],at,.022,iron,near?6:3);k.tube([[px,top-.55,pz],mix([px,top-.40,pz],[x,top-.40,z],.45),mix([px,top-.12,pz],at,.72)],.016,iron,near?5:3);
  lantern(k,[x,y,z],1.15);
}
/** Swallow-tailed streamer from a pole. Chart u runs away from the hoist and drives the wave. */
export function streamer(k,[x,y,z],length,high,tones,nx=0,dir=1){
  const n=Math.max(4,Math.round(length*3.2)),mat=cloth(tones[0],OWNER.flag);void nx;
  for(let b=0;b<tones.length;b++)k.sheet((u,v)=>{const t=(b+v)/tones.length,taper=1-.45*u;return [x+dir*u*length,y+(.5-t)*high*taper,z-.22*u*length];},n,1,{...mat,hex:tones[b]},(u,v)=>[u*length,v*.3],[.2,0,1],true);
}
export function bunting(k,a,b,sag,tones,gap=.62){
  const l=Math.hypot(...sub(b,a)),n=Math.round(l/gap),p=t=>{const q=mix(a,b,t);q[1]-=sag*4*t*(1-t);return q;},d=unit([b[0]-a[0],0,b[2]-a[2]]);
  k.tube(Array.from({length:13},(_,i)=>p(i/12)),.012,rope,3);
  for(let i=0;i<n;i++){const c=p((i+.5)/n),mat=cloth(tones[i%tones.length],OWNER.hanging),w=.17,out=[d[2],0,-d[0]];
    for(const s of [1,-1])k.flat([[c[0]-d[0]*w,c[1],c[2]-d[2]*w],[c[0]+d[0]*w,c[1],c[2]+d[2]*w],[c[0],c[1]-.44,c[2]]],mat,out.map(v=>v*s),[[-w,0],[w,0],[0,.44]]);}
}
/** Corner mast of the deck: tapered pole, iron bands, cross-tree and cleats. */
export function mast(k,[x,y,z],h){
  k.box(.42,.5,.42,[x,y+.25,z],oak,{bevel:.04});
  k.tube([[x,y,z],[x,y+h*.55,z],[x,y+h,z]],t=>.095-.045*t,teak,9);
  for(const t of [.10,.42,.44,.80])k.lathe([[.105-.045*t,-.035],[.112-.045*t,0],[.105-.045*t,.035]],[x,y+h*t,z],iron,9);
  k.lathe([[.05,0],[.08,.03],[.06,.10],[0,.16]],[x,y+h,z],brass,8);
  k.box(.05,.16,.32,[x,y+1.0,z],oak,{bevel:.02,bottom:true});
  for(let i=0;i<4;i++)k.tube([[x+.07,y+1.18-.03*i,z-.09+.06*i],[x+.09,y+.95,z-.05+.03*i],[x+.07,y+.72+.03*i,z-.09+.06*i]],.013,rope,4);
  k.bar([x+.06,y+1.1,z],[x+.05,y+h-.1,z],.008,rope,3);
}
export function windsock(k,[x,y,z]){
  const o=OWNER.flag,ring=Array.from({length:12},(_,i)=>{const a=i/12*2*Math.PI;return [x+.18,y+Math.cos(a)*.24,z+Math.sin(a)*.24];});
  k.tube(ring,.014,iron,4,{closed:true});k.bar([x,y,z],[x+.18,y+.24,z],.012,iron,4);k.bar([x,y,z],[x+.18,y-.24,z],.012,iron,4);
  for(let b=0;b<5;b++)k.sheet((u,v)=>{const t=(b+v)/5,a=u*2*Math.PI,r=.24-.13*t;return [x+.18+t*2.0,y-.30*t*t+Math.cos(a)*r,z-.36*t+Math.sin(a)*r];},10,2,cloth(b%2?'#e4dbc8':'#c0862c',o),(u,v)=>[(b+v)/5*2.0,u],u=>[0,Math.cos(u*2*Math.PI),Math.sin(u*2*Math.PI)],b===4);
}
export function sandbag(k,[x,y,z],yaw,tone,scale=1){
  const mat=cloth(tone),c=Math.cos(yaw),s=Math.sin(yaw),p=(X,Y,Z)=>[x+scale*(X*c+Z*s),y+scale*Y,z+scale*(-X*s+Z*c)];
  // A pillow slumped on its side: square shoulders, wrinkles running into the tied neck.
  k.sheet((u,v)=>{const a=u*2*Math.PI,q=Math.sin(Math.PI*v)**.42,neck=1-.72*step(.80,.97,v),fold=1+.07*step(.45,.9,v)*Math.sin(a*6)+.03*Math.sin(a*3+yaw*7),X=-.30+.62*v,w=.185*q*neck*fold,h=.125*q*neck*fold;return p(X,.115+Math.max(-.112,h*Math.sin(a))-.03*step(.75,1,v),w*Math.cos(a));},16,12,mat,(u,v)=>[u*1.1,v*.62],(u)=>{const a=u*2*Math.PI;return [Math.cos(a)*s,Math.sin(a),Math.cos(a)*c];});
  k.tube(Array.from({length:8},(_,i)=>{const a=i*Math.PI/4;return p(.268,.095+Math.sin(a)*.040,Math.cos(a)*.052);}),.014,rope,5,{closed:true});
  k.sheet((u,v)=>{const a=u*2*Math.PI,r=.035+.045*v;return p(.27+.085*v,.09+r*Math.sin(a)*(1+.25*Math.sin(a*4)),r*Math.cos(a)*(1.3+.2*Math.sin(a*5)));},10,2,mat,(u,v)=>[u*.4,v*.1],(u)=>{const a=u*2*Math.PI;return [Math.cos(a)*s,Math.sin(a),Math.cos(a)*c];},true);
}
export function coil(k,[x,y,z],r,turns,mat=rope,thick=.024){
  const path=[];for(let i=0;i<=turns*14;i++){const t=i/(turns*14),a=t*turns*2*Math.PI,q=r*(.42+.58*((t*turns)%1*.25+Math.floor(t*turns)%3/3*.75));path.push([x+Math.sin(a)*q,y+thick+Math.floor(t*turns/3)*thick*1.7,z+Math.cos(a)*q]);}
  path.push([x+r*1.25,y+thick,z+r*.5],[x+r*1.5,y+thick,z-r*.3],[x+r*1.9,y+thick,z-r*.35]);k.tube(path,thick,mat,5);
}
/** Four gas bottles in a steel frame with a test burner on top. */
export function gasRack(k,[x,y,z],yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw),p=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c];
  for(let i=0;i<4;i++)k.lathe([[.15,.06],[.165,.10],[.165,.92],[.14,1.02],[.07,1.08],[.05,1.10],[.05,1.17],[.075,1.18],[.075,1.24],[0,1.25]],p(-.57+i*.38,0,0),m(['#7d3626','#6a7b80','#6a7b80','#7d3626'][i],'paint'),14,{crease:.6});
  for(const h of [.05,.62,1.34]){for(const e of [-.24,.24])k.bar(p(-.83,h,e),p(.83,h,e),.022,steel,5);for(const a of [-.83,.83])k.bar(p(a,h,-.24),p(a,h,.24),.022,steel,5);}
  for(const a of [-.83,.83])for(const e of [-.24,.24])k.bar(p(a,0,e),p(a,1.36,e),.026,steel,6);
  for(const a of [-.4,.4]){k.lathe([[.06,0],[.09,.03],[.09,.16],[.15,.22],[.15,.42],[.14,.42],[.13,.24],[0,.22]],p(a,1.36,0),steel,14,{crease:.5});k.tube(Array.from({length:30},(_,i)=>{const t=i*.7,q=p(a,1.60,0);return [q[0]+Math.sin(t)*.165,q[1]+i*.006,q[2]+Math.cos(t)*.165];}),.011,brass,4);}
  k.tube([p(-.57,1.22,0),p(-.5,1.30,.16),p(-.42,1.30,.1),p(-.40,1.38,0)],.012,brass,5);k.tube([p(.57,1.22,0),p(.5,1.30,.16),p(.42,1.30,.1),p(.40,1.38,0)],.012,brass,5);
  disc(k,p(.10,1.36,.27),[s,0,c],.075,m('#d9d2c2','paint'),12);k.lathe([[.085,-.02],[.09,.012],[.075,.016]],p(.10,1.36,.262),brass,12,{axis:[s,0,c]});
}
export function bell(k,[x,y,z],yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw),p=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c];
  for(const q of [-1,1]){k.box(.11,2.05,.11,p(q*.38,1.02,0),white,{yaw,bevel:.018});k.box(.07,.07,.62,p(q*.38,.05,0),white,{yaw,bevel:.01});for(const e of [-1,1])k.bar(p(q*.38,.45,0),p(q*.38,.07,e*.27),.026,white,5);}
  k.box(1.02,.10,.14,p(0,2.08,0),white,{yaw,bevel:.02,bottom:true});
  for(const e of [-1,1])k.flat([p(-.64,2.12,e*.30),p(.64,2.12,e*.30),p(.64,2.38,0),p(-.64,2.38,0)],m('#6d3a2c','shingle'),[s*e,1,c*e],[[0,0],[1.28,0],[1.28,.4],[0,.4]]);
  for(const q of [-1,1])k.flat([p(q*.62,2.12,-.28),p(q*.62,2.12,.28),p(q*.62,2.37,0)],white,[q*c,0,-q*s]);
  k.flat([p(-.64,2.115,-.30),p(.64,2.115,-.30),p(.64,2.115,.30),p(-.64,2.115,.30)],white,[0,-1,0]);
  k.lathe([[.235,1.44],[.245,1.46],[.215,1.51],[.17,1.60],[.145,1.74],[.13,1.84],[.075,1.90],[.045,1.92],[.045,2.02]],p(0,0,0),m('#c39548','metal'),18,{crease:.6});
  k.lathe([[.222,1.445],[.15,1.6],[.10,1.8]],p(0,0,0),m('#5b4526','metal'),14);
  k.bar(p(0,1.72,0),p(0,1.44,0),.014,iron,5);k.lathe([[0,1.36],[.035,1.39],[.035,1.42],[0,1.45]],p(0,0,0),iron,8);k.tube([p(0,1.38,0),p(.02,1.2,.02),p(0,1.02,0)],.012,rope,5);k.lathe([[0,.92],[.022,.94],[.014,1.0],[0,1.03]],p(0,0,0),rope,6);
}
export function telescope(k,[x,y,z],yaw){
  const head=[x,y+1.32,z],d=unit([Math.sin(yaw),.13,Math.cos(yaw)]),at=t=>head.map((v,i)=>v+d[i]*t);
  for(let i=0;i<3;i++){const a=yaw+i*2.094+.5,f=[x+Math.sin(a)*.50,y,z+Math.cos(a)*.50];k.tube([f,mix(f,head,.5),[x+Math.sin(a)*.05,y+1.22,z+Math.cos(a)*.05]],t=>.022+.010*Math.sin(t*3.1),oak,6);k.lathe([[0,-.01],[.03,0],[.02,.09]],f,brass,7);
    k.bar(mix(f,head,.42),[x,y+.50,z],.009,brass,4);}
  k.lathe([[.06,1.17],[.085,1.19],[.085,1.24],[.05,1.27],[.05,1.33]],[x,y,z],brass,10);
  const tube=(r,a,b,mat)=>k.lathe([[r*.9,a],[r,a+.008],[r,b-.008],[r*.9,b]],head,mat,14,{axis:d,crease:.4});
  tube(.062,-.18,.42,leather);tube(.071,.40,.58,brass);tube(.067,-.22,-.16,brass);tube(.050,-.46,-.20,brass);tube(.040,-.62,-.44,brass);tube(.047,-.66,-.61,iron);k.lathe([[.06,.575],[0,.56]],head,glass(0),12,{axis:d});void at;
}
/** Fife rail: belaying pins with hanks of line. */
export function pinRail(k,a,b){
  const l=Math.hypot(b[0]-a[0],b[2]-a[2]),yaw=Math.atan2(b[0]-a[0],b[2]-a[2]),n=Math.round(l/.30),mid=mix(a,b,.5),o=[Math.cos(yaw),0,-Math.sin(yaw)];
  k.box(.15,.07,l,[mid[0],mid[1],mid[2]],oak,{yaw,bevel:.018,bottom:true});
  for(let i=0;i<n;i++){const q=mix(a,b,(i+.5)/n);k.lathe([[.010,-.26],[.017,-.22],[.017,.03],[.026,.04],[.022,.08],[.034,.17],[.026,.23],[0,.245]],q,m('#a8743c','wood'),7,{crease:2});
    if(i%3===2)continue;const s=.18+.07*Math.sin(i*2.3);for(let j=0;j<4;j++)k.tube(Array.from({length:9},(_,t)=>{const u=t/8*2*Math.PI;return [q[0]+o[0]*(.035+.018*j)+Math.sin(yaw)*Math.sin(u)*(.055+.008*j),q[1]+.06-s*(1-Math.cos(u))*(.9+.06*j),q[2]+o[2]*(.035+.018*j)+Math.cos(yaw)*Math.sin(u)*(.055+.008*j)];}),.013,rope,4,{closed:true});}
}
/** Envelope folded on a low hand cart. */
export function foldedCloth(k,[x,y,z],yaw){
  const c=Math.cos(yaw),s=Math.sin(yaw),p=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c];
  k.box(1.75,.09,.95,p(0,.36,0),oak,{yaw,bevel:.015,bottom:true});
  for(const a of [-.6,.6])for(const e of [-.5,.5]){k.lathe([[0,-.03],[.045,-.05],[.05,-.03],[.19,-.03],[.205,0],[.19,.03],[.05,.03],[.045,.05],[0,.05]],p(a,.205,e),m('#6b5138','wood'),14,{axis:[s,0,c],crease:.5});}
  for(const e of [-.3,.3])k.tube([p(.85,.36,e),p(1.15,.52,e),p(1.35,.86,e*.9)],.022,oak,5);k.bar(p(1.35,.86,-.3),p(1.35,.86,.3),.024,oak,6);
  const tones=[PIGMENT[3],PIGMENT[0],PIGMENT[3],PIGMENT[1],PIGMENT[0]];
  for(let i=0;i<5;i++){const w=1.52-.06*i,d=.82-.05*i,h=.115,y0=.41+i*.105;
    k.sheet((u,v)=>{const a=u*2*Math.PI,cx=Math.cos(a),sx=Math.sin(a),f=v*Math.PI,r=Math.sin(f)**.35,b=1+.035*Math.sin(a*5+i*2)+.02*Math.sin(a*11+i);return p(Math.sign(cx)*Math.abs(cx)**.35*w/2*r*b,y0+h*.5-h*.62*Math.cos(f)+(v>.6?.018*Math.sin(cx*5+i*3)*Math.sin(sx*3+i):0),Math.sign(sx)*Math.abs(sx)**.35*d/2*r*b);},22,6,cloth(tones[i]),(u,v)=>[u*4.6,v],(u,v)=>{const a=u*2*Math.PI,f=v*Math.PI,q=Math.sin(f);return [q*(Math.cos(a)*c+Math.sin(a)*s),-Math.cos(f),q*(-Math.cos(a)*s+Math.sin(a)*c)];});}
  for(const a of [-.42,.42])k.tube(Array.from({length:7},(_,i)=>{const t=i/6;return p(a,.38+.60*Math.sin(Math.PI*t)**.45,-.49+.98*t);}),.014,rope,4);
}
export function trunk(k,[x,y,z],yaw,tone='#7a5a3c',s=1){
  const mat=m(tone,'wood');k.box(.86*s,.46*s,.54*s,[x,y+.23*s,z],mat,{yaw,bevel:.02});k.box(.90*s,.12*s,.58*s,[x,y+.50*s,z],mat,{yaw,bevel:.04,bottom:true});
  const c=Math.cos(yaw),q=Math.sin(yaw);for(const a of [-.30,.30])k.box(.05,.60*s,.60*s,[x+a*s*c,y+.285*s,z-a*s*q],leather,{yaw,bevel:.012});
  k.box(.10,.12,.04,[x+.30*s*q,y+.42*s,z+.30*s*c],brass,{yaw,bevel:.01,bottom:true});
}

/** Station house: two shingled storeys under a gable, balcony with drying cloth, warm windows and a vane. */
export function house(k,roofKit,FLOOR){
  const X=.4,W=10.8,Z=13.2,D=6.4,H1=3.15,H2=6.1,TOP=10.0,wall=m('#b3a78e','shingle'),roof=m('#6b3a2e','shingle',1),y=FLOOR,x0=X-W/2,x1=X+W/2,green=m('#31594a','paint');
  const face=(a,b,y0,y1,z,out)=>k.sheet((u,v)=>[lerp(a,b,u),y+lerp(y0,y1,v),z],30,10,wall,(u,v)=>[lerp(a,b,u),lerp(y0,y1,v)],out);
  face(x0,x1,0,H1,Z,[0,0,-1]);face(x0,x1,H1,H2,Z,[0,0,-1]);
  k.sheet((u,v)=>{const w=(1-v)*W/2;return [X+(2*u-1)*w,y+lerp(H2,TOP,v),Z];},22,14,wall,(u,v)=>[(2*u-1)*(1-v)*W/2,lerp(H2,TOP,v)],[0,0,-1]);
  for(const [x,s] of [[x0,-1],[x1,1]])k.sheet((u,v)=>[x,y+v*H2,lerp(Z,Z+D,u)],3,4,wall,(u,v)=>[u*D,v*H2],[s,0,0]);
  // Roof with a deep overhang, white bargeboards and brackets.
  const over=.95,slope=(TOP-H2)/(W/2);
  for(const s of [-1,1]){
    const e=X+s*(W/2+.55),ey=y+H2-.55*slope;
    roofKit.sheet((u,v)=>[lerp(e,X,v),lerp(ey,y+TOP,v)+.16,lerp(Z-over,Z+D+.4,u)],3,3,roof,(u,v)=>[u*(D+over+.4),v*7],[s,1,0]);
    roofKit.sheet((u,v)=>[lerp(e,X,v),lerp(ey,y+TOP,v),lerp(Z-over,Z,u)],1,3,m('#a89c86','wood'),(u,v)=>[v*7,u],[-s,-1,0]);
    const L=Math.hypot(e-X,TOP+y-ey);k.box(L+.1,.30,.09,[(e+X)/2,(ey+y+TOP)/2+.05,Z-over],white,{roll:-s*Math.atan2(TOP+y-ey,Math.abs(e-X)),bevel:.02,bottom:true});
    for(const t of [.12,.5])k.tube([[lerp(e,X,t),lerp(ey,y+TOP,t)-.12,Z-over+.1],[lerp(e,X,t),lerp(ey,y+TOP,t)-.55,Z-.45],[lerp(e,X,t),lerp(ey,y+TOP,t)-1.0,Z]],.05,white,5);
    for(const h of [0])k.box(.20,H2,.20,[s<0?x0:x1,y+H2/2+h,Z],white,{bevel:.03});
  }
  k.box(W+.1,.24,.12,[X,y+H1,Z-.03],white,{bevel:.02,bottom:true});k.box(W+.1,.22,.12,[X,y+H2,Z-.03],white,{bevel:.02,bottom:true});k.box(W+.12,.34,.14,[X,y+.17,Z-.03],m('#6f6654','wood'),{bevel:.02});
  k.bar([X,y+TOP-1.3,Z-over],[X,y+TOP+.55,Z-over],.05,white,6);k.lathe([[.05,0],[.09,.06],[.05,.16],[0,.26]],[X,y+TOP+.55,Z-over],brass,8);
  // Door with a fanlight, under a lantern either side.
  k.box(2.02,2.72,.16,[X+.1,y+1.36,Z-.05],white,{bevel:.03});
  for(const s of [-1,1]){k.box(.80,2.08,.07,[X+.1+s*.42,y+1.08,Z-.14],green,{bevel:.02});k.box(.54,.62,.04,[X+.1+s*.42,y+.62,Z-.185],green,{bevel:.03});pane(k,[X+.1+s*.42,y+1.58,Z-.19],[0,0,-1],.25,.38,glass(.9));k.lathe([[.03,0],[.045,.03],[0,.05]],[X+.1+s*.08,y+1.05,Z-.18],brass,8,{axis:[0,0,-1]});}
  pane(k,[X+.1,y+2.40,Z-.14],[0,0,-1],.82,.17,glass(1));
  k.box(2.5,.16,.8,[X+.1,y+.08,Z-.4],oak,{bevel:.03});
  const port=(x,h,r,lit)=>{k.lathe([[r*1.30,0],[r*1.30,.05],[r*1.26,.10],[r*1.02,.10],[r*.97,.03]],[x,y+h,Z],white,24,{axis:[0,0,-1],crease:.5});disc(k,[x,y+h,Z-.055],[0,0,-1],r,m('#27323a','window',lit,{design:1}),20);};
  port(X-3.55,1.75,.62,1);port(X+3.75,1.75,.62,.85);
  for(const [x,lit] of [[X-3.9,.0],[X-2.0,1],[X+2.2,1],[X+4.1,.7]])window2(k,x,y+H1+1.62,Z,.46,.66,lit,green);
  k.box(1.5,2.25,.14,[X+.1,y+H1+1.25,Z-.05],white,{bevel:.03});for(const s of [-1,1]){k.box(.58,1.98,.06,[X+.1+s*.31,y+H1+1.16,Z-.13],green,{bevel:.02});pane(k,[X+.1+s*.31,y+H1+1.35,Z-.165],[0,0,-1],.21,.62,glass(1));}
  port(X,H2+1.55,.78,1);
  // Balcony on brackets, with washing and a length of balloon cloth over the rail.
  const by=y+H1+.14,bz=Z-1.35;
  k.box(W-.6,.12,1.42,[X,by-.06,Z-.70],teak,{bevel:.015,bottom:true});k.box(W-.6,.20,.08,[X,by-.10,bz-.03],white,{bevel:.015,bottom:true});
  for(let i=0;i<6;i++){const x=X-(W-1.2)/2+i*(W-1.2)/5;k.box(.10,.12,1.3,[x,by-.18,Z-.66],white,{bevel:0,bottom:true});k.tube([[x,by-.20,bz+.15],[x,by-.55,Z-.72],[x,by-1.15,Z-.04]],.045,white,5);}
  rail(()=>k,[[X-W/2+.35,by,Z-.1],[X-W/2+.35,by,bz],[X+W/2-.35,by,bz],[X+W/2-.35,by,Z-.1]],{gap:1.45});
  drape(k,[X-3.9,by+1.08,bz],2.3,1.55,[PIGMENT[1],PIGMENT[0],PIGMENT[1],PIGMENT[0],PIGMENT[1]]);
  drape(k,[X+2.2,by+1.08,bz],1.5,1.15,['#dfe0da','#dfe0da']);drape(k,[X+4.0,by+1.08,bz],.95,.95,['#7d9098','#7d9098']);
  // Chimney pipe, signal mast and vane: a wind arrow under a little gilt balloon.
  roofKit.lathe([[.24,0],[.24,1.5],[.34,1.55],[.34,1.68],[.20,1.75],[.36,1.98],[0,2.16]],[X+3.0,y+TOP-1.9,Z+1.6],m('#7b5a45','metal'),10,{crease:.5});
  const v=[X,y+TOP+.1,Z+.4],o=OWNER.vane,gold=m('#c79a4a','metal',0,{owner:o});roofKit.tube([v,[v[0],v[1]+2.6,v[2]]],t=>.07-.03*t,white,7);
  for(const [a,b] of [[1,0],[0,1]])roofKit.bar([v[0]-a*.42,v[1]+1.5,v[2]-b*.42],[v[0]+a*.42,v[1]+1.5,v[2]+b*.42],.018,iron,4);
  const h=v[1]+2.2;roofKit.bar([v[0]-1.0,h,v[2]],[v[0]+1.15,h,v[2]],.028,gold,5);
  for(const s of [1,-1]){roofKit.flat([[v[0]+1.05,h-.20,v[2]+s*.012],[v[0]+1.5,h,v[2]+s*.012],[v[0]+1.05,h+.20,v[2]+s*.012]],gold,[0,0,s]);roofKit.flat([[v[0]-1.35,h-.26,v[2]+s*.012],[v[0]-.75,h-.12,v[2]+s*.012],[v[0]-.75,h+.12,v[2]+s*.012],[v[0]-1.35,h+.26,v[2]+s*.012]],gold,[0,0,s]);}
  roofKit.lathe([[0,.15],[.06,.17],[.06,.27],[.05,.32],[.20,.55],[.30,.78],[.27,.98],[.14,1.11],[0,1.14]],[v[0],h,v[2]],gold,12,{crease:1});
}
function window2(k,x,y,z,hw,hh,lit,shutter){
  k.box(hw*2+.22,hh*2+.22,.12,[x,y,z-.03],white,{bevel:.025,bottom:true});k.box(hw*2+.34,.09,.22,[x,y-hh-.13,z-.08],white,{bevel:.02,bottom:true});
  pane(k,[x,y,z-.10],[0,0,-1],hw,hh,glass(lit));
  for(const s of [-1,1])k.box(.40,hh*2+.10,.06,[x+s*(hw+.34),y,z-.06],shutter,{bevel:.015,bottom:true});
}
function drape(k,[x,y,z],w,drop,tones){
  const n=tones.length;
  for(let i=0;i<n;i++)k.sheet((u,v)=>{const a=x+((i+u)/n-.5)*w,f=.035*Math.sin(((i+u)/n)*w*9)*(.3+v);return v<.12?[a,y+.03,z+.10-.34*(v/.12)]:[a,y+.03-(v-.12)/.88*drop,z-.24-f];},4,5,cloth(tones[i],OWNER.hanging),(u,v)=>[u*w/n,Math.max(0,v-.12)*drop],(u,v)=>v<.12?[0,1,0]:[0,0,-1]);
}
/** Outside stair that leaves the deck and drops towards the clouds. */
export function stair(k,[x,y,z],n,wide){
  for(let i=0;i<n;i++)k.box(.30,.05,wide,[x+.14+i*.27,y-.19*(i+.6),z],teak,{bevel:k.detail===2?.01:0,bottom:true});
  for(const s of [-1,1]){const e=z+s*(wide/2+.04),a=[x,y-.12,e],b=[x+n*.27,y-.12-n*.19,e];k.box(Math.hypot(n*.27,n*.19)+.2,.26,.07,mix(a,b,.5),white,{roll:-Math.atan2(n*.19,n*.27),bevel:.01,bottom:true});
    const r=[a,b].map(q=>[q[0],q[1]+1.1,q[2]]);k.tube(r,.035,white,5);for(let i=0;i<=n;i+=4){const q=mix(a,b,i/n);k.bar(q,[q[0],q[1]+1.1,q[2]],.028,white,4);}k.tube(r.map(q=>[q[0],q[1]-.5,q[2]]),.016,rope,4);}
}
/** Cargo winch with a swinging jib and a loaded net. */
export function winch(k,[x,y,z]){
  k.box(1.5,.14,1.2,[x+.2,y+.07,z],oak,{bevel:.03});
  k.tube([[x,y,z],[x,y+2.4,z],[x,y+4.5,z]],t=>.14-.04*t,white,10);for(const h of [.5,2.3,4.3])k.lathe([[.155,-.05],[.165,0],[.155,.05]],[x,y+h,z],iron,10);
  const tip=[x-3.1,y+5.0,z-1.1];k.tube([[x-.1,y+2.35,z],mix([x-.1,y+2.35,z],tip,.5),tip],t=>.085-.03*t,teak,8);
  for(const s of [-.03,.03])k.bar([x,y+4.42,z+s],[tip[0],tip[1]+.03,tip[2]+s],.014,iron,4);
  for(const s of [-1,1]){k.box(.07,.95,.55,[x+.62+s*.42,y+.55,z],iron,{bevel:.015,taper:.5});}
  k.lathe([[.26,-.36],[.26,-.33],[.13,-.31],[.13,.31],[.26,.33],[.26,.36]],[x+.62,y+.82,z],iron,14,{axis:[1,0,0]});
  k.lathe(Array.from({length:15},(_,i)=>[i%2?.20:.165,-.29+i*.0415]),[x+.62,y+.82,z],rope,10,{axis:[1,0,0],crease:2});
  k.tube(Array.from({length:16},(_,i)=>{const a=i/16*2*Math.PI;return [x+1.18,y+.82+Math.cos(a)*.34,z+Math.sin(a)*.34];}),.022,iron,5,{closed:true});for(let i=0;i<4;i++){const a=i*Math.PI/2+.3;k.bar([x+1.18,y+.82,z],[x+1.18,y+.82+Math.cos(a)*.34,z+Math.sin(a)*.34],.014,iron,4);}k.bar([x+.2,y+.82,z],[x+1.2,y+.82,z],.03,iron,6);
  k.bar([x+.5,y+1.0,z],[x+.02,y+4.4,z],.012,rope,3);
  const hook=[tip[0],y+2.3,tip[2]];k.bar(tip,[hook[0],hook[1]+.2,hook[2]],.014,rope,4);k.lathe([[0,-.12],[.09,-.06],[.09,.08],[0,.16]],[hook[0],hook[1]+.2,hook[2]],iron,8);
  for(let i=0;i<4;i++){const a=i*Math.PI/2+.6;k.bar(hook,[hook[0]+Math.sin(a)*.62,hook[1]-1.0,hook[2]+Math.cos(a)*.62],.012,rope,3);}
  trunk(k,[hook[0]-.1,hook[1]-1.62,hook[2]],.4,'#8a6a46',1.05);k.box(.6,.42,.5,[hook[0]+.1,hook[1]-.82,hook[2]],m('#6f7c80','paint'),{yaw:.9,bevel:.03});
}

/** Mooring mast beside the lane: braced pole out of the clouds, ring platform, lamp arm and streamer. */
export function mooringMast(k,x,z,top,tones,foot){
  const s=Math.sign(x),d=k.detail;
  k.tube([[x,foot,z],[x,-3,z],[x,top,z]],t=>.34-.18*t,teak,d?8:6);
  for(let i=0;i<3;i++){const a=i*2.094+.5*s;k.bar([x+Math.sin(a)*3.4,foot,z+Math.cos(a)*3.4],[x+Math.sin(a)*.2,-1.6,z+Math.cos(a)*.2],.10,grey,d?5:3);for(const h of [-14,-8]){const r=3.4*(h+1.6)/(foot+1.6);k.bar([x,h,z],[x+Math.sin(a)*r,h,z+Math.cos(a)*r],.05,grey,3);}}
  k.lathe([[.30,-1.7],[.34,-1.6],[.34,-1.35],[.26,-1.25]],[x,0,z],iron,d?10:6);
  k.lathe([[.2,-.62],[.95,-.10],[1.0,-.04],[1.0,.06],[.2,.06]],[x,0,z],white,d?14:8,{crease:.4});
  for(let i=0;i<6;i++){const a=i*Math.PI/3;k.bar([x+Math.sin(a)*.93,.05,z+Math.cos(a)*.93],[x+Math.sin(a)*.93,.90,z+Math.cos(a)*.93],.028,white,3);}
  for(const h of [.5,.92])k.tube(Array.from({length:12},(_,i)=>{const a=i*Math.PI/6;return [x+Math.sin(a)*.93,h,z+Math.cos(a)*.93];}),h>.6?.04:.018,h>.6?white:rope,d?4:3,{closed:true});
  k.lathe([[.22,0],[.26,.1],[.12,.28],[0,.36]],[x,top,z],brass,d?8:5);
  streamer(k,[x+.1,top-.45,z],3.1,.95,tones);
  k.bar([x,1.9,z],[x-s*.72,2.15,z],.03,iron,4);lantern(k,[x-s*.72,1.78,z],1.7);
}

/** Second tower of the station: braced timber shaft, two galleries, shingled cabins, lantern room and mooring arm. */
export function tower(k,{x,z},arm,foot=-34){
  const leg=(q,h)=>{const r=lerp(6.2,3.4,(h-foot)/(8-foot));return [x+q[0]*r,h,z+q[1]*r];},C=[[-1,-1],[1,-1],[1,1],[-1,1]],beam=grey,bays=[foot,-24,-16,-9,-3.2,1.2],wall=m('#a89b83','shingle'),roof=m('#74402f','shingle',1);
  for(const c of C)k.bar(leg(c,foot),leg(c,8),.30,beam,6);
  for(let i=0;i+1<bays.length;i++)for(let j=0;j<4;j++){const a=C[j],b=C[(j+1)%4];k.bar(leg(a,bays[i]),leg(b,bays[i+1]),.13,beam,4);k.bar(leg(b,bays[i]),leg(a,bays[i+1]),.13,beam,4);k.bar(leg(a,bays[i+1]),leg(b,bays[i+1]),.20,beam,4);}
  const deck=(h,r)=>{k.box(2*r,.45,2*r,[x,h-.22,z],white,{bevel:.05,bottom:true});for(let j=0;j<4;j++){const a=C[j],b=C[(j+1)%4];for(const t of [.12,.5,.88]){const e=[0,1].map(q=>lerp(a[q],b[q],t));k.bar([x+e[0]*r*.97,h-.45,z+e[1]*r*.97],[x+e[0]*3.7,h-2.6,z+e[1]*3.7],.12,white,4);}
    const n=7;for(let i=0;i<n;i++){const e=[0,1].map(q=>lerp(a[q],b[q],i/n)*(r-.15));k.bar([x+e[0],h,z+e[1]],[x+e[0],h+1.15,z+e[1]],.055,white,4);}
    for(const [g,q,mat] of [[1.15,.075,white],[.62,.035,rope]])k.bar([x+a[0]*(r-.15),h+g,z+a[1]*(r-.15)],[x+b[0]*(r-.15),h+g,z+b[1]*(r-.15)],q,mat,4);}};
  const cabin=(h,r,high,lights)=>{for(const [i,o] of [[0,0,1],[1,0,0],[-1,0,0]].entries()){
      k.sheet((u,v)=>{const s=(2*u-1)*r;return o[2]?[x+s,h+v*high,z+r]:[x+o[0]*r,h+v*high,z+s];},2,2,wall,(u,v)=>[(2*u-1)*r,v*high],o);
      for(let j=0;j<lights;j++){const s=(j-(lights-1)/2)*r*1.8/lights,at=o[2]?[x+s,h+high*.55,z+r+.10]:[x+o[0]*(r+.10),h+high*.55,z+s];
        k.box(1.5,2.0,.16,o[2]?[at[0],at[1],z+r+.02]:[x+o[0]*(r+.02),at[1],at[2]],white,{yaw:o[2]?0:Math.PI/2,bevel:0,bottom:true});pane(k,at,o,.55,.8,glass(i===2?.4:1));}}
    for(const c of C)k.box(.35,high,.35,[x+c[0]*r,h+high/2,z+c[1]*r],white,{bevel:0});};
  const hip=(h,r,rise,cut=0)=>{for(let j=0;j<4;j++){const a=C[j],b=C[(j+1)%4],p=(c,q,e)=>[x+c[0]*q,e,z+c[1]*q],L=Math.hypot(r,rise);
    k.flat(cut?[p(a,r,h),p(b,r,h),p(b,cut,h+rise),p(a,cut,h+rise)]:[p(a,r,h),p(b,r,h),[x,h+rise,z]],roof,[a[0]+b[0],1.2,a[1]+b[1]],cut?[[-r,0],[r,0],[cut,L],[-cut,L]]:[[-r,0],[r,0],[0,L]]);
    k.box(j%2?.12:2*r,.28,j%2?2*r:.12,[x+(a[0]+b[0])/2*r,h-.02,z+(a[1]+b[1])/2*r],white,{bevel:0,bottom:true});}};
  deck(1.4,6.9);cabin(1.4,4.5,3.9,3);hip(5.3,5.4,1.9,3.6);
  deck(8.6,4.9);cabin(8.6,3.1,3.3,2);hip(11.9,3.9,1.3,2.1);
  k.lathe([[2.2,13.1],[2.2,13.9],[2.45,14.0],[2.45,14.2]],[x,0,z],white,12,{crease:.4});
  k.lathe([[1.9,14.2],[1.9,16.4]],[x,0,z],m('#ffdc9e','lamp',.85),12);
  for(let i=0;i<12;i++){const a=i*Math.PI/6;k.bar([x+Math.sin(a)*1.95,14.2,z+Math.cos(a)*1.95],[x+Math.sin(a)*1.95,16.5,z+Math.cos(a)*1.95],.07,white,4);}
  k.lathe([[2.5,16.4],[2.55,16.6],[1.7,17.4],[.9,18.3],[.35,18.8],[.35,19.1],[.5,19.4],[0,19.9]],[x,0,z],m('#8a5a3c','metal'),14,{crease:.6});
  k.bar([x,19.6,z],[x,23.6,z],.08,white,5);streamer(k,[x+.1,23.0,z],5.2,1.7,[PIGMENT[3],PIGMENT[0]]);
  // Zigzag stair on the near face.
  for(let i=0;i<3;i++){const y0=1.2-6*i,s=i%2?-1:1,Zs=z+4.6+i*.55,a=[x-s*2.7,y0,Zs],b=[x+s*2.7,y0-5.6,Zs];k.box(Math.hypot(5.4,5.6),.32,1.0,mix(a,b,.5),grey,{roll:-s*Math.atan2(5.6,5.4),bevel:0,bottom:true});k.bar([a[0],a[1]+1.0,Zs+.5],[b[0],b[1]+1.0,Zs+.5],.05,white,4);k.box(1.6,.16,1.8,[b[0]+s*.5,b[1]-.1,Zs+.1],white,{bevel:0,bottom:true});}
  // Trussed arm that holds the flagship.
  const y0=9.9,x0=x+4.4,n=9;for(let i=0;i<n;i++){const a=lerp(x0,arm[0],i/n),b=lerp(x0,arm[0],(i+1)/n),t=1-i/n*.75,u=1-(i+1)/n*.75;for(const s of [-1,1]){k.bar([a,y0,z+s*.7*t],[b,y0,z+s*.7*u],.09,white,4);k.bar(i%2?[a,y0,z+s*.7*t]:[a,y0+1.7*t,z],i%2?[b,y0+1.7*u,z]:[b,y0,z+s*.7*u],.06,white,3);}k.bar([a,y0+1.7*t,z],[b,y0+1.7*u,z],.09,white,4);}
  k.bar([x+2.2,16.4,z],[arm[0]-1.5,y0+.7,z],.045,iron,3);k.lathe([[.5,-.4],[.7,0],[.5,.5],[0,.8]],[arm[0]+.2,y0+.1,z],brass,8);
  for(const [a,b,c] of [[2.6,-.6,1.8],[2.0,-1.0,-1.2],[4.6,-1.6,2.2]])k.tube([[arm[0]+.2,y0,z],[arm[0]+a*.5,y0+b*.8,z+c*.5],[arm[0]+a,y0+b,z+c]],.035,rope,3);
}
