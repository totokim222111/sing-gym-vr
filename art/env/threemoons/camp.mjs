// The expedition's things: dome, airlock, tanks, rover, mast and dish, drill, instruments, lander, tents.
// Metres, +Y up, feet on y=0. Surface kinds: 1 painted shell, 2 bare metal, 3 rubber, 4 lamp, 5 window.
import {Kit} from '../palace/masonry.mjs';

const m=(hex,kind,light=0)=>({hex,kind,light});
const shell=m('#b3a998',1),shade=m('#8d857a',1),ochre=m('#a8672a',1),slate=m('#4d535b',1),steel=m('#878b8e',2),dark=m('#494d52',2),brass=m('#8f6f45',2),rubber=m('#26262a',3),foil=m('#a97c45',2),plate=m('#6f6c69',1);
export const lamp=(light,hex='#ffd6a0')=>m(hex,4,light),glass=(light,hex='#ffb765')=>m(hex,5,light);
const TAU=Math.PI*2,{sin,cos}=Math;
const kit=make=>{const k=new Kit(false);make(k);return k;};
const rod=(k,a,b,r,mat,sides=5)=>{if(Math.abs(a[0]-b[0])+Math.abs(a[2]-b[2])<1e-3){const y=Math.min(a[1],b[1]);k.lathe([[r,0],[r,Math.abs(a[1]-b[1])]],[a[0],y,a[2]],mat,sides);}else k.sweep([a,b],r*2,r*2,mat,{sides,cap:false,bottom:true,lift:-r});};
const pipe=(k,path,r,mat,sides=6)=>k.sweep(path,r*2,r*2,mat,{sides,cap:true,bottom:true,lift:-r});
const at=(r,a,y)=>[r*sin(a),y,r*cos(a)];

export const RADIUS=4.5;
/** Pressurised dome: skirt with anchor feet, twelve ribs, panel bands, a lit clerestory and an airlock on +Z. */
export const dome=kit(k=>{
  const R=RADIUS,prof=[[R+.16,0],[R+.16,.55],[R,.62],[R*.985,1.25],[R*.985,2.02]],cap=t=>[R*.985*cos(t*1.42)**.92,2.02+2.05*sin(t*1.42)];
  for(let j=0;j<=6;j++)prof.push(cap(j/6.6));
  k.lathe(prof.slice(0,3),[0,0,0],slate,30);k.lathe(prof.slice(2,5),[0,0,0],shell,30);k.lathe(prof.slice(4),[0,0,0],shell,30);
  k.lathe([[1.05,3.86],[1.05,4.16],[.9,4.28],[0,4.32]],[0,0,0],slate,14,{smooth:false});
  for(let i=0;i<12;i++){
    const a=TAU*(i+.5)/12,path=[at(R+.10,a,.4),at(R+.05,a,1.3),at(R+.05,a,2.0)];for(let j=1;j<=6;j++){const [r,y]=cap(j/6.6);path.push(at(r+.05,a,y+.03));}
    k.sweep(path,.17,.10,shade,{sides:4,cap:false});
    k.box(.34,.62,.5,at(R+.30,a,.31),dark,{bevel:.04,yaw:a});
  }
  for(let i=0;i<12;i++){ // Windows sit between ribs. Two are shuttered; the airlock takes one bay.
    if(i===0)continue;const a=TAU*i/12,lit=[0,.9,.75,.2,.85,.15,.6,.8,.2,.95,.7,.85][i],p=(u,y,d)=>[ (R+d)*sin(a)+u*cos(a),y,(R+d)*cos(a)-u*sin(a)];
    k.box(1.34,.64,.12,p(0,1.64,.0),slate,{bevel:.04,yaw:a,bottom:true});
    k.quad(p(-.56,1.42,.068),p(.56,1.42,.068),p(.56,1.86,.068),p(-.56,1.86,.068),lit>.3?glass(lit):glass(.12),[[-.56,-.22],[.56,-.22],[.56,.22],[-.56,.22]],[sin(a),0,cos(a)]);
    k.box(.05,.46,.05,p(.0,1.64,.08),slate,{bevel:0,yaw:a,bottom:true});
    if(i%3===2)k.box(.7,.5,.24,p(.1,.92,.08),ochre,{bevel:.04,yaw:a,bottom:true});
  }
  // Airlock: barrel vault, collar, door with a port, sill lamp.
  const D=2.3,w=1.15,arch=(r,z)=>Array.from({length:11},(_,i)=>{const t=Math.PI*i/10;return [r*cos(t),1.35+r*sin(t)*.95,z];});
  const hull=(r,z0,z1,mat)=>{const a=[[r,.38,z0],...arch(r,z0),[-r,.38,z0]],b=a.map(([x,y])=>[x,y,z1]);for(let i=0;i+1<a.length;i++)k.quad(a[i],a[i+1],b[i+1],b[i],mat,undefined,[a[i][0]+a[i+1][0],a[i][1]+a[i+1][1]-2.4,0]);};
  hull(w,R-.7,R+D,shell);for(const z of [R+.42,R+1.3,R+D-.10])hull(w+.09,z,z+.16,z>R+2?ochre:slate);
  const f=R+D+.02,e=f+.045,ring=arch(w+.02,e);
  for(let i=0;i+1<ring.length;i++)k.tri([0,1.2,e],ring[i],ring[i+1],plate,undefined,[0,0,1]);
  k.quad([-w-.02,.38,e],[w+.02,.38,e],[w+.02,1.36,e],[-w-.02,1.36,e],plate,undefined,[0,0,1]);
  k.box(1.26,1.86,.10,[0,1.36,f+.03],shade,{bevel:.10,bottom:true});k.box(.56,.44,.05,[0,1.72,f+.09],dark,{bevel:.06,bottom:true});
  k.quad([-.21,1.56,f+.12],[.21,1.56,f+.12],[.21,1.88,f+.12],[-.21,1.88,f+.12],glass(.95),[[-.2,-.15],[.2,-.15],[.2,.15],[-.2,.15]],[0,0,1]);
  k.box(.06,.5,.06,[.46,1.3,f+.13],brass,{bevel:0,bottom:true});
  k.box(.62,.12,.16,[0,2.56,f+.10],dark,{bevel:.02,bottom:true});k.quad([-.25,2.49,f+.04],[.25,2.49,f+.04],[.25,2.49,f+.17],[-.25,2.49,f+.17],lamp(1),undefined,[0,-1,0]);
  k.quad([-.25,2.52,f+.185],[.25,2.52,f+.185],[.25,2.59,f+.185],[-.25,2.59,f+.185],lamp(.9),undefined,[0,0,1]);
  // Landing, open treads, hand rails.
  k.box(2.3,.10,1.2,[0,.36,f+.66],dark,{bevel:.02});for(const x of [-1,1])k.box(.1,.34,.1,[x,.17,f+1.1],dark,{bevel:0});
  for(let i=0;i<2;i++)k.box(1.7,.07,.32,[0,.23-.13*i,f+1.42+.34*i],steel,{bevel:.015});
  for(const x of [-1.1,1.1]){for(const z of [.12,1.18])rod(k,[x,.4,f+z],[x,1.35,f+z],.026,ochre);rod(k,[x,1.36,f+.1],[x,1.36,f+1.2],.03,ochre);rod(k,[x,.9,f+.1],[x,.9,f+1.2],.018,ochre);rod(k,[x,1.36,f+1.2],[x,.75,f+2.0],.028,ochre);rod(k,[x,.05,f+2.0],[x,.75,f+2.0],.026,ochre);}
  // Roof clutter: vent stack, whip aerial, conduit down one rib.
  k.lathe([[.16,0],[.16,.7],[.26,.74],[.26,.9],[0,.98]],[1.7,3.7,-.6],steel,9);rod(k,[-1.2,3.9,.4],[-1.2,6.2,.4],.018,steel,4);
});

/** Lying cylinder with hoops, end domes and saddles. */
const barrel=(k,r,L,y,mat,hoop,n=14)=>{
  const z=[[-L/2-.55*r,.12],[-L/2-.42*r,.6],[-L/2-.14*r,.93],[-L/2,1],[L/2,1],[L/2+.14*r,.93],[L/2+.42*r,.6],[L/2+.55*r,.12]];
  const p=(j,i)=>{const a=TAU*i/n;return [r*z[j][1]*sin(a),y+r*z[j][1]*cos(a),z[j][0]];},N=(j,i)=>{const a=TAU*i/n,e=j<3?-(1-z[j][1]*.8):j>4?1-z[j][1]*.8:0,q=Math.hypot(1,e*2);return [sin(a)/q,cos(a)/q,e*2/q];};
  for(let j=0;j+1<z.length;j++)for(let i=0;i<n;i++){const v=[[j,i],[j,i+1],[j+1,i+1],[j+1,i]],f=o=>{for(const q of o)k.vertex(p(...v[q]),N(...v[q]),mat);};f([0,1,2]);f([0,2,3]);}
  for(const t of hoop)k.sweep([[0,y,t-.05],[0,y,t+.05]],2*r+.10,2*r+.10,slate,{sides:n,cap:true,bottom:true,lift:-r-.05});
};
export const habitat=kit(k=>{
  barrel(k,1.45,6.2,1.95,shell,[-2.9,-1,1,2.9],16);
  for(const z of [-2.3,2.3])k.box(2.3,.9,.34,[0,.45,z],dark,{bevel:.05});
  for(const s of [-1,1])for(const z of [-2,0,2]){k.box(.10,.62,.86,[s*1.40,2.18,z],slate,{bevel:.05,bottom:true});k.quad([s*1.462,1.98,z-.32],[s*1.462,1.98,z+.32],[s*1.462,2.38,z+.32],[s*1.462,2.38,z-.32],glass(z===0?.85:.5),[[-.32,-.2],[.32,-.2],[.32,.2],[-.32,.2]],[s,0,0]);}
  k.box(1.1,.35,1.7,[0,3.42,.6],shade,{bevel:.06});for(let i=0;i<5;i++)k.box(1.0,.05,.05,[0,3.62,.0+.3*i],dark,{bevel:0});
  rod(k,[.6,3.2,-2.2],[.6,5.4,-2.2],.03,steel);
});
export const tanks=kit(k=>{
  barrel(k,.78,3.4,1.18,shade,[-1.2,0,1.2]);
  for(const z of [-1.2,1.2])for(const x of [-.55,.55])k.box(.12,.7,.22,[x,.35,z],dark,{bevel:.02});
  k.lathe([[0,.32],[.62,.44],[.98,.86],[1.08,1.4],[.98,1.94],[.62,2.36],[0,2.48]],[2.7,0,-.6],shell,16);
  k.lathe([[1.12,1.33],[1.12,1.47]],[2.7,0,-.6],ochre,16);
  for(let i=0;i<4;i++){const a=TAU*(i+.5)/4;rod(k,[2.7+1.05*sin(a),0,-.6+1.05*cos(a)],[2.7+.9*sin(a),1.1,-.6+.9*cos(a)],.055,dark);k.box(.3,.06,.3,[2.7+1.05*sin(a),.03,-.6+1.05*cos(a)],dark,{bevel:0});}
  pipe(k,[[.2,1.95,1.3],[.9,2.15,.9],[1.8,2.0,.1],[2.3,2.3,-.5]],.05,brass);pipe(k,[[-.3,.2,1.9],[.8,.12,2.4],[2.2,.10,2.3],[3.2,.12,1.4]],.05,rubber,5);
  k.box(.5,.9,.36,[1.35,.45,1.9],ochre,{bevel:.05});k.box(.28,.2,.03,[1.35,.66,2.09],dark,{bevel:0});
});

/** Tracked rover, seen from its flank. Nose on +Z. */
export const rover=kit(k=>{
  for(const s of [-1,1]){
    const x=s*.98,L=1.55,path=[];for(let i=0;i<=7;i++){const a=Math.PI*i/7;path.push([L+.40*sin(a),.44-.40*cos(a)]);}for(let i=0;i<=7;i++){const a=Math.PI*i/7;path.push([-L-.40*sin(a),.44+.40*cos(a)]);}
    // Rubber belt with grousers around the wheels.
    k.slab(path,.40,[x,0,0],rubber,{yaw:-Math.PI/2,bevel:.03});
    let run=0;for(let i=0;i<path.length;i++){const a=path[i],b=path[(i+1)%path.length],d=[b[0]-a[0],b[1]-a[1]],l=Math.hypot(...d),n=Math.max(1,Math.round(l/.19));
      for(let j=0;j<n;j++){const t=(j+.5)/n,z=a[0]+d[0]*t,y=a[1]+d[1]*t,o=[d[1]/l,-d[0]/l];if(o[1]>-.9||y>.3)k.box(.46,.035,.07,[x,y+o[1]*.012,z+o[0]*.012],dark,{bevel:0,pitch:-Math.atan2(d[1],d[0]),bottom:true});}run+=l;}
    for(let i=0;i<5;i++){const z=-1.45+.725*i;k.sweep([[x+s*.18,.40,z],[x+s*.25,.40,z]],.56,.56,shade,{sides:12,cap:true,bottom:true,lift:-.28});k.sweep([[x+s*.22,.40,z],[x+s*.28,.40,z]],.20,.20,dark,{sides:8,cap:true,bottom:true,lift:-.10});}
    k.box(.62,.06,3.7,[x,.92,0],ochre,{bevel:.02,bottom:true});k.box(.06,.16,3.5,[x+s*.28,.86,0],slate,{bevel:0,bottom:true});
  }
  k.box(1.56,.46,3.3,[0,.78,0],slate,{bevel:.06,bottom:true});
  // Cab with raked glass, open bed with cases behind it.
  const side=[[.05,.98],[1.55,.98],[1.72,1.28],[1.34,2.02],[.10,2.10]];k.slab(side,1.72,[0,0,0],shell,{yaw:-Math.PI/2,bevel:.06});
  k.box(1.5,.07,1.3,[0,2.11,.70],shade,{bevel:.02});
  for(const s of [-1,1]){const x=s*.868;k.quad([x,1.36,.30],[x,1.36,1.46],[x,1.86,1.26],[x,1.90,.30],glass(.34),[[-.5,-.25],[.5,-.25],[.4,.25],[-.5,.25]],[s,0,0]);k.box(.03,.56,.05,[x,1.62,.82],slate,{bevel:0,bottom:true});k.box(.05,.05,.26,[x+s*.02,1.22,.5],dark,{bevel:0,bottom:true});}
  k.quad([-.74,1.36,1.712],[.74,1.36,1.712],[.70,1.94,1.404],[-.70,1.94,1.404],glass(.30),[[-.7,-.3],[.7,-.3],[.7,.3],[-.7,.3]],[0,.4,1]);
  for(const x of [-.6,.6]){k.box(.26,.18,.14,[x,1.10,1.70],dark,{bevel:.03,bottom:true});k.quad([x-.09,1.04,1.775],[x+.09,1.04,1.775],[x+.09,1.16,1.775],[x-.09,1.16,1.775],lamp(.85),undefined,[0,0,1]);}
  for(const [w,h,d,x,z,c] of [[.7,.5,.8,-.42,-.55,ochre],[.62,.38,.7,.44,-.5,shade],[.9,.44,.6,-.2,-1.25,slate],[.42,.7,.42,.62,-1.3,shell]]){k.box(w,h,d,[x,1.02+h/2,z],c,{bevel:.04});k.box(w+.02,.04,d+.02,[x,1.02+h*.72,z],dark,{bevel:0});}
  for(const s of [-1,1]){rod(k,[s*.84,1.0,-1.62],[s*.84,1.5,-1.62],.022,steel);rod(k,[s*.84,1.5,-1.62],[s*.84,1.5,.0],.022,steel);rod(k,[s*.84,1.0,-.8],[s*.84,1.5,-.8],.02,steel);}
  rod(k,[-.84,1.5,-1.62],[.84,1.5,-1.62],.022,steel);rod(k,[.7,2.1,.2],[.72,3.7,.05],.012,steel,3);k.box(1.2,.09,.12,[0,2.22,1.28],dark,{bevel:.02,bottom:true});
  k.lathe([[.06,0],[.06,.1],[.14,.13],[.14,.26],[0,.3]],[-.5,2.14,.5],slate,9);
});

export const MAST=8.6;
export const mast=kit(k=>{
  const s=.30,leg=[0,1,2].map(i=>[s*sin(TAU*i/3),s*cos(TAU*i/3)]),n=9,H=MAST-.35;
  k.box(1.3,.22,1.3,[0,.11,0],dark,{bevel:.04});for(const [x,z] of leg)rod(k,[x,.2,z],[x,H,z],.036,steel,5);
  for(let i=0;i<n;i++)for(let j=0;j<3;j++){const a=leg[j],b=leg[(j+1)%3],y0=.25+(H-.3)*i/n,y1=.25+(H-.3)*(i+1)/n;rod(k,[a[0],i%2?y0:y1,a[1]],[b[0],i%2?y1:y0,b[1]],.016,dark,3);rod(k,[a[0],y1,a[1]],[b[0],y1,b[1]],.014,dark,3);}
  k.lathe([[.42,0],[.42,.10],[.2,.12],[.2,.34]],[0,H,0],dark,10);
  for(let i=0;i<3;i++){const a=TAU*(i+.3)/3;k.sweep([[.2*sin(a),H-1.6,.2*cos(a)],[3.0*sin(a),.1,3.0*cos(a)]],.018,.018,steel,{sides:3,cap:false});k.box(.34,.24,.34,[3.0*sin(a),.1,3.0*cos(a)],dark,{bevel:.03});}
  k.box(.55,.8,.34,[.0,1.3,.42],shell,{bevel:.05,bottom:true});k.box(.40,.5,.02,[0,1.34,.60],shade,{bevel:0});
  for(const y of [4.2,5.6]){k.box(.16,.7,.12,[-.42,y,.1],shell,{bevel:.03,bottom:true});rod(k,[-.42,y,.1],[-.2,y,.05],.025,dark);}
});
/** Moving head: origin on the bearing, looking along -Z and up. */
export const dish=kit(k=>{
  const R=1.55,c=cos(.62),s=sin(.62),turn=([x,y,z])=>[x,.62+y*c-z*s,-(y*s+z*c)],prof=t=>[R*t,.42*t*t],n=20,ringN=5;
  k.lathe([[.18,0],[.18,.26],[.10,.30]],[0,0,0],dark,9);for(const x of [-.24,.24])k.box(.08,.62,.24,[x,.45,0],slate,{bevel:.02,bottom:true});k.box(.40,.24,.3,[0,.62,.10],dark,{bevel:.04,bottom:true});
  const p=(j,i,o)=>{const [r,h]=prof(j/ringN),a=TAU*i/n;return turn([r*sin(a),r*cos(a),h+.18-o]);},N=(j,i,g)=>{const t=j/ringN,a=TAU*i/n,q=Math.hypot(1,.54*t),v=[-.54*t*sin(a)/q*g,-.54*t*cos(a)/q*g,g/q];return [v[0],v[1]*c-v[2]*s,-(v[1]*s+v[2]*c)];};
  for(const [o,g,mat] of [[0,1,shell],[.045,-1,shade]])for(let j=0;j<ringN;j++)for(let i=0;i<n;i++){const v=[[j,i],[j,i+1],[j+1,i+1],[j+1,i]],f=q=>{for(const e of g>0?q:[q[0],q[2],q[1]])k.vertex(p(...v[e],o),N(...v[e],g),mat);};if(j)f([0,2,1]);f([0,3,2]);}
  for(let i=0;i<n;i++)k.quad(p(ringN,i,0),p(ringN,i+1,0),p(ringN,i+1,.045),p(ringN,i,.045),slate,undefined,turn([sin(TAU*i/n),cos(TAU*i/n),0]).map((v,q)=>v-turn([0,0,0])[q]));
  for(let i=0;i<8;i++){const a=TAU*i/8;k.sweep([turn([.2*sin(a),.2*cos(a),.08]),turn([.9*sin(a),.9*cos(a),.20]),turn([1.5*sin(a),1.5*cos(a),.50])],.05,.05,slate,{sides:3,cap:false,bottom:true});}
  const feed=turn([0,0,1.42]);for(let i=0;i<3;i++){const a=TAU*(i+.5)/3;k.sweep([turn([1.3*sin(a),1.3*cos(a),.46]),feed],.035,.035,steel,{sides:3,cap:false,bottom:true});}
  k.box(.20,.20,.30,feed,dark,{bevel:.03,bottom:true,pitch:.62});k.box(.05,.05,.05,[0,1.62,.98],lamp(.6,'#ff9a50'),{bevel:0,bottom:true});
});

/** Work light on a tripod: two heads, a cable down one leg. */
export const workLight=kit(k=>{
  for(let i=0;i<3;i++){const a=TAU*i/3+.4;rod(k,[.62*sin(a),0,.62*cos(a)],[0,1.25,0],.022,dark,4);}rod(k,[0,.9,0],[0,1.72,0],.024,steel,5);
  k.box(.78,.05,.05,[0,1.72,0],dark,{bevel:0,bottom:true});
  for(const x of [-.24,.24]){k.box(.36,.28,.12,[x,1.86,0],ochre,{bevel:.03,bottom:true,pitch:.28});const p=(u,v)=>[x+u,1.86+v*.96-.0195,.085-v*.28];k.quad(p(-.14,-.10),p(.14,-.10),p(.14,.10),p(-.14,.10),lamp(1),undefined,[0,-.28,1]);for(let j=0;j<4;j++)k.box(.30,.02,.05,[x,1.77+.06*j,-.08],dark,{bevel:0,bottom:true});}
});
export const crate=(w,h,d,mat=ochre)=>kit(k=>{
  k.box(w,h,d,[0,h/2+.05,0],mat,{bevel:.035});for(const x of [-w*.36,w*.36]){k.box(.07,h+.025,d+.03,[x,h/2+.05,0],dark,{bevel:0});k.box(.12,.06,d*.9,[x,.03,0],dark,{bevel:0});}
  k.box(w+.02,.03,d+.02,[0,h*.74+.05,0],slate,{bevel:0,bottom:true});for(const x of [-w*.16,w*.16])k.box(.12,.12,.03,[x,h*.74+.03,d/2+.015],steel,{bevel:0,bottom:true});
  k.box(w*.22,h*.26,.012,[0,h*.34,d/2+.006],shell,{bevel:0});
});
export const crates={ochre:crate(1.1,.62,.72),shell:crate(.82,.5,.6,shell),slate:crate(1.35,.78,.8,slate)};

/** Survey drill: braced tripod derrick, rotary head, string of rods, tray of cores. */
export const drill=kit(k=>{
  const H=4.6,f=[0,1,2].map(i=>[1.45*sin(TAU*i/3+.5),1.45*cos(TAU*i/3+.5)]);
  for(const [x,z] of f){rod(k,[x,0,z],[x*.10,H,z*.10],.055,ochre,6);k.box(.36,.07,.36,[x,.035,z],dark,{bevel:0});}
  for(const t of [.22,.5,.76])for(let i=0;i<3;i++){const a=f[i],b=f[(i+1)%3],q=1-.9*t,y=H*t;rod(k,[a[0]*q,y,a[1]*q],[b[0]*q,y,b[1]*q],.026,steel,4);if(t<.6){const u=1-.9*(t+.27);rod(k,[a[0]*q,y,a[1]*q],[b[0]*u,H*(t+.27),b[1]*u],.018,steel,3);}}
  k.lathe([[.14,0],[.14,.16],[.05,.2]],[0,H-.05,0],dark,8);rod(k,[0,0,0],[0,H-.1,0],.045,steel,7);
  k.box(.46,.52,.40,[0,1.9,0],slate,{bevel:.05,bottom:true});k.lathe([[.15,0],[.15,.42],[.10,.46]],[0,2.16,0],steel,10);k.lathe([[.12,-.22],[.16,-.16],[.16,0]],[0,1.64,0],brass,9);
  k.lathe([[.95,0],[.62,.18],[.30,.34],[.16,.36]],[0,-.02,0],m('#6d5148',0),11);k.lathe([[.15,0],[.15,.44],[.19,.46]],[0,.2,0],dark,9);
  pipe(k,[[.23,1.95,.05],[.8,1.5,.6],[1.2,.3,1.6],[1.9,.08,2.4],[2.5,.35,2.7]],.045,rubber,5);
  k.box(1.15,.78,.72,[3.0,.44,2.75],shade,{bevel:.06});k.box(.9,.46,.03,[3.0,.50,3.12],dark,{bevel:0});for(let i=0;i<4;i++)k.box(.8,.03,.04,[3.0,.36+.1*i,3.14],steel,{bevel:0});k.lathe([[.05,0],[.05,.4]],[3.35,.8,2.6],dark,6);
  k.box(1.5,.07,.5,[-1.9,.42,1.3],steel,{bevel:0,bottom:true});for(const x of [-2.5,-1.3])k.box(.06,.40,.44,[x,.2,1.3],dark,{bevel:0});for(let i=0;i<4;i++)k.sweep([[-2.55,.49,1.13+.115*i],[-1.25,.49,1.13+.115*i]],.085,.085,i%2?m('#6a5648',0):m('#4c4744',0),{sides:5,cap:true,bottom:true,lift:-.04});
  for(const z of [-.10])k.box(.30,.24,.12,[.55,3.0,z+.55],ochre,{bevel:.03,bottom:true});k.quad([.43,2.92,.52],[.67,2.92,.52],[.67,3.08,.52],[.43,3.08,.52],lamp(1),undefined,[0,0,1]);
});
export const instrument=kit(k=>{
  for(let i=0;i<3;i++){const a=TAU*i/3;rod(k,[.46*sin(a),0,.46*cos(a)],[.05*sin(a),1.18,.05*cos(a)],.02,ochre,4);rod(k,[.30*sin(a),.42,.30*cos(a)],[0,.62,0],.010,steel,3);}
  k.lathe([[.10,0],[.10,.06],[.05,.08],[.05,.15]],[0,1.16,0],dark,9);k.box(.22,.26,.16,[0,1.44,0],shell,{bevel:.03,bottom:true});k.sweep([[0,1.46,-.17],[0,1.46,.21]],.12,.12,dark,{sides:9,cap:true,bottom:true,lift:-.06});for(const x of [-.14,.14])k.box(.035,.24,.07,[x,1.42,0],slate,{bevel:0,bottom:true});
  k.box(.03,.03,.012,[.06,1.53,.084],lamp(.55,'#ffb060'),{bevel:0});
});
/** Can on spikes with a small tilted solar leaf. */
export const sounder=kit(k=>{
  k.lathe([[.20,.10],[.24,.14],[.24,.44],[.18,.50],[0,.52]],[0,0,0],foil,11);for(let i=0;i<3;i++){const a=TAU*i/3;rod(k,[.34*sin(a),0,.34*cos(a)],[.18*sin(a),.22,.18*cos(a)],.02,dark,4);}
  rod(k,[0,.5,0],[0,1.15,0],.018,steel,4);k.box(.62,.025,.42,[0,1.2,0],slate,{bevel:0,pitch:-.6,bottom:true});for(let i=0;i<3;i++)k.box(.60,.004,.015,[0,1.215+(i-1)*.065,(i-1)*.098],steel,{bevel:0,pitch:-.6});
});

/** Lander: octagonal cabin over tanks and a skirt engine, four braced legs, ladder and marker lights. */
export const lander=kit(k=>{
  const o=[1.55,1.62,1.62,1.5];k.lathe([[1.0,1.3],[1.72,1.55],[1.80,2.15],[1.66,2.35]],[0,0,0],foil,8,{facet:true,turn:Math.PI/8});
  k.lathe([[1.55,2.35],[1.62,2.7],[1.5,3.55],[1.0,4.15],[.62,4.3],[.62,4.55],[0,4.62]],[0,0,0],shell,8,{facet:true,turn:Math.PI/8});
  k.lathe([[.28,1.3],[.36,1.05],[.62,.52]],[0,0,0],dark,12);k.lathe([[.60,.52],[.34,1.04],[.0,1.05]],[0,0,0],rubber,12);
  for(let i=0;i<4;i++){const a=TAU*(i+.5)/4,p=(r,y,u=0)=>[r*sin(a)+u*cos(a),y,r*cos(a)-u*sin(a)];
    rod(k,p(1.6,2.0),p(2.75,.16),.085,steel,7);for(const u of [-.62,.62])rod(k,p(1.45,1.45,u),p(2.45,.72),.045,dark,5);k.lathe([[.42,0],[.42,.07],[.16,.16],[0,.18]],p(2.78,0),steel,10);
    k.lathe([[0,1.38],[.36,1.52],[.46,1.86],[.36,2.2],[0,2.32]],[1.55*sin(a+TAU/8),0,1.55*cos(a+TAU/8)],i%2?shade:brass,9);
    k.box(.10,.10,.10,p(1.72,2.42),lamp(1,'#ffbf80'),{bevel:0,bottom:true});}
  // Hatch, porch and ladder face -Z, towards the plateau.
  k.box(.86,1.0,.12,[0,2.98,-1.47],slate,{bevel:.08,bottom:true});k.quad([-.17,3.05,-1.54],[.17,3.05,-1.54],[.17,3.32,-1.54],[-.17,3.32,-1.54],glass(.9),[[-.17,-.13],[.17,-.13],[.17,.13],[-.17,.13]],[0,0,-1]);
  for(const s of [-1,1]){const a=Math.PI-s*TAU/8,p=(u,y,d)=>[(1.46+d)*sin(a)+u*cos(a),y,(1.46+d)*cos(a)-u*sin(a)];k.box(.62,.46,.08,p(0,3.12,.02),slate,{bevel:.06,yaw:a,bottom:true});k.quad(p(-.2,2.98,.065),p(.2,2.98,.065),p(.2,3.26,.065),p(-.2,3.26,.065),glass(.8),[[-.2,-.14],[.2,-.14],[.2,.14],[-.2,.14]],[sin(a),0,cos(a)]);}
  k.box(1.0,.06,.6,[0,2.40,-1.9],dark,{bevel:0,bottom:true});for(const x of [-.24,.24])rod(k,[x,2.4,-2.18],[x,.1,-2.75],.028,ochre,4);for(let i=0;i<8;i++)rod(k,[-.24,.28+.28*i,-2.70+.0695*i],[.24,.28+.28*i,-2.70+.0695*i],.016,ochre,3);
  rod(k,[.5,4.3,.3],[.5,6.0,.3],.02,steel,4);k.lathe([[0,0],[.3,.1],[.42,.24]],[-.55,4.35,.1],shade,11);k.box(.08,.08,.08,[.5,6.02,.3],lamp(1,'#ff9a50'),{bevel:0});
});
/** Marker lamp set around the pad. */
export const marker=kit(k=>{k.lathe([[.15,0],[.15,.05],[.07,.09],[.07,.24]],[0,0,0],dark,8);k.lathe([[.075,.24],[.075,.34],[0,.38]],[0,0,0],lamp(1,'#ffbf80'),7);});
/** Survey stake with a small lamp under a hood: a row of them leads from the deck to the gate. */
export const stake=kit(k=>{
  k.box(.20,.05,.20,[0,.025,0],dark,{bevel:0});k.lathe([[.026,.04],[.026,.86]],[0,0,0],steel,5);k.lathe([[.034,.50],[.034,.66]],[0,0,0],ochre,5);
  k.lathe([[.040,.86],[.040,.97]],[0,0,0],lamp(.9,'#ffbf80'),6);k.lathe([[.062,.97],[.045,1.01],[0,1.02]],[0,0,0],dark,6);
});
/** Ridge tent and lamp pole left at the foot of the gate. */
export const outpost=kit(k=>{
  const w=1.5,h=1.9,L=3.6,c=m('#b08a5a',6);for(const s of [-1,1])k.quad([s*w,0,-L/2],[s*w,0,L/2],[0,h,L/2],[0,h,-L/2],c,undefined,[s,.7,0]);for(const z of [-1,1])k.tri([-w,0,z*L/2],[w,0,z*L/2],[0,h,z*L/2],z>0?glass(.75):c,undefined,[0,0,z]);
  rod(k,[2.6,0,1],[2.6,3.4,1],.05,steel);k.box(.5,.3,.3,[2.6,3.4,1],lamp(1),{bevel:0,bottom:true});k.box(1.2,.9,.8,[-2.6,.45,.6],slate,{bevel:0});
});
/** Cable or hose laid over the ground. */
export const cable=(path,r,mat='rubber')=>kit(k=>pipe(k,path,r,mat==='rubber'?rubber:ochre,5));
