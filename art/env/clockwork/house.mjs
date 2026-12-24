// The clock house: pale stone, a deep arch at its foot and an open dial through which the train
// of wheels and the sky are seen. Origin on the axis at ground level, front towards +z.
import {band,circle,lerp,m,mould,slab} from './kit.mjs';
import {DIAL} from '../../../src/environments/clockwork/plan.ts';

const wall=m('#d3c6ab','stone',.5),plain=m('#d9cdb4'),trim=m('#e4d9c2'),dim=m('#b8aa8e'),dark=m('#6f675a'),slate=m('#5d6a70','slate'),copper=m('#5f8f7c','copper'),brass=m('#b98f45','brass',.3),bright=m('#d2a656','brass',1),iron=m('#2c3030','iron');
const pane=l=>m('#2b3438','window',l),door=m('#4d4a35','copper',.2);
const CORNICE=[[0,0],[.12,.05],[.12,.30],[.30,.42],[.34,.62],[.62,.78],[.70,1.0],[.62,1.06],[0,1.12]],STRING=[[0,0],[.18,.10],[.22,.30],[.10,.42],[0,.44]],PLINTH=[[.32,0],[.32,.75],[.14,.95],[0,1.0]];
const arch=(x,y0,w,spring,n=10)=>[[x-w/2,y0],[x-w/2,spring],...circle(w/2,n+1,{x,y:spring,from:Math.PI,to:0}).slice(1,-1),[x+w/2,spring],[x+w/2,y0]];

/** Front wall with an opening, its reveal, a raised surround and what stands behind it. */
function bay(k,x0,x1,y0,y1,z,{w,sill,spring,lit=.5,n=8}){
  const x=(x0+x1)/2,hole=arch(x,sill,w,spring,n);
  slab(k,[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],.55,[0,0,z],wall,{holes:[hole],edge:dim});
  const top=spring+w/2,glass=pane(lit),uv=([a,b])=>[(a-x)/(w/2),lerp(-1,1,(b-sill)/(top-sill))];
  const ids=hole.map(p=>k.vertex([p[0],p[1],z-.5],[0,0,1],glass,uv(p)));for(let i=1;i+1<ids.length;i++)k.face(ids[0],ids[i],ids[i+1],[0,0,1]);
  band(k,arch(x,sill,w+.34,spring,n),.34,z,z+.14,trim);
  k.box(w+1.1,.24,.5,[x,sill-.12,z+.16],trim,{bevel:0,bottom:true});
  k.box(.62,.95,.42,[x,top+.42,z+.16],trim,{bevel:0,bottom:true});
}
const pilaster=(k,x,y0,y1,z,w=.95,d=.34)=>{
  k.box(w+.24,.5,d+.14,[x,y0+.25,z+d/2],trim,{bevel:0});k.box(w,y1-y0-1.0,d,[x,(y0+y1)/2,z+d/2],plain,{bevel:0});
  k.box(w+.16,.22,d+.10,[x,y1-.62,z+d/2],trim,{bevel:0,bottom:true});k.box(w+.40,.42,d+.24,[x,y1-.22,z+d/2],trim,{bevel:0,bottom:true});
};
function column(k,x,y0,y1,z,r){
  k.box(r*2.9,1.5,r*2.9,[x,y0+.75,z],trim,{bevel:0});k.lathe([[r*1.36,1.5],[r*1.36,1.66],[r*1.12,1.78],[r*1.18,1.92],[r,2.02],[r*1.03,(y1-y0)*.45],[r*.86,y1-y0-1.2],[r*.96,y1-y0-1.12],[r*.90,y1-y0-1.0],[r*1.34,y1-y0-.42]],[x,y0,z],plain,18,{crease:.6});
  k.box(r*2.9,.42,r*2.9,[x,y1-.21,z],trim,{bevel:0,bottom:true});
  for(const s of [-1,1])k.lathe([[0,.02],[.30*r/.6,.02],[.30*r/.6,-.5],[0,-.5]],[x+s*r*1.18,y1-.72,z+r*.98],trim,8,{axis:[0,0,1]});
}
function urn(k,x,y,z,s=1){
  k.box(.9*s,.7*s,.9*s,[x,y+.35*s,z],trim,{bevel:0});
  k.lathe([[.30,.70],[.13,.86],[.12,.98],[.40,1.16],[.56,1.50],[.52,1.72],[.62,1.80],[.40,1.92],[.16,2.12],[.13,2.3],[0,2.46]].map(([r,h])=>[r*s,h*s]),[x,y,z],trim,10,{crease:.5});
}
/** Parapet of openwork: rails with stout balusters between piers. */
function parapet(k,x0,x1,y,z,n){
  k.box(x1-x0,.26,.62,[(x0+x1)/2,y+.13,z],trim,{bevel:0});k.box(x1-x0,.24,.62,[(x0+x1)/2,y+1.38,z],trim,{bevel:0,bottom:true});
  for(let i=0;i<n;i++){const x=lerp(x0,x1,(i+.5)/n);k.lathe([[.15,.26],[.23,.60],[.10,1.0],[.17,1.26]],[x,y,z],plain,8,{crease:2});}
}

export function house(k){
  const T0=2.4; // Top of the stairs.
  // Podium, stairs and their cheek walls.
  for(const s of [-1,1]){
    mould(k,[[0,0],[.14,0],[.14,.5],[0,.6],[0,2.0],[.16,2.12],[.16,2.4],[0,2.4]],s<0?[-44,5.6]:[9.4,5.6],s<0?[-9.4,5.6]:[44,5.6],0,wall);
    k.flat([[s*9.4,T0,5.6],[s*44,T0,5.6],[s*44,T0,-8],[s*9.4,T0,-8]],m('#c8bb9f','stone',.25),[0,1,0]);
    k.box(1.5,2.7,8.2,[s*8.7,1.35,9.6],wall,{bevel:0});k.box(1.8,.26,8.5,[s*8.7,2.75,9.6],trim,{bevel:0,bottom:true});
    urn(k,s*8.7,2.88,12.7,1.0);
  }
  for(let i=0;i<10;i++)k.box(15.9,.24,.44,[0,T0-.12-.24*i,8.6+.42*i],m(i%2?'#cbbfa5':'#d5c9b0','stone',.25),{bevel:0});
  k.flat([[-9.4,T0,8.6],[9.4,T0,8.6],[9.4,T0,-8],[-9.4,T0,-8]],m('#c8bb9f','stone',.25),[0,1,0]);
  // Wings of five bays, end pavilions.
  for(const s of [-1,1]){
    const zf=3.4,y0=T0,y1=12.4,x=i=>s*(10.6+4.6*i);
    mould(k,PLINTH,s<0?[x(5),zf]:[x(0),zf],s<0?[x(0),zf]:[x(5),zf],y0,trim,{ends:false});
    for(let i=0;i<5;i++){bay(k,Math.min(x(i),x(i+1)),Math.max(x(i),x(i+1)),y0,y1,zf,{w:2.15,sill:y0+1.7,spring:y0+6.3,lit:[.55,.8,.7,.35,.75][i]});pilaster(k,x(i+(s<0?0:0)),y0+1,y1,zf);}
    mould(k,CORNICE,s<0?[x(5),zf+.1]:[x(0),zf+.1],s<0?[x(0),zf+.1]:[x(5),zf+.1],y1,trim,{ends:false});
    parapet(k,Math.min(x(0),x(5)),Math.max(x(0),x(5)),y1+1.12,zf+.1,26);
    for(const i of [1,2,3,4])urn(k,x(i),y1+1.12,zf+.1,.86);
    // Slate roof behind the parapet with round dormers.
    const ry=y1+1.1,rh=3.7,a=Math.min(x(0),x(5)),b=Math.max(x(0),x(5));
    k.flat([[a,ry,1.9],[b,ry,1.9],[b,ry+rh,-2.2],[a,ry+rh,-2.2]],slate,[0,1,1],[[0,0],[b-a,0],[b-a,5.5],[0,5.5]]);
    k.box(b-a,.3,.5,[(a+b)/2,ry+rh+.05,-2.2],copper,{bevel:0});
    for(const i of [1,3]){const cx=s*(10.6+4.6*(i+.5));k.box(1.7,1.9,2.2,[cx,ry+1.75,.0],trim,{bevel:0});k.lathe([[0,.02],[.56,.02]],[cx,ry+1.95,1.12],pane(.7),12,{axis:[0,0,1]});band(k,circle(.66,14,{x:cx,y:ry+1.95}),.24,1.1,1.26,trim,{closed:true,inside:false});k.lathe([[1.02,0],[.8,.35],[.35,.62],[0,.7]],[cx,ry+2.7,.2],copper,10,{crease:2});}
    // End pavilion.
    const c=s*38.2,w=8.2,zp=4.6,top=14.6;
    for(const [q,ww] of [[-1,1],[1,1]])pilaster(k,c+q*(w/2-.6),y0+1,top,zp,1.1*ww,.4);
    bay(k,c-w/2,c+w/2,y0,top,zp,{w:2.9,sill:y0+1.7,spring:y0+7.0,lit:.65,n:10});
    const inner=c-s*w/2;k.flat([[inner,y0,zp],[inner,top,zp],[inner,top,-6],[inner,y0,-6]],wall,[-s,0,0]);k.flat([[c+s*w/2,y0,zp],[c+s*w/2,top,zp],[c+s*w/2,top,-6],[c+s*w/2,y0,-6]],wall,[s,0,0]);
    mould(k,PLINTH,[c-w/2,zp],[c+w/2,zp],y0,trim,{ends:false});mould(k,CORNICE,[c-w/2-.1,zp+.15],[c+w/2+.1,zp+.15],top,trim);
    {const q=s<0?[[c+w/2+.1,zp+.15],[c+w/2+.1,-6]]:[[c-w/2-.1,-6],[c-w/2-.1,zp+.15]];mould(k,CORNICE,s<0?q[0]:q[0],s<0?q[1]:q[1],top,trim,{ends:false});}
    for(const q of [-1,1])urn(k,c+q*(w/2-.5),top+1.1,zp-.2,.95);
    k.lathe([[3.7,0],[3.7,.8],[3.4,1.0],[3.45,1.9],[3.15,3.0],[2.4,4.2],[1.5,5.0],[1.0,5.3]],[c,top+1.05,.3],copper,16,{crease:.6,turn:Math.PI/16});
    k.lathe([[1.1,0],[1.1,.2],[.8,.3],[.8,1.5],[1.05,1.6],[1.0,1.8],[.55,2.4],[.12,2.9],[.10,3.9],[0,4.0]],[c,top+6.35,.3],copper,10,{crease:.6});
  }
  tower(k,T0);
}
function tower(k,T0){
  const zf=6,W=10.4,y1=14.4,w=5.6,spring=T0+7.4;
  // Ground storey round the deep passage.
  slab(k,[[-W,T0],[W,T0],[W,y1],[-W,y1]],1.0,[0,0,zf],wall,{holes:[arch(0,T0,w,spring,16)],edge:dim});
  for(const s of [-1,1])k.flat([[s*W,T0,zf],[s*W,y1,zf],[s*W,y1,2],[s*W,T0,2]],wall,[s,0,0]);
  const deep=arch(0,T0,w-.5,spring,14);let run=0;
  for(let i=0;i+1<deep.length;i++){const [a,b]=[deep[i],deep[i+1]],l=Math.hypot(b[0]-a[0],b[1]-a[1]),o=i===0?[1,0,0]:i===deep.length-2?[-1,0,0]:[-(a[0]+b[0])/2,spring-(a[1]+b[1])/2,0];
    for(const [z0,z1] of [[zf-1,2.4],[2.4,-1.4]])k.flat([[a[0],a[1],z0],[b[0],b[1],z0],[b[0],b[1],z1],[a[0],a[1],z1]],m('#8f836c','stone',.5),o,[[run,-z0],[run+l,-z0],[run+l,-z1],[run,-z1]]);run+=l;}
  // Closed leaves of patinated bronze at the end of it: the middle of the picture stays quiet.
  k.flat(deep.map(([x,y])=>[x,y,-1.4]),dark,[0,0,1]);
  for(const s of [-1,1])for(let j=0;j<4;j++)k.box(1.9,1.35,.12,[s*1.15,T0+.9+1.6*j,-1.32],door,{bevel:0});
  k.box(.18,6.6,.18,[0,T0+3.3,-1.3],door,{bevel:0});k.box(5.1,.35,.4,[0,T0+7.1,-1.2],door,{bevel:0,bottom:true});
  band(k,arch(0,T0,w+.5,spring,16),.62,zf,zf+.24,trim);k.box(1.15,1.9,.75,[0,spring+w/2+.75,zf+.35],trim,{bevel:0,bottom:true,taper:1.25});
  for(const s of [-1,1])for(const x of [4.75,8.9]){column(k,s*x,T0,y1-.1,zf+1.15,.62);pilaster(k,s*x,T0+1,y1,zf,1.1,.2);}
  for(const s of [-1,1]){ // Niche panels between the columns, a lantern under each.
    slab(k,[[s*6.82-1.0,T0+3],[s*6.82+1.0,T0+3],[s*6.82+1.0,y1-2],[s*6.82-1.0,y1-2]],.2,[0,0,zf+.16],plain,{holes:[arch(s*6.82,T0+3.5,1.4,T0+7.6,8)],edge:dim});
    k.box(.10,.10,.9,[s*6.82,T0+6.6,zf+.6],iron,{bevel:0,bottom:true});k.box(.62,.95,.62,[s*6.82,T0+5.8,zf+1.0],m('#ffcf8c','lamp',1),{bevel:0,bottom:true,taper:1.15});k.lathe([[.52,0],[.2,.45],[0,.75]],[s*6.82,T0+6.28,zf+1.0],iron,6);
  }
  const ent=(x0,x1,z)=>{k.box(x1-x0,.95,.5,[(x0+x1)/2,y1+.40,z-.25],plain,{bevel:0,bottom:true});mould(k,CORNICE.map(([a,b])=>[a*1.25,b*1.2]),[x0,z],[x1,z],y1+.85,trim);};
  k.box(2*W+.4,.95,.6,[0,y1+.4,zf+.1],plain,{bevel:0,bottom:true});mould(k,CORNICE.map(([a,b])=>[a*1.25,b*1.2]),[-W-.2,zf+.4],[W+.2,zf+.4],y1+.85,trim);
  for(const s of [-1,1])ent(s*6.82-2.95,s*6.82+2.95,zf+2.0);
  for(const s of [-1,1])for(const x of [4.75,8.9])urn(k,s*x,y1+2.18,zf+1.15,.92);
  // Dial stage: a square of wall with the great round opening right through it.
  const y2=y1+2.15,y3=DIAL.y+10.1,zd=5.4,R=DIAL.radius,hole=circle(R,48,{y:DIAL.y});
  slab(k,[[-W,y2],[W,y2],[W,y3],[-W,y3]],2.6,[0,0,zd],wall,{holes:[hole],edge:plain});
  slab(k,[[-W,y2],[W,y2],[W,y3],[-W,y3]],1.4,[0,0,-3.4],dim,{holes:[circle(R*.97,36,{y:DIAL.y})]});
  for(const s of [-1,1])k.flat([[s*W,y2,zd],[s*W,y3,zd],[s*W,y3,-4.8],[s*W,y2,-4.8]],wall,[s,0,0]);
  for(const s of [-1,1]){pilaster(k,s*(W-.75),y2,y3,zd,1.3,.42);
    // Scrolls that carry the square down to the wings.
    const c=[];for(let i=0;i<=26;i++){const t=i/26;if(t<.62){const q=t/.62;c.push([W+.15+5.2*q**1.6,y2+11.6-10.0*Math.sin(q*Math.PI/2)**1.05]);}else{const q=(t-.62)/.38,a=-Math.PI/2+q*4.6,r=lerp(1.45,.35,q);c.push([W+5.4+Math.cos(a)*r+.1,y2+3.0+Math.sin(a)*r]);}}
    band(k,c.map(([x,y])=>[s*x,y]),t=>lerp(.75,.42,t),zd-2.2,zd-.5,trim);
    slab(k,[[W,y2-1.9],...c.slice(0,17).reverse(),[W,y2+11.6]].map(([x,y])=>[s*x,y]),.8,[0,0,zd-1.0],wall);
    k.lathe([[0,.1],[.5,.06],[.55,-.4]],[s*(W+5.4),y2+3.0,zd-.45],trim,10,{axis:[0,0,1]});}
  // Dial: a stone bolection, two brass hoops and a chapter ring of milk glass with plain batons.
  band(k,circle(R+.45,48,{y:DIAL.y}),.95,zd,zd+.42,trim,{closed:true});
  const hoop=(r,wd,z0,z1,mat=brass)=>band(k,circle(r,48,{y:DIAL.y}),wd,z0,z1,mat,{closed:true});
  hoop(R-.22,.46,zd-.55,zd+.30,brass);hoop(R-2.55,.40,zd-.5,zd+.22,brass);hoop(R-.60,.16,zd-.4,zd+.12,bright);hoop(R-2.20,.12,zd-.4,zd+.12,bright);
  band(k,circle(R-1.38,48,{y:DIAL.y}),1.55,zd-.32,zd-.18,m('#efe3c6','glass',.8),{closed:true,inside:false});
  for(let i=0;i<12;i++){const a=i*Math.PI/6,l=i%3?1.0:1.32,wd=i%3?.30:.50,r=R-1.38,c=[Math.cos(a),Math.sin(a)],p=(u,v,z)=>[c[0]*(r+u)-c[1]*v,DIAL.y+c[1]*(r+u)+c[0]*v,z],o=[[-l/2,-wd*.32],[l/2,-wd/2],[l/2,wd/2],[-l/2,wd*.32]];
    k.flat(o.map(([u,v])=>p(u,v,zd-.05)),iron,[0,0,1]);}
  for(let i=0;i<60;i++)if(i%5){const a=i*Math.PI/30,c=[Math.cos(a),Math.sin(a)],p=(r,v)=>[c[0]*r-c[1]*v,DIAL.y+c[1]*r+c[0]*v,zd-.12];k.flat([p(R-.98,-.05),p(R-.72,-.05),p(R-.72,.05),p(R-.98,.05)],iron,[0,0,1]);}
  // Bridge bars that carry the wheels.
  for(const [a,b] of [[[-R+.3,-.85],[R-.3,-.85]]])k.box(b[0]-a[0],.36,.34,[(a[0]+b[0])/2,DIAL.y+a[1],1.9],m('#8a6d3a','brass',.1),{bevel:0,bottom:true});
  k.box(.36,2*R-1,.34,[1.95,DIAL.y,1.55],m('#8a6d3a','brass',.1),{bevel:0});
  for(const s of [-1,1])for(const t of [-1,1])k.lathe([[0,.05],[.75,.05],[.95,.18],[1.15,.05],[1.2,0]].reverse(),[s*(W-2.0),DIAL.y+t*(R-.05)*1.0,zd],trim,12,{axis:[0,0,1]});
  // Cornice that rises over the dial.
  mould(k,CORNICE,[-W-.25,zd+.45],[W+.25,zd+.45],y3,trim);
  const seg=circle(12.6,17,{y:y3+1.0-7.6,from:Math.PI*.5+.86,to:Math.PI*.5-.86});
  slab(k,[...seg.map(([x,y])=>[x,Math.max(y,y3+1.05)]),[W-.3,y3+1.0],[-W+.3,y3+1.0]],1.6,[0,0,zd+.1],wall);
  band(k,seg,.62,zd-1.4,zd+.95,trim);band(k,seg.map(([x,y])=>[x*.965,y-.55]),.30,zd-.2,zd+.55,trim);
  k.lathe([[0,.32],[.8,.28],[1.05,.38],[1.3,.2],[1.35,0]].reverse(),[0,y3+3.1,zd+.1],brass,16,{axis:[0,0,1]});
  for(const s of [-1,1])urn(k,s*(W-.6),y3+1.1,zd-.6,1.25);
  // Open lantern, onion and vane.
  const L=y3+5.2,z=.4;k.lathe([[5.2,-1.6],[5.2,-.2],[4.7,.0],[4.7,.5],[4.4,.7]],[0,L-.6,z],trim,16,{crease:.4,turn:Math.PI/8});
  for(let i=0;i<8;i++){const a=(i+.5)*Math.PI/4,r=3.7;k.box(1.25,6.6,1.1,[Math.sin(a)*r,L+3.4,z+Math.cos(a)*r],plain,{yaw:a,bevel:0});k.lathe([[.30,.2],[.30,6.0]],[Math.sin(a)*(r+.75),L,z+Math.cos(a)*(r+.75)],trim,7);
    const b=i*Math.PI/4,q=(u,v,d)=>[Math.sin(b)*(3.55+d)+Math.cos(b)*u,L+v,z+Math.cos(b)*(3.55+d)-Math.sin(b)*u],h=arch(0,4.0,2.0,4.6,8).slice(1,-1);
    for(const [d,f] of [[.45,1],[-.35,-1]]){const n=[Math.sin(b)*f,0,Math.cos(b)*f];for(let j=0;j+1<h.length;j++)k.flat([q(...h[j],d),q(...h[j+1],d),q(h[j+1][0],6.8,d),q(h[j][0],6.8,d)],plain,n);}
    k.box(1.7,.9,.25,[Math.sin(b)*3.7,L+.9,z+Math.cos(b)*3.7],trim,{yaw:b,bevel:0});}
  k.lathe([[4.5,6.6],[4.6,6.9],[5.2,7.2],[5.3,7.6],[4.6,7.75]],[0,L,z],trim,16,{crease:.4,turn:Math.PI/8});
  const on=[[4.3,7.7],[4.45,8.3],[4.75,9.3],[4.55,10.4],[3.75,11.6],[2.55,12.7],[1.45,13.6],[.85,14.4],[.72,15.0]];
  k.lathe(on,[0,L,z],copper,24,{crease:2});
  for(let i=0;i<12;i++){const a=i*Math.PI/6;k.tube(on.map(([r,y])=>[Math.sin(a)*(r+.05),L+y,z+Math.cos(a)*(r+.05)]),.11,m('#7ea892','copper'),4);}
  k.lathe([[1.0,14.9],[1.05,15.2],[.6,15.4],[.6,16.6],[.85,16.8],[.55,17.3],[.14,18.0],[.10,20.6]],[0,L,z],brass,10,{crease:.5});
  k.lathe([[0,-.5],[.36,-.35],[.5,0],[.36,.35],[0,.5]],[0,L+18.4,z],bright,10,{crease:2});
  // Weathervane: an arrow over a small wheel.
  const vy=L+20.1,a=[-1.9,1.9];k.box(3.8,.12,.10,[0,vy,z],bright,{bevel:0,bottom:true});k.flat([[a[0]-.7,vy,z],[a[0]+.2,vy+.42,z],[a[0]+.2,vy-.42,z]],bright,[0,0,1]);k.flat([[a[1]-.5,vy,z],[a[1]+.5,vy+.5,z],[a[1]+.2,vy,z],[a[1]+.5,vy-.5,z]],bright,[0,0,1]);
  band(k,circle(.55,14,{y:vy+.95}),.16,z-.05,z+.05,bright,{closed:true});
}
