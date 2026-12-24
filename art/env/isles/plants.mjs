// Modelled vegetation: leaf clusters over solid crowns, bent grass, flowers and hanging vines.
// Leaves borrow the normal of the crown they sit on, which keeps their light soft and whole.
import {add,cross,dot,lerp,noise,paint,seeded,smooth,unit} from './kit.mjs';
import {linear,mix} from './rock.mjs';

const LEAF={spring:['#3c7434','#7fb23f','#c3d861'],deep:['#2b6240','#4f9147','#9cc458'],gold:['#5d7a30','#a5a93c','#e2cf62'],pine:['#255a4a','#3f8056','#86b46a'],old:['#33693a','#6ea43f','#b9d25a']};
const pigments=Object.fromEntries(Object.entries(LEAF).map(([k,v])=>[k,v.map(linear)]));
const bark=paint('#7a5b45','bark'),stem=paint('#4f7a34','blade',0,.6);

/** One mass of leaves. The core is dark and closed; the leaves break its outline. */
function crown(k,at,r,{leaves=120,size=.34,tone='spring',squash=.78,random,core=1,under=-.45,sway=.35,solid=.88}){
  const [dark,base,light]=pigments[tone],m=paint('#ffffff','leaf',0,sway),lean=[random()*9,random()*9];
  const bump=n=>1+.26*(noise(n[0]*2.1+lean[0],n[1]*2.1,n[2]*2.1+lean[1])-.5);
  const skin=(n,s)=>[at[0]+n[0]*r*s*bump(n),at[1]+n[1]*r*s*squash*bump(n),at[2]+n[2]*r*s*bump(n)];
  const normal=n=>unit([n[0],n[1]/squash,n[2]]);
  // Core: a coarse sphere with a flattened underside.
  const nu=[8,6,5][k.lod],nv=[5,3,3][k.lod],p=(i,j)=>{const a=i/nu*6.2832,b=Math.PI*j/nv;return unit([Math.sin(b)*Math.cos(a),Math.max(-.62,Math.cos(b)),Math.sin(b)*Math.sin(a)]);};
  for(let i=0;i<nu;i++)for(let j=0;j<nv;j++){
    const q=[p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)];
    for(const o of [[0,1,2],[0,2,3]]){
      const v=o.map(e=>q[e]);if(Math.hypot(...cross(add(v[1],v[0],-1),add(v[2],v[0],-1)))<1e-5)continue;
      const flip=dot(cross(add(v[1],v[0],-1),add(v[2],v[0],-1)),v[0])<0;
      for(const n of flip?[v[0],v[2],v[1]]:v)k.vertex(skin(n,solid),normal(n),{...m,rgb:mix(mix(dark,base,smooth(-.45,.40,n[1])),light,smooth(.25,1.05,n[1])*.62),seed:.5});
    }
  }
  for(let i=0;i<leaves;i++){
    const h=1-(i+.5)/leaves*(1-under),a=i*2.39996+random()*.6,c=Math.sqrt(Math.max(0,1-h*h)),n=[c*Math.cos(a),h,c*Math.sin(a)];
    const out=normal(n),w=size*(.72+.56*random()),down=unit([n[0]*.5+(random()-.5)*1.1,(k.lod?-.30:-.50)-.4*random(),n[2]*.5+(random()-.5)*1.1]);
    const dir=unit(add(out.map(v=>v*(.42+.35*random())),down)),side=unit(cross(dir,out)),b=skin(n,solid*.97),long=k.lod?1.12:1.40,tip=add(b,dir,w*long),mid=add(add(b,dir,w*.55),out,w*.16);
    const L=add(mid,side,w*.46),Q=add(mid,side,-w*.46),t=random(),shade=mix(mix(dark,base,smooth(-.45,.40,h+(t-.5)*.34)),light,smooth(.18,1.05,h+(t-.5)*.42)*.72);
    const leaf=unit(cross(add(L,b,-1),add(tip,b,-1))),face=dot(leaf,out)<0?leaf.map(v=>-v):leaf,N=unit(add(out.map(v=>v*1.6),face,.30)),q={...m,rgb:shade,seed:t};
    const flip=dot(cross(add(L,b,-1),add(tip,b,-1)),out)<0;
    for(const v of flip?[b,tip,L,b,Q,tip]:[b,L,tip,b,tip,Q])k.vertex(v,N,q);
  }
}
const limb=(k,path,r0,r1,sides=6)=>k.sweep(path,t=>2*lerp(r0,r1,t),t=>2*lerp(r0,r1,t),bark,{sides:k.far?4:sides,lift:-r0,cap:false});

/** Broad garden tree: a leaning trunk that forks into rounded masses. About 5.5 m tall. */
export function broad(tone,seed){return k=>{
  const random=seeded(seed),n=[110,46,24][k.lod],s=[.38,.56,.80][k.lod];
  limb(k,[[0,-.3,0],[.10,.7,.05],[-.05,1.5,.02],[.22,2.4,-.05],[.35,3.3,0]],.26,.13,7);
  if(!k.far){limb(k,[[.0,1.5,0],[-.7,2.3,.35],[-1.35,2.9,.5]],.14,.07,5);limb(k,[[.2,2.2,0],[.9,2.9,-.6],[1.5,3.3,-.8]],.12,.06,5);
    for(let i=0;i<5;i++){const a=i*1.257+.4;limb(k,[[Math.cos(a)*.10,.38,Math.sin(a)*.10],[Math.cos(a)*.34,.06,Math.sin(a)*.34],[Math.cos(a)*.72,-.18,Math.sin(a)*.72]],.11,.04,4);}}
  for(const [x,y,z,r] of [[.3,4.35,.0,1.55],[-1.35,3.55,.55,1.18],[1.55,3.65,-.65,1.25],[.55,3.45,1.25,1.05],[-.5,3.75,-1.2,1.10]].slice(0,k.lod===2?3:5))
    crown(k,[x,y,z],r,{leaves:Math.round(n*r*r*.55),size:s*(.85+.15*r),tone,random,core:!k.far});
};}
/** Cloud pine: flat pads on a crooked trunk, grown over the edge by the wind. */
export function pine(seed){return k=>{
  const random=seeded(seed),n=[84,40,20][k.lod],s=[.33,.48,.72][k.lod];
  limb(k,[[0,-.3,0],[.28,.8,0],[.05,1.7,.1],[.55,2.6,0],[1.25,3.3,-.1],[1.6,4.1,0]],.24,.08,7);
  if(!k.far){limb(k,[[.05,1.6,.1],[-.7,2.0,.4],[-1.3,2.25,.5]],.11,.05,5);limb(k,[[.6,2.6,0],[1.5,2.7,.7],[2.1,2.85,.9]],.10,.05,5);}
  for(const [x,y,z,r] of [[1.65,4.35,0,1.20],[-1.4,2.45,.5,1.0],[2.2,3.0,.95,.95],[.35,3.35,-.75,1.05],[2.6,3.75,-.55,.78]])
    crown(k,[x,y,z],r,{leaves:Math.round(n*r*r*.62),size:s,tone:'pine',squash:.40,random,core:!k.far,under:-.25,sway:.22});
};}
/** Tall poplar-like flame, for rhythm on the skyline. */
export function spire(tone,seed){return k=>{
  const random=seeded(seed),n=[70,36,20][k.lod],s=[.34,.48,.66][k.lod];
  limb(k,[[0,-.3,0],[.04,.9,0],[0,2,0]],.15,.10,6);
  for(const [x,y,r,q] of [[0,1.75,.92,1.25],[.06,2.75,.84,1.35],[-.04,3.80,.66,1.5],[.02,4.85,.42,1.9]])crown(k,[x,y,0],r,{leaves:Math.round(n*r),size:s*(.7+.4*r),tone,squash:q,random,core:!k.far,under:-.7,sway:.4});
};}
export function bush(tone,seed){return k=>{
  const random=seeded(seed),n=[60,26,14][k.lod];
  for(const [x,y,z,r] of [[0,.42,0,.72],[.62,.30,.22,.50],[-.55,.28,.30,.52]].slice(0,k.lod===2?2:3))crown(k,[x,y,z],r,{leaves:Math.round(n*r*1.4),size:[.24,.33,.46][k.lod],tone,random,core:!k.far,under:-.1,sway:.18});
};}

/** The old tree of the sanctuary: buttress roots, a parted trunk and a crown like a cloud bank. */
export function elder(k){
  const random=seeded(77),sway=.10;
  const trunk=(path,r0,r1,s=9)=>k.sweep(path,t=>2*lerp(r0,r1,t**.8),t=>2*lerp(r0,r1,t**.8),bark,{sides:s,lift:-r0*.9,cap:false});
  trunk([[0,-2,0],[.3,3,.2],[-.5,7,.4],[-1.6,11,.2],[-3.2,15.5,-.2],[-4.6,20,0]],2.7,.8,11);
  trunk([[-.2,6,.3],[2.4,10,1],[5.4,13.6,1.2],[8.6,17.6,.4]],1.5,.45,8);trunk([[-1.2,10,.3],[-5.2,12.6,1.6],[-9.6,14.2,2.2],[-13.5,16.4,2]],1.1,.35,7);
  trunk([[1.6,8.6,.8],[3.0,13,-2],[3.2,18.6,-3]],1.0,.4,7);trunk([[4,12,1],[9,13.4,3.6],[13,15,4]],.7,.25,6);
  for(let i=0;i<9;i++){const a=i*.698+.2,l=4.2+2.4*random();trunk([[Math.cos(a)*1.4,2.6,Math.sin(a)*1.4],[Math.cos(a)*2.9,.7,Math.sin(a)*2.9],[Math.cos(a+.15)*l,-.7,Math.sin(a+.15)*l]],.80,.22,6);}
  for(const [x,y,z,r] of [[-4.6,24.5,0,6.6],[3.2,24.2,-2.4,6.2],[9.2,20.4,.6,5.4],[-12,20.2,1.4,5.5],[-16.4,17.4,2.6,3.9],[13.8,17.0,3.6,4.2],[-.6,28.6,-1.2,5.2],[-8.0,17.2,4.6,3.9],[5.4,17.4,4.8,3.8],[-1.2,20.0,5.4,4.6],[16.6,13.6,3.0,2.5],[-19,14.2,2.8,2.4]])
    crown(k,[x,y,z],r,{leaves:Math.round(12*r*Math.sqrt(r)),size:.66+.085*r,tone:'old',squash:.66,random,core:1,under:-.38,sway,solid:.90});
}

// ---- Ground cover --------------------------------------------------------------------
function blade(k,x,z,a,h,bend,w,tip,seed){
  const d=[Math.cos(a),0,Math.sin(a)],s=[-d[2]*w,0,d[0]*w],root=linear('#35602a'),mid=mix(root,tip,.62),N=unit([d[0]*.25,1,d[2]*.25]);
  const at=(t,o)=>[x+d[0]*bend*t*t+s[0]*o,h*(t-.16*bend/h*t*t),z+d[2]*bend*t*t+s[2]*o],m=(rgb,sway)=>({...stem,rgb,sway,seed});
  const p=[[at(0,-1),m(root,0)],[at(0,1),m(root,0)],[at(.55,.86),m(mid,.35)],[at(.55,-.86),m(mid,.35)],[at(1,0),m(tip,1)]];
  for(const t of [[0,1,2],[0,2,3],[3,2,4]])for(const i of t)k.vertex(p[i][0],N,p[i][1]);
}
export function tuft(seed,{count=10,tall=.42,wide=.036,tones=['#8fb648','#b9cc62','#6f9f3f']}={}){return k=>{
  const random=seeded(seed),n=k.far?6:count,c=tones.map(linear);
  for(let i=0;i<n;i++){const a=i*2.4+random(),r=.17*Math.sqrt(random());blade(k,Math.cos(a)*r,Math.sin(a)*r,a+(random()-.5),tall*(.6+.6*random()),tall*(.18+.45*random()),wide*(k.far?2.1:1)*(.8+.4*random()),c[i%3],random());}
};}
export function flowers(seed,hex,heart='#f0c04a'){return k=>{
  tuft(seed+5,{count:5,tall:.28,wide:.036})(k);if(k.far)return;
  const random=seeded(seed),petal=linear(hex);
  for(let i=0;i<4;i++){
    const a=i*2.4+random(),r=.05+.16*random(),h=.24+.20*random(),x=Math.cos(a)*r,z=Math.sin(a)*r,s=.042+.018*random(),m={...paint('#ffffff','petal',0,.85),rgb:petal,seed:random()};
    k.quad([x-.006,0,z],[x+.006,0,z],[x+.006,h,z],[x-.006,h,z],stem,undefined,[0,0,1]);
    for(let j=0;j<5;j++){const b=j*1.2566+a,q=(t,o,y)=>[x+Math.cos(b+o)*s*t,h+y,z+Math.sin(b+o)*s*t];const up=[Math.cos(b)*.3,1,Math.sin(b)*.3];k.quad(q(.18,0,.0),q(.85,-.42,.014),q(1.2,0,.004),q(.85,.42,.014),m,undefined,up);}
    k.quad([x-.016,h+.013,z-.016],[x-.016,h+.013,z+.016],[x+.016,h+.013,z+.016],[x+.016,h+.013,z-.016],{...paint(heart,'petal',0,.85)},undefined,[0,1,0]);
  }
};}
/** Broad leaves for planters and pavement corners. */
export function hosta(seed){return k=>{
  const random=seeded(seed),n=k.far?6:13,[dark,base,light]=pigments.deep;
  for(let i=0;i<n;i++){
    const a=i*2.4+random()*.5,l=.24+.16*random(),h=.10+.16*random()*(1-i/n*.5),d=[Math.cos(a),0,Math.sin(a)],s=[-d[2],0,d[0]],w=l*.33,c=i%3?base:light,m=(rgb,sway)=>({...paint('#ffffff','leaf',0,sway),rgb,seed:random()});
    const q=(t,o,y)=>[d[0]*l*t+s[0]*w*o,y,d[2]*l*t+s[2]*w*o],N=unit([d[0]*.35,1,d[2]*.35]),mid=mix(base,c,.5);
    const v=[[q(.05,0,0),m(dark,0)],[q(.55,-1,h*1.1),m(mid,.2)],[q(.55,0,h*.82),m(mix(dark,mid,.6),.2)],[q(.55,1,h*1.1),m(mid,.2)],[q(1.15,0,h*.72),m(c,.4)]];
    for(const t of [[0,1,2],[0,2,3],[1,4,2],[2,4,3]])for(const e of t)k.vertex(v[e][0],N,v[e][1]);
  }
};}
/** Three strands of ivy over a rim. Grows down from the origin, faces +Z. */
export function vine(seed){return k=>{
  const random=seeded(seed),[dark,base,light]=pigments.deep;
  for(let s=0;s<(k.far?2:3);s++){
    const x0=(s-1)*.30+(random()-.5)*.1,l=[1.5,2.3,1.1][s]*(.8+.4*random()),n=k.far?5:Math.round(l*7.5),at=t=>[x0+.10*Math.sin(t*5+s),.12-l*t,.10+.13*Math.sin(t*3.1)+.02*s];
    for(let i=0;i<n;i++){
      const t=(i+.4)/n,p=at(t),w=(k.far?.30:.145)*(1.1-.45*t)*(.8+.4*random()),side=i%2?1:-1,dir=unit([side*.75,-.75,.25+random()*.3]),wide=unit(cross(dir,[0,.2,1])),N=unit([side*.35,.35,1]);
      const c=mix(mix(dark,base,random()),light,(1-t)*.45),m={...paint('#ffffff','leaf',0,.25+.75*t),rgb:c,seed:random()},a=p,b=add(add(p,dir,w*.6),wide,w*.42),q=add(add(p,dir,w*.6),wide,-w*.42),e=add(p,dir,w*1.4);
      const flip=dot(cross(add(b,a,-1),add(e,a,-1)),N)<0;for(const v of flip?[a,e,b,a,q,e]:[a,b,e,a,e,q])k.vertex(v,N,m);
    }
    if(!k.far)for(let i=0;i<4;i++){const a=at(i/4),b=at((i+1)/4);k.quad([a[0]-.008,a[1],a[2]-.02],[a[0]+.008,a[1],a[2]-.02],[b[0]+.006,b[1],b[2]-.02],[b[0]-.006,b[1],b[2]-.02],{...stem,rgb:dark,sway:.25+.75*i/4},undefined,[0,0,1]);}
  }
};}
/** Bare roots that hang out of the rock below a rim. */
export function roots(seed){return k=>{
  const random=seeded(seed),m=paint('#7b6350','bark',0,.15);
  for(let i=0;i<(k.far?2:4);i++){const x=(i-1.5)*.24+random()*.1,l=1.2+1.3*random(),path=Array.from({length:k.far?3:5},(_,j)=>{const t=j/(k.far?2:4);return [x+.22*Math.sin(t*4+i*2)*t,-l*t,.16*Math.sin(t*3+i)+.08];});
    k.sweep(path,t=>.075*(1-t*.85),t=>.075*(1-t*.85),m,{sides:3,lift:-.03,cap:false});}
};}
