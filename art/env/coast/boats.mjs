// Working boats of the harbour and the striped-sail sloop. Bow towards +X, waterline at y = 0.
import {Kit,lerp,m,step} from './kit.mjs';

const rail=m('#6b5138','wood'),tar=m('#2d2a28','wood'),deckWood=m('#8d7a60','wood'),iron=m('#3d4144','iron'),rope=m('#8f7d5c','rope');
const glass=light=>m('#27323a','window',light);

/** Lofted shell with a sheer line, flared bow, transom, inner bulwark and planked sole. */
export function hull(k,{L,B,D,keel=-.42,bands,sole=.24,top=rail,rake=.10,stern=.72}){
  const n=k.detail===2?12:k.detail?7:5;
  const half=u=>B/2*(u<.5?lerp(stern,1,Math.sin(Math.PI*u)):Math.max(.015,1-((u-.5)/.5)**2.35));
  const sheer=u=>D*(1+.10*(1-2*u)**2+.42*Math.max(0,u-.45)**1.6*2.2);
  const at=(u,y,s,inset=1)=>{const h=(y-keel)/(sheer(u)-keel),f=.42+.58*Math.pow(Math.max(0,h),.55);return [-L/2+L*u+L*rake*h*u**5,y,s*half(u)*f*inset];};
  for(const s of [-1,1]){
    let from=()=>keel;
    for(const [level,mat] of bands){
      const low=from,high=level===1?sheer:u=>Math.max(low(u)+.01,level<0?-level:sheer(u)*level);
      k.sheet((u,v)=>at(u,lerp(low(u),high(u),v),s),n,1,mat,(u,v)=>[u*L,lerp(low(u),high(u),v)],(u)=>[.25*u**3,.1,s]);from=high;
    }
    if(k.detail){
      k.sheet((u,v)=>at(u*.97,lerp(sheer(u)-sole,sheer(u),v),s,.94),n,1,m('#a49880','paint'),(u,v)=>[u*L,v*sole],[0,.1,-s]);
      k.tube(Array.from({length:n+1},(_,i)=>{const u=i/n,p=at(u,sheer(u)+.02,s,.985);return p;}),.045,top,5);
    }
  }
  k.sheet((u,v)=>{const p=at(u*.965,sheer(u*.965)-sole,1,.95);return [p[0],p[1],p[2]*(1-2*v)];},n,2,deckWood,(u,v)=>[u*L,v*B],[0,1,0]);
  const a=[keel,sheer(0)].map(y=>at(0,y,1)),b=[keel,sheer(0)].map(y=>at(0,y,-1));
  k.flat([a[0],b[0],b[1],a[1]],bands.at(-2)?.[1]??bands[0][1],[-1,0,0]);
  return {at,sheer,half,deck:u=>sheer(u)-sole};
}

function heap(k,at,r,h,mat,seed=1){
  const n=k.detail===2?9:6;
  k.sheet((u,v)=>{const a=u*2*Math.PI,q=v*(1+.16*Math.sin(3*a+seed)+.09*Math.sin(5*a-seed*2));return [at[0]+Math.cos(a)*r*q,at[1]+h*(1-v**1.7)*(1+.14*Math.sin(4*a+v*5+seed)),at[2]+Math.sin(a)*r*.8*q];},n,k.detail===2?4:2,mat,(u,v)=>[u*r*6,v*r],[0,1,0]);
}
export {heap};
export function crate(k,at,yaw=0,tone='#8a7352',fill){
  const mat=m(tone,'wood');const w=.62,h=.30,d=.42,c=Math.cos(yaw),s=Math.sin(yaw),p=(x,y,z)=>[at[0]+x*c+z*s,at[1]+y,at[2]-x*s+z*c];
  if(k.detail<2){k.box(w,h,d,p(0,h/2,0),mat,{yaw,bevel:0});k.flat([[-.27,-.17],[.27,-.17],[.27,.17],[-.27,.17]].map(([x,z])=>p(x,h+.004,z)),fill??m('#463a2b','wood'),[0,1,0]);return;}
  for(const y of [.055,.155,.255]){for(const z of [-1,1])k.box(w,.082,.018,p(0,y,z*d/2),mat,{yaw,bevel:0});for(const x of [-1,1])k.box(.018,.082,d,p(x*w/2,y,0),mat,{yaw,bevel:0});}
  k.flat([[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([x,z])=>p(x,fill?.22:.03,z)),fill??m('#5d4c36','wood'),[0,1,0]);
  for(const x of [-1,1])for(const z of [-1,1])k.box(.045,h,.045,p(x*(w/2-.03),h/2,z*(d/2-.03)),mat,{yaw,bevel:0});
}
export function float(k,at,r,mat){k.lathe([[0,-r],[r*.7,-r*.7],[r,0],[r*.7,r*.7],[r*.18,r*1.02],[r*.14,r*1.25],[0,r*1.28]],at,mat,9,{crease:1});}
export function coil(k,at,r,turns=4,mat=rope){
  const n=k.detail===2?12:7;
  for(let j=0;j<turns;j++)k.tube(Array.from({length:n},(_,i)=>{const a=2*Math.PI*i/n;return [at[0]+Math.cos(a)*(r-j%2*.04),at[1]+.03+.052*j,at[2]+Math.sin(a)*(r-j%2*.04)];}),.034,mat,4,{closed:true});
}

/** Small inshore boat with a wheelhouse forward or aft, a mast, and gear on deck. */
export function trawler(k,{L=8.4,B=2.9,D=.92,skin='#24405c',band='#d9d2c0',house=.62,houseTone='#d8d0bd',roof='#7a3a2a',mast=4.6,net='#41584c',lamp=.9}={}){
  const h=hull(k,{L,B,D,bands:[[-.10,m('#5c2d22','paint')],[-.17,m('#d9d2c0','paint')],[.80,m(skin,'paint')],[1,m(band,'paint')]]});
  const x=-L/2+L*house,y=h.deck(house),w=B*.52,l=L*.235,H=1.78,wall=m(houseTone,'paint');
  k.box(l,H,w,[x,y+H/2,0],wall,{bevel:k.detail===2?.04:0,taper:.95});
  k.box(l+.34,.09,w+.30,[x+.03,y+H+.03,0],m(roof,'paint'),{bevel:.035,bottom:true});
  const pane=(a,b,c,d,o)=>k.flat([a,b,c,d],glass(lamp),o),t=y+1.02,q=y+1.50;
  for(const s of [-1,1])for(const [a,b] of k.detail?[[-.42,-.06],[.02,.42]]:[[-.42,.42]]){const z=s*(w/2*.985+.012);pane([x+a*l,t,z],[x+b*l,t,z],[x+b*l,q,z-s*.02],[x+a*l,q,z-s*.02],[0,0,s]);}
  for(const [a,b] of k.detail?[[-.45,-.04],[.04,.45]]:[[-.45,.45]])pane([x+l/2*.985+.012,t,a*w],[x+l/2*.985+.012,t,b*w],[x+l/2*.96+.012,q,b*w],[x+l/2*.96+.012,q,a*w],[1,0,0]);
  if(k.detail){
    k.box(.03,1.45,.58,[x-l/2-.012,y+.76,w*.12],m('#6a5a44','wood'),{bevel:.008});
    k.lathe([[.07,0],[.07,.62],[.10,.64],[.10,.74],[0,.76]],[x-l*.3,y+H+.05,-w*.28],iron,7);
    k.bar([x-l/2,y+H+.32,w/2],[x+l/2,y+H+.32,w/2],.016,iron,4);k.bar([x-l/2,y+H+.32,-w/2],[x+l/2,y+H+.32,-w/2],.016,iron,4);
  }
  // Mast, boom and standing rigging.
  const mx=x-l/2-.55;
  k.tube([[mx,y,0],[mx,y+mast*.55,0],[mx-.05,y+mast,0]],t=>.07-.03*t,rail,7);
  k.bar([mx,y+1.35,0],[mx-L*.26,y+2.5,.18],.036,rail,6);
  k.lathe([[.0,0],[.055,.02],[.06,.13],[.0,.17]],[mx+.02,y+mast*.86,.09],m('#ffd79a','lamp',lamp),7,{crease:1});
  if(k.detail){
    const stay=(a,b)=>k.bar(a,b,.011,tar,3);
    stay([mx,y+mast*.96,0],h.at(.97,h.sheer(.97),1));for(const s of [-1,1])stay([mx,y+mast*.9,0],h.at(.28,h.sheer(.28),s));
    stay([mx,y+mast*.8,0],[mx-L*.26,y+2.5,.18]);
    // Winch drum, nets, boxes, floats and tyres.
    const u=.2,dy=h.deck(u);
    heap(k,[-L/2+L*.17,dy,.1],.72,.52,m(net,'rope'),2);
    for(let i=0;i<k.detail+1;i++)crate(k,[-L/2+L*.33+.1*i,dy+(i===2?.3:0),(i===1?-.62:.30)-.12*i],.2*i,i%2?'#7f8a86':'#93805c');
    for(const [a,b,c] of [[.10,.55,.5],[.13,.42,-.6],[.24,.1,.85]])float(k,[-L/2+L*a,dy+.62*b,c*B*.36],.13,m('#c08a38','paint'));
    k.lathe([[.30,-.5],[.30,-.46],[.12,-.44],[.12,.44],[.30,.46],[.30,.5]],[mx-.75,dy+.42,0],iron,10,{axis:[0,0,1]});
    for(const s of [-1,1])for(const a of k.detail===2?[.22,.42,.62]:[.3,.6])if(k.detail===2||s>0){const p=h.at(a,h.sheer(a)-.36,s);k.tube(Array.from({length:k.detail===2?9:6},(_,i,q=k.detail===2?9:6)=>{const t=2*Math.PI*i/q;return [p[0]+Math.cos(t)*.21,p[1]+Math.sin(t)*.21,p[2]+s*.07];}),.075,m('#1f2021','iron'),5,{closed:true});}
    const bow=h.at(.94,h.sheer(.94),0);k.lathe([[.06,0],[.06,.18],[.10,.2],[0,.22]],[bow[0]-.25,h.deck(.92),0],iron,6);
    if(k.detail===2)coil(k,[L*.30,h.deck(.82),.05],.24,3);
  }
}

export function skiff(k,{L=5.2,B=1.8,D=.58,skin='#e0d8c6',band='#2f5a52',mast=true,lamp=.8}={}){
  const h=hull(k,{L,B,D,sole:.36,keel:-.28,bands:[[-.07,m('#4f2b22','paint')],[.78,m(skin,'paint')],[1,m(band,'paint')]]});
  for(const u of [.22,.46,.70])k.box(.26,.04,h.half(u)*1.8,[-L/2+L*u,h.sheer(u)-.13,0],deckWood,{bevel:.01,bottom:true});
  if(mast){
    k.tube([[L*.12,h.deck(.6),0],[L*.10,3.9,0]],t=>.05-.02*t,rail,6);
    // Sail furled along the yard.
    k.tube([[-L*.36,1.32,.05],[-L*.18,1.30,.02],[-L*.02,1.38,0],[L*.10,1.52,0]],t=>.05+.075*Math.sin(Math.PI*t),m('#b9a78a','flag'),7);
    k.bar([-L*.40,1.24,.05],[L*.12,1.42,0],.03,rail,5);
    if(k.detail)for(const s of [-1,1])k.bar([L*.10,3.6,0],h.at(.48,h.sheer(.48),s),.010,tar,3);
    k.lathe([[0,0],[.05,.02],[.05,.12],[0,.16]],[L*.11,2.7,.07],m('#ffd79a','lamp',lamp),6,{crease:1});
  }else if(k.detail)for(const s of [-1,1])k.tube([[-L*.34,h.sheer(.3)-.06,s*.18],[L*.30,h.sheer(.8)-.10,s*.26]],.022,deckWood,5);
  if(k.detail){coil(k,[L*.24,h.deck(.78)+.03,0],.17,3);heap(k,[-L*.30,h.deck(.2),0],.42,.30,m('#6d5b3e','rope'),4);
    for(const s of [-1,1]){const p=h.at(.5,h.sheer(.5)-.24,s);k.lathe([[0,-.17],[.075,-.12],[.085,.1],[.03,.17],[0,.18]],[p[0],p[1],p[2]+s*.07],m('#d8d2c2','paint'),7,{crease:1});}}
}

/** The striped sloop everyone knows from the old map, lofted again from the same lines. */
export function sloop(k,{striped=true}={}){
  const h=hull(k,{L:6.8,B:2.2,D:.70,keel:-.32,sole:.10,rake:.06,stern:.60,top:m('#5b3426','wood'),
    bands:[[-.10,m('#1b3547','paint')],[.72,m('#efdcb4','paint')],[.90,m('#19506e','paint')],[1,m('#5b3426','wood')]]});
  k.box(2.3,.42,1.15,[-.55,h.sheer(.42)+.12,0],m('#8a5a3a','wood'),{bevel:.09});
  k.box(2.45,.05,1.26,[-.55,h.sheer(.42)+.35,0],m('#efe2c4','paint'),{bevel:.02});
  for(const s of [-1,1])for(const x of [-1.2,-.55,.1])k.flat([[x-.2,.84,s*.585],[x+.2,.84,s*.585],[x+.2,1.0,s*.585],[x-.2,1.0,s*.585]],glass(.8),[0,0,s]);
  const mast=[.12,.6,0],top=[.10,6.95,0];
  k.tube([mast,top],t=>.06-.025*t,rail,7);k.bar([.07,1.45,0],[-2.95,1.32,.34],.05,rail,6);
  if(k.detail){for(const s of [-1,1])k.bar([.12,5.9,0],h.at(.5,h.sheer(.5),s),.012,tar,3);k.bar([.12,6.8,0],h.at(.99,h.sheer(.99),0),.012,tar,3);k.bar([.12,6.9,0],h.at(.01,h.sheer(0),0),.012,tar,3);
    for(let i=0;i<6;i++)for(const s of [-1,1]){const p=h.at(.14+.14*i,h.sheer(.14+.14*i),s,.97);k.bar(p,[p[0],p[1]+.36,p[2]],.014,iron,3);}}
  const cloth=m('#f4e6c6',striped?'sail':'flag'),nu=k.detail?7:4,nv=k.detail?11:6;
  k.sheet((u,v)=>{const w=2.85*(1-v**1.34)+.06;return [.03-u*w,1.56+4.95*v-.14*u*(1-v),w*(.14*u+.18*Math.sin(Math.PI*u)*(.64+.36*Math.sin(Math.PI*v)))];},nu,nv,cloth,(u,v)=>[u,v],[0,0,1],true);
  k.sheet((u,v)=>{const w=2.79*(1-v)+.046;return [.46-.13*v+u*w,1.30+4.2*v-.255*u*(1-v),.09+w*(.03+.21*Math.sin(Math.PI*u))];},nu,nv,cloth,(u,v)=>[u,v],[0,0,1],true);
  k.sheet((u,v)=>[.10-u*.95,6.80-(1-u*.85)*.34*v,.03+.09*Math.sin(u*5)],4,1,m('#b5522c','flag'),(u,v)=>[u,v],[0,0,1],true);
  k.lathe([[0,0],[.07,.02],[.07,.15],[0,.2]],[.12,6.95,0],m('#ffd79a','lamp',.9),6,{crease:1});
  k.lathe([[0,0],[.06,.02],[.06,.13],[0,.17]],[-2.7,h.sheer(.1)+.45,0],m('#ffd79a','lamp',.8),6,{crease:1});
}
export const make=(fn,detail,options)=>{const k=new Kit(detail);fn(k,options);return k;};
export {step};
