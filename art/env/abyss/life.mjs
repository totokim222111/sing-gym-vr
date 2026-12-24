// Animals, each around its own origin with the nose to +x and the back to +y. life.ts makes them swim.
// The flex channel says how far a part follows the stroke of its limb.
import * as T from 'three';
import {add,cross,lerp,smooth,unit} from './kit.mjs';
const PI=Math.PI,lin=hex=>new T.Color(hex).toArray(),mixed=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t));

/** A fin with real thickness. Stations run from the root outwards: leading edge, trailing edge, thickness. */
function fin(k,stations,kind,paintAt,flexAt=()=>0,chord=5){
  const pts=[],idx=[],q=[];
  for(const side of [1,-1])for(const [s,{a,b,t}] of stations.entries()){
    const d=add(b,a,-1),along=unit(add(stations[Math.min(stations.length-1,s+1)].a,stations[Math.max(0,s-1)].a,-1)),n=unit(cross(d,along));
    for(let j=0;j<=chord;j++){const f=j/chord,w=t*2.1*Math.sqrt(f)*(1-f)*side;pts.push(add(add(a,d,f),n[1]<0?n.map(v=>-v):n,w));q.push([s/(stations.length-1),f,side]);}
  }
  const n=chord+1,half=stations.length*n;
  for(const o of [0,half])for(let s=0;s+1<stations.length;s++)for(let j=0;j<chord;j++){const a=o+s*n+j,b=a+n;idx.push(a,b,a+1,a+1,b,b+1);}
  // Point every face outward, whichever way the fin was drawn.
  for(let i=0;i<idx.length;i+=3){const [a,b,c]=idx.slice(i,i+3),f=cross(add(pts[b],pts[a],-1),add(pts[c],pts[a],-1)),up=a<half?1:-1;if(f[1]*up<0)[idx[i+1],idx[i+2]]=[c,b];}
  const from=k.pos.length/3;k.surface(pts,idx,(p,_,i)=>({rgb:paintAt(...q[i]),kind,light:0}),{uv:(_,i)=>[q[i][0],q[i][1]+3]});
  for(let i=0;i<idx.length;i++)k.lamp[from+i]=flexAt(q[idx[i]][0]);
}
export function whale(k){
  const back=lin('#33424c'),flank=lin('#5a6d76'),belly=lin('#c9cfc8');
  //          x    centre  up   down  width squareness
  const S=[[7.05,-.02,.05,.06,.10,2],[6.85,-.02,.20,.20,.45,2.2],[6.2,.0,.40,.46,.84,2.4],[5.3,.02,.62,.86,1.10,2.3],[4.1,.04,.88,1.24,1.32,2.2],[2.7,.05,1.05,1.48,1.46,2.1],[1.2,.05,1.12,1.46,1.46,2],[-.4,.06,1.08,1.26,1.32,2],[-2.0,.08,.95,.98,1.06,2],[-3.5,.12,.74,.72,.76,2],[-4.8,.15,.52,.52,.46,1.9],[-5.8,.16,.34,.34,.25,1.8],[-6.5,.16,.18,.18,.16,1.8]];
  const n=20,fine=[];for(let i=0;i+1<S.length;i++)for(const f of i<3||i>8?[0]:[0,.5])fine.push(S[i].map((v,c)=>f?((v+S[i+1][c])/2*1.012):v));fine.push(S.at(-1));
  const pts=[],idx=[],chart=[];
  for(const [x,y,up,dn,w,e] of fine)for(let i=0;i<n;i++){const a=2*PI*i/n,c=Math.cos(a),s=Math.sin(a),r=1/Math.pow(Math.pow(Math.abs(c),e)+Math.pow(Math.abs(s),e),1/e);pts.push([x,y+(c>0?up:dn)*c*r,w*s*r]);chart.push([x,a>PI?2*PI-a:a]);}
  for(let j=0;j+1<fine.length;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,b,a+n,b,b+n,a+n);}
  const nose=pts.push([7.12,-.02,0])-1;chart.push([7.12,1.5]);for(let i=0;i<n;i++)idx.push(nose,(i+1)%n,i);
  k.surface(pts,idx,(p,q)=>{const t=q[1];return {rgb:t>.1?mixed(flank,back,smooth(.1,.75,t)):mixed(flank,belly,smooth(.12,-.55,t)*smooth(-5.8,-2.5,p[0])),kind:32,light:0};},{uv:(_,i)=>chart[i]});
  // Knobs on the head, eyes, blowhole ridge, dorsal fin.
  const knob=(x,y,z,r)=>{const g=new T.IcosahedronGeometry(1,0),v=g.attributes.position;for(let i=0;i<v.count;i+=3){for(const j of [0,1,2]){const d=[v.getX(i+j),v.getY(i+j),v.getZ(i+j)];k.vertex([x+d[0]*r*1.4,y+d[1]*r*.8,z+d[2]*r],d,{rgb:back.map(c=>c*1.35),kind:32,light:0},[x,.4]);}}};
  for(const s of [-1,1]){for(const [x,y,z,r] of [[6.6,.30,.30,.06],[6.1,.42,.42,.07],[5.6,.52,.50,.07],[5.0,.63,.56,.06],[6.2,.12,.80,.06],[5.5,.16,1.02,.06],[4.9,.22,1.16,.05]])knob(x,y,z*s,r);
    k.put({at:[3.95,-.30,s*1.325],pitch:s*PI/2},k=>{k.lathe([[.17,-.05],[.13,.02],[.085,.03]],[0,0,0],{rgb:back.map(c=>c*.9),kind:32,light:0},10);k.lathe([[.085,.02],[.06,.06],[0,.075]],[0,0,0],{rgb:[.004,.004,.005],kind:32,light:0},10);});}
  k.put({at:[-1.7,1.02,0]},k=>k.loft([[.75,.0,.10],[.10,.24,.085],[-.38,.46,.05],[-.66,.42,.02]].map(([x,y,w])=>[[x+.10,-.12,w],[x-.35,-.12,w],[x-.18,y,w*.3],[x-.18,y,-w*.3],[x-.35,-.12,-w],[x+.10,-.12,-w]]),{rgb:back,kind:32,light:0},{crease:.3}));
  for(const s of [-1,1]){
    // Long flippers with a knobbled leading edge.
    const st=Array.from({length:8},(_,i)=>{const t=i/7,x=2.9-1.5*t*t-.4*t,z=1.05+4.2*t-.25*t*t,y=-.72-1.0*t+.25*t*t,c=(1.15-.62*t)*(t>.95?.35:1),bump=.07*Math.cos(t*30)*(t>.05?1:0);return {a:[x+c*.42+bump,y,z*s],b:[x-c*.58,y-.03,(z-.05)*s],t:.13*(1-.65*t)};});
    fin(k,st,32,(t,f,side)=>side>0?mixed(back,flank,.4*t):mixed(belly,flank,.15+.3*f),t=>t,4);
    // Flukes with a notch between them.
    const fl=Array.from({length:6},(_,i)=>{const t=i/5;return {a:[-5.95-1.45*Math.pow(t,1.35),.16,s*(.08+2.45*t)],b:[-6.75-.20*Math.sin(t*PI)-.95*t*t+.12*(1-t),.16,s*(.03+2.50*t)],t:.10*(1-.8*t)};});
    fin(k,fl,32,(t,f,side)=>side>0?back:mixed(back,belly,.55*Math.sin(f*PI)*(1-.5*t)),undefined,3);
  }
}
export function fish(k){ // 0.42 m, silver with a darker back.
  const back=lin('#4a6570'),side=lin('#c7d3d3'),n=6,S=[[.21,.0,.008,.006],[.14,.004,.042,.022],[.03,.002,.060,.030],[-.08,.0,.040,.018],[-.155,.0,.012,.006]],pts=[],idx=[];
  for(const [x,y,h,w] of S)for(let i=0;i<n;i++){const a=2*PI*i/n;pts.push([x,y+h*Math.cos(a),w*Math.sin(a)]);}
  for(let j=0;j+1<S.length;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,b,a+n,b,b+n,a+n);}
  k.surface(pts,idx,p=>({rgb:mixed(side,back,smooth(.012,.045,p[1])),kind:33,light:0}));
  const c={rgb:mixed(side,back,.55),kind:33,light:0},t=(a,b,d)=>{const nn=[0,.1,1];for(const v of [a,b,d])k.vertex(v,nn,c);};
  t([-.145,.0,0],[-.225,.062,0],[-.185,.004,0]);t([-.145,.0,0],[-.185,.004,0],[-.225,-.058,0]);t([.05,.055,0],[-.06,.075,0],[-.07,.035,0]);t([-.01,-.052,0],[-.07,-.066,0],[-.07,-.030,0]);
}
export function turtle(k){ // About 1.3 m from beak to tail.
  const shell=lin('#6d5a34'),edge=lin('#a18a52'),skin=lin('#73765a'),plate=lin('#cabd8c'),n=20,m=6,pts=[],idx=[],uv=[];
  const rim=a=>[.10+.50*Math.cos(a)*(1+.06*Math.cos(a)),.40*Math.sin(a)*(1-.10*Math.cos(a))];
  for(let j=0;j<=m;j++)for(let i=0;i<n;i++){const a=2*PI*i/n,f=j/m,[x,z]=rim(a);pts.push([.05+(x-.05)*Math.sin(f*PI/2),.24*Math.cos(f*PI/2)*(1-.12*Math.cos(a)),z*Math.sin(f*PI/2)]);uv.push([pts.at(-1)[0],pts.at(-1)[2]]);}
  for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,b,a+n,b,b+n,a+n);}
  k.surface(pts,idx,p=>({rgb:mixed(shell,edge,smooth(.10,.0,p[1])),kind:34,light:0}),{uv:(_,i)=>uv[i]});
  k.surface([...Array.from({length:n},(_,i)=>{const [x,z]=rim(2*PI*i/n);return [x,0,z];}),...Array.from({length:n},(_,i)=>{const [x,z]=rim(2*PI*i/n);return [x*.6,-.09,z*.6];}),[.05,-.10,0]],Array.from({length:n},(_,i)=>{const j=(i+1)%n;return [i,j,n+i,j,n+j,n+i,n+i,n+j,2*n];}).flat(),{rgb:plate,kind:34,light:0},{uv:()=>[9,9]});
  const S=[[.56,.03,.07,.075],[.66,.05,.065,.07],[.74,.07,.085,.08],[.84,.065,.075,.065],[.91,.045,.03,.03]];
  k.loft(S.map(([x,y,h,w])=>Array.from({length:8},(_,i)=>{const a=PI*i/4;return [x,y+h*Math.cos(a),w*Math.sin(a)];})),{rgb:skin,kind:34,light:0},{crease:.2,chart:()=>[9,9]});
  for(const s of [-1,1]){
    const front=Array.from({length:7},(_,i)=>{const t=i/6;return {a:[.46-.15*t-.42*t*t,.0,s*(.26+.72*t)],b:[.27-.18*t-.45*t*t,-.01,s*(.28+.64*t)],t:.035*(1-.7*t)};});
    fin(k,front,34,(t,f,side)=>side>0?mixed(skin,edge,.35*t):mixed(skin,plate,.6),t=>t,3);
    fin(k,Array.from({length:4},(_,i)=>{const t=i/3;return {a:[-.32-.16*t,-.01,s*(.18+.22*t)],b:[-.42-.24*t,-.02,s*(.12+.16*t)],t:.025*(1-.6*t)};}),34,()=>skin,t=>t*.3,2);
  }
}
export function jelly(k){ // Bell of 0.9 m with trailing threads, hung from its crown.
  const pale=lin('#dcd2b4'),deep=lin('#8f9fa8');k.flex=p=>Math.min(1,Math.max(0,-p[1]/2.6));
  const prof=[[0,.34],[.16,.325],[.30,.25],[.41,.11],[.45,-.04],[.41,-.10]],n=16,pts=[],idx=[];
  for(const [w,y] of prof)for(let i=0;i<n;i++){const a=2*PI*i/n,q=w*(1+(y<0?.05:0)*Math.cos(a*8));pts.push([q*Math.sin(a),y,q*Math.cos(a)]);}
  for(let j=0;j+1<prof.length;j++)for(let i=0;i<n;i++){const a=j*n+i,b=j*n+(i+1)%n;idx.push(a,a+n,b,b,a+n,b+n);}
  k.surface(pts,idx,p=>({rgb:mixed(deep,pale,smooth(-.1,.34,p[1])),kind:35,light:0}),{uv:p=>[Math.atan2(p[0],p[2]),p[1]]});
  for(let i=0;i<10;i++){const a=2*PI*i/10,arm=i%2,l=arm?1.1:2.4,r=arm?.12:.40,w=arm?.075:.012,s=[Math.cos(a),0,-Math.sin(a)],seg=arm?4:5;
    for(let j=0;j<seg;j++){const p=t=>[(r+.10*Math.sin(t*5+i)*t)*Math.sin(a),-.02-l*t,(r+.10*Math.sin(t*5+i)*t)*Math.cos(a)],A=p(j/seg),B=p((j+1)/seg),wa=w*(1-.6*j/seg),wb=w*(1-.6*(j+1)/seg),v=[add(A,s,-wa),add(A,s,wa),add(B,s,wb),add(B,s,-wb)],f=1-j/seg;for(const e of [0,1,2,0,2,3])k.vertex(v[e],[Math.sin(a),.2,Math.cos(a)],{rgb:mixed(deep,pale,arm?.8:.3).map(c=>c*(.3+.7*(e>1?f-1/seg:f))),kind:35,light:0},[9,arm]);}}
  k.flex=0;
}
