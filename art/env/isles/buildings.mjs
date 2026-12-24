// Masonry, roofs, lanterns, banners and the sky boat. An invented style: honey-pale stone with a
// scrolled wind motif, deep blue tiles with swept corners, warm timber.
import {cross,lerp,paint,seeded,sub} from './kit.mjs';

export const stone=paint('#d3c4a2'),pale=paint('#e3d6b8'),worn=paint('#b5a582'),deep=paint('#8f8468');
const tile=paint('#335f8e','tile'),ridge=paint('#d9c79c'),timber=paint('#87573a','timber'),beam=paint('#6b4430','timber'),plaster=paint('#efe2c6','plaster');
const gold=paint('#c79a45','gold'),pane=paint('#ffc46a','window',.8),paper=paint('#ffcf86','paper',.9),rope=paint('#cdbb90','rope');
const cloth=(hex,sway=1)=>paint(hex,'cloth',0,sway);
export const DYE={ochre:'#d79a35',azure:'#2f62a8',cream:'#e9dcb8',teal:'#2c7486'};

// ---- Bridge --------------------------------------------------------------------------
export const BAY=3.26;
/** One bay of the balustrade along X, seen from +Z and -Z: plinth, pierced panel, coping, post. */
export function balustrade(k){
  const L=BAY,h=.86,open=(cx,w,hh)=>[[cx-w,-hh*.55],[cx-w*.45,-hh],[cx+w*.45,-hh],[cx+w,-hh*.55],[cx+w,hh*.35],[cx,hh],[cx-w,hh*.35]].map(([x,y])=>[x,y+.46]);
  if(k.lod===2){ // A grazing line of coping and posts is all that reads beyond the second island.
    k.box(L,.62,.17,[0,.46,0],stone,{bevel:0});k.box(L,.17,.50,[0,.075,0],worn,{bevel:0});k.box(L-.46,.15,.44,[0,h-.02,0],pale,{bevel:0});k.box(.46,1.16,.52,[-L/2,.57,0],stone,{bevel:0});return;
  }
  k.box(L-.46,.17,.50,[0,.075,0],worn,{bevel:.03});
  const holes=[-.98,0,.98].map(x=>open(x,.36,.215));
  k.slab([[-L/2+.2,.15],[L/2-.2,.15],[L/2-.2,.76],[-L/2+.2,.76]],k.far?.14:.17,[0,0,0],stone,{holes,bevel:0});
  k.box(L-.46,.15,.44,[0,h-.02,0],pale,{bevel:.04,bottom:!k.far});
  k.box(.46,1.02,.52,[-L/2,.50,0],stone,{bevel:.045});
  k.lathe([[.33,0],[.33,.07],[.20,.15],[.13,.27],[0,.33]],[-L/2,1.01,0],pale,k.far?4:8,{facet:true,turn:Math.PI/(k.far?4:8)});
  if(k.far)return;
  for(const s of [-1,1]){ // Sunk panel and scroll on both faces of the post.
    k.slab([[-.13,.24],[.13,.24],[.13,.70],[0,.80],[-.13,.70]],.03,[-L/2,0,s*.265],worn,{bevel:.012,faces:[s]});
  }
}
/** Lantern post that takes the place of a finial: a paper-lit stone house on the parapet. */
export function lantern(k){
  const o={facet:true,turn:Math.PI/4};
  if(k.lod===2){
    k.box(.50,1.14,.54,[0,.57,0],stone,{bevel:0});k.box(.66,.14,.66,[0,1.21,0],pale,{bevel:0});k.box(.42,.44,.42,[0,1.5,0],paper,{bevel:0});
    k.lathe([[.66,1.76],[.10,2.06],[.0,2.34]],[0,0,0],paint('#a99a78'),4,o);return;
  }
  k.box(.66,.24,.70,[0,.10,0],worn,{bevel:.04});k.box(.50,.96,.54,[0,.66,0],stone,{bevel:.045});
  if(!k.far)for(const s of [-1,1])k.slab([[-.14,.36],[.14,.36],[.14,.86],[0,.98],[-.14,.86]],.03,[0,0,s*.275],worn,{bevel:.012,faces:[s]});
  k.lathe([[.38,1.12],[.50,1.20],[.50,1.27],[.36,1.29]],[0,0,0],pale,4,o);
  const y=1.28,h=.44,r=.205;
  for(const s of [-1,1]){
    k.quad([-r,y,s*r],[r,y,s*r],[r,y+h,s*r],[-r,y+h,s*r],paper,[[-r,0],[r,0],[r,h],[-r,h]],[0,0,s]);
    k.quad([s*r,y,-r],[s*r,y,r],[s*r,y+h,r],[s*r,y+h,-r],paper,[[-r,0],[r,0],[r,h],[-r,h]],[s,0,0]);
    if(!k.far)for(const t of [-1,1])k.box(.075,h,.075,[s*.215,y+h/2,t*.215],stone,{bevel:.012});
  }
  if(!k.far)for(const s of [-1,1]){k.box(.36,.05,.03,[0,y+.21,s*.215],stone,{bevel:0,bottom:true});k.box(.03,.05,.36,[s*.215,y+.21,0],stone,{bevel:0,bottom:true});}
  // Swept roof: eaves lift at the four corners.
  const n=k.far?2:4;
  for(let q=0;q<4;q++){
    const a=q*Math.PI/2,c=Math.cos(a),s=Math.sin(a),R=(x,yy,z)=>[x*c+z*s,yy,-x*s+z*c],f=(u,v)=>{const e=2*u-1,w=lerp(.47,.09,v);return R(e*w,y+h+.03+.30*(.45*v+.55*v*v)+.09*Math.abs(e)**3*(1-v)**2,w);};
    k.sheet(f,n,k.far?1:3,paint('#a99a78'),(u,v)=>[(u-.5)*.9,v*.5],R(0,1,.6));
    k.sheet((u,v)=>{const p=f(u,0);return [p[0]*(1-.03*(1-v)),p[1]-.055*(1-v),p[2]*(1-.03*(1-v))];},n,1,ridge,(u,v)=>[u,v],R(0,0,1));
    if(!k.far)k.quad(R(-.44,y+h+.0,.44),R(.44,y+h+.0,.44),R(.2,y+h-.01,.2),R(-.2,y+h-.01,.2),paint('#b8a47c','stone',.35),undefined,[0,-1,0]);
  }
  k.lathe([[.10,0],[.12,.05],[.06,.10],[.075,.17],[0,.27]],[0,y+h+.31,0],pale,k.far?4:7);
}
/** Mast with a long banner on the outer side, a wind vane on top. */
export const mast=(dye,trim)=>k=>{
  const n=[7,5,4][k.lod],H=8.1;
  k.box(.62,.5,.62,[0,-.05,0],worn,{bevel:.05});k.lathe([[.27,.2],[.24,.42],[.13,.52]],[0,0,0],stone,n);
  k.lathe([[.105,.45],[.09,4],[.062,H]],[0,0,0],timber,n);
  if(!k.far)for(const y of [.62,3.0,6.95])k.lathe([[.115,y],[.128,y+.05],[.112,y+.10]],[0,0,0],gold,n);
  k.sweep([[-.18,7.1,0],[.55,7.18,0],[1.32,7.10,0]],.075,.075,timber,{sides:k.far?3:5});
  if(!k.far){k.lathe([[0,-.10],[.055,0],[0,.10]],[1.34,7.13,0],gold,6);k.sweep([[0,6.35,0],[.5,6.75,0],[.85,7.12,0]],.04,.04,timber,{sides:4});}
  // The cloth falls from the arm; a forked hem and three hues across.
  const W=1.02,x0=.20,D=4.5,nu=[4,2,2][k.lod],nv=[11,6,4][k.lod],m=cloth(dye);
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
    const at=(a,b)=>{const u=a/nu,v=b/nv,hem=D*(1-.10*Math.cos((u-.5)*6.283)*0-.13*(1-Math.abs(u-.5)*2));return {p:[x0+u*W,7.02-v*hem,.05*Math.sin(u*5+v*3)*v],uv:[u*W,v*hem],s:v};};
    const q=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)];
    for(const s of [1,-1])for(const t of s>0?[[0,2,1],[0,3,2]]:[[0,1,2],[0,2,3]])for(const e of t)k.vertex([q[e].p[0],q[e].p[1],q[e].p[2]+s*.004],[0,0,s],{...m,sway:q[e].s**1.3,light:trim},q[e].uv);
  }
  // Vane: a crescent of brass and a small tail.
  k.lathe([[.03,0],[.05,.06],[.03,.12]],[0,H-.02,0],gold,k.far?4:6);
  if(!k.far)k.slab([[0,0],[.34,.10],[.62,.02],[.50,.20],[.26,.30],[0,.26],[-.30,.34],[-.20,.13]],.03,[0,H+.10,0],gold,{yaw:.5});
};
/** A sagging line with small pennants. `ends` are world points. */
export function streamer(k,a,b,{sag=.9,step=.95,hues=[DYE.ochre,DYE.cream,DYE.azure]}={}){
  const l=Math.hypot(...sub(b,a)),n=Math.max(4,Math.round(l/2.2)),at=t=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t)-sag*4*t*(1-t),lerp(a[2],b[2],t)],d=sub(b,a).map(v=>v/l);
  k.sweep(Array.from({length:n+1},(_,i)=>at(i/n)),.035,.035,{...rope,sway:.0},{sides:3,cap:false});
  const flags=Math.round(l/step);
  for(let i=1;i<flags;i++){
    const p=at(i/flags),h=.42+.10*Math.sin(i*2.3),w=.17,c={...cloth(hues[i%hues.length]),light:0},side=cross(d,[0,1,0]);
    for(const s of [1,-1]){const n1=side.map(v=>v*s),v=[[-w,0,0],[w,0,0],[0,-h,1]].map(([x,y,q])=>({p:[p[0]+d[0]*x+side[0]*s*.004,p[1]+y,p[2]+d[2]*x+side[2]*s*.004],s:q}));
      for(const e of s>0?[0,2,1]:[0,1,2])k.vertex(v[e].p,n1,{...c,sway:v[e].s*.55},[4+v[e].p[0]*0,v[e].s]);}
  }
}

// ---- Roofs and halls -----------------------------------------------------------------
/** Hipped roof with swept corners. A,B: eave half sizes; a: half ridge; rise above y. */
function roof(k,{A,B,a=0,b=0,y,rise,lift=.5,seg=6,over=.24}){
  const n=k.lod===2?3:k.far?Math.max(3,Math.round(seg*.6)):seg,m=[4,2,1][k.lod],h=(s,v)=>y+rise*(.52*v+.48*v*v)+lift*Math.abs(s)**3*(1-v)**1.8;
  const front=t=>(u,v)=>{const s=2*u-1;return [s*lerp(A,a,v),h(s,v),t*(lerp(B,b,v)-.06*B*(1-s*s)*(1-v))];},side=t=>(u,v)=>{const s=2*u-1;return [t*(lerp(A,a,v)-.06*A*(1-s*s)*(1-v)),h(s,v),s*lerp(B,b,v)];};
  const l=Math.hypot(B-b,rise);
  for(const t of [-1,1])for(const [f,out,wide] of [[front(t),[0,1,t*.6],A],[side(t),[t*.6,1,0],B]]){
    k.sheet(f,n,m,tile,(u,v)=>[(2*u-1)*lerp(wide,wide===A?a:b,v),v*l],out);
    const low=(u,v)=>{const p=f(u,0),q=1-.10*(1-v);return [p[0]*q,p[1]-over*(1-v),p[2]*q];};
    k.sheet(low,n,1,ridge,(u,v)=>[(2*u-1)*wide,v*.2],[out[0],0,out[2]]);
    k.sheet((u,v)=>{const p=f(u,0),q=.90-.38*v;return [p[0]*q,p[1]-over+(y-p[1]+over*.4)*v,p[2]*q];},n,1,beam,(u,v)=>[(2*u-1)*wide,v],[0,-1,0]);
  }
  if(k.lod<2)for(const s of [-1,1])for(const t of [-1,1]){ // Hip ribs run out into upturned ears.
    const f=front(t),path=Array.from({length:k.far?4:7},(_,i)=>{const v=1-i/(k.far?3:6),p=f(s>0?1:0,v);return [p[0],p[1]-.03,p[2]];});const e=path.at(-1),q=path.at(-2);
    path.push([e[0]+(e[0]-q[0])*.35,e[1]+.22*lift+.06,e[2]+(e[2]-q[2])*.35]);k.sweep(path,.20,.17,ridge);
  }
  if(a>.05)k.sweep([[-a-.15,y+rise-.02+.12,0],[0,y+rise-.02,0],[a+.15,y+rise-.02+.12,0]],.26,.28,ridge);
  if(k.lod<2)k.lathe([[.17,0],[.20,.10],[.10,.24],[.13,.38],[0,.66]],[0,y+rise+.12,0],gold,k.far?4:8);
}
const post=(k,x,z,y,h,r=.13)=>{k.box(r*3,.18,r*3,[x,y+.07,z],pale,{bevel:.02});k.lathe([[r*1.05,y+.1],[r,y+h*.5],[r*.9,y+h]],[x,0,z],timber,k.far?5:8);};
/** Open garden pavilion on a stone plinth with a bench rail. */
export function pavilion(k){
  const w=2.5,d=2.1,H=2.75;
  k.box(2*w+1.3,.42,2*d+1.3,[0,.06,0],worn,{bevel:.05});k.box(2*w+.8,.20,2*d+.8,[0,.36,0],pale,{bevel:.04});
  for(let i=0;i<3;i++)k.box(1.7,.16,.36,[0,.30-.15*i,d+.78+.32*i],stone,{bevel:.025});
  for(const x of [-w,-w/3,w/3,w])for(const z of [-d,d])post(k,x,z,.45,H);for(const x of [-w,w])post(k,x,0,.45,H);
  for(const z of [-d,d]){k.box(2*w+.5,.20,.15,[0,.45+H-.1,z],beam,{bevel:.015,bottom:true});k.box(2*w+.2,.10,.11,[0,.45+H-.52,z],timber,{bevel:0,bottom:true});}
  for(const x of [-w,w]){k.box(.15,.20,2*d+.5,[x,.45+H-.1,0],beam,{bevel:.015,bottom:true});k.box(.11,.10,2*d+.2,[x,.45+H-.52,0],timber,{bevel:0,bottom:true});}
  const rail=(x,z,l,yaw)=>{k.box(l,.10,.30,[x,.92,z],timber,{yaw,bevel:.02,bottom:true});if(!k.far)for(let i=0;i<Math.round(l/.7);i++){const o=(i+.5)*.7-l/2;k.box(.05,.42,.05,[x+Math.cos(yaw)*o,.68,z-Math.sin(yaw)*o],beam,{yaw,bevel:0});}};
  rail(0,-d,2*w,0);rail(-w,0,2*d,Math.PI/2);rail(w,0,2*d,Math.PI/2);for(const s of [-1,1])rail(s*w*.67,d,w*.66,0);
  k.lathe([[.55,.45],[.42,.52],[.20,.56],[.16,.95],[.55,1.0],[.55,1.07],[0,1.09]],[0,0,0],stone,k.far?6:10);
  k.box(.30,.42,.30,[0,H-.2,0],paper,{bevel:.03,bottom:true});k.lathe([[.02,0],[.02,.5]],[0,H,0],gold,4);
  roof(k,{A:w+1.15,B:d+1.15,a:.9,y:.45+H,rise:1.75,lift:.52,seg:7});
}
/** A lived-in hall: plastered bays between posts, lit windows, one or two roofs. */
export const hall=({w=3.4,d=2.6,h=2.6,tiers=1,base=.5,rise=2.1})=>k=>{
  k.box(2*w+.8,base+.5,2*d+.8,[0,(base-.5)/2,0],worn,{bevel:.05});
  let y=base,W=w,D=d,H=h;
  for(let t=0;t<tiers;t++){
    k.box(2*W-.1,H,2*D-.1,[0,y+H/2,0],plaster,{bevel:0});
    const bays=Math.max(2,Math.round(W*1.1)),door=t===0;
    for(const s of [-1,1]){
      for(let i=0;i<=bays;i++)k.box(.18,H,.18,[lerp(-W,W,i/bays),y+H/2,s*D],timber,{bevel:0});
      for(const [yy,hh] of [[y+H-.12,.24],[y+.14,.28]])k.box(2*W+.2,hh,.14,[0,yy,s*D],beam,{bevel:0});
      for(let i=0;i<bays;i++){
        const a=lerp(-W,W,(i+.5)/bays),v=W/bays-.24,open=door&&s>0&&i===(bays>>1);if(k.far&&s<0)continue;
        const lo=open?.30:H*.36,hi=H*.80,z=s*(D+.012);
        k.quad([a-v,y+lo,z],[a+v,y+lo,z],[a+v,y+hi,z],[a-v,y+hi,z],{...pane,light:.55+.4*((i*7+t*3)%3)/2},[[-v,0],[v,0],[v,hi-lo],[-v,hi-lo]],[0,0,s]);
      }
      const x=s*(W+.012);k.quad([x,y+H*.36,-D*.55],[x,y+H*.36,D*.55],[x,y+H*.80,D*.55],[x,y+H*.80,-D*.55],{...pane,light:.7},[[-D*.55,0],[D*.55,0],[D*.55,H*.44],[-D*.55,H*.44]],[s,0,0]);
    }
    const last=t===tiers-1,A=W+.95,B=D+.95;
    roof(k,{A,B,a:last?Math.max(0,W-D*.6):W*.66,b:last?0:D*.66,y:y+H,rise:last?rise:1.15,lift:.45,seg:7});
    y+=H+.95;W*=.70;D*=.70;H*=.78;
  }
};
/** Slim tower with three roofs, for the far terraces. */
export function tower(k){
  k.box(3.8,1.2,3.8,[0,.2,0],worn,{bevel:.06});let y=.8,w=1.55,h=2.6;
  for(let t=0;t<3;t++){
    k.box(2*w,h,2*w,[0,y+h/2,0],plaster,{bevel:0});
    for(const s of [-1,1])for(const u of [-1,1])k.box(.2,h,.2,[s*w,y+h/2,u*w],timber,{bevel:0});
    for(const [q,out] of [[[0,1],[0,0,1]],[[1,0],[1,0,0]],[[-1,0],[-1,0,0]]]){const v=w*.45,c=(a,b)=>q[0]?[q[0]*(w+.02),b,a]:[a,b,w+.02];k.quad(c(-v,y+h*.35),c(v,y+h*.35),c(v,y+h*.8),c(-v,y+h*.8),pane,[[-v,0],[v,0],[v,h*.45],[-v,h*.45]],out);}
    roof(k,{A:w+.95,B:w+.95,a:t<2?w*.7:0,b:t<2?w*.7:0,y:y+h,rise:t<2?.95:2.3,lift:.42,seg:5});y+=h+.8;w*=.80;h*=.86;
  }
}

/** Roadside shrine: a stone niche with its own small light. */
export function shrine(k){
  k.box(1.5,.35,1.2,[0,.08,0],worn,{bevel:.05});k.box(.95,.9,.75,[0,.68,0],stone,{bevel:.04});
  k.quad([-.25,.42,.385],[.25,.42,.385],[.25,.95,.385],[-.25,.95,.385],paper,[[-.25,0],[.25,0],[.25,.5],[-.25,.5]],[0,0,1]);
  roof(k,{A:.85,B:.75,a:.25,y:1.12,rise:.55,lift:.18,seg:4,over:.08});
}

// ---- Gates ---------------------------------------------------------------------------
/** The moon gate: a ring of dressed blocks between two tiled wing walls. Origin on the bridge axis. */
export const MOON={r:5.15,R:6.55,y:4.75};
export function moonGate(k){
  const {r,R,y}=MOON,n=26,D=1.9;
  for(let i=0;i<n;i++){
    const a=(i+.02)/n*6.2832-Math.PI/2+Math.PI/n,b=(i+.98)/n*6.2832-Math.PI/2+Math.PI/n,P=(t,q)=>[Math.cos(t)*q,y+Math.sin(t)*q];if(Math.max(P(a,R)[1],P(b,R)[1])<-.3)continue;
    const key=i%2,q=R+(key?.10:0),m=(a+b)/2;k.slab([P(a,r),P(m,r),P(b,r),P(b,q),P(m,q),P(a,q)],D+(key?.16:0),[0,0,0],key?pale:stone,{bevel:.05,faces:[1]});
  }
  for(const s of [-1,1]){ // Two raised mouldings on the side that is seen.
    const arc=q=>Array.from({length:29},(_,i)=>{const t=lerp(-1.18,Math.PI+1.18,i/28);return [Math.cos(t)*q,y+Math.sin(t)*q,D/2+.03];});
    if(s>0)for(const [q,w] of [[r+.34,.16],[R-.30,.13]]){const p=arc(q);for(let i=0;i<28;i++){const c=(o,z)=>j=>{const v=p[j],l=Math.hypot(v[0],v[1]-y);return [v[0]*(1+o/l),y+(v[1]-y)*(1+o/l),v[2]+s*z];};
      const A=c(-w/2,0),B=c(-w*.25,.09),C=c(w*.25,.09),E=c(w/2,0);for(const [u,v] of [[A,B],[B,C],[C,E]])k.quad(u(i),u(i+1),v(i+1),v(i),ridge,undefined,[0,0,s]);}}
    k.box(3.1,1.5,3.0,[s*6.25,.55,0],worn,{bevel:.10});k.box(2.6,.8,2.5,[s*6.35,1.65,0],stone,{bevel:.08});
    // Wing wall with a tiled coping and an end pillar.
    k.box(6.4,3.5,.8,[s*10.3,1.5,0],plaster,{bevel:0});k.box(6.4,.7,1.1,[s*10.3,.15,0],worn,{bevel:.05});
    for(const t of [-1,1])k.sheet((u,v)=>[s*10.3+(u-.5)*6.8,3.2+.62*v,t*(.95-.90*v)],4,1,tile,(u,v)=>[(u-.5)*6.8,v],[0,1,t]);k.sweep([[s*6.9,3.78,0],[s*13.7,3.78,0]],.24,.22,ridge);
    k.box(1.3,5.0,1.3,[s*13.7,2.2,0],stone,{bevel:.08});k.lathe([[.95,0],[1.1,.15],[1.1,.3],[.5,.65],[.35,1.1],[0,1.7]],[s*13.7,4.6,0],pale,8,{facet:true,turn:Math.PI/8});
  }
  // Crown of the ring: a small blue roof and a brass sun-wheel vane.
  k.place(0,y+R+.05,0,0,q=>roof(q,{A:2.5,B:1.7,a:1.2,y:.15,rise:1.0,lift:.5,seg:6}));k.box(3.4,.5,2.2,[0,y+R-.02,0],pale,{bevel:.05});
}
/** The gatehouse behind the player: battered pylons, a timber gallery and a double roof. Faces +Z. */
export function gatehouse(k){
  for(const s of [-1,1]){
    k.box(4.0,1.0,4.6,[s*4.9,.3,0],worn,{bevel:.10});k.box(2.8,5.2,3.4,[s*4.82,3.4,0],deep,{bevel:0});
    for(let i=0;i<5;i++){const w=3.5-.13*i;k.box(w,1.0,4.1-.12*i,[s*(4.86-.02*i),1.28+i*1.0,0],i%2?stone:pale,{bevel:.06});}
    for(const f of [-1,1]){k.slab([[-.62,0],[.62,0],[.62,2.1],[0,2.7],[-.62,2.1]],.16,[s*4.86,1.7,f*2.05],worn,{bevel:.05,faces:[f]});k.box(.42,.62,.40,[s*4.86,2.7,f*2.22],paper,{bevel:.03,bottom:true});k.box(.6,.10,.56,[s*4.86,3.06,f*2.22],beam,{bevel:0,bottom:true});}
  }
  // Segmental arch between the pylons.
  const n=9,R=3.9,cy=2.4;for(let i=0;i<n;i++){const t=q=>lerp(.72,Math.PI-.72,q/n),P=(a,r)=>[Math.cos(a)*r,cy+Math.sin(a)*r];k.slab([P(t(i+.03),R),P(t(i+.97),R),P(t(i+.97),R+.85),P(t(i+.03),R+.85)],3.6,[0,0,0],i===4?pale:stone,{bevel:.05});}
  k.box(13.4,.55,4.9,[0,6.55,0],pale,{bevel:.06,bottom:true});k.box(12.6,.30,4.4,[0,6.95,0],beam,{bevel:.03,bottom:true});
  const y=7.1,W=5.6,D=1.75,H=2.3;k.box(2*W-.1,H,2*D-.1,[0,y+H/2,0],plaster,{bevel:0});
  for(const s of [-1,1]){for(let i=0;i<=8;i++)k.box(.2,H,.2,[lerp(-W,W,i/8),y+H/2,s*D],timber,{bevel:0});k.box(2*W+.3,.26,.2,[0,y+H-.13,s*D],beam,{bevel:0});
    for(let i=0;i<8;i++){const a=lerp(-W,W,(i+.5)/8),z=s*(D+.02);k.quad([a-.5,y+.75,z],[a+.5,y+.75,z],[a+.5,y+1.9,z],[a-.5,y+1.9,z],{...pane,light:i%3?.8:.35},[[-.5,0],[.5,0],[.5,1.15],[-.5,1.15]],[0,0,s]);}
    k.box(2*W+1.6,.09,.09,[0,y+.62,s*(D+.62)],timber,{bevel:0,bottom:true});for(let i=0;i<=12;i++)k.box(.08,.62,.08,[lerp(-W-.7,W+.7,i/12),y+.31,s*(D+.62)],timber,{bevel:0});
  }
  roof(k,{A:W+1.5,B:D+1.6,a:W*.72,b:D*.55,y:y+H,rise:1.35,lift:.75,seg:9});
  k.box(2*W*.68,1.1,2*D*.5,[0,y+H+1.6,0],plaster,{bevel:0});roof(k,{A:W*.72+1.0,B:D*.5+1.35,a:W*.52,y:y+H+2.1,rise:1.9,lift:.7,seg:8});
}

// ---- Footbridge and landing ----------------------------------------------------------
/** Humped stone footbridge along -X..+X with an arch below and rope rails. Length 2*h. */
export const footbridge=(half,wide=2.1)=>k=>{
  const top=x=>.42*(1-(x/half)**2)-.02,n=k.far?6:8,under=x=>top(x)-.45-1.9*Math.max(0,(Math.abs(x)/half-.12)/.88)**2.2;
  for(let i=0;i<n;i++){
    const a=lerp(-half,half,(i+.02)/n),b=lerp(-half,half,(i+.98)/n),w=wide/2;
    const T=(x,z)=>[x,top(x),z],m=i%2?pale:stone,e=w-.10;for(const [p,q] of [[-e,0],[0,e]])k.quad(T(a,p),T(b,p),T(b,q),T(a,q),m,[[a,p],[b,p],[b,q],[a,q]],[0,1,0]);
    for(const s of [-1,1]){
      const z=s*(w+.14),c=[a,b];k.quad([a,top(a)+.14,z],[b,top(b)+.14,z],[b,under(b),z],[a,under(a),z],i%2?stone:worn,[[a,top(a)],[b,top(b)],[b,under(b)],[a,under(a)]],[0,0,s]);
      k.quad([a,top(a)+.14,s*(w-.10)],[b,top(b)+.14,s*(w-.10)],[b,top(b)+.14,z],[a,top(a)+.14,z],pale,undefined,[0,1,0]);k.quad(...c.map(x=>[x,top(x)+.14,s*(w-.10)]),...c.reverse().map(x=>[x,top(x),s*(w-.10)]),worn,undefined,[0,0,-s]);
      if(!k.far&&i%4===1){const hang=.5+.5*Math.sin(i*2.1+s);k.slab([[-.17,0],[.17,0],[.12,-.35-.6*hang],[0,-.6-.75*hang],[-.12,-.35-.6*hang]],.20,[(a+b)/2,under((a+b)/2)+.05,s*(w+.02)],worn,{bevel:.03});}
    }
    k.quad([a,under(a),-w-.14],[b,under(b),-w-.14],[b,under(b),w+.14],[a,under(a),w+.14],deep,undefined,[0,-1,0]);
  }
  for(const s of [-1,1]){
    const xs=[-half*.94,-half*.32,half*.32,half*.94],z=s*(wide/2+.02);
    for(const x of xs){k.lathe([[.085,-.05],[.075,.95],[.10,.99],[0,1.10]],[x,top(x)+.1,z],timber,k.far?4:7);}
    for(let i=0;i<3;i++){const p=t=>{const x=lerp(xs[i],xs[i+1],t);return [x,lerp(top(xs[i]),top(xs[i+1]),t)+.98-.22*4*t*(1-t),z];};k.sweep([0,.25,.5,.75,1].map(p),.05,.05,rope,{sides:k.far?3:5,cap:false});}
  }
};
/** Timber jetty with bollards, along +Z. */
export function jetty(k){
  for(let i=0;i<14;i++)k.box(2.2+.12*Math.sin(i*4.1),.08,.36,[.04*Math.sin(i*2.7),.0,.2+i*.385],i%3?timber:beam,{bevel:.012,bottom:true});
  for(const s of [-1,1]){k.box(.16,.2,5.5,[s*.85,-.14,2.7],beam,{bevel:0,bottom:true});for(const z of [.5,2.8,5.1])k.lathe([[.13,-2.0],[.12,.72],[.16,.76],[.14,.90],[0,.95]],[s*1.02,0,z],beam,7);
    k.sweep([.5,1.6,2.8].map((z,i)=>[s*1.02,.62-(i===1?.2:0),z]),.05,.05,rope,{sides:4,cap:false});}
}
export function crates(k){
  k.box(.8,.62,.6,[0,.31,0],timber,{yaw:.2,bevel:.02});k.box(.55,.45,.5,[.1,.85,.02],beam,{yaw:-.3,bevel:.02});
  k.lathe([[.24,0],[.31,.2],[.32,.42],[.25,.70],[.22,.70],[.2,.62],[0,.62]],[.95,0,.1],timber,10);for(const y of [.14,.52])k.lathe([[.305,y],[.325,y+.03],[.315,y+.07]],[.95,0,.1],gold,10);
}
/** Stone planter with a dressed rim. */
export function planter(k){k.lathe([[.40,0],[.44,.08],[.36,.16],[.42,.42],[.52,.56],[.52,.66],[.44,.66],[.42,.60],[0,.60]],[0,0,0],stone,8,{facet:true,turn:Math.PI/8});}
export function bench(k){for(const x of [-.62,.62])k.box(.22,.42,.46,[x,.2,0],worn,{bevel:.03});k.box(1.75,.13,.56,[0,.47,0],pale,{bevel:.035,bottom:true});}

/** Sky boat, bow towards -Z. Sails are cloth; the hull hangs on a slow swell of air. */
export function boat(k){
  const L=9.6,hullPaint=paint('#a56a3e','timber'),dark=paint('#6a4129','timber'),trim=paint('#2f6da5','timber'),N=16,M=6;
  const beamAt=t=>1.42*Math.sin(Math.PI*Math.min(1,.10+.93*t)**.85)**.62*(t<.03?.4:1),keel=t=>-1.15+1.9*Math.abs(t-.52)**2.6*3.2,gun=t=>.42+1.75*Math.abs(t-.5)**2.4*2.5;
  const z=t=>lerp(L/2+.15,-L/2-.65*1,t);
  const skin=s=>(u,v)=>{const w=beamAt(u),yk=keel(u),yg=gun(u),a=v*Math.PI/2;return [s*w*Math.sin(a)**.8,lerp(yk,yg,1-Math.cos(a)**1.15),z(u)];};
  for(const s of [-1,1]){
    k.sheet(skin(s),N,M,hullPaint,(u,v)=>[u*L,v*2.1],[s,-.2,0]);
    k.sheet((u,v)=>{const p=skin(s)(u,1);return [p[0]*(1-.10*v),p[1]-.62*v,p[2]];},N,1,dark,(u,v)=>[u*L,v],[-s,.1,0]);
    k.sweep(Array.from({length:N+1},(_,i)=>{const p=skin(s)(i/N,1);return [p[0]*1.01,p[1]-.02,p[2]];}),.13,.11,trim,{sides:4,bottom:true});
    // Side fins: ribbed cloth wings that steer on the wind.
    const root=[s*1.32,.30,.5],ribs=[[s*3.3,.95,1.9],[s*3.7,.72,.6],[s*3.1,.55,-.7]];
    for(const r of ribs)k.sweep([root,[(root[0]+r[0])/2,(root[1]+r[1])/2+.14,(root[2]+r[2])/2],r],.06,.06,dark,{sides:4});
    for(let i=0;i<2;i++)for(const f of [1,-1]){const v=[root,ribs[i],ribs[i+1]],o=cross(sub(v[1],v[0]),sub(v[2],v[0])),up=o[1]*f>0;for(const e of up?[0,1,2]:[0,2,1])k.vertex([v[e][0],v[e][1]+f*.006,v[e][2]],[0,f,0],{...cloth(DYE.cream,.02)},[8+e*.3,e*.5]);}
  }
  k.sheet((u,v)=>{const t=lerp(.05,.95,u),w=beamAt(t)*.93;return [(v*2-1)*w,gun(t)-.60,z(t)];},10,2,timber,(u,v)=>[u*L,v*2],[0,1,0]);
  k.sweep([[0,keel(.95)+.2,z(.95)],[0,gun(1)+.25,z(1)-.25],[0,gun(1)+1.0,z(1)-.15],[0,gun(1)+1.25,z(1)+.35]],t=>.20-.09*t,t=>.24-.12*t,trim,{sides:5});
  k.sweep([[0,keel(.02),z(.02)],[0,gun(0)+.5,z(0)+.18],[0,gun(0)+1.1,z(0)-.05]],.16,.16,trim,{sides:5});
  k.box(1.5,.75,1.5,[0,.30,2.9],timber,{bevel:.03});k.box(1.75,.10,1.8,[0,.72,2.9],trim,{bevel:.02,bottom:true});
  for(const s of [-1,1])k.quad([s*.765,.12,2.5],[s*.765,.12,3.3],[s*.765,.52,3.3],[s*.765,.52,2.5],pane,[[-.4,0],[.4,0],[.4,.4],[-.4,.4]],[s,0,0]);
  k.lathe([[.14,-.3],[.12,4],[.06,8.6]],[0,0,-.4],timber,8);k.lathe([[.08,8.5],[.10,8.6],[0,8.9]],[0,0,-.4],gold,6);
  const sail=(zz,y0,y1,w0,w1,hex,belly)=>{ // A battened lug sail bellied by the wind from the left.
    const f=(u,v)=>{const w=lerp(w0,w1,v),e=(u-.32)*w;return [belly*Math.sin(Math.PI*Math.min(1,u*.9+.05))*Math.sin(Math.PI*(.12+.80*v)),lerp(y0,y1,v)+e*.16,zz-e];};
    for(const s of [1,-1])k.sheet((u,v)=>{const p=f(u,v);return [p[0]+s*.008,p[1],p[2]];},7,8,cloth(hex,.05),(u,v)=>[12+u*w0,v*(y1-y0)],[s,0,0]);
    for(let i=0;i<=4;i++){const v=i/4;k.sweep([0,.25,.5,.75,1].map(u=>{const p=f(u,v);return [p[0]+.03,p[1]-.03,p[2]];}),.055,.055,dark,{sides:4});}
  };
  sail(-.4,1.7,7.9,4.6,2.6,DYE.cream,.62);sail(-3.2,1.9,5.3,2.4,1.3,DYE.ochre,.36);
  k.lathe([[.08,0],[.06,3],[.035,5.2]],[0,.2,-3.3],timber,6);
  for(const s of [-1,1])for(const [t,y] of [[.35,7.7],[.72,7.7]])k.sweep([[s*beamAt(t)*.98,gun(t),z(t)],[0,y,-.4]],.035,.035,rope,{sides:3,cap:false});
  k.sweep([[0,gun(1)+1.1,z(1)+.1],[0,5.3,-3.3],[0,8.4,-.4]],.03,.03,rope,{sides:3,cap:false});
  k.box(.26,.34,.26,[0,gun(0)+1.35,z(0)-.05],paper,{bevel:.02,bottom:true});k.box(.36,.06,.36,[0,gun(0)+1.55,z(0)-.05],gold,{bevel:0,bottom:true});
}
export {seeded};
