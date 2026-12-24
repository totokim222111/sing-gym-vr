// The parts of the desert city: columns, guardians, arch, gatehouse, halls and camp.
// +Y up, metres, local origin at the foot, faces look along +Z.
import {KIND,S,FRESH,MORTAR,add,clamp,fbm,lerp,mix,mul,noise,pigment,pose,rng,smooth,unit,chain,dot,sub} from './kit.mjs';

export const timber=(r=()=>.5)=>({col:mul([.205,.125,.070],.75+.5*r()),kind:KIND.wood});
const rope={col:[.34,.25,.14],kind:KIND.wood},bronze={col:[.17,.095,.050],kind:KIND.bronze};
const stone=(random,warm)=>({col:pigment(random,warm),uv:[random(),0]});
const WIND=[-.86,.36]; // The sand comes from behind the left shoulder.

/** One drum column. `state`: whole | snapped | stump | eaten. */
export function column(k,{h=9.4,r=1.05,state='whole',seed=1,sides=30,plinth=true,capital=state==='whole'||state==='eaten',yaw=0,lite=false}={}){
  const random=rng(seed*917+3),wind=Math.atan2(WIND[0],WIND[1])-yaw,eaten=state==='eaten'?1:.35;
  let y=0;
  if(plinth){
    k.block(r*2.9,.42,r*2.9,[0,.21,0],stone(random),{wear:.06,seed,cells:lite?[1,1,1]:[2,1,2]});
    k.at(pose([.02,.42,.01],random()*5-2.5),b=>b.block(r*2.46,.36,r*2.46,[0,.18,0],stone(random),{wear:.05,seed:seed+4,cells:lite?[1,1,1]:[2,1,2]}));
    y=.78;
  }
  const m0=stone(random),n=sides;
  k.turned([[y,r*1.02],[y+.05,r*1.17],[y+.20,r*1.19],[y+.30,r*1.08],[y+.36,r*1.0]],n,m0,{cap:false});y+=.36;
  const end=h-(capital?1.55*r:0),drums=[];
  while(y<end-.35){const t=Math.min(end-y,(.86+random()*.62)*r*(drums.length?1:1.15));drums.push([y,y+(end-y-t<.4?end-y:t)]);y=drums.at(-1)[1];}
  drums.forEach(([a,b],i)=>{
    const last=i===drums.length-1,snapped=last&&state!=='whole'&&state!=='eaten',m={...stone(random),crease:.36},turn=(random()-.5)*.09,slip=lite?0:.030;
    const ox=(random()-.5)*slip,oz=(random()-.5)*slip,taper=v=>r*(1-.13*v/9.4),tilt=random()*6.28;
    const gap=lite?.03:.013,rows=lite?[[a,.94],[a+.06,1],[b-.06,1],[b,.94]]:[[a+.004,.955],[a+gap,.992],[a+gap+.09,1],[lerp(a,b,.5),1],[b-gap-.09,1],[b-gap,.992],[b-.004,.955]];
    const shape=(t,v,q,row)=>{
      const lee=.5+.5*Math.cos(t-wind),low=smooth(4.4,.9,v)*(state==='eaten'?1:.62),c=Math.cos(t),s=Math.sin(t);
      const f=fbm(s*1.6+seed*3,v*.85,c*1.6),ate=(.035+.05*lee)*f*eaten*2+low*lee*Math.max(0,f-.33)*.62*eaten;
      const flute=(n%2?0:1)*(.075*(1-smooth(.05,.15,ate)))*(Math.round(t/(2*Math.PI)*n)%2);
      const lip=Math.min(v-a,b-v),chip=lip<.14?Math.max(0,noise(s*2.6+i*3.1,(v-a<b-v?a:b)*9,c*2.6+seed)-.60)*(.42):0;
      let R=(taper(v)*q)*(1-flute)-ate*r-chip*r*(1-lip*4),Y=v;
      if(snapped){const cut=.36*Math.sin(t+tilt)+.17*Math.sin(t*3+tilt*2)+.10*Math.sin(t*5+seed);Y=a+(v-a)*(1+cut*.62*smooth(a,b,v)/(b-a));}
      return [R*Math.sin(t+turn)+ox,Y,R*Math.cos(t+turn)+oz];
    };
    k.turned(rows.map(([v,q])=>[v,taper(v)*0+q]),n,m,{shape:(t,v,q,row)=>shape(t,v,q,row),cap:last&&!capital&&!snapped});
    if(snapped){ // Rough break: an inner ring and a hollow, paler than the weathered skin.
      const fresh={col:mix(FRESH,m.col,.35),kind:KIND.fresh,uv:m.uv,crease:.5},rim=Array.from({length:n},(_,j)=>shape(2*Math.PI*j/n,b-.004,.955,9));
      const c=mul(rim.reduce(add),1/n),inner=rim.map((p,j)=>{const q=mix(p,c,.42);q[1]+=(noise(j*.9,seed,2)-.5)*.30;return q;});
      c[1]-=.10;for(let j=0;j<n;j++){const e=(j+1)%n;k.quad(rim[j],rim[e],inner[e],inner[j],fresh);k.tri(inner[j],inner[e],c,fresh);}
    }
  });
  if(capital){ // Bundled bell with a rolled neck under a thick abacus.
    const m=stone(random,.15),y0=end,w=r*.87,rows=[[0,1],[.05,1.10],[.14,1.10],[.20,1.0],[.45,1.09],[.72,1.30],[.92,1.50],[1.0,1.50]];
    k.turned((lite?rows.filter((_,i)=>i%2===0||i===7):rows).map(([v,q])=>[y0+v*r*.98,q]),n,m,{shape:(t,v,q)=>{
      const e=(v-y0)/r,l=1+.055*Math.cos(t*8)*smooth(.2,.9,e)-.05*Math.max(0,noise(Math.sin(t)*2.4+seed,v*2,Math.cos(t)*2.4)-.55)*3;return [w*q*l*Math.sin(t),v,w*q*l*Math.cos(t)];},cap:true});
    k.block(r*2.72,r*.52,r*2.72,[0,end+r*1.25,0],stone(random,.1),{wear:.07,seed:seed+8,bottom:true,cells:lite?[1,1,1]:[2,1,2]});
  }
  return h;
}

/** Seated guardian: an invented beast cut in planes. The mane is a heavy hood of straight locks
 * with a flat crown; it frames a small deep-browed face. About 5 m to the crown. */
// V cuts 16 cm apart, centred between grid lines. Distant beasts get half as many, twice as wide.
const LOCK=.16,cuts=wide=>u=>{const L=LOCK*wide,f=Math.abs(((u-.10*wide)/L%1+1.5)%1-.5)*L;return .075*Math.max(0,1-f/(.054*wide));};
const hoodWide=y=>.80+.13*clamp((4.95-y)/1.0);
function hood(q,fine){const lock=cuts(fine?1:2),L=fine?LOCK:LOCK*2; // Crown and side walls, open towards the face, plus the two lappets.
  const {box}=S,w=hoodWide(q[1]),side=q[0]-w,front=q[2]-.90,top=q[1]-4.97;
  const cutBy=side>front&&side>top?lock(q[2]):lock(q[0]);
  let d=box([q[0]*.93/w,q[1],q[2]-.30*clamp((4.9-q[1])/1.5)*(q[2]<0?1:0)],[0,4.18,.10],[.93,.79,.80],.05)+cutBy;
  d=Math.max(d,-box(q,[0,3.93,1.0],[.53,.56,.36],.03));
  // Lappets fall over the shoulders and lie on the breast; every lock ends on its own step.
  const z=q[2]-.78-.36*clamp((3.9-q[1])/1.25),end=2.56+.07*(Math.floor((q[0]-.02)/L)%2);
  const l=Math.max(box([q[0],q[1],z],[.75,3.35,-.18],[.255,1.0,.30],.04),end-q[1]);
  return Math.min(d,l+(q[0]-1.0>z-.12?lock(q[2]):lock(q[0])));
}
function beast(p,{muzzle=true,ears=[1,1],tail=1,fine=true}={}){
  const s=p[0]<0?0:1,q=[Math.abs(p[0]),p[1],p[2]],{ball,box,limb,join,cut}=S;
  // Body: a block of back and breast, haunches standing clear of it.
  let d=limb([q[0]*1.06,q[1],q[2]],[0,1.05,-.80],[0,2.75,-.02],1.02,.80);
  d=join(d,box(q,[0,2.68,.36],[.84,.64,.80],.10),.05);
  d=cut(d,box(q,[0,.98,.58],[.86,1.02,.20],.03),.01);            // shadow behind the legs
  d=cut(d,box(q,[0,.90,1.0],[.185,1.12,.95],.03),.01);           // and between them
  d=join(d,Math.max(ball(q,[.70,.62,-.42],[.58,1.22,1.04]),q[0]-1.20,-q[1]),.05);
  d=cut(d,Math.max(Math.abs(ball(q,[.70,.62,-.42],[.80,1.00,.80]))-.030,1.10-q[0]),.008);
  // Forelegs are pillars. Four toes, each with a claw.
  d=Math.min(d,box(q,[.45,1.15,1.03],[.255,1.18,.25],.05));
  const paw=(cx,cz,w)=>{let t=box(q,[cx,.20,cz],[w,.20,.46],.09);
    if(fine)for(let i=-1;i<2;i++)t=cut(t,Math.max(Math.abs(q[0]-cx-i*w*.5)-.040*clamp((q[2]-cz-.02)/.30),.05-q[1]),.006);
    if(fine)for(let i=0;i<4;i++)t=Math.min(t,limb(q,[cx+(i-1.5)*w*.5,.16,cz+.44],[cx+(i-1.5)*w*.5,.045,cz+.56],.050,.034));
    return t;};
  d=Math.min(d,paw(.45,1.48,.33));d=Math.min(d,paw(1.06,.62,.24));
  if(p[0]*tail>0){d=Math.min(d,limb(q,[1.05,.15,-1.55],[1.36,.15,-.2],.15,.13));d=Math.min(d,limb(q,[1.36,.15,-.2],[1.40,.15,.95],.13,.12));d=Math.min(d,ball(q,[1.40,.19,1.12],[.17,.19,.32]));}
  // Collar: a raised band with two rows of chevrons, and one disc on the breast.
  if(q[2]>.2){
    const y=q[1]-2.74,edge=1.16;let c=box(q,[0,2.74,.55],[.56,.25,edge-.55+.09],.03);
    if(fine){const zig=Math.abs(((q[0]/.32)%1+1)%1-.5)*.36-.09;c=Math.max(c,-Math.max(Math.min(Math.abs(y-zig)-.040,Math.abs(Math.abs(y)-.20)-.020),1.185-q[2]));}
    d=Math.min(d,c);
    const r=Math.hypot(q[0],q[1]-2.17);let o=Math.max(r-.235,Math.abs(q[2]-1.14)-.13);
    if(fine)o=Math.max(o,-Math.max(Math.abs(r-.145)-.030,1.215-q[2]));
    d=Math.min(d,o,box(q,[0,2.46,1.16],[.05,.08,.07]));
  }
  d=Math.min(d,hood(q,fine));
  // Face, set back in the hood: a sloping bridge runs from one heavy brow into a broad square muzzle.
  let g=box(q,[0,4.02,.50],[.545,.50,.24],.03);
  g=Math.min(g,box([q[0],q[1]-.16*q[0],q[2]+.12*q[0]],[0,4.400,.82],[.52,.075,.13],.02));
  g=cut(g,box([q[0],q[1]-.30*(q[0]-.33),q[2]],[.350,4.235,.78],[.180,.092,.12],.03),.008);
  g=Math.min(g,ball([q[0],q[1]-.30*(q[0]-.33),q[2]],[.350,4.220,.68],[.150,.070,.115]));
  const slope=.94+.52*clamp((4.42-q[1])/.42);
  g=Math.min(g,Math.max(box(q,[0,4.17,.95],[.115+.110*clamp((4.36-q[1])/.32),.27,.60],.02),(q[2]-slope)*.78));
  if(muzzle){
    const m=[q[0]*(1+.10*clamp((q[2]-1.0)/.4)),q[1],q[2]];
    g=Math.min(g,box(m,[0,3.865,1.02],[.450,.165,.42],.09));                         // lips
    g=Math.min(g,box(q,[0,3.995,1.40],[.255,.058,.10],.02)); // broad nose
    g=Math.min(g,box(m,[0,3.660,.94],[.405,.085,.40],.05));                          // jaw under one dark line
    if(fine)g=Math.max(g,-Math.max(q[0]-.024,Math.abs(q[1]-3.83)-.11,1.37-q[2]));
  }else g=Math.min(g,box(q,[0,3.83,.76],[.36,.22,.22],.03));
  for(let i=0;i<3;i++)g=Math.min(g,box(q,[0,3.50-.15*i,1.04-.03*i],[.345-.070*i,.085,.23-.02*i],.02)); // stepped beard
  d=Math.min(d,g);
  // Small round ears, half sunk in the crown.
  const e=ears[s];if(e)d=Math.min(d,cut(ball(q,[.66,4.97,.62],[.245,.250,.14]),ball(q,[.66,4.99,.77],[.145,.150,.10]),.01));
  return d;
}
/** Beds weather back a little and corners crumble; flat carving stays flat. */
const weather=(d,p,seed,amount)=>{
  const bed=noise(seed,p[1]*3.4,seed*2),chip=noise(p[0]*3.3+seed,p[1]*3.3,p[2]*3.3-seed);
  return d+amount*(.030*Math.max(0,bed-.62)+.16*Math.max(0,chip-.74)+.010*(noise(p[0]*1.1,p[1]*1.1+seed,p[2]*1.1)-.5));
};
/** Wounds: [centre, normal] breaks a side off along a plane, [centre, radius] knocks out a lump. */
export function guardian(k,{seed=1,target=12000,cell=.04,fine=true,ears=[1,1],muzzle=true,tail=1,wounds=[],amount=1,plinth=true}={}){
  const random=rng(seed*31+7),col=pigment(random,.2),up=plinth?1.02:0;
  if(plinth){
    k.block(3.06,.40,4.15,[0,.20,-.02],stone(random),{wear:.07,seed,cells:[2,1,2]});
    k.block(2.76,.50,3.86,[0,.65,-.02],stone(random),{wear:.05,seed:seed+2,cells:[2,1,2]});
    k.block(2.94,.14,4.02,[0,.95,-.02],stone(random,.1),{wear:.04,seed:seed+5,cells:[3,1,3]});
  }
  const scar=p=>wounds.reduce((s,[c,n])=>{const rough=(fbm(p[0]*3,p[1]*3,p[2]*3+seed)-.5);return Math.max(s,typeof n==='number'?n-Math.hypot(p[0]-c[0],p[1]-c[1],p[2]-c[2])+rough*.22:S.plane(p,c,unit(n))+rough*.34);},-9);
  k.at(([x,y,z])=>[x,y+up,z],b=>b.sculpt(p=>Math.max(weather(beast(p,{muzzle,ears,tail,fine}),p,seed,amount),scar(p)),
    [-1.68,-.08,-2.0],[1.68,5.36,2.16],cell,target,{col,kind:KIND.stone,uv:[random(),0],crease:.62},{error:.02,sharp:true,
      tint:p=>{const cut=smooth(-.05,.0,scar(p));return mix(mul(col,.94+.12*noise(p[0]*.8,p[1]*2.2,p[2]*.8+seed)),FRESH,cut*.55);}}));
}
/** A colossal head that rolled from its body. Its centre is about [0,4.15,.3]. */
export function head(k,{seed=9,target=7500,cell=.04}={}){
  const col=pigment(rng(seed),.2),scar=p=>Math.max(S.plane(p,[0,3.16,.2],unit([.16,-1,-.10]))+(fbm(p[0]*3,p[1]*3,p[2]*3)-.5)*.34,S.plane(p,[.74,4.72,.3],unit([.8,.65,.1]))+(noise(p[0]*4,p[1]*4,p[2]*4)-.5)*.2);
  k.sculpt(p=>Math.max(weather(beast(p,{seed}),p,seed,1.2),scar(p)),[-1.12,2.88,-.92],[1.12,5.36,1.64],cell,target,{col,kind:KIND.stone,uv:[.4,0],crease:.62},{error:.02,sharp:true,
    tint:p=>mix(mul(col,.94+.12*noise(p[0],p[1]*2.4,p[2]+seed)),FRESH,smooth(-.05,.0,scar(p))*.5)});
}

/** Wedge stones on true radial beds. `keep(i)` leaves gaps. */
export function voussoirs(k,{n=17,rx=4.5,ry=3.5,deep=1.05,thick=2.0,seed=3,keep=()=>true,cells=[1,1,2]}){
  const random=rng(seed);
  for(let i=0;i<n;i++){
    if(!keep(i))continue;
    const a=Math.PI*i/n,b=Math.PI*(i+1)/n,mid=(a+b)/2,key=i===(n-1)/2,D=deep*(key?1.22:i%2?1:1.08),out=(random()-.5)*.07;
    k.at(([x,y,z])=>{const t=mid-x*(b-a)*.985,q=y+D/2-(key?.10:0);return [Math.cos(t)*(rx+q),Math.sin(t)*(ry+q),z+out];},
      s=>{s.block(1,D,thick*(key?1.08:1),[0,0,0],stone(random),{wear:.032,seed:seed+i*3,bottom:true,cells});s.bar(1.02,D-.14,thick-.14,[0,0,0],{col:MORTAR});});
  }
}

/** Great arch: coursed piers, imposts, wedge stones and what is left of the walls above. */
export function greatArch(k){
  const random=rng(55),W=5.62,spring=5.7,half=4.52;
  for(const s of [-1,1]){
    let y=-.5;
    for(let r=0;y<spring-.55;r++){
      const h=Math.min(.70+.18*random(),spring-.5-y),low=r<3?1:0,w=2.24-(low?0:.06);
      const split=(r%2?.36:.62)+random()*.05;
      for(const [u,v] of [[0,split],[split,1]])k.at(pose([s*W+(random()-.5)*.03,y+h/2,0],(random()-.5)*.4),b=>
        b.block(w*(v-u)-.016,h-.018,2.22+(random()-.5)*.05,[w*((u+v)/2-.5),0,0],stone(random),{wear:low?.065:.032,seed:r*5+u*9+s}));
      y+=h;
    }
    k.bar(2.08,spring+.3,2.06,[s*W,(spring-.5-.2)/2,0],{col:MORTAR});
    k.block(2.62,.30,2.62,[s*W,spring-.36,0],stone(random,.1),{wear:.05,seed:3+s,bottom:true,cells:[2,1,2]});
    k.block(2.44,.24,2.44,[s*W,spring-.10,0],stone(random,.1),{wear:.05,seed:6+s,bottom:true,cells:[2,1,2]});
  }
  k.at(pose([0,spring,0]),b=>voussoirs(b,{rx:half,ry:3.55,deep:1.08,thick:2.12,seed:21}));
  // Spandrels: whole on the right, torn down to the arch ring on the left.
  const inside=(u,y)=>Math.hypot((u-6.85)/(half+.80),(y-spring)/(3.55+.80))<1;
  for(const z of [0])k.masonry([-6.85,z],[6.85,z],1.72,u=>{
    const x=u-6.85;return x>1.2?11.35:x>-1.6?10.6:x>-3.4?9.2:x>-5.2?7.9:6.6;},{y0:spring+.02,block:[1.6,.74],seed:8,wear:.05,gap:inside});
  // Cornice stones that still sit on the right half.
  for(let i=0;i<5;i++)k.at(pose([2.1+i*1.14,11.36,0],(random()-.5)*3,0,(random()-.5)*1.2),b=>b.block(1.10,.42,2.35,[0,.21,0],stone(random,.1),{wear:.09,seed:40+i,bottom:true,cells:[1,1,2]}));
}

/** Leaning wall face made of a grid, so baked light has somewhere to land. */
function panel(k,a,b,c,d,out,m,nu,nv,uv){ // a,b along the foot; d,c along the head
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
    const P=(u,v)=>mix(mix(a,b,u/nu),mix(d,c,u/nu),v/nv),U=(u,v)=>[lerp(uv[0],uv[2],u/nu),lerp(uv[1],uv[3],v/nv)];
    k.face(P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1),m,out,[U(i,j),U(i+1,j),U(i+1,j+1),U(i,j+1)]);
  }
}
/** Battered mass: footprint x0..x1, z0 (front) .. z1, drawn in by `lean` metres at the top. */
function mass(k,x0,x1,z0,z1,y0,y1,lean,m,{nu=6,nv=7,sides='lrft',split=z1}={}){
  const e=lean,L=x1-x0,H=y1-y0,D=z0-split;
  if(sides.includes('f'))panel(k,[x0,y0,z0],[x1,y0,z0],[x1-e,y1,z0-e],[x0+e,y1,z0-e],[0,0,1],m,nu,nv,[0,0,L,H]);
  if(sides.includes('l'))panel(k,[x0,y0,split],[x0,y0,z0],[x0+e,y1,z0-e],[x0+e,y1,split],[-1,0,0],m,3,nv,[0,0,D,H]);
  if(sides.includes('r'))panel(k,[x1,y0,z0],[x1,y0,split],[x1-e,y1,split],[x1-e,y1,z0-e],[1,0,0],m,3,nv,[0,0,D,H]);
  if(sides.includes('t'))panel(k,[x0+e,y1,z0-e],[x1-e,y1,z0-e],[x1-e,y1,split],[x0+e,y1,split],[0,1,0],{...m,kind:0,uv:[.3,0]},2,1,[0,0,1,1]);
}
/** Gatehouse. Its doorway stands on x=0; the front of the towers is z=0, the ground y=0. */
export function gatehouse(k){
  const random=rng(4),wall=(c=.98)=>({col:mul([.345,.205,.125],c),kind:KIND.ashlar}),band={col:[.42,.275,.170],kind:KIND.relief},cornice=()=>stone(random,.1);
  for(const s of [-1,1]){
    const H=s<0?27:23.4,x=(a,b)=>s<0?[-b,-a]:[a,b],lean=2.0,at=y=>lean*(y/H);
    const [a,b]=x(6.6,21.8);
    mass(k,a,b,0,-9,-1,H,lean,wall(),{nu:9,nv:12});
    // Foot course and broad ribs that step the wall forward.
    mass(k,...x(6.2,22.2),.55,-9,-1,2.4,.22,wall(.90),{nu:8,nv:2});
    for(let i=0;i<4;i++){const c=8.4+i*3.6;
      mass(k,...x(c,c+1.55),.95-.1,-2,2.2,H-3.2-(i===3&&s>0?4.4:0),lean*.80,wall(1.04),{nu:2,nv:11,sides:'lrft',split:-3});}
    // Two carved bands run behind the ribs.
    for(const [y,h] of [[5.6,2.6],[15.2,2.6]]){
      const z=t=>.10-at(t+1),l=6.6+at(y+1)+.02,r=21.8-at(y+1)-.02;
      for(let i=0;i<6;i++){const u0=lerp(l,r,i/6),u1=lerp(l,r,(i+1)/6);
        k.face([s*u0,y,z(y)],[s*u1,y,z(y)],[s*u1,y+h,z(y+h)],[s*u0,y+h,z(y+h)],band,[0,0,1],[[s*u0/h,0],[s*u1/h,0],[s*u1/h,1],[s*u0/h,1]]);}
      for(const e of [y-.28,y+h+.02])k.bar(r-l,.30,.55,[s*(l+r)/2,e+.13,z(e)+.05],cornice());
    }
    // Deep cornice: corbels, two projecting courses and a parapet with missing teeth.
    const l=6.6+lean,r=21.8-lean,W=r-l,torn=s>0?.62:2;
    for(let i=0;i<13;i++){const t=(i+.5)/13;if(t>torn)continue;k.block(.52,1.0,1.5,[s*(l+W*t),H-.55,-lean+.25],cornice(),{wear:.07,seed:i+s*3,bottom:true});}
    const run=Math.min(1,torn);
    for(const [y,h,out] of [[H,.75,1.05],[H+.75,.62,1.45]])for(let i=0;i<7;i++){const t=(i+.5)/7;if(t>run)continue;
      k.block(W/7*1.0+.02,h,2.4,[s*(l+W*t),y+h/2,-lean+out-1.0],cornice(),{wear:.11,seed:i+y,bottom:true});}
    for(let i=0;i<7;i++){const t=(i+.5)/7;if(t>run-.05||random()<.22)continue;k.block(W/7*.62,1.15,1.1,[s*(l+W*t),H+1.37+.57,-lean-.1],cornice(),{wear:.12,seed:i*3+s});}
    if(s>0)for(let i=0;i<5;i++)k.block(1.9,1.1-.12*i,2.6,[l+W*(.70+.07*i),H-.5-.95*i*.8,-lean-.8],cornice(),{wear:.22,seed:70+i});
    // Outer curtain wall, worn down as it leaves the tower.
    for(let i=0;i<4;i++){const h=14.6-i*2.6;mass(k,...x(21+i*4.5,25.7+i*4.5),-1.6-.35*i,-8,-1,h,.55,wall(.95),{nu:3,nv:5});
      for(let j=0;j<3;j++)k.block(1.45,.8,2.2,[s*(21.8+i*4.5+j*1.5),h+.2-(j%2)*.25,-2.6-.35*i],cornice(),{wear:.20,seed:i*5+j});}
  }
  // Centre bay: the doorway is a stepped throat, dark above, faintly lit at the foot.
  const w=4.0,h=15.6,T=21.6,m=wall(1.0),dark={col:[.075,.044,.028],kind:KIND.stone,uv:[.3,0]};
  for(const s of [-1,1])mass(k,s<0?-7.6:w+1.0,s<0?-w-1.0:7.6,-.9,-6,-1,T,.35,m,{nu:2,nv:9,sides:'f'});
  panel(k,[-w-1.0,h+1.3,-.95],[w+1.0,h+1.3,-.95],[w+1.0,T,-1.25],[-w-1.0,T,-1.25],[0,0,1],m,4,3,[0,0,2*w+2,T-h-1.3]);
  for(const [i,o,z] of [[0,1.0,-.55],[1,.5,-1.6]]){ // Two receding frames.
    const q=w+o,H=h+o*1.3,d=1.15;
    for(const s of [-1,1]){panel(k,[s*q,-1,z],[s*(q-.5),-1,z],[s*(q-.5),H,z],[s*q,H,z],[0,0,1],{...band,kind:KIND.stone,uv:[.2+i*.3,0]},1,9,[0,0,1,1]);
      panel(k,[s*(q-.5),-1,z],[s*(q-.5),-1,z-d],[s*(q-.5),H-.5,z-d],[s*(q-.5),H-.5,z],[-s,0,0],m,1,9,[0,0,d,H]);
      if(!i)panel(k,[s*q,-1,z],[s*q,-1,z-1],[s*q,H,z-1],[s*q,H,z],[s,0,0],m,1,6,[0,0,1,H]);}
    panel(k,[-q,H-.55,z],[q,H-.55,z],[q,H+.2,z],[-q,H+.2,z],[0,0,1],{...band,kind:KIND.stone,uv:[.7,0]},6,1,[0,0,1,1]);
    panel(k,[-q+.5,H-.55,z],[q-.5,H-.55,z],[q-.5,H-.55,z-d],[-q+.5,H-.55,z-d],[0,-1,0],m,4,1,[0,0,q*2,d]);
  }
  for(let i=0;i<12;i++)k.block(1.22,.72,1.5,[-6.82+i*1.24,T+.30,-1.1],cornice(),{wear:.10,seed:i+90,bottom:true});
  k.at(pose([0,h+1.75,-.86]),b=>panel(b,[-4.8,0,0],[4.8,0,0],[4.8,2.2,-.05],[-4.8,2.2,-.05],[0,0,1],band,6,1,[-2,0,2,1]));
  // Pale to the height a lamp reaches, soot above.
  for(const [a,b,c] of [[-1,1.6,.36],[1.6,3.2,.27],[3.2,5.4,.17],[5.4,h,.085]]){const t={...dark,col:mul([1,.62,.40],c)};
    for(const s of [-1,1])panel(k,[s*w,a,-2.7],[s*w,a,-17],[s*w,b,-17],[s*w,b,-2.7],[-s,0,0],t,7,2,[0,0,14,2]);
    panel(k,[-w,a,-17],[w,a,-17],[w,b,-17],[-w,b,-17],[0,0,1],t,3,2,[0,0,5,2]);}
  panel(k,[-w,h,-2.7],[w,h,-2.7],[w,h,-17],[-w,h,-17],[0,-1,0],dark,2,4,[0,0,5,14]);
  panel(k,[-w,.95,-2],[w,.95,-2],[w,.95,-17],[-w,.95,-17],[0,1,0],{...dark,col:[.36,.22,.14]},3,8,[0,0,5,14]);
  for(let i=0;i<6;i++)k.block(13-i*.7,.24,.95,[0,.07+.16*i,5.3-i*.92],stone(random),{wear:.05,seed:i+20,cells:[1,1,1]}); // Steps.
  k.block(9.6,.3,3.4,[0,.82,-1.2],stone(random),{wear:.04,seed:31,cells:[3,1,1]});
}

/** Tapered needle with carved bands. */
export function obelisk(k,{h=9.6,w=1.5,seed=1,broken=false}={}){
  const random=rng(seed),m={col:pigment(random,.6),uv:[random(),0]},t=broken?.62:1,top=broken?h*.42:h*.92,wide=y=>w*(1-.36*y/h)/2;
  k.block(w*1.9,.55,w*1.9,[0,.27,0],stone(random),{wear:.07,seed,cells:[2,1,2]});k.block(w*1.5,.40,w*1.5,[0,.74,0],stone(random),{wear:.05,seed:seed+1,cells:[2,1,2]});
  const rows=[.94,1.6,2.3,3.2,4.2,5.4,6.6,7.8].filter(y=>y<top).concat(top),b=.10;
  const ring=(y,j)=>{const q=wide(y);return [[-q+b,q],[q-b,q],[q,q-b],[q,-q+b],[q-b,-q],[-q+b,-q],[-q,-q+b],[-q,q-b]].map(([x,z],i)=>{
    const bite=.13*Math.max(0,noise(i*1.7+seed,y*1.3,seed)-.58)*2.4,lift=broken&&j===rows.length-1?(noise(i*.8,seed,1)-.45)*1.3+x*.5:0;return [x*(1-bite),y+lift,z*(1-bite)];});};
  const R=rows.map(ring);
  for(let j=0;j+1<R.length;j++)for(let i=0;i<8;i++){const e=(i+1)%8;
    const carved=i%2===0&&(j===1||j===4);
    if(carved){const u=[0,1.45];k.quad(R[j][i],R[j][e],R[j+1][e],R[j+1][i],{...m,kind:KIND.relief},[[u[0]+i*.25,0],[u[1]+i*.25,0],[u[1]+i*.25,1],[u[0]+i*.25,1]]);}
    else k.quad(R[j][i],R[j][e],R[j+1][e],R[j+1][i],m);}
  const peak=broken?[0,top-.12,0]:[.03,h,-.02];
  for(let i=0;i<8;i++)k.tri(R.at(-1)[i],R.at(-1)[(i+1)%8],peak,broken?{...m,col:mix(FRESH,m.col,.4),kind:KIND.fresh}:m);
}

export function brazier(k,{s=1,lite=false}={}){
  const m={col:[.42,.29,.185],uv:[.6,0]},n=lite?8:14,at=(r)=>r.map(([y,q])=>[y*s,q*s]);
  k.block(.84*s,.16*s,.84*s,[0,.08*s,0],m,{wear:.03,seed:2});
  k.turned(at([[.16,.29],[.24,.32],[.32,.22],[.62,.15],[.72,.20],[.80,.28]]),n,m,{cap:true});
  k.turned(at([[.78,.20],[.84,.36],[.96,.53],[1.02,.56],[1.05,.54],[1.02,.49],[.94,.40]]),n,bronze,{cap:true});
  if(!lite)for(let i=0;i<6;i++){const a=i*2.4;k.rod([-.26*Math.cos(a)*s,1.0*s,-.26*Math.sin(a)*s],[.24*Math.cos(a)*s,(1.07+.02*i)*s,.24*Math.sin(a)*s],.045*s,{col:[.9,.36,.09],kind:KIND.glow,uv:[.40,0]},5,.03*s);}
}

/** Jar with a neck, a shoulder band and lugs. */
export function jar(k,{h=.9,seed=1,broken=false}={}){
  const r=rng(seed),m={col:mul([.40,.205,.115],.75+.5*r()),kind:KIND.clay},w=h*.40,n=12;
  const rows=[[0,.42],[.06,.52],[.30,.90],[.52,1.0],[.70,.86],[.82,.50],[.90,.42],[.97,.52],[1,.54]];
  k.turned((broken?rows.slice(0,5):rows).map(([y,q])=>[y*h,q]),n,m,{shape:(t,y,q)=>{const cut=broken&&y>h*.6?-.16*h*noise(t*2,seed):0;return [w*q*Math.sin(t),y+cut,w*q*Math.cos(t)];},cap:false});
  k.turned((broken?[[.66,.80],[.3,.80]]:[[1,.54],[.93,.40],[.80,.30]]).map(([y,q])=>[y*h,w*q]),n,{...m,col:mul(m.col,.45)},{cap:true});
  if(!broken)for(const s of [-1,1]){k.rod([s*w*.50,h*.90,0],[s*w*.92,h*.84,0],h*.028,m,4);k.rod([s*w*.92,h*.84,0],[s*w*.90,h*.66,0],h*.028,m,4);}
}

const both=(k,a,b,c,d,m,uv)=>{k.quad(a,b,c,d,m,uv);k.quad(a,d,c,b,m,uv&&[uv[0],uv[3],uv[2],uv[1]]);};
/** Expedition tent: sagging cloth over a ridge pole, open front, guy ropes. */
export function tent(k,{w=2.5,l=3.2,h=2.05,seed=1,col=[.56,.47,.345]}={}){
  const m={col,kind:KIND.cloth,crease:1.2},n=5,q=4;
  const roof=(s,u,v)=>{const y=lerp(h,.28,v)-.16*Math.sin(Math.PI*v)-.09*Math.sin(Math.PI*u)*(1-v*.5);
    return [s*(w/2)*v*(1+.05*Math.sin(u*9+seed)*v),y,(u-.5)*l*(1+.06*v)];};
  for(const s of [-1,1])for(let i=0;i<n;i++)for(let j=0;j<q;j++){
    const P=(a,b)=>roof(s,a/n,b/q),U=(a,b)=>[a/n*l,b/q];
    both(k,P(i,j),P(i+1,j),P(i+1,j+1),P(i,j+1),m,[U(i,j),U(i+1,j),U(i+1,j+1),U(i,j+1)]);
  }
  // Back wall, and a front flap tied to one side.
  const back=-l/2;for(const s of [-1,1])both(k,[0,.05,back],[s*w*.48,.05,back],[s*w*.48,.30,back],[0,h-.12,back],m,[[0,1],[1,1],[1,.8],[0,.1]]);
  const f=l/2+.02;both(k,[-w*.49,.05,f],[-w*.16,.05,f+.16],[-w*.07,h*.80,f+.05],[-w*.47,.32,f],m,[[0,1],[1,1],[1,.2],[0,.8]]);
  const t=timber();for(const z of [-l/2,l/2]){k.rod([0,0,z],[0,h+.14,z],.035,t,6);}k.rod([0,h+.02,-l/2-.12],[0,h+.02,l/2+.12],.032,t,6);
  for(const s of [-1,1])for(const z of [-l*.5,0,l*.5]){k.rod([s*w*.52,.28,z],[s*(w*.52+.75),-.02,z*1.12],.010,rope,3);k.rod([s*(w*.52+.72),-.1,z*1.12],[s*(w*.52+.80),.20,z*1.12],.022,t,4);}
}
export function lantern(k,{h=1.9,arm=true}={}){
  const t=timber(),iron={col:[.045,.040,.036],kind:KIND.bronze};
  if(arm){k.rod([0,-.3,0],[.05,h+.25,0],.04,t,6,.03);k.rod([.05,h+.12,0],[.42,h+.18,0],.022,t,5);}
  const y=h-.30,x=arm?.40:0;
  k.at(([a,b,c])=>[a+x,b+y,c],b=>{
    b.turned([[0,.10],[.03,.11],[.05,.085]],8,iron,{base:true});b.turned([[.05,.066],[.12,.078],[.20,.066]],8,{col:[1,.62,.26],kind:KIND.glow,uv:[1,0]},{cap:false});
    b.turned([[.20,.10],[.25,.075],[.30,.03],[.33,.012]],8,iron);for(let i=0;i<4;i++){const a=i*1.571+.4;b.rod([.09*Math.cos(a),.04,.09*Math.sin(a)],[.09*Math.cos(a),.21,.09*Math.sin(a)],.008,iron,3);}
  });
}
/** Lashed scaffold with two decks and a ladder. Footprint w by d. */
export function scaffold(k,{w=3.0,d=2.6,h=6.4,seed=2}={}){
  const r=rng(seed),post=.055;
  for(const x of [-1,0,1])for(const z of [-1,1]){const l=(r()-.5)*.14,H=h+.3+r()*.8;k.rod([x*w/2,-.3,z*d/2],[x*w/2+l,H,z*d/2+l*.6],post,timber(r),6,.045);}
  for(const y of [2.1,4.3,6.2]){
    for(const z of [-1,1])k.rod([-w/2-.35,y,z*d/2+.07*z],[w/2+.35,y+.05*(r()-.5),z*d/2+.07*z],.042,timber(r),5);
    for(const x of [-1,0,1]){k.rod([x*w/2+.06,y+.06,-d/2-.3],[x*w/2+.06,y+.06,d/2+.3],.038,timber(r),5);
      for(const z of [-1,1])k.rod([x*w/2,y-.05,z*d/2],[x*w/2,y+.11,z*d/2],.082,rope,6);}
  }
  for(const [y,z0] of [[2.17,.5],[4.37,.5]])for(let i=0;i<4;i++)k.block(w+.5-r()*.5,.045,.23,[(r()-.5)*.3,y+.05,d/2-.16-i*.26],timber(r),{wear:.008,seed:i});
  k.rod([-w/2,.2,d/2+.1],[w/2,2.1,d/2+.1],.036,timber(r),5);k.rod([w/2,2.2,d/2+.1],[-w/2,4.3,d/2+.1],.036,timber(r),5);
  for(const s of [-1,1])k.rod([.5+s*.21,-.2,d/2+1.05],[.5+s*.19,4.75,d/2+.12],.034,timber(r),5);
  for(let i=0;i<13;i++){const t=(i+.7)/13.5;k.rod([.27,lerp(-.2,4.75,t),lerp(d/2+1.05,d/2+.12,t)],[.73,lerp(-.2,4.75,t),lerp(d/2+1.05,d/2+.12,t)],.020,timber(r),4);}
  k.rod([-w/2-.2,h+.2,d/2+.1],[-w/2-.25,1.2,d/2+.35],.013,rope,4); // Hoist rope with a basket.
  k.turned([[.85,.17],[.90,.24],[1.18,.28],[1.20,.26],[1.02,.18]],9,{col:[.27,.18,.095],kind:KIND.wood},{shape:(t,y,q)=>[-w/2-.25+q*Math.sin(t),y,d/2+.35+q*Math.cos(t)]});
}
export function crate(k,{w=.95,h=.62,d=.62,seed=1}={}){
  const r=rng(seed);for(let i=0;i<4;i++)k.block(w-.04,h/4-.012,d-.04,[0,h*(i+.5)/4,0],timber(r),{wear:.008,seed:i});
  for(const x of [-1,1])for(const z of [-1,1])k.bar(.07,h+.02,.07,[x*(w/2-.03),h/2,z*(d/2-.03)],timber(r));
}
/** Dry thorn bush: bent twigs, drawn from both sides. */
export function shrub(k,{h=.9,seed=1,n=26}={}){
  const r=rng(seed*71),m={col:[.27,.205,.110],kind:KIND.leaf,crease:.1};
  for(let i=0;i<n;i++){
    const a=i*2.4+r(),l=h*(.55+r()*.55),out=l*(.35+r()*.65),b=[Math.sin(a)*.05,-.05,Math.cos(a)*.05],c=[Math.sin(a)*out*.55,l*.62,Math.cos(a)*out*.55],e=[Math.sin(a+.4*r())*out,l*(.86+r()*.25),Math.cos(a+.3)*out];
    const w=.013+.006*r(),s=[Math.cos(a)*w,0,-Math.sin(a)*w],t=mul(s,.75);
    both(k,add(b,s),sub(b,s),sub(c,t),add(c,t),m);k.tri(add(c,t),sub(c,t),e,m);k.tri(sub(c,t),add(c,t),e,m);
    for(let j=0;j<2;j++){const g=mix(c,e,.15+.5*r()),q=add(g,[(r()-.5)*.34*h,.20*h*r()+.04,(r()-.5)*.34*h]);k.tri(add(g,t),sub(g,t),q,m);k.tri(sub(g,t),add(g,t),q,m);}
  }
}
/** Broken block with sheared faces. */
export function rubble(k,{s=1,seed=1,flat=.7,cells=[1,1,1]}={}){
  const r=rng(seed*13+1);k.at(pose([0,0,0],r()*360,(r()-.5)*34,(r()-.5)*40),b=>b.at(([x,y,z])=>[x*(1+.22*y)+.18*z,y+x*.16*(r.k??1),z*(1-.18*x)],
    c=>c.block(s*(.9+r()*.5),s*flat*(.7+r()*.5),s*(.7+r()*.5),[0,0,0],stone(r,.4),{wear:.10*s,seed,bottom:true,cells})));
}
export {stone,chain,clamp,dot};
