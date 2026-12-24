// Envelopes, baskets, burners and the flagship of the balloon station.
import {cross,lerp,m,mix,OWNER,step,unit} from './kit.mjs';

export const PIGMENT=['#eadcbc','#c98f2e','#7c4432','#25406f','#2f5a49','#8fa3ad'];
export const GORES=16,PEAR=5;
export const pack=(b,c)=>b+6*c;
const brass=m('#a9834a','metal'),steel=m('#4a4f52','metal'),dark=m('#2c2e30','metal'),leather=m('#5a3b28','canvas'),rope=m('#b59b6e','rope');
const wicker=m('#a87b46','wicker');

// Local units: the radius is 1, the mouth lies at -1.302 and the crown at 1.068.
const PROFILE=[[.207,-1.302],[.225,-1.185],[.285,-1.08],[.43,-.899],[.608,-.714],[.77,-.511],[.888,-.318],[.973,-.102],[1,.1],[.984,.31],[.928,.509],[.831,.692],[.705,.832],[.54,.94],[.36,1.012],[.19,1.053],[0,1.068]];
const run=[0];for(let i=1;i<PROFILE.length;i++)run.push(run[i-1]+Math.hypot(PROFILE[i][0]-PROFILE[i-1][0],PROFILE[i][1]-PROFILE[i-1][1]));
const LENGTH=run.at(-1);
/** Radius and height at a share of the way from the mouth to the crown. */
export function section(v,pear=false){
  const s=Math.min(1,Math.max(0,v))*LENGTH;let i=0;while(i<run.length-2&&run[i+1]<s)i++;
  const t=(s-run[i])/(run[i+1]-run[i]),at=j=>PROFILE[Math.max(0,Math.min(PROFILE.length-1,j))],[a,b,c,d]=[at(i-1),at(i),at(i+1),at(i+2)];
  const q=[0,1].map(k=>.5*(2*b[k]+(c[k]-a[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*t*t+(3*b[k]-a[k]-3*c[k]+d[k])*t*t*t));
  if(pear){const w=step(-1.3,.5,q[1]);q[0]*=lerp(.72,.98,w);q[1]=q[1]<0?q[1]*1.18:q[1]*1.06;}
  return [Math.max(0,q[0]),q[1]];
}
/** Lobed envelope. Chart: gore number, then the share of the way up. */
export function envelope(k,{x=0,y=0,z=0,R,mat,seg=4,rows=18,pear=false,yaw=0,lobe=.03}){
  const fn=(u,v)=>{
    const [r,h]=section(v,pear),a=yaw+u*2*Math.PI,g=Math.abs(Math.sin(Math.PI*u*GORES)),b=1+lobe*(g**.75-.62)*Math.sin(Math.PI*Math.min(1,v*1.04))**.5;
    return [x+Math.sin(a)*r*b*R,y+h*R,z+Math.cos(a)*r*b*R];
  };
  k.sheet(fn,GORES*seg,rows,mat,(u,v)=>[u*GORES,v],(u,v)=>{const a=yaw+u*2*Math.PI;return [Math.sin(a),v>.62?1.2*(v-.4):v<.5?-.6:0,Math.cos(a)];});
  // The far wall of the throat, seen from below through the mouth.
  k.sheet((u,v)=>fn(u,v*.22).map((c,i)=>i===1?c:c-(i?Math.cos(yaw+u*2*Math.PI):Math.sin(yaw+u*2*Math.PI))*.012*R),Math.max(8,GORES*seg/4),2,mat,(u,v)=>[u*GORES,v*.22],u=>{const a=yaw+u*2*Math.PI;return [-Math.sin(a),.6,-Math.cos(a)];});
}
const ringOf=(x,y,z,r,n,phase=0)=>Array.from({length:n},(_,i)=>{const a=phase+2*Math.PI*i/n;return [x+Math.sin(a)*r,y,z+Math.cos(a)*r];});

/** Rounded wicker basket with a leather rim, sandbags, burner and flame. y is the ground. */
export function basket(k,{x=0,y=0,z=0,yaw=0,w=1.5,d=1.15,h=1.08,mouth,mouthR=1,owner=0,bags=6,flame=1,frame=2.05}){
  const M=(hex,kind,light)=>m(hex,kind,light,{owner}),W={...wicker,owner},L={...leather,owner},S={...steel,owner},B={...brass,owner},K={...rope,owner};
  const c=Math.cos(yaw),s=Math.sin(yaw),p=(a,b,e)=>[x+a*c+e*s,y+b,z-a*s+e*c];
  const loop=(u,grow=1)=>{const a=u*2*Math.PI,q=.42,cx=Math.cos(a),sx=Math.sin(a);return [Math.sign(cx)*Math.abs(cx)**q*w/2*grow,Math.sign(sx)*Math.abs(sx)**q*d/2*grow];};
  const n=k.detail===2?24:12,per=2*(w+d)*.93;
  k.sheet((u,v)=>{const [a,e]=loop(u,.93+.07*v);return p(a,.05+v*h,e);},n,k.detail===2?3:1,W,(u,v)=>[u*per,v*h],(u)=>{const [a,e]=loop(u);return [a*c+e*s,0,-a*s+e*c];},k.detail===2);
  k.tube(Array.from({length:n},(_,i)=>{const [a,e]=loop(i/n);return p(a,.06+h,e);}),.048,L,k.detail===2?7:4,{closed:true});
  if(k.detail===2){k.tube(Array.from({length:n},(_,i)=>{const [a,e]=loop(i/n,.945);return p(a,.10,e);}),.035,L,5,{closed:true});
    k.box(w*.92,.05,d*.92,p(0,.09,0),M('#6d5236','wood'),{yaw,bevel:0});
    for(const e of [-.3,.3])k.box(w*.9,.07,.07,p(0,.02,e*d),M('#6d5236','wood'),{yaw,bevel:.01});}
  const corner=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,e])=>[a*w*.36,e*d*.36]);
  for(const [a,e] of corner)k.bar(p(a*1.12,h-.05,e*1.12),p(a,frame,e),.026,L,k.detail===2?6:3);
  for(let i=0;i<4;i++){const [a,e]=corner[i],[f,g]=corner[(i+1)%4];k.bar(p(a,frame,e),p(f,frame,g),.022,S,k.detail===2?6:3);}
  k.bar(p(-w*.36,frame,0),p(w*.36,frame,0),.022,S,k.detail===2?6:3);
  // Twin burner with its preheating coil.
  for(const q of k.detail===2?[-.19,.19]:[0]){
    const [bx,by,bz]=p(q,frame-.06,0);
    k.lathe([[.05,-.16],[.075,-.14],[.075,0],[.135,.05],[.135,.24],[.125,.24]],[bx,by,bz],S,k.detail===2?12:6,{crease:.5});
    if(k.detail===2)k.tube(Array.from({length:26},(_,i)=>{const a=i*.75;return [bx+Math.sin(a)*.150,by+.06+i*.0065,bz+Math.cos(a)*.150];}),.011,{...brass,owner},4);
    if(flame)k.lathe([[.085,0],[.12,.24],[.075,.62],[0,1.05]],[bx,by+.22,bz],m('#ffbf5a','flame',flame,{owner}),k.detail===2?9:5,{crease:3});
  }
  if(mouth!==undefined)for(let i=0;i<GORES;i+=k.detail===2?1:2){
    const a=2*Math.PI*i/GORES,to=[x+Math.sin(a)*mouthR,mouth,z+Math.cos(a)*mouthR];
    let best=corner[0],far=1e9;for(const o of corner){const g=p(o[0],0,o[1]),l=Math.hypot(g[0]-to[0],g[2]-to[2]);if(l<far){far=l;best=o;}}
    k.bar(p(best[0],frame,best[1]),to,k.detail===2?.011:.02,K,3);
  }
  for(let i=0;i<bags;i++){
    const u=(i+.5)/bags,[a,e]=loop(u,1.10),q=p(a,h-.42,e);
    k.lathe([[0,-.21],[.085,-.19],[.105,-.06],[.09,.08],[.035,.15],[.05,.19],[0,.21]],q,M(['#b8905c','#a17c4c','#c6a574'][i%3],'canvas'),k.detail===2?8:5,{crease:2});
    k.bar([q[0],q[1]+.17,q[2]],p(a*.93,h+.06,e*.93),.010,K,3);
  }
}

/** Free balloon used far and wide by the instanced fleet. The radius is one, the burner hangs at the mouth. */
export function free(k,rows,seg){
  const cloth=m('#ffffff','balloon',1);envelope(k,{R:1,mat:cloth,seg,rows,lobe:.035});
  const small=k.detail>0,S=.17;
  k.tube(ringOf(0,-1.302,0,.207,small?12:6),.012,brass,3,{closed:true});
  // Everything below the mouth in the units of the envelope.
  k.sheet((u,v)=>{const a=u*2*Math.PI,q=.55,cx=Math.cos(a),sx=Math.sin(a);return [Math.sign(cx)*Math.abs(cx)**q*S*(.86+.14*v),-2.02+.235*v,Math.sign(sx)*Math.abs(sx)**q*S*.8*(.86+.14*v)];},small?12:6,1,wicker,(u,v)=>[u*4.6,v*1.1],u=>[Math.cos(u*2*Math.PI),0,Math.sin(u*2*Math.PI)]);
  if(small)k.tube(Array.from({length:10},(_,i)=>{const a=2*Math.PI*i/10,q=.55,cx=Math.cos(a),sx=Math.sin(a);return [Math.sign(cx)*Math.abs(cx)**q*S,-1.785,Math.sign(sx)*Math.abs(sx)**q*S*.8];}),.012,leather,3,{closed:true});
  k.box(S*1.6,.02,S*1.25,[0,-1.99,0],m('#6d5236','wood'),{bevel:0,bottom:true});
  for(let i=0;i<(small?8:4);i++){const a=(i+.5)*2*Math.PI/(small?8:4);k.bar([Math.sin(a)*.15,-1.80,Math.cos(a)*.13],[Math.sin(a)*.205,-1.302,Math.cos(a)*.205],small?.0055:.009,rope,3);}
  k.lathe([[.03,-1.62],[.045,-1.56]],[0,0,0],steel,5);
  k.lathe([[.030,-1.56],[.042,-1.50],[.024,-1.38],[0,-1.27]],[0,0,0],m('#ffbf5a','flame',1),small?7:4,{crease:3});
}

/** The great balloon of the landing: cloth, crown lines, guys and a basket on the boards. */
export function moored(k,{x,y,z,radius:R},ground){
  const owner=OWNER.moored,mouth=y-1.302*R,mr=.207*R;
  envelope(k,{x,y,z,R,seg:5,rows:26,yaw:.12,mat:m(PIGMENT[1],'balloon',1,{owner,design:3,pack:pack(0,4)})});
  k.tube(ringOf(x,mouth,z,mr,20),.05,{...brass,owner},6,{closed:true});
  // Scoop of fireproof cloth on the windward side of the mouth.
  k.sheet((u,v)=>{const a=-2.3+u*2.4;return [x+Math.sin(a)*mr*(1+.10*v),mouth-v*.95*Math.sin(Math.PI*u)**.6,z+Math.cos(a)*mr*(1+.10*v)];},12,3,m('#6b2f25','canvas',0,{owner}),(u,v)=>[u*3,v],u=>{const a=-2.3+u*2.4;return [Math.sin(a),0,Math.cos(a)];},true);
  basket(k,{x,y:ground,z,yaw:.5,w:1.95,d:1.45,h:1.14,frame:2.15,mouth,mouthR:mr,bags:9,flame:1});
  // Guys run from the load tapes to ring bolts, tight as strings.
  for(let i=0;i<8;i++){
    const a=.12+2*Math.PI*(i*2)/GORES,[r,h]=section(.34),from=[x+Math.sin(a)*r*R,y+h*R,z+Math.cos(a)*r*R],to=[x+Math.sin(a)*6.3,ground+.07,z+Math.cos(a)*6.3];
    if(to[2]<-15.1)to[2]=-15.1;if(to[0]>-9.1)to[0]=-9.1;if(to[0]<-22.6)to[0]=-22.6;
    k.tube([from,mix(from,to,.5),to],.021,{...rope,owner},4);
    k.tube(ringOf(to[0],to[1]+.02,to[2],.10,8),.017,dark,4,{closed:true});
  }
}

/** A second balloon on its side, half full. The mouth faces the fan; the far end still lies in folds. */
export function lying(k,{x,z0,length:L},ground){
  const owner=OWNER.lying,fold=(s,a)=>Math.sin(a*7+s*9)*.5+Math.sin(a*13-s*17)*.3+Math.sin(a*4+s*23)*.4;
  const fn=(u,v)=>{
    const a=u*2*Math.PI-Math.PI/2,fill=1-.62*step(.45,1,v),r=(.95+2.05*Math.sin(Math.PI*Math.min(1,.10+v*.90))**.8)*(v>.94?Math.sqrt(Math.max(0,1-((v-.94)/.06)**2))*.9+.1:1);
    const wrinkle=(.012+.085*step(.35,.95,v))*r,limp=1+.16*step(.5,1,v),up=.5+.5*Math.sin(a);
    const w=r*limp*Math.cos(a)*(1+.10*(1-up)),h=2*r*fill*up**(.82+.25*v);
    const n=wrinkle*fold(v,a);
    return [x+w+n*Math.cos(a)+.35*Math.sin(v*4),ground+.03+Math.max(0,h+n*(.3+up)),z0+v*L+.25*Math.sin(u*12.566)*step(.8,1,v)];
  };
  k.sheet(fn,56,30,m(PIGMENT[3],'balloon',.55,{owner,design:0,pack:pack(0,1)}),(u,v)=>[u*GORES,v*.92],(u,v)=>{const a=u*2*Math.PI-Math.PI/2;return [Math.cos(a),Math.sin(a)+.1,v<.5?-.25:.4];});
  k.tube(Array.from({length:22},(_,i)=>fn(i/22,0)),.045,{...brass,owner},5,{closed:true});
  // Basket on its side, lines to the mouth, and the inflation fan.
  const at=[x+.1,ground+.72,z0-3.5],turn=(a,b,e)=>[at[0]+a,at[1]+e,at[2]+b];
  k.sheet((u,v)=>{const a=u*2*Math.PI,q=.42,cx=Math.cos(a),sx=Math.sin(a),g=.93+.07*v;return turn(Math.sign(cx)*Math.abs(cx)**q*.75*g,v*1.1-.2,Math.sign(sx)*Math.abs(sx)**q*.6*g);},22,2,wicker,(u,v)=>[u*4.9,v*1.1],u=>[Math.cos(u*2*Math.PI),0,Math.sin(u*2*Math.PI)],true);
  k.tube(Array.from({length:22},(_,i)=>{const a=i/22*2*Math.PI,q=.42,cx=Math.cos(a),sx=Math.sin(a);return turn(Math.sign(cx)*Math.abs(cx)**q*.75,.92,Math.sign(sx)*Math.abs(sx)**q*.6);}),.045,leather,6,{closed:true});
  k.flat([[-.7,-.2,-.55],[.7,-.2,-.55],[.7,-.2,.55],[-.7,-.2,.55]].map(q=>turn(...q)),wicker,[0,0,-1]);
  for(const [a,e] of [[-.5,-.4],[.5,-.4],[.5,.4],[-.5,.4]])k.bar(turn(a,.9,e),turn(a*.8,1.75,e*.8),.026,leather,5);
  for(const s of [-1,1]){k.bar(turn(-.42,1.75,s*.33),turn(.42,1.75,s*.33),.022,steel,5);k.bar(turn(s*.42,1.75,-.33),turn(s*.42,1.75,.33),.022,steel,5);k.lathe([[.05,-.2],[.13,0],[.13,.2]],turn(s*.19,1.8,0),steel,9,{axis:[0,0,1]});}
  for(let i=0;i<12;i++){const u=(i+.5)/12;k.bar(turn(Math.cos(u*6.283)*.42,1.75,Math.sin(u*6.283)*.33),fn((u+.25)%1,0),.010,rope,3);}
  const f=[x+2.3,ground+.74,z0-1.9];
  k.lathe([[.60,-.18],[.64,-.16],[.64,.16],[.60,.18]],f,m('#8f3a2a','paint'),20,{axis:[-.45,.08,1]});
  k.lathe([[.60,.18],[.60,-.18]],f,dark,20,{axis:[-.45,.08,1]});
  for(let i=0;i<6;i++){const a=i*Math.PI/3,d=unit([-.45,.08,1]),e=unit(cross([0,1,0],d)),g=cross(d,e),o=(r,t,l)=>[0,1,2].map(q=>f[q]+(e[q]*Math.cos(a+t)+g[q]*Math.sin(a+t))*r+d[q]*l);k.flat([o(.08,-.3,-.03),o(.56,-.12,-.05),o(.56,.22,.05),o(.08,.3,.03)],steel,d.map(v=>-v));}
  k.lathe([[0,-.10],[.11,-.08],[.11,.08],[0,.10]],f,dark,8,{axis:[-.45,.08,1]});
  for(const s of [-1,1])k.bar([f[0]+s*.5,ground,f[2]+.3*s],[f[0]+s*.32,f[1]-.45,f[2]+.15*s],.03,steel,5);
}

/** Boat-shaped gondola under a striped envelope of thirty metres. */
export function flagship(k,{x,z,y,radius:R,gondola}){
  const owner=OWNER.flagship,mouth=y-1.302*R,mr=.207*R,o=(hex,kind,light,more={})=>m(hex,kind,light,{owner,...more});
  envelope(k,{x,y,z,R,seg:4,rows:24,yaw:.2,mat:o(PIGMENT[0],'balloon',1,{design:7,pack:pack(1,3)})});
  k.tube(ringOf(x,mouth,z,mr,20),.13,o('#a9834a','metal'),5,{closed:true});
  const yaw=.42,c=Math.cos(yaw),s=Math.sin(yaw),L=15.5,at=(a,b,e)=>[x+a*c+e*s,gondola+b,z-a*s+e*c],wood=o('#7d4e2c','wood'),trim=o('#d9cda9','paint'),gilt=o('#b98d45','metal');
  const half=t=>1.95*Math.max(0,1-Math.abs(2*t-1)**2.6)**.62+.05,sheer=t=>1.05*(2*t-1)**2+.35*Math.max(0,t-.8)*5,keel=t=>-1.75*Math.max(0,1-Math.abs(2*t-1)**3)**.5;
  for(const q of [-1,1]){
    k.sheet((u,v)=>{const w=half(u),a=v*Math.PI/2;return at((u-.5)*L,lerp(keel(u),sheer(u),1-Math.cos(a)**1.15),q*w*Math.sin(a)**.8);},18,6,wood,(u,v)=>[v*3.2,u*L],(u,v)=>[s*q,-.4*(1-v),c*q]);
    for(const [h,mat,r] of [[0,trim,.10],[-.34,gilt,.05]])k.tube(Array.from({length:17},(_,i)=>{const u=i/16;return at((u-.5)*L,sheer(u)+h,q*(half(u)+.03)*(h?.985:1));}),r,mat,4);
    // Rail with stanchions, five round ports, an outrigged propeller.
    k.tube(Array.from({length:15},(_,i)=>{const u=.04+.92*i/14;return at((u-.5)*L,sheer(u)+.95,q*half(u));}),.05,trim,4);
    for(let i=0;i<15;i++){const u=.04+.92*i/14;k.bar(at((u-.5)*L,sheer(u),q*half(u)),at((u-.5)*L,sheer(u)+.95,q*half(u)),.032,trim,3);}
    for(let i=0;i<5;i++){const u=.27+i*.115,w=half(u)*.93;k.lathe([[.33,-.03],[.31,.02],[.23,.05],[0,.05]],at((u-.5)*L,-.62,q*w),gilt,10,{axis:[s*q,-.15,c*q]});disc(k,at((u-.5)*L,-.62,q*(w+.07)),[s*q,-.15,c*q],.22,o('#27323a','window',.9));}
    const hub=at(-2.6,-.2,q*3.4);k.bar(at(-2.6,-.1,q*1.9),hub,.09,wood,5);k.bar(at(-1.6,.5,q*1.9),hub,.05,gilt,4);
    for(let i=0;i<3;i++){const a=i*2.094+.4,y1=Math.cos(a)*1.05,w=Math.sin(a)*1.05;k.flat([[-.02,.12*Math.sin(a),-.12*Math.cos(a)],[.03,y1+.16*Math.sin(a),w-.16*Math.cos(a)],[-.03,y1-.16*Math.sin(a),w+.16*Math.cos(a)],[.02,-.12*Math.sin(a),.12*Math.cos(a)]].map(([f,g,h])=>[hub[0]-f*c+h*s,hub[1]+g,hub[2]+f*s+h*c]),gilt,[c,0,-s]);}
  }
  k.sheet((u,v)=>at((u-.5)*L,sheer(u)-.12,(2*v-1)*half(u)),14,1,o('#9a7a52','wood'),(u,v)=>[v*4,u*L],[0,1,0]);
  // Cabin, coach roof, wheelhouse lantern, figurehead scroll and rudder.
  k.box(5.6,2.0,2.3,at(.3,1.05,0),o('#d9cda9','paint'),{yaw,bevel:.05});k.box(6.3,.20,2.9,at(.3,2.12,0),o('#25406f','paint'),{yaw,bevel:.06,bottom:true});
  for(const q of [-1,1])for(let i=0;i<4;i++)pane(k,at(-1.7+i*1.32,1.25,q*1.17),[s*q,0,c*q],.36,.42,o('#27323a','window',1));
  k.lathe([[.45,0],[.45,.8],[.62,.86],[.2,1.35],[0,1.6]],at(-1.2,2.2,0),gilt,8,{crease:.4});
  k.sheet((u,v)=>at(-L/2-1.9*u,lerp(-1.3,2.1-.7*u,v),0),2,3,wood,(u,v)=>[v*3,u*2],[s,0,c],true);
  k.tube(Array.from({length:12},(_,i)=>{const a=i*.5,r=.75-.055*i;return at(L/2+.35+r*Math.sin(a)*.8,1.5+r*Math.cos(a)*.7,0);}),.11,gilt,5);
  for(let i=0;i<GORES;i++){const a=.2+2*Math.PI*i/GORES,to=[x+Math.sin(a)*mr,mouth,z+Math.cos(a)*mr],f=(to[0]-x)*c-(to[2]-z)*s,e=(to[0]-x)*s+(to[2]-z)*c,t=Math.min(.93,Math.max(.07,.5+f/mr*.43));
    k.bar(at((t-.5)*L,sheer(t)+.9,Math.sign(e||1)*half(t)),to,.035,o('#b59b6e','rope'),3);}
  k.lathe([[.3,0],[.42,.5],[.4,.9]],at(.3,3.1,0),o('#4a4f52','metal'),8);k.lathe([[.34,0],[.46,.7],[.26,2.0],[0,3.3]],at(.3,4.0,0),o('#ffbf5a','flame',1),8,{crease:3});
  for(const [a,b] of [[L/2-.5,2.0],[-L/2+.6,2.1]]){k.box(.34,.44,.34,at(a,b,0),o('#ffcf8c','lamp',1),{yaw,bevel:.03,bottom:true});k.lathe([[.30,0],[.05,.25]],at(a,b+.22,0),gilt,6);}
}
export function disc(k,at,axis,r,mat,n=10){
  const d=unit(axis),a=unit(cross([0,1,0],d)),b=cross(d,a),ring=Array.from({length:n},(_,i)=>{const t=2*Math.PI*i/n;return [Math.cos(t),Math.sin(t)];});
  k.flat(ring.map(([u,v])=>[0,1,2].map(q=>at[q]+(a[q]*u+b[q]*v)*r)),mat,d,ring);
}
export function pane(k,at,axis,hw,hh,mat){
  const d=unit(axis),a=unit(cross([0,1,0],d)),b=cross(d,a),ring=[[-1,-1],[1,-1],[1,1],[-1,1]];
  k.flat(ring.map(([u,v])=>[0,1,2].map(q=>at[q]+a[q]*u*hw+b[q]*v*hh)),mat,d,ring);
}
/** Small tethered balloon above a mooring mast. */
export function marker(k,{x,y,z,top,a,b,c,design}){
  const owner=OWNER.marker,R=1.25;
  envelope(k,{x,y,z,R,seg:2,rows:12,yaw:x,mat:m(PIGMENT[a],'balloon',.6,{owner,design,pack:pack(b,c)}),lobe:.04});
  k.tube(ringOf(x,y-1.302*R,z,.207*R,8),.03,{...brass,owner},3,{closed:true});
  for(let i=0;i<4;i++){const t=i*Math.PI/2+.4;k.bar([x+Math.sin(t)*.25,y-1.302*R,z+Math.cos(t)*.25],[x,y-1.302*R-.8,z],.014,{...rope,owner},3);}
  k.lathe([[0,-.12],[.13,0],[0,.12]],[x,y-1.302*R-.85,z],{...brass,owner},6);
  k.bar([x,y-1.302*R-.9,z],[x,top,z],.018,{...rope,owner},3);
}
