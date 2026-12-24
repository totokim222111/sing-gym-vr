// 호수 가운데 섬의 산장과 종탑: the place the pier leads to. Water level is y=0, +Z faces the pier.
// Run from the repo root: node art/env/lake/island.mjs
import * as T from 'three';
import {KIND,paint,writeLibrary} from '../palace/masonry.mjs';

Object.assign(KIND,{foliage:9,rock:10,window:11,shingle:12});
const TAU=Math.PI*2,lerp=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const unit=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l);};
const dice=seed=>()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};
const stone=paint('#a59d90'),pale=paint('#c3baa8'),lime=paint('#efe6d2','plaster'),oak=paint('#7a5a40','timber'),dark=paint('#4b382b','timber'),white=paint('#e9dfca','timber');
const board=paint('#8c6547','timber'),shutter=paint('#4b6358','timber'),roof=paint('#74584a','shingle'),slate=paint('#5b6470','shingle'),iron=paint('#3c4347','metal'),brass=paint('#c79f54','metal');
const night=[.95,.35,.8,.55,1,.7,.25,.9];let lit=0;
const glass=(light=night[lit++%night.length])=>paint('#38505f','window',light);

// ---- The rock --------------------------------------------------------------------------
const X=20,Z=13.5,G=2.6;
const shore=a=>1+.09*Math.sin(3*a+.7)+.06*Math.sin(5*a+2.1)+.03*Math.sin(11*a);
function ground(x,z){
  const a=Math.atan2(x/X,z/Z),t=Math.hypot(x/X,z/Z)/shore(a);
  let y=G+.35*Math.sin(x*.43+1)*Math.sin(z*.6)-1.15*ss(.50,.80,t)-2.1*ss(.78,1,t)-1.4*ss(1,1.12,t);
  if(Math.abs(x)<3.1&&z>3.6)y=Math.min(y,lerp(2.3,-.3,ss(3.6,9,z)));
  return y;
}
function terrain(k){
  const rings=k.far?[0,.34,.60,.80,.93,1.05]:[0,.20,.40,.55,.68,.79,.87,.94,1.0,1.08],n=k.far?26:52;
  const rnd=dice(9),at=rings.map((t,j)=>Array.from({length:n},(_,i)=>{
    const a=TAU*(i+.35*(j%2)+(j?(rnd()-.5)*.42:0))/n,r=t*shore(a)*(1+(j>5?(rnd()-.5)*.05:0)),x=X*r*Math.sin(a),z=Z*r*Math.cos(a);
    return [x,ground(x,z)+(j>4?(rnd()-.5)*.34:0),z];}));
  const tri=(a,b,c)=>{
    const u=[0,1,2].map(i=>b[i]-a[i]),v=[0,1,2].map(i=>c[i]-a[i]),ny=Math.abs(unit([u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]])[1]);
    const y=(a[1]+b[1]+c[1])/3,green=ss(.72,.88,ny)*ss(.7,1.3,y),tone=.86+.28*rnd();
    const mix=(p,q)=>'#'+new T.Color(p).lerp(new T.Color(q),green).multiplyScalar(tone).getHexString();
    k.tri(a,b,c,paint(mix(y<.35?'#59615f':'#908a7e','#718a3d'),'rock',green),[[a[0],a[2]],[b[0],b[2]],[c[0],c[2]]],[0,1,0]);
  };
  for(let j=0;j+1<rings.length;j++)for(let i=0;i<n;i++){
    const l=(i+1)%n;if(j)tri(at[j][i],at[j][l],at[j+1][l]);tri(at[j][i],at[j+1][l],at[j+1][i]);
  }
  // Boulders keep the waterline from reading as one smooth curve.
  for(let i=0;i<(k.far?10:26);i++){
    const a=TAU*i/(k.far?10:26)+rnd()*.2;if(Math.abs(Math.sin(a))<.30&&Math.cos(a)>0)continue;
    const r=shore(a)*(.95+.12*rnd()),size=.55+rnd()*rnd()*1.7,g=new T.IcosahedronGeometry(size,0).toNonIndexed(),p=g.attributes.position,x=X*r*Math.sin(a),z=Z*r*Math.cos(a),shift=new Map();
    const put=i=>{const v=[p.getX(i),p.getY(i),p.getZ(i)],key=v.map(q=>q.toFixed(2)).join();if(!shift.has(key))shift.set(key,.76+.44*rnd());const s=shift.get(key);return [x+v[0]*s*1.25,Math.max(-.7,-.05+v[1]*s*.72+size*.12),z+v[2]*s];};
    const tone='#'+new T.Color('#8a857b').multiplyScalar(.75+.45*rnd()).getHexString();
    for(let t=0;t<p.count;t+=3){const q=[put(t),put(t+1),put(t+2)],m=[0,1,2].map(e=>(q[0][e]+q[1][e]+q[2][e])/3);k.tri(...q,paint(tone,'rock'),q.map(v=>[v[0],v[2]]),[m[0]-x,m[1]+.05,m[2]-z]);}
  }
}

// ---- Trees -----------------------------------------------------------------------------
const mixHex=(a,b,t)=>'#'+new T.Color(a).lerp(new T.Color(b),t).getHexString();
/** Spruce: whorls of drooping boughs. Normals point away from the trunk, so the crown shades as one volume. */
function spruce(k,x,z,h,seed,warm=0){
  const rnd=dice(seed*977+3),y0=ground(x,z)-.15,wide=h*(.175+.05*rnd()),tiers=Math.round((k.far?.55:1)*(5+h*.72));
  k.lathe([[.019*h,0],[.012*h,h*.5],[.003*h,h*.97]],[x,y0,z],paint('#5a4636','timber'),5,{facet:true});
  const inner=mixHex('#1f3d2c','#33502b',warm),outer=mixHex('#4c7a48','#8a9f45',warm);
  for(let j=0;j<tiers;j++){
    const t=j/(tiers-1),y=y0+h*(.13+.84*(1-(1-t)**1.32)),reach=wide*(1-t)**.96*(.86+.28*rnd())+.022*h,n=t>.8?5:t>.45?7:9,turn=rnd()*TAU;
    for(let i=0;i<n;i++){
      const a=turn+TAU*(i+(rnd()-.5)*.5)/n,len=reach*(.72+.5*rnd()),c=Math.sin(a),s=Math.cos(a),half=reach*1.95/n+.05,drop=len*(.38+.2*rnd());
      const root=[x,y+len*.34,z],tip=[x+c*len,y-drop,z+s*len],side=e=>[x+c*len*.52+s*half*e,y-drop*.62,z+s*len*.52-c*half*e],mid=[x+c*len*.56,y-drop*.16,z+s*len*.56];
      const put=(p,hex,light)=>k.vertex(p,unit([p[0]-x,.35*len+.12*h*t,p[2]-z]),paint(hex,'foliage',light),[p[0],p[1]]);
      const shadeTip=mixHex(outer,'#ffffff',.05*rnd());
      for(const e of k.far?[0]:[-1,1]){
        if(!e){put(root,inner,0);put(side(-1),outer,.6);put(tip,shadeTip,1);put(root,inner,0);put(tip,shadeTip,1);put(side(1),outer,.6);continue;}
        const q=[[root,inner,0],[side(e),outer,.6],[tip,shadeTip,1],[mid,mixHex(inner,outer,.6),.5]];
        for(const o of e>0?[[0,3,1],[3,2,1]]:[[0,1,3],[3,1,2]])for(const v of o)put(...q[v]);
      }
    }
  }
}
/** Broadleaf crown: lumpy masses around a leaning trunk. */
function lime_(k,x,z,h,seed){
  const rnd=dice(seed*733+11),y0=ground(x,z)-.15;
  k.sweep([[x,y0,z],[x+.2,y0+h*.3,z],[x+.05,y0+h*.62,z]],h*.05,h*.05,paint('#5d4a3a','timber'),{sides:5,cap:false});
  for(let i=0;i<(k.far?4:9);i++){
    const a=i*2.4+rnd(),r=i?h*(.15+.13*rnd()):0,cy=y0+h*(i?.52+.30*rnd():.80),cx=x+r*Math.sin(a),cz=z+r*Math.cos(a),size=h*(.17+.08*rnd());
    const g=new T.IcosahedronGeometry(size,k.far?0:1).toNonIndexed(),p=g.attributes.position,shift=new Map();
    for(let v=0;v<p.count;v++){
      const q=[p.getX(v),p.getY(v),p.getZ(v)],key=q.map(e=>e.toFixed(2)).join();if(!shift.has(key))shift.set(key,.80+.42*rnd());
      const s=shift.get(key),at=[cx+q[0]*s,cy+q[1]*s*.86,cz+q[2]*s],up=ss(-.7,.9,q[1]/size);
      k.vertex(at,unit([at[0]-x,(at[1]-y0-h*.5)*1.1,at[2]-z]),paint(mixHex('#3c5a2a','#a3b44a',up*.9),'foliage',.25+.75*up),[at[0],at[1]]);
    }
  }
}

// ---- Buildings -------------------------------------------------------------------------
/** A window in a wall that faces +Z: sill, frame, panes drawn by the shader, painted shutters. */
function windowAt(k,x,y,z,w,h,{shutters=true,arch=false,light}={}){
  k.quad([x-w/2,y,z+.05],[x+w/2,y,z+.05],[x+w/2,y+h,z+.05],[x-w/2,y+h,z+.05],glass(light),[[0,0],[1,0],[1,1],[0,1]],[0,0,1]);
  if(k.far)return;
  for(const s of [-1,1])k.box(.13,h+.18,.16,[x+s*(w/2+.045),y+h/2,z+.08],white,{bevel:0});
  k.box(w+.30,.15,.20,[x,y+h+.07,z+.09],white,{bevel:0});k.box(w+.42,.13,.32,[x,y-.06,z+.13],pale,{bevel:0});
  if(shutters)for(const s of [-1,1])k.box(w*.46,h,.07,[x+s*(w*.76+.12),y+h/2,z+.06],shutter,{bevel:0});
}
/** Gable roof with its ridge along X (turn=0) or Z (turn=1). */
function gable(k,[cx,y,cz],length,depth,rise,over,m,turn=0){
  const at=(a,b,h)=>turn?[cx+b,y+h,cz+a]:[cx+a,y+h,cz+b],half=depth/2,slope=rise/half,L=length/2+over,W=half+over,drop=-over*slope,run=Math.hypot(W,rise-drop);
  const n=(s,h)=>turn?[s*h,1,0]:[0,1,s*h];
  for(const s of [-1,1]){
    k.quad(at(-L,s*W,drop),at(L,s*W,drop),at(L,0,rise),at(-L,0,rise),m,[[0,0],[2*L,0],[2*L,run],[0,run]],n(s,.6));
    k.quad(at(-L,s*W,drop-.24),at(L,s*W,drop-.24),at(L,0,rise-.24),at(-L,0,rise-.24),dark,undefined,n(s,.6).map(v=>-v));
    k.quad(at(-L,s*W,drop-.24),at(L,s*W,drop-.24),at(L,s*W,drop),at(-L,s*W,drop),white,undefined,turn?[s,0,0]:[0,0,s]);
    for(const e of [-1,1])k.sweep([at(e*(L+.03),s*(W+.02),drop-.20),at(e*(L+.03),0,rise-.12)],.14,.36,white,{bottom:true});
  }
  k.sweep([at(-L-.05,0,rise-.05),at(L+.05,0,rise-.05)],.34,.20,m);
}
/** Triangular wall under a gable. */
const pediment=(k,[x,y,z],width,rise,m,yaw=0)=>k.slab([[-width/2,0],[width/2,0],[0,rise]],.24,[x,y,z],m,{yaw});

function hall(k){
  const cx=-2.7,cz=-1.4,W=12,D=7.6,y=G+.85,H=4.3,front=cz+D/2;
  k.box(W+.5,1.5,D+.5,[cx,G+.1,cz],stone,{bevel:.10});
  k.box(W,H,D,[cx,y+H/2,cz],lime,{bevel:0});
  for(const s of [-1,1]){
    pediment(k,[cx+s*(W/2-.12),y+H,cz],D,4.7,board,Math.PI/2);
    for(const t of [-1,1])k.box(.34,H,.34,[cx+s*(W/2-.06),y+H/2,cz+t*(D/2-.06)],pale,{bevel:0});
  }
  k.box(W+.12,.26,D+.12,[cx,y+H-.10,cz],oak,{bevel:0});
  gable(k,[cx,y+H,cz],W,D,4.7,.85,roof);
  for(const dx of [-4.7,-2.6,-.5])windowAt(k,cx+dx,y+.95,front,1.05,1.75);
  windowAt(k,cx+5.0,y+.95,front,.8,1.75,{shutters:false});
  // Three dormers light the attic.
  for(const dx of [-3.9,-.4,3.1]){
    const x=cx+dx,b=y+H+.75,z=cz+2.85;
    k.box(1.70,1.75,1.9,[x,b+.62,z-.55],lime,{bevel:0});pediment(k,[x,b+1.48,z+.30],1.70,.92,lime);
    gable(k,[x,b+1.5,z-.85],2.3,1.70,.98,.26,roof,1);windowAt(k,x,b+.25,z+.41,.80,1.05,{shutters:false});
  }
  // Doorway: dressed arch, plank door and two lanterns that stay dark by day.
  const arch=(w,h,n=9)=>[[-w/2,0],[w/2,0],...Array.from({length:n},(_,i)=>{const a=Math.PI*i/(n-1);return [w/2*Math.cos(a),h-w/2+w/2*Math.sin(a)];})];
  k.slab(arch(2.9,3.75),.5,[0,G+.75,front+.12],pale,{bevel:.05});k.slab(arch(1.95,3.15),.5,[0,G+.75,front+.20],dark,{bevel:.02});
  k.box(2.4,.26,1.1,[0,G+.72,front+.75],pale,{bevel:.03});
  for(const s of [-1,1]){k.box(.10,.10,.42,[s*1.95,y+2.75,front+.2],iron,{bevel:0});k.box(.30,.44,.30,[s*1.95,y+2.36,front+.42],paint('#6d5b3c','silk',1),{bevel:.02,bottom:true});k.box(.38,.10,.38,[s*1.95,y+2.62,front+.42],iron,{bevel:0});}
  for(const [dx,dz,h] of [[-5.0,-1.2,2.6],[1.6,-1.5,2.2]]){ // Chimneys.
    const base=y+H+4.7-1.2*Math.abs(dz)-.4;k.box(.95,h+.8,.8,[cx+dx,base+h/2,cz+dz],stone,{bevel:.03});k.box(1.2,.22,1.05,[cx+dx,base+h+.42,cz+dz],pale,{bevel:.03});
    for(const s of [-1,1])k.box(.22,.36,.22,[cx+dx+s*.24,base+h+.70,cz+dz],dark,{bevel:0});
  }
}
function tower(k){
  const x=6.0,z=-.9,S=4.3,y=G+.2;
  k.box(S+.9,3.4,S+.9,[x,y+1.3,z],stone,{bevel:.12,taper:.965});
  k.box(S,9.6,S,[x,y+7.6,z],lime,{bevel:0});
  for(const a of [-1,1])for(const b of [-1,1])k.box(.46,9.4,.46,[x+a*(S/2-.10),y+7.6,z+b*(S/2-.10)],pale,{bevel:0});
  for(const [h,w] of [[3.05,.62],[8.0,.42],[12.2,.72]])k.box(S+w,.30,S+w,[x,y+h,z],pale,{bevel:.04});
  const arch=(w,h,n=8)=>[[-w/2,0],[w/2,0],...Array.from({length:n},(_,i)=>{const a=Math.PI*i/(n-1);return [w/2*Math.cos(a),h-w/2+w/2*Math.sin(a)];})];
  for(let i=0;i<4;i++){ // Belfry: one arched opening on every side, warm inside after dark.
    const a=i*Math.PI/2,ox=Math.sin(a),oz=Math.cos(a),r=S/2;
    k.slab(arch(2.25,3.05),.20,[x+ox*(r+.02),y+8.45,z+oz*(r+.02)],pale,{yaw:a,bevel:.03});
    k.slab(arch(1.55,2.62),.20,[x+ox*(r+.05),y+8.55,z+oz*(r+.05)],paint('#20262b','silk',.62),{yaw:a});
    if(!k.far)for(let j=0;j<4;j++)k.box(1.5,.09,.20,[x+ox*(r+.18),y+8.95+j*.46,z+oz*(r+.18)],oak,{yaw:a,bevel:0});
  }
  // Clock faces towards the pier and the western shore.
  for(const a of [0,-Math.PI/2]){
    const ox=Math.sin(a),oz=Math.cos(a),r=S/2,disc=(q,n=20)=>Array.from({length:n},(_,i)=>[q*Math.cos(TAU*i/n),q*Math.sin(TAU*i/n)]);
    const at=d=>[x+ox*(r+d),y+6.25,z+oz*(r+d)];
    k.slab(disc(1.12),.16,at(.05),iron,{yaw:a});k.slab(disc(.96),.16,at(.09),paint('#f4ead0','plaster',.55),{yaw:a});
    if(k.far)continue;
    for(let i=0;i<12;i++){const t=TAU*i/12,c=Math.sin(t),s=Math.cos(t),w=i%3?.035:.06,l=i%3?.13:.20;k.slab([[c*.88-s*w,s*.88+c*w],[c*.88+s*w,s*.88-c*w],[c*(.88-l)+s*w,s*(.88-l)-c*w],[c*(.88-l)-s*w,s*(.88-l)+c*w]].reverse(),.04,at(.19),iron,{yaw:a});}
    for(const [t,l,w] of [[-.96,.52,.055],[.88,.78,.04]]){const c=Math.sin(t),s=Math.cos(t);k.slab([[-c*.12-s*w,-s*.12+c*w],[-c*.12+s*w,-s*.12-c*w],[c*l,s*l]],.05,at(.21),iron,{yaw:a});}
  }
  for(const h of [4.0,5.0])if(!k.far)k.box(.42,.95,.16,[x-1.1,y+h-.1,z+S/2],glass(.5),{bevel:0});
  // Bell-cast spire: four curved faces, shingled in metres.
  const prof=[[S/2+.80,12.30],[S/2+.12,13.05],[1.62,14.6],[1.02,17.0],[.44,20.0],[.03,22.4]];let run=0;
  for(let j=0;j+1<prof.length;j++){
    const [r0,h0]=prof[j],[r1,h1]=prof[j+1],next=run+Math.hypot(r1-r0,h1-h0);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2,c=Math.cos(a),s=Math.sin(a),at=(e,r,h)=>[x+e*r*c+r*s,y+h,z-e*r*s+r*c];
      k.quad(at(-1,r0,h0),at(1,r0,h0),at(1,r1,h1),at(-1,r1,h1),slate,[[-r0,run],[r0,run],[r1,next],[-r1,next]],[s,.4,c]);
    }
    run=next;
  }
  k.lathe([[.05,0],[.05,1.0],[.16,1.12],[.16,1.30],[.04,1.42],[.03,2.3]],[x,y+22.0,z],brass,6);
  k.slab([[-.75,-.05],[.45,-.05],[.45,-.18],[.85,.04],[.45,.24],[.45,.10],[-.75,.10]],.05,[x,y+23.7,z],brass,{yaw:.5});
}
function boathouse(k){
  const x=-14.6,z=4.9,W=6.4,D=7;
  for(const s of [-1,1])k.box(1.0,1.9,D+.3,[x+s*(W/2-.4),.30,z],stone,{bevel:.08});
  k.box(W+.2,1.9,.9,[x,.30,z-D/2+.3],stone,{bevel:.05});
  k.box(W,2.6,D-1.2,[x,2.45,z-.6],board,{bevel:0});
  k.quad([x-2.2,-.4,z+D/2-1.15],[x+2.2,-.4,z+D/2-1.15],[x+2.2,3.0,z+D/2-1.15],[x-2.2,3.0,z+D/2-1.15],paint('#17191b','timber'),undefined,[0,0,1]);
  for(const s of [-1,1]){k.box(.34,3.0,.34,[x+s*(W/2-.35),2.6,z+D/2-.35],oak,{bevel:.03});k.sweep([[x+s*(W/2-.35),2.6,z+D/2-.35],[x+s*(W/2-1.6),3.75,z+D/2-.35]],.22,.22,oak,{bottom:true});}
  k.box(W+.1,.32,.34,[x,3.86,z+D/2-.35],oak,{bevel:.02});
  pediment(k,[x,3.75,z+D/2-.45],W,3.1,board);pediment(k,[x,3.75,z-D/2+.15],W,3.1,board);
  gable(k,[x,3.75,z],D,W,3.1,.65,roof,1);windowAt(k,x,4.35,z+D/2-.32,.95,1.05,{shutters:false});
}
function quay(k){
  k.box(12.5,1.7,4.2,[0,-.05,12.4],stone,{bevel:.10});k.box(12.9,.22,4.6,[0,.86,12.4],pale,{bevel:.05});
  const steps=12,z0=10.3,z1=3.7;
  for(let i=0;i<steps;i++){const h=(G+.62-.95)*(i+1)/steps,d=(z0-z1)/steps;k.box(4.0,h+1.2,d+.02,[0,.95+h-(h+1.2)/2,z0-d*(i+.5)],pale,{bevel:0});}
  for(const s of [-1,1]){
    k.slab([[z1-.3,1.4],[z0+.1,-.2],[z0+.1,1.85],[z1-.3,G+1.5]],.42,[s*2.25,0,0],stone,{yaw:-Math.PI/2,bevel:.04});
    for(const [z,y,h] of [[z0+.35,.95,1.35],[z1-.2,G+.55,1.45]]){k.box(.72,h,.72,[s*2.25,y+h/2,z],pale,{bevel:.05});k.box(.92,.18,.92,[s*2.25,y+h+.07,z],stone,{bevel:.05});}
    for(const x of [5.4])k.lathe([[.30,0],[.30,.10],[.15,.18],[.13,.52],[.24,.60],[.24,.70],[0,.74]],[s*x,.95,13.9],iron,8);
    // Two lamps mark the landing.
    k.lathe([[.17,0],[.17,.25],[.07,.36],[.055,3.1]],[s*4.0,.95,11.4],iron,6);
    k.box(.42,.55,.42,[s*4.0,4.30,11.4],paint('#6d5b3c','silk',1),{bevel:.02,bottom:true});k.box(.60,.14,.60,[s*4.0,4.64,11.4],iron,{bevel:.03});
  }
}
function island(k){
  lit=0;terrain(k);quay(k);hall(k);tower(k);boathouse(k);
  const row=[[-17.4,-1.2,8.6],[-15.2,-4.6,11.8],[-12.3,-6.6,14.2],[-9.6,-8.2,12.6],[-6.4,-8.9,15.4],[-3.0,-9.4,13.2],[.4,-9.2,16.2],[3.6,-8.6,13.6],[6.9,-8.3,15.2],[9.9,-6.7,17.0],[12.2,-4.1,13.4],[14.4,-1.2,14.8],[11.2,1.9,11.2],[16.3,1.8,9.4],[13.4,5.0,7.4],[-10.7,-2.9,10.0],[-18.0,2.3,5.6],[9.2,-3.6,12.4],[16.9,-3.2,8.0],[9.3,5.2,5.2]];
  row.forEach(([x,z,h],i)=>spruce(k,x,z,h,i+1,[.1,.35,0,.55,.2,.05,.4,.15,.5,.25,.6,.1,.45,.8,.7,.3,.65,.2,.5,.9][i]));
  lime_(k,-9.9,5.2,6.6,4);lime_(k,12.0,8.0,4.6,8);
}
await writeLibrary('lake',{island:{make:island,reach:3.2,floor:0,depth:.80}},'island');
