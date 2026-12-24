// The survey ship's dorsal deck, lit by the disc it is heading for.
//
//     node art/env/horizon/build.mjs [--quick]
//
// Everything stands in world metres and is written as a few merged blocks. The only light out here
// is the disc, so its shadows are traced once and travel with the vertices:
// TEXCOORD_0 = (surface kind, light from the disc or emission), TEXCOORD_1 = surface centimetres,
// COLOR_0 = square root of the pigment and of the light from the ship's own lamps.
// The same trace gives the deck its long shadows (public/environments/horizon/deck-light.webp).
import * as T from 'three';
import sharp from 'sharp';
import {Hierarchy,Kit,writeKits} from '../palace/masonry.mjs';

const QUICK=process.argv.includes('--quick');
const K={hull:0,metal:1,dark:2,foil:3,lamp:4,window:5,radiator:6,mark:7,rock:8,tile:9};
const ink=(hex,kind,light=0)=>({hex,kind:K[kind],light});
const P={
  hull:ink('#66727f','hull'),deep:ink('#434e5b','hull'),pale:ink('#a9b0b3','hull'),white:ink('#c9ccc8','hull'),
  metal:ink('#8d979e','metal'),copper:ink('#a8754a','metal'),dark:ink('#20262e','dark'),black:ink('#0e1217','dark'),
  foil:ink('#c28d45','foil'),strip:ink('#ffe9cc','lamp',1),dim:ink('#ffd9a8','lamp',.26),amber:ink('#ffae52','lamp',.8),
  yellow:ink('#a97b22','hull'),window:ink('#ffd59a','window',.9),cabin:ink('#ffd59a','window',.35),radiator:ink('#39434f','radiator'),mark:ink('#c99b3c','mark'),
  rock:ink('#6f675f','rock'),tile:ink('#2c3239','tile'),
};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len=a=>Math.hypot(...a),unit=a=>{const l=len(a)||1;return a.map(v=>v/l);};
const mix=(a,b,t)=>a+(b-a)*t;
/** Same profile as floorAt() in src/environments/horizon/plating.ts. */
const floorAt=z=>-.22+Math.max(0,-z-28)*.094;

/** Rings of points joined into a skin. Edges sharper than about forty degrees stay crisp. */
function loft(k,rings,paint,{caps=[true,true],crease=.76}={}){
  const n=rings[0].length,cells=[],mid=r=>r.reduce((s,p)=>add(s,p),[0,0,0]).map(v=>v/n);
  const pick=typeof paint==='function'?paint:()=>paint,turn=[];
  for(let i=0;i+1<rings.length;i++){
    const a=rings[i],b=rings[i+1],c=mid(a),axis=unit(sub(mid(b),c));let area=0;
    for(let j=0;j<n;j++)area+=dot(cross(sub(a[j],c),sub(a[(j+1)%n],c)),axis)+dot(cross(sub(b[j],mid(b)),sub(b[(j+1)%n],mid(b))),axis);
    turn.push(area<0?-1:1);
    cells.push(a.map((p,j)=>{
      const q=a[(j+1)%n],r=b[(j+1)%n],s=b[j];
      const face=cross(sub(r,p),sub(s,q)),out=cross(add(sub(q,p),sub(r,s)),axis).map(v=>v*turn[i]);
      return len(face)<1e-9?null:unit(dot(face,out)<0?face.map(v=>-v):face);
    }));
  }
  let run=0;
  for(let i=0;i+1<rings.length;i++){
    const next=run+len(sub(mid(rings[i+1]),mid(rings[i])));let around=0;
    for(let j=0;j<n;j++){
      const own=cells[i][j],a=rings[i][j],b=rings[i][(j+1)%n],wide=Math.max(len(sub(b,a)),len(sub(rings[i+1][(j+1)%n],rings[i+1][j])));
      if(own){
        const corner=(di,dj)=>{
          let sum=[0,0,0];
          for(const y of [i+di-1,i+di])for(const x of [j+dj-1,j+dj]){const c=cells[y]?.[(x+n)%n];if(c&&dot(c,own)>crease)sum=add(sum,c);}
          return [rings[i+di][(j+dj)%n],unit(sum),[di?next:run,around+dj*wide]];
        };
        const q=[corner(0,0),corner(0,1),corner(1,1),corner(1,0)],m=pick(i,j);
        for(const order of [[0,1,2],[0,2,3]]){
          const face=cross(sub(q[order[1]][0],q[order[0]][0]),sub(q[order[2]][0],q[order[0]][0]));
          if(len(face)<1e-9)continue;
          for(const v of dot(face,own)<0?[order[0],order[2],order[1]]:order)k.vertex(q[v][0],q[v][1],m,q[v][2]);
        }
      }
      around+=wide;
    }
    run=next;
  }
  for(const [end,on] of caps.entries()){
    if(!on)continue;
    const i=end?rings.length-1:0,ring=rings[i],axis=unit(sub(mid(rings[end?i:1]),mid(rings[end?i-1:0]))).map(v=>end?v:-v),m=pick(end?i-1:0,-1);
    const u=unit(sub(ring[1],ring[0])),v=cross(axis,u),flat=ring.map(p=>new T.Vector2(dot(p,u),dot(p,v)));
    for(const t of T.ShapeUtils.triangulateShape(flat,[]))k.tri(...t.map(j=>ring[j]),m,t.map(j=>flat[j].toArray()),axis);
  }
}
/** Builds in local space, then sets the result down. `mirror` flips it across the lane. */
function put(k,{at=[0,0,0],yaw=0,pitch=0,roll=0,scale=1,mirror=false},make){
  const from=k.pos.length/3;make(k);
  const m=new T.Matrix4().compose(new T.Vector3(...at),new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')),new T.Vector3(scale,scale,scale));
  if(mirror)m.premultiply(new T.Matrix4().makeScale(-1,1,1));
  const turn=new T.Matrix3().getNormalMatrix(m),v=new T.Vector3();
  for(let i=from;i<k.pos.length/3;i++){
    v.fromArray(k.pos,i*3).applyMatrix4(m);k.pos[i*3]=v.x;k.pos[i*3+1]=v.y;k.pos[i*3+2]=v.z;
    v.fromArray(k.nor,i*3).applyMatrix3(turn).normalize();k.nor[i*3]=v.x;k.nor[i*3+1]=v.y;k.nor[i*3+2]=v.z;
  }
  if(mirror)for(let i=from;i<k.pos.length/3;i+=3)for(const [list,size] of [[k.pos,3],[k.nor,3],[k.col,3],[k.mat,2],[k.uv,2]])
    for(let c=0;c<size;c++){const a=(i+1)*size+c,b=(i+2)*size+c;[list[a],list[b]]=[list[b],list[a]];}
}
const both=(k,make)=>{make(k);put(k,{mirror:true},make);};
/** Round bar along a list of points. */
function tube(k,points,radius,m,sides=8,caps=[true,true]){
  const rings=points.map((p,i)=>{
    const d=unit(sub(points[Math.min(points.length-1,i+1)],points[Math.max(0,i-1)]));
    const u=unit(cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0])),v=cross(u,d),r=typeof radius==='function'?radius(i/(points.length-1)):radius;
    return Array.from({length:sides},(_,j)=>{const a=2*Math.PI*j/sides;return p.map((c,q)=>c+(u[q]*Math.cos(a)+v[q]*Math.sin(a))*r);});
  });
  loft(k,rings,m,{caps,crease:sides>5?.55:.9});
}
/** Outline in the ground plane pushed upwards by `high`, with a chamfered top edge. */
function plinth(k,outline,y,high,m,{bevel=.05,top=m}={}){
  const c=outline.reduce((s,p)=>[s[0]+p[0]/outline.length,s[1]+p[1]/outline.length],[0,0]);
  const ring=(y,inset)=>outline.map(([x,z])=>{const dx=c[0]-x,dz=c[1]-z,l=Math.hypot(dx,dz)||1;return [x+dx/l*inset,y,z+dz/l*inset];});
  loft(k,[ring(y,0),ring(y+high-bevel,0),ring(y+high,bevel*1.3)],(i,j)=>j<0&&i?top:m,{caps:[false,true],crease:.9});
}

// ---------------------------------------------------------------- field ribs over the deck
const spine=new T.CatmullRomCurve3([[0,.55],[1.55,2.9],[2.25,5.8],[1.35,8.7],[-1.5,10.7]].map(([x,y])=>new T.Vector3(x,y,0)));
function ribRing(t,grow=1,shift=0){
  const p=spine.getPoint(t),d=spine.getTangent(t),n=[d.y,-d.x],W=(1.16-.70*t)*grow,D=(1.22-.84*t)*grow,b=.12*W;
  return [[-W/2,-D/2+b],[-W/2+b*.8,-D/2],[-W*.19,-D/2],[-W*.13,-D/2+.075],[W*.13,-D/2+.075],[W*.19,-D/2],[W/2-b*.8,-D/2],[W/2,-D/2+b],
    [W/2,D/2-b*1.9],[W/2-b*1.9,D/2],[-W/2+b*1.9,D/2],[-W/2,D/2-b*1.9]].map(([u,v])=>[p.x+n[0]*(v+shift),p.y+n[1]*(v+shift),u]);
}
function rib(k,near){
  const cuts=[0,.19,.385,.575,.76,1];
  for(let i=0;i+1<cuts.length;i++){
    const a=cuts[i]+(i?.013:0),b=cuts[i+1]-.013,steps=near?3:2;
    loft(k,Array.from({length:steps+1},(_,s)=>ribRing(mix(a,b,s/steps),i%2?.965:1)),(_,j)=>j===3?P.strip:j===2||j===4?P.black:i%2?P.deep:P.hull,{crease:.9});
    if(near&&i<4)loft(k,[ribRing(b-.012,1.07),ribRing(b+.010,1.07)],(_,j)=>j===3?P.black:P.metal,{crease:.95});
  }
  loft(k,Array.from({length:9},(_,s)=>ribRing(mix(.02,.98,s/8),.80)),P.black,{caps:[false,false]});
  const outer=(t,off)=>{const p=spine.getPoint(t),d=spine.getTangent(t),r=(1.22-.84*t)/2+off;return [p.x+d.y*r,p.y-d.x*r];};
  if(near){
    // Feed line down the back, cooling vanes above the shoulder.
    for(const z of [-.20,.20])tube(k,Array.from({length:9},(_,s)=>[...outer(mix(.05,.80,s/8),.10),z]),t=>.062-.02*t,P.copper,6);
    for(let i=0;i<6;i++){const t=.47+i*.043,[x,y]=outer(t,.20),d=spine.getTangent(t);put(k,{at:[x,y,0],roll:Math.atan2(d.y,d.x)},k=>k.box(.05,.46-.03*i,.66-.05*i,[0,0,0],P.metal,{bevel:.014,bottom:true}));}
  }
  // Ram from the outrigger to the knee.
  const knee=outer(.30,-.06),foot=[3.35,.42],body=[mix(foot[0],knee[0],.56),mix(foot[1],knee[1],.56)];
  for(const z of near?[-.30,.30]:[0]){
    tube(k,[[...foot,z],[...body,z]],.145,P.pale,near?10:6);tube(k,[[...body,z],[...knee,z]],.078,P.metal,near?8:5);
    if(near)tube(k,[[...foot.map((v,i)=>mix(v,body[i],.90)),z],[...body,z]],.175,P.dark,10);
  }
  // Foot.
  plinth(k,[[-1.15,-1.15],[1.25,-1.35],[3.75,-.80],[3.75,.80],[1.25,1.35],[-1.15,1.15]],-.02,.22,P.dark,{bevel:.05});
  plinth(k,[[-.98,-.80],[-.80,-1.00],[1.05,-1.08],[1.32,-.75],[1.32,.75],[1.05,1.08],[-.80,1.00],[-.98,.80]],.18,.78,P.hull,{bevel:.12,top:P.deep});
  k.box(.62,.46,.96,[3.30,.40,0],P.deep,{bevel:.05});
  if(near){
    for(const z of [-1,1]){
      k.box(.74,.40,.05,[.24,.60,z*1.035],P.black,{bevel:.012,yaw:-z*.043});
      for(let i=0;i<4;i++)k.box(.62,.034,.04,[.24,.47+i*.085,z*1.065],P.metal,{bevel:.008,yaw:-z*.043});
    }
    k.box(.045,.34,.70,[-.985,.60,0],P.black,{bevel:.012});k.box(.03,.022,.44,[-1.012,.70,0],P.amber,{bevel:.004});
    k.box(.03,.12,.56,[-1.012,.54,0],P.mark,{bevel:.004});
    for(const [x,z] of [[-.96,-.98],[-.96,.98],[2.55,-.92],[2.55,.92]])k.lathe([[.085,0],[.085,.05],[.05,.075],[0,.075]],[x,.20,z],P.metal,6,{facet:true});
  }
}

// ---------------------------------------------------------------- lane kerbs and services
function services(k){
  const run=(from,to,step)=>{const out=[];for(let z=from;z>to;z-=step)out.push(z);out.push(to);return out;};
  const kerb=[[3.02,-.02],[3.02,.050],[3.055,.092],[3.12,.150],[3.38,.150],[3.47,.060],[3.47,-.02]];
  loft(k,run(9.5,-78,3).map(z=>kerb.map(([x,y])=>[x,y+floorAt(z),z])),(_,j)=>j===1?P.strip:j===0?P.dark:P.hull,{crease:.9});
  const pipes=[[3.86,.17,.085,P.copper],[4.09,.20,.115,P.pale],[4.34,.16,.075,P.metal],[4.55,.15,.060,P.dark]];
  for(const [x,y,r,m] of pipes)tube(k,run(6,-60,4).map(z=>[x,y+floorAt(z),z]),r,m,8);
  for(const z of run(4.6,-58,3.4)){
    k.box(1.06,.11,.17,[4.20,.055+floorAt(z),z],P.dark,{bevel:.02});k.box(.94,.05,.09,[4.20,.325+floorAt(z),z],P.metal,{bevel:.012});
    if(z>-26)for(const x of [3.72,4.68])k.box(.05,.30,.09,[x,.19+floorAt(z),z],P.metal,{bevel:.01});
  }
  for(const z of [-2.9,-16.5]){ // Valve block.
    k.box(1.04,.42,.72,[4.18,.21+floorAt(z),z],P.deep,{bevel:.05});k.box(.40,.02,.30,[4.18,.43+floorAt(z),z],P.mark,{bevel:.004});
    put(k,{at:[4.42,.52+floorAt(z),z-.1]},k=>{tube(k,Array.from({length:13},(_,i)=>[.15*Math.cos(i*Math.PI/6),.02,.15*Math.sin(i*Math.PI/6)]),.018,P.metal,5,[false,false]);k.lathe([[.03,-.10],[.03,.03],[0,.04]],[0,0,0],P.metal,6);});
  }
}

// ---------------------------------------------------------------- shuttle on the port pad
function shuttle(k){
  const S=[[-4.5,.10,.05,.86],[-4.2,.44,.22,.89],[-3.5,.84,.47,1.00],[-2.7,1.08,.68,1.12],[-1.9,1.24,.86,1.24],[-.6,1.36,.97,1.32],[.9,1.38,1.0,1.35],[2.3,1.30,.97,1.36],[3.3,1.10,.84,1.34],[3.7,.98,.74,1.33]],n=20;
  const ring=([z,w,h,y])=>Array.from({length:n},(_,j)=>{
    const a=2*Math.PI*j/n,c=Math.cos(a),s=Math.sin(a),e=.80;
    return [w*Math.sign(c)*Math.abs(c)**e,y+h*Math.sign(s)*Math.abs(s)**(s<0?.55:e)*(s<0?.62:1),z];
  });
  loft(k,S.map(ring),(i,j)=>j<0?P.dark:j>=10?P.tile:i===2&&j>=2&&j<8||i===3&&j>=3&&j<7?P.cabin:i<2?P.tile:i===7&&j%2?P.metal:P.white,{crease:.72});
  for(const s of [-1,1]){
    put(k,{at:[0,.98,0],pitch:Math.PI/2},k=>k.slab([[s*1.1,-.9],[s*1.25,-.9],[s*3.2,2.1],[s*3.45,3.35],[s*1.1,3.2]],.17,[0,0,0],P.white,{bevel:.05}));
    put(k,{at:[s*3.36,.98,2.75],roll:-s*.24},k=>put(k,{yaw:Math.PI/2},k=>k.slab([[-.75,0],[.62,0],[.50,1.35],[-.02,1.35]],.12,[0,0,0],P.white,{bevel:.03})));
    put(k,{at:[s*.52,1.34,3.70],pitch:Math.PI/2},k=>k.lathe([[.0,.05],[.22,.05],[.30,.42],[.38,.66],[.34,.66],[.19,.12],[0,.12]],[0,0,0],P.metal,14));
    k.box(.10,.13,2.5,[s*1.40,1.42,.5],P.metal,{bevel:.03});
    for(let i=0;i<4;i++)k.box(.05,.17,.24,[s*1.385,1.78-.02*i,-.55+i*.52],P.cabin,{bevel:.02});
    tube(k,[[s*1.0,.75,1.7],[s*1.35,.16,1.9]],.075,P.metal,7);k.box(.42,.09,.62,[s*1.36,.06,1.9],P.dark,{bevel:.03});
  }
  tube(k,[[0,.7,-2.9],[0,.16,-3.05]],.07,P.metal,7);k.box(.36,.09,.56,[0,.06,-3.05],P.dark,{bevel:.03});
  k.box(.95,.24,1.7,[0,2.32,.9],P.deep,{bevel:.09});k.box(.62,.10,.9,[0,2.48,.9],P.dark,{bevel:.03});
  // Hatch let down towards the lane, with the cabin light behind it.
  k.box(.06,1.18,.86,[1.40,1.22,-.95],P.window,{bevel:.02});k.box(.09,1.34,.09,[1.42,1.22,-1.44],P.metal,{bevel:.02});k.box(.09,1.34,.09,[1.42,1.22,-.46],P.metal,{bevel:.02});
  for(let i=0;i<4;i++)k.box(.36,.07,.88,[1.66+i*.34,.52-i*.15,-.95],P.metal,{bevel:.016});
}
/** Painted pad with raised lights. */
function pad(k,r){
  const ring=(a,b,y,m,seg=40)=>loft(k,[Array.from({length:seg},(_,i)=>{const t=2*Math.PI*i/seg;return [a*Math.cos(t),y,a*Math.sin(t)];}),Array.from({length:seg},(_,i)=>{const t=2*Math.PI*i/seg;return [b*Math.cos(t),y,b*Math.sin(t)];})],m,{caps:[false,false]});
  k.lathe([[r+.12,0],[r+.05,.055],[0,.055]],[0,0,0],P.deep,40);
  for(let i=0;i<10;i++){const a=2*Math.PI*(i+.5)/10;k.box(.30,.05,.12,[(r-.12)*Math.cos(a),.075,(r-.12)*Math.sin(a)],P.dim,{bevel:.012,yaw:-a+Math.PI/2});}
}

// ---------------------------------------------------------------- long dish on the starboard side
function dish(k){
  k.lathe([[1.25,0],[1.25,.16],[1.02,.24],[.92,.95],[.80,1.10],[.80,1.62],[.62,1.74],[0,1.74]],[0,0,0],P.hull,16);
  k.lathe([[.98,.42],[.99,.42],[.99,.52],[.98,.52]],[0,0,0],P.strip,16);
  for(const s of [-1,1]){k.box(.24,2.0,.62,[s*1.06,2.45,0],P.hull,{bevel:.06});k.box(.10,1.5,.34,[s*1.19,2.42,0],P.deep,{bevel:.03});k.box(.6,.34,.62,[s*.82,1.60,0],P.deep,{bevel:.05});}
  put(k,{at:[0,3.15,0],pitch:-Math.PI/2+.32,yaw:.10},k=>{
    const bowl=[[.0,0],[.55,.06],[1.15,.27],[1.75,.63],[2.25,1.06],[2.62,1.48]];
    k.lathe([[0,-.42],[.5,-.40],[.62,-.10],...bowl.slice(1).map(([r,y])=>[r+.03,y-.09]),[2.70,1.46],[2.62,1.50],...bowl.slice(0,-1).reverse()],[0,0,0],P.pale,28);
    for(let i=0;i<8;i++){const a=Math.PI*i/4;tube(k,bowl.slice(1).map(([r,y])=>[(r+.05)*Math.cos(a),y-.15,(r+.05)*Math.sin(a)]),.045,P.deep,5);}
    for(let i=0;i<3;i++){const a=2*Math.PI*i/3;tube(k,[[2.0*Math.cos(a),.85,2.0*Math.sin(a)],[.12*Math.cos(a),2.75,.12*Math.sin(a)]],.035,P.metal,5);}
    k.lathe([[.10,2.55],[.24,2.62],[.24,2.95],[.12,3.05],[0,3.05]],[0,0,0],P.foil,10);
    tube(k,[[-1.02,-.05,0],[1.02,-.05,0]],.16,P.metal,10);
  });
}
/** Jointed arm folded over the cargo rail, a sensor pod in its grip. */
function arm(k){
  k.lathe([[.62,0],[.62,.12],[.48,.18],[.42,.70],[.50,.76],[.50,.96],[.36,1.04],[0,1.04]],[0,0,0],P.hull,14);
  k.lathe([[.505,.80],[.515,.80],[.515,.90],[.505,.90]],[0,0,0],P.mark,14);
  const J=[[0,1.30,0],[.9,4.15,.25],[-.35,6.35,-1.1],[-1.15,6.05,-2.2]],R=[.27,.24,.19,.13];
  for(const [i,p] of J.entries())put(k,{at:p,pitch:Math.PI/2,yaw:i===0?0:.3},k=>k.lathe([[0,-R[i]*1.5],[R[i]*1.05,-R[i]*1.5],[R[i]*1.15,-R[i]*1.2],[R[i]*1.15,R[i]*1.2],[R[i]*1.05,R[i]*1.5],[0,R[i]*1.5]],[0,0,0],i%2?P.deep:P.metal,12));
  for(let i=0;i<3;i++){
    const a=J[i],b=J[i+1],at=t=>a.map((v,q)=>mix(v,b[q],t));
    tube(k,[at(.06),at(.30),at(.94)],t=>mix(R[i],R[i+1],t)*.78,P.white,10);tube(k,[at(.30),at(.345)],R[i]*.92,P.dark,10);
    tube(k,[at(.10),at(.5),at(.9)].map(p=>[p[0]+R[i]*.95,p[1],p[2]]),.03,P.copper,5);
  }
  put(k,{at:[-1.40,5.70,-2.45],yaw:.5,pitch:.25},k=>{k.box(.55,.50,.80,[0,0,0],P.foil,{bevel:.06,bottom:true});k.box(.34,.32,.07,[0,0,-.42],P.black,{bevel:.02,bottom:true});k.box(1.5,.03,.42,[0,.34,.05],P.radiator,{bevel:.008,bottom:true});});
}
function tanks(k){
  for(const [x,y] of [[-.72,.86],[.72,.86],[0,2.06]]){
    put(k,{at:[x,y,0],pitch:Math.PI/2},k=>k.lathe([[0,-1.72],[.34,-1.64],[.58,-1.42],[.66,-1.14],[.66,1.14],[.58,1.42],[.34,1.64],[0,1.72]],[0,0,0],y>1?P.foil:P.white,18));
    for(const z of [-.95,.95])put(k,{at:[x,y,z],pitch:Math.PI/2},k=>k.lathe([[.665,-.06],[.695,-.06],[.695,.06],[.665,.06]],[0,0,0],P.dark,18));
    tube(k,[[x,y,1.70],[x,y,1.98],[x*.7,.5,2.12],[x*.7,.12,2.12]],.055,P.copper,6);
  }
  for(const z of [-.95,.95]){k.box(2.7,.26,.30,[0,.13,z],P.deep,{bevel:.04});for(const s of [-1,1])tube(k,[[s*1.32,.2,z],[s*.98,2.1,z],[s*.60,2.55,z]],.06,P.metal,6);}
}
/** Heat has nowhere to go but out: long panels over the side. */
function radiators(k){
  put(k,{at:[8.2,.55,0]},k=>{
    k.box(1.5,1.0,2.5,[0,0,0],P.hull,{bevel:.12});k.box(.9,.5,1.5,[.62,.35,0],P.deep,{bevel:.08});
    tube(k,[[.3,.30,0],[14.4,1.82,0]],.15,P.metal,8);
    for(let i=0;i<3;i++){
      const x=3.15+i*4.35,y=.60+(x-.3)*.108;
      for(const s of [-1,1])put(k,{at:[x,y,s*2.05],roll:.107,pitch:-s*.10},k=>{
        k.box(4.0,.07,3.6,[0,0,0],P.radiator,{bevel:.015,bottom:true});
        for(const z of [-1.82,1.82])k.box(4.12,.13,.10,[0,0,z],P.metal,{bevel:.02,bottom:true});
        for(const e of [-2.02,2.02])k.box(.10,.13,3.7,[e,0,0],P.metal,{bevel:.02,bottom:true});
      });
    }
  });
}
function mast(k){
  k.lathe([[.62,0],[.62,.20],[.46,.30],[.40,1.4],[.30,1.55],[.26,3.2]],[0,0,0],P.hull,10);
  tube(k,[[0,3.1,0],[0,8.6,0]],t=>mix(.20,.12,t),P.pale,8);tube(k,[[0,8.5,0],[0,13.2,0]],t=>mix(.085,.02,t),P.metal,6);
  for(const [y,w] of [[4.6,3.0],[6.6,2.3],[8.4,1.6]]){
    k.box(w,.11,.11,[0,y,0],P.metal,{bevel:.02,bottom:true});
    for(const s of [-1,1]){k.box(.10,.62,.10,[s*w/2,y,0],P.deep,{bevel:.02,bottom:true});tube(k,[[s*w*.45,y,0],[0,y+.8,0]],.03,P.metal,5);}
  }
  put(k,{at:[.75,5.2,-.2],pitch:-1.1},k=>k.lathe([[0,-.10],[.40,.02],[.62,.22],[.58,.24],[.36,.08],[0,.0]],[0,0,0],P.pale,16));
  k.lathe([[.16,2.55],[.19,2.55],[.19,2.66],[.16,2.66]],[0,0,0],P.amber,10);
}

// ---------------------------------------------------------------- deck stores
/** Cargo pod with corner castings, ribs and a strap. */
function pod(k,m=P.hull,long=2.5){
  k.box(1.26,1.18,long-.10,[0,.65,0],m,{bevel:.05,bottom:true});
  for(const x of [-.62,.62])for(const z of [-1,1])for(const y of [.10,1.20])k.box(.17,.17,.20,[x,y,z*(long/2-.10)],P.dark,{bevel:.025,bottom:true});
  for(const x of [-.645,.645])for(let i=0;i<5;i++)k.box(.05,.90,.07,[x,.65,(i/4-.5)*(long-.72)],m===P.deep?P.hull:P.deep,{bevel:.012,bottom:true});
  for(const z of [-1,1]){k.box(.50,.92,.04,[-.29,.65,z*(long/2-.035)],P.deep,{bevel:.012,bottom:true});k.box(.50,.92,.04,[.29,.65,z*(long/2-.035)],P.deep,{bevel:.012,bottom:true});k.box(.05,.80,.05,[-.10,.65,z*(long/2-.01)],P.metal,{bevel:.01,bottom:true});k.box(.05,.80,.05,[.10,.65,z*(long/2-.01)],P.metal,{bevel:.01,bottom:true});}
  k.box(1.30,.05,.10,[0,1.255,long*.22],P.mark,{bevel:.01});k.box(1.02,.03,.60,[0,1.25,-long*.18],P.black,{bevel:.008});
}
/** Lid thrown back over a lit shaft, ladder rails standing out of it. */
function hatch(k){
  k.lathe([[.98,0],[.96,.22],[.86,.28],[.76,.28],[.74,.06],[.0,.06]],[0,0,0],P.deep,20);
  k.lathe([[.735,.065],[0,.066]],[0,0,0],P.dim,20);
  put(k,{at:[0,.30,.86],pitch:-1.22},k=>{k.lathe([[0,0],[.84,0],[.90,.05],[.90,.12],[.80,.18],[0,.20]],[0,0,.86],P.hull,20);k.box(.9,.05,.12,[0,.21,.86],P.metal,{bevel:.015,bottom:true});});
  for(const s of [-1,1])tube(k,[[s*.24,.05,-.60],[s*.24,.98,-.62],[s*.24,1.08,-.74],[s*.24,1.04,-.88],[s*.24,.26,-.92]],.026,P.metal,6);
  for(const s of [-1,1])k.box(.16,.14,.22,[s*.34,.24,.88],P.metal,{bevel:.03});
}
/** Low tractor that draws the pods along the deck. */
function tug(k){
  k.box(1.25,.34,2.3,[0,.42,0],P.yellow,{bevel:.10,bottom:true});k.box(1.27,.10,.30,[0,.42,-1.02],P.mark,{bevel:.03,bottom:true});k.box(1.05,.20,1.0,[0,.66,.45],P.dark,{bevel:.06});
  k.box(.95,.72,.10,[0,1.02,-.32],P.black,{bevel:.03,bottom:true});k.box(1.02,.07,.62,[0,1.40,-.08],P.hull,{bevel:.02,bottom:true});for(const s of [-1,1])k.box(.06,.74,.06,[s*.47,1.03,.20],P.dark,{bevel:.012,bottom:true});
  k.box(.50,.12,.46,[0,.80,.18],P.black,{bevel:.04});for(const s of [-1,1])k.box(.20,.09,.05,[s*.40,.50,-1.15],P.dim,{bevel:.012,bottom:true});
  for(const s of [-1,1])for(const z of [-.72,.76])put(k,{at:[s*.62,.27,z],roll:Math.PI/2},k=>k.lathe([[0,-.13],[.20,-.13],[.27,-.08],[.27,.08],[.20,.13],[0,.13]],[0,0,0],P.black,12));
}
/** Rail along the rim of the deck. */
function rail(k){
  const rim=z=>z>-18?mix(17.2,13.6,(z+4)/-14):mix(13.6,9.4,(z+18)/-10),spots=[];for(let z=-7;z>-26.5;z-=2.15)spots.push([rim(z)-.75,z]);
  for(const [x,z] of spots){k.box(.07,1.02,.07,[x,.51+floorAt(z),z],P.metal,{bevel:.012});k.box(.24,.05,.24,[x,.02+floorAt(z),z],P.dark,{bevel:.01});}
  for(const y of [1.02,.56])tube(k,spots.map(([x,z])=>[x,y+floorAt(z),z]),y>1?.034:.022,y>1?P.pale:P.metal,5);
  for(const i of [1,4,7]){const [x,z]=spots[i];k.box(.10,.09,.16,[x-.05,1.10+floorAt(z),z],P.amber,{bevel:.02});}
}

// ---------------------------------------------------------------- flank hulls and the bridge
function flank(k){
  const S=[[11.6,-.4],[11.6,.35],[12.35,1.05],[12.75,3.05],[13.7,3.75],[17.6,3.75],[19.0,2.6],[19.0,-.4]];
  const Z=[17,14.6,12,9.4,6.8,4.2,1.6,-1,-3.6,-6.2],taper=z=>z<-1?(z+1)/-5.2:0;
  loft(k,Z.map(z=>S.map(([x,y])=>[x+taper(z)*(16.2-x)*.62,mix(y,Math.min(y,.8),taper(z)*.55),z])),(i,j)=>j===0?P.dark:j===3?P.deep:(i+j)%5===4?P.pale:P.hull,{crease:.9});
  // Lit gallery: windows sit in a recessed band along the inner face.
  const lean=Math.atan2(.4,2.0);
  for(let i=0;i<6;i++){
    const z=13.3-i*2.6;
    put(k,{at:[12.555,2.05,z],roll:-lean},k=>{
      k.box(.10,1.02,2.20,[-.03,0,0],P.black,{bevel:.03});k.box(.07,.52,1.94,[-.085,.05,0],P.window,{bevel:.012});
      for(const e of [-.72,-.24,.24,.72])k.box(.05,.60,.05,[-.135,.05,e],P.deep,{bevel:.008});
      k.box(.20,.08,2.34,[-.08,.53,0],P.metal,{bevel:.02,bottom:true});k.box(.16,.07,2.34,[-.06,-.52,0],P.metal,{bevel:.02,bottom:true});
    });
    // Buttress between the bays.
    if(i<6)loft(k,[-.13,.13].map(e=>[[11.42,-.4],[11.42,.46],[12.18,1.14],[12.56,3.10],[13.62,3.86],[13.9,3.86],[13.9,-.4]].map(([x,y])=>[x,y,z-1.3+e])),P.metal,{crease:.95});
  }
  for(const [z,w] of [[10.7,1.4],[2.9,1.4]])k.box(.12,.50,w,[11.55,.02,z],P.black,{bevel:.03});
  // Roof plant.
  for(const [x,z,w,h,d,m] of [[15.6,11,2.4,.55,3.2,P.deep],[15.9,5.2,1.8,.85,1.8,P.pale],[15.3,1.4,2.2,.42,2.4,P.dark],[14.6,8.0,.9,.60,1.1,P.foil]])k.box(w,h,d,[x,3.75+h/2,z],m,{bevel:.08});
  tube(k,[[14.35,3.98,13.6],[14.35,3.98,-1.2]],.13,P.copper,8);tube(k,[[14.70,3.95,13.6],[14.70,3.95,-1.2]],.09,P.pale,7);
  k.lathe([[.5,0],[.5,.5],[.36,.72],[.36,1.15],[.44,1.2],[.44,1.34],[0,1.34]],[17.0,3.7,8.2],P.hull,12);
  tube(k,[[17.0,4.9,8.2],[17.0,8.4,8.2]],t=>mix(.05,.012,t),P.metal,5);
}
function bridge(k){
  const tier=(z0,z1,w0,w1,y0,y1,cut,m,top)=>{ // Block with its shoulders cut off, narrowing upwards.
    const ring=(y,w,inset)=>[[-w+cut,z0+inset],[w-cut,z0+inset],[w,z0+cut+inset],[w,z1],[-w,z1],[-w,z0+cut+inset]].map(([x,z])=>[x,y,z]);
    loft(k,[ring(y0,w0,0),ring(y1-.12,w1,(y1-y0)*.16),ring(y1,w1-.10,(y1-y0)*.16+.10)],(i,j)=>j<0?top??P.deep:m,{caps:[false,true],crease:.93});
  };
  tier(14.2,24,8.6,8.1,-.3,2.5,1.6,P.deep);tier(15.6,24,6.0,5.3,2.5,5.6,1.3,P.hull);tier(16.6,24,3.2,2.9,5.6,7.4,.8,P.deep);
  // Belts, pilasters, vents and a gallery with a rail break up the plain faces.
  k.box(13.4,.16,.30,[0,2.40,14.62],P.pale,{bevel:.04,bottom:true});k.box(9.0,.13,.26,[0,5.44,16.30],P.pale,{bevel:.04,bottom:true});
  for(const s of [-1,1]){
    for(const x of [2.05,3.35,6.45])k.box(.24,2.3,.22,[s*x,1.15,14.30],P.hull,{bevel:.05});
    for(const x of [1.45,3.05,4.55])put(k,{at:[s*x,4.05,15.86],pitch:.155},k=>k.box(.20,2.8,.18,[0,0,0],P.pale,{bevel:.04,bottom:true}));
    for(let i=0;i<5;i++)put(k,{at:[s*2.72,.62+i*.19,14.28]},k=>k.box(.72,.05,.12,[0,0,0],P.metal,{bevel:.012,bottom:true}));
    k.box(.86,1.14,.10,[s*2.72,1.0,14.30],P.black,{bevel:.03});
    for(let i=0;i<9;i++)k.box(.035,.09,.035,[s*(2.2+i*.42),2.92,15.08],P.metal,{bevel:0,bottom:true});
    for(const y of [3.02,3.26])tube(k,[[s*1.9,y,15.08],[s*5.75,y,15.08]],.022,P.metal,5);
    for(let i=0;i<5;i++)k.box(.035,.60,.035,[s*(1.9+i*.96),2.96,15.08],P.metal,{bevel:0,bottom:true});
    for(let i=0;i<12;i++)k.box(.34,.028,.05,[s*7.55,.28+i*.21,14.92+i*.012],P.metal,{bevel:0,bottom:true});
  }
  // Command deck: one long band of glass under a brow.
  const glass=(y,z,w,h,n,m)=>{
    k.box(w,h+.22,.30,[0,y,z],P.black,{bevel:.05,bottom:true});k.box(w-.2,h,.10,[0,y,z-.13],m,{bevel:.02,bottom:true});
    for(let i=0;i<=n;i++)k.box(.075,h+.06,.10,[(i/n-.5)*(w-.24),y,z-.17],P.deep,{bevel:.014,bottom:true});
    k.box(w+.42,.16,.74,[0,y+h/2+.18,z-.10],P.metal,{bevel:.04,bottom:true});k.box(w+.18,.12,.44,[0,y-h/2-.15,z-.06],P.metal,{bevel:.03,bottom:true});
  };
  glass(6.55,16.75,4.9,.74,7,P.window);glass(3.95,15.80,8.2,.46,12,P.window);
  for(const s of [-1,1]){
    put(k,{at:[s*5.22,6.35,17.6],yaw:s*.16},k=>{k.box(3.6,.72,1.5,[0,0,0],P.hull,{bevel:.12,bottom:true});k.box(3.1,.30,.10,[0,.06,-.75],P.window,{bevel:.02});k.box(3.7,.10,1.7,[0,.42,0],P.metal,{bevel:.03});});
    k.box(1.7,3.4,1.5,[s*7.1,3.9,18.6],P.deep,{bevel:.14});k.box(1.9,.14,1.7,[s*7.1,5.3,18.6],P.pale,{bevel:.04,bottom:true});k.box(1.2,.5,.12,[s*7.1,4.7,17.82],P.window,{bevel:.02});
    for(let i=0;i<4;i++)k.box(1.24,.09,.14,[s*7.1,3.1+i*.24,17.82],P.metal,{bevel:.02});
    // Hangar doors with light spilling from under them.
    k.box(2.3,1.85,.20,[s*4.9,.80,14.32],P.black,{bevel:.04});k.box(2.04,1.42,.14,[s*4.9,1.02,14.22],P.deep,{bevel:.03,bottom:true});
    for(let i=0;i<3;i++)k.box(2.04,.045,.05,[s*4.9,.62+i*.36,14.13],P.metal,{bevel:.01});
    k.box(1.96,.09,.06,[s*4.9,.02,14.20],P.amber,{bevel:.01});k.box(2.5,.16,.34,[s*4.9,1.86,14.24],P.mark,{bevel:.03});
    tube(k,[[s*2.1,7.3,18.6],[s*2.1,10.4,18.6]],t=>mix(.09,.03,t),P.metal,6);
    k.lathe([[.42,0],[.52,.18],[.52,.52],[.36,.74],[0,.80]],[s*3.9,6.72,19.4],P.white,14);
    tube(k,[[s*8.3,-.2,14.9],[s*7.8,2.6,15.4],[s*6.3,3.1,16.4]],.12,P.copper,7);
  }
  // Main airlock on the centre line.
  k.box(2.7,2.35,.40,[0,1.0,14.26],P.metal,{bevel:.10});k.box(2.15,2.0,.16,[0,.92,14.05],P.black,{bevel:.05});
  for(const s of [-1,1]){k.box(.98,1.82,.14,[s*.51,.88,13.98],P.pale,{bevel:.05});k.box(.40,.24,.05,[s*.51,1.36,13.90],P.window,{bevel:.012});k.box(.62,.07,.05,[s*.51,.42,13.90],P.mark,{bevel:.008});}
  k.box(1.5,.12,.08,[0,2.02,13.98],P.strip,{bevel:.01});
  k.lathe([[1.0,0],[1.0,.3],[.7,.5],[.7,1.0]],[0,7.4,19],P.deep,14);
  put(k,{at:[0,9.0,19],pitch:-.95},k=>k.lathe([[0,-.18],[.75,.04],[1.25,.42],[1.18,.46],[.70,.14],[0,-.02]],[0,0,0],P.pale,20));
  tube(k,[[0,8.3,19.6],[0,13.4,19.6]],t=>mix(.13,.03,t),P.metal,7);
  for(const y of [10.2,11.6])k.box(1.9-(y-10)*.5,.07,.07,[0,y,19.6],P.metal,{bevel:.01,bottom:true});
}

// ---------------------------------------------------------------- company in the distance
function rock(k,seed,r){
  const g=new T.IcosahedronGeometry(1,2),p=g.attributes.position,v=new T.Vector3();
  const bump=(x,y,z)=>Math.sin(x*2.1+seed)*Math.sin(y*2.7+seed*1.7)*Math.sin(z*2.3-seed)*.42+Math.sin(x*5.1-seed)*Math.sin(z*4.7+y*3.+seed)*.13;
  const at=i=>{v.fromBufferAttribute(p,i).normalize();const s=r*(1+bump(v.x,v.y,v.z));return [v.x*s*1.25,v.y*s*.82,v.z*s];};
  for(let i=0;i<p.count;i+=3){const t=[at(i),at(i+1),at(i+2)];k.tri(...t,P.rock,t.map(q=>[q[0],q[1]+q[2]]),t[0]);}
}
function station(k){
  const R=17,seg=36,wheel=(r,w,h,m)=>loft(k,Array.from({length:seg+1},(_,i)=>{const a=2*Math.PI*i/seg;return [[-w,-h],[w,-h],[w,h],[-w,h]].map(([x,y])=>[(r+x)*Math.cos(a),y,(r+x)*Math.sin(a)]);}),m,{caps:[false,false],crease:.8});
  wheel(R,1.1,1.0,(i,j)=>i%6===0?P.pale:P.hull);
  for(let i=0;i<54;i++){const a=2*Math.PI*(i+.5)/54;if(i%9<6)k.box(.10,.34,.72,[(R+1.12)*Math.cos(a),.15,(R+1.12)*Math.sin(a)],P.window,{bevel:0,yaw:-a,bottom:true});}wheel(R-2.6,.22,.22,P.metal);
  k.lathe([[0,-6],[1.0,-5.6],[1.6,-3.2],[2.6,-2.2],[2.6,2.2],[1.6,3.2],[1.0,6.4],[0,7]],[0,0,0],P.pale,12);
  for(let i=0;i<4;i++){const a=Math.PI*i/2+.3;tube(k,[[2.2*Math.cos(a),0,2.2*Math.sin(a)],[(R-.8)*Math.cos(a),0,(R-.8)*Math.sin(a)]],.46,P.hull,6);}
  for(const s of [-1,1])k.box(20,.14,4.4,[s*0,s*9.4+.6,0],P.radiator,{bevel:.02,bottom:true});
  tube(k,[[0,-10,0],[0,11,0]],.30,P.metal,6);
}

// ---------------------------------------------------------------- blocks
const kits={fore:new Kit(),flank:new Kit(),aft:new Kit(),far:new Kit()};
const ribs=[[-8.6,1],[-20.6,1],[-35,.92],[-53,.80]];
for(const [z,scale] of ribs)both(kits.fore,k=>put(k,{at:[z<-28?5.05:6.05,floorAt(z),z],scale},k=>rib(k,z>-28)));
both(kits.fore,services);
put(kits.fore,{at:[-10.6,floorAt(0),-14.6]},k=>pad(k,4.6));
put(kits.fore,{at:[-10.6,floorAt(0)+.055,-14.8],yaw:-.42},shuttle);
put(kits.fore,{at:[10.9,floorAt(0),-14.4]},dish);
put(kits.fore,{at:[8.6,floorAt(0),-2.2],yaw:.55},arm);
put(kits.fore,{at:[-7.7,floorAt(0),-3.0],yaw:.12},tanks);
for(const [x,y,z,yaw,m,long] of [[8.5,0,3.9,.05,P.hull,2.5],[9.95,0,3.7,-.03,P.deep,2.5],[9.1,1.27,3.85,.09,P.pale,2.5],[9.6,0,6.7,-.10,P.foil,1.9],[-9.0,0,3.4,-.06,P.deep,2.5],[-8.8,1.27,3.5,-.13,P.hull,2.5],[-10.3,0,3.6,.02,P.hull,2.5]])
  put(kits.fore,{at:[x,floorAt(0)+y,z],yaw},k=>pod(k,m,long));
put(kits.fore,{at:[6.2,floorAt(0),-5.9],yaw:.2},hatch);put(kits.fore,{at:[-6.3,floorAt(0),5.6],yaw:2.7},hatch);
put(kits.fore,{at:[-6.9,floorAt(0),1.0],yaw:.5},tug);
both(kits.fore,rail);
both(kits.fore,k=>put(k,{at:[0,floorAt(-27),-27]},radiators));
put(kits.fore,{at:[7.3,floorAt(-44),-44]},mast);put(kits.fore,{at:[-7.1,floorAt(-62),-62],scale:.8},mast);
both(kits.flank,flank);bridge(kits.aft);
put(kits.far,{at:[-150,62,-190],pitch:.42,roll:.34,yaw:.2},station);
{
  let s=71;const rnd=()=>{s=(Math.imul(1664525,s)+1013904223)|0;return (s>>>0)/4294967296;};
  for(let i=0;i<13;i++){const side=i%2?1:-1,r=1.1+4.2*rnd()**2.2,x=side*(26+rnd()*62),z=-46-rnd()*95;put(kits.far,{at:[x,-15+rnd()*20-Math.abs(x)*.05,z],yaw:rnd()*6,roll:rnd()*6},k=>rock(k,i*1.7,r));}
}

// ---------------------------------------------------------------- light from the disc
const lift=16.6*Math.PI/180,axis=[0,Math.sin(lift),-Math.cos(lift)],upward=cross([1,0,0],axis),lean=6.2*Math.PI/180,shadow=Math.tan(10.2*Math.PI/180);
const LAMPS=[[-1.55,-.12,1.7],[-2.2,-.22,1.2],[-3.0,-.32,.6],[-1.25,.95,1.1],[-.55,1.42,.9],[.45,1.45,.8],[1.2,.98,.6],[1.8,.12,.55],[2.7,.2,.3],[0,-.32,.6]].map(([x,y,w])=>{
  const u=(x*Math.cos(lean)-y*Math.sin(lean))*shadow,v=(x*Math.sin(lean)+y*Math.cos(lean))*shadow;
  return {d:unit([axis[0]+u,axis[1]+upward[1]*v,axis[2]+upward[2]*v]),w};
});
const all=[];for(const k of Object.values(kits))for(const v of k.pos)all.push(v);
const world=new Hierarchy(new Float32Array(all)),rays=QUICK?10:26;
const dome=Array.from({length:rays},(_,i)=>{const u=(i+.5)/rays,a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
const lampsUsed=QUICK?LAMPS.filter((_,i)=>i%3===0):LAMPS,lampTotal=lampsUsed.reduce((s,l)=>s+l.w,0);
function seen(o,n){ // Share of the disc in view, weighted by how squarely it falls on the surface.
  let sum=0;for(const {d,w} of lampsUsed){const c=n?dot(n,d):1;if(c>0&&world.nearest(o,d,90)>=90)sum+=w*c;}
  return sum/lampTotal;
}
function open(o,n,reach,floor){
  const a=unit(cross(Math.abs(n[1])>.9?[1,0,0]:[0,1,0],n)),b=cross(n,a);let sum=0;
  for(const [x,y,z] of dome){
    const d=[0,1,2].map(k=>a[k]*x+b[k]*y+n[k]*z);let f=world.nearest(o,d,reach)/reach;
    if(floor!==undefined&&d[1]<0){const t=Math.max(0,(o[1]-floor)/-d[1]);if(t<reach)f=Math.min(f,.35+.65*t/reach);}
    sum+=Math.sqrt(f);
  }
  return sum/dome.length;
}
// The ship's lamps: strips on the kerbs and ribs, the pad, the hatch, the galleries and the hangars.
const LIGHTS=[];
const lampAt=(p,n,power,reach)=>LIGHTS.push({p,n:unit(n),power,reach});
for(let z=8;z>-60;z-=2)for(const s of [-1,1])lampAt([s*3.0,floorAt(z)+.09,z],[-s,.55,0],.20,3.4);
for(const [z,scale] of ribs)for(const s of [-1,1])for(const t of [.10,.24,.40,.56,.72,.88]){
  const p=spine.getPoint(t),d=spine.getTangent(t),r=(1.22-.84*t)/2;
  lampAt([s*((z<-28?5.05:6.05)+(p.x-d.y*r)*scale),floorAt(z)+(p.y+d.x*r)*scale,z],[-s*d.y,d.x,0],1.5*(1.2-t),12);
}
for(let i=0;i<10;i++){const a=2*Math.PI*(i+.5)/10;lampAt([-10.6+4.4*Math.cos(a),floorAt(0)+.13,-14.6+4.4*Math.sin(a)],[0,1,0],.14,3.4);}
lampAt([-9.1,floorAt(0)+1.4,-14.9],[.9,-.1,.42],1.6,7);
for(const [x,z] of [[6.2,-5.9],[-6.3,5.6]])for(const [dx,dz] of [[0,0],[.4,0],[-.4,0],[0,.4],[0,-.4]])lampAt([x+dx,floorAt(0)+.32,z+dz],[dx*.9,1,dz*.9],.55,6);
for(const s of [-1,1])lampAt([s*.4-6.9,floorAt(0)+.5,-.2],[.5,-.25,-.85],.5,5);
for(let i=0;i<6;i++)for(const s of [-1,1])lampAt([s*12.4,2.1,13.3-i*2.6],[-s,-.25,0],1.5,9);
for(const s of [-1,1]){lampAt([s*4.9,.02,14.1],[0,.1,-1],.55,4);lampAt([s*2.2,3.9,15.5],[0,-.35,-1],1.7,11);}
lampAt([0,2.0,13.8],[0,-.8,-1],1.0,6);
function lamps(o,n){
  let sum=0;
  for(const l of LIGHTS){
    const d=sub(l.p,o),r=len(d);if(r>l.reach||r<.02)continue;
    const u=d.map(v=>v/r),c=dot(u,n),a=-dot(u,l.n);if(c<=0||a<=0)continue;
    const fall=l.power*c*(.25+.75*a)*(1-(r/l.reach)**2)**2/(r*r+.12);
    if(fall<.004||world.nearest(add(o,l.n.map(v=>v*0)),u,r)<r-.12)continue;
    sum+=fall;
  }
  return sum;
}
const started=Date.now();
for(const [name,kit] of Object.entries(kits)){
  const memo=new Map();kit.lamp=[];
  for(let i=0;i<kit.pos.length/3;i++){
    const kind=kit.mat[i*2];if(kind===K.lamp||kind===K.window){kit.lamp.push(0);continue;}
    const p=kit.pos.slice(i*3,i*3+3),n=kit.nor.slice(i*3,i*3+3),key=[...p,...n].map(v=>v.toFixed(3)).join();
    let bake=memo.get(key);
    if(!bake){const o=p.map((v,c)=>v+n[c]*.015);bake=[seen(o,n),1-.82*(1-open(o,n,1.5,name==='far'?undefined:floorAt(p[2]))),name==='far'?0:Math.min(1,lamps(o,n)*.5)];memo.set(key,bake);}
    kit.lamp.push(bake[2]);
    kit.mat[i*2+1]=bake[0];for(let c=0;c<3;c++)kit.col[i*3+c]*=bake[1];
  }
}
// Deck: x from -21 to 21 metres, z from 16 down to -64.
const W=QUICK?96:252,H=QUICK?184:480,pixels=Buffer.alloc(W*H*3);
for(let j=0;j<H;j++)for(let i=0;i<W;i++){
  const x=((i+.5)/W-.5)*42,z=16-(j+.5)/H*80,slope=z<-28?.094:0,n=unit([0,1,slope]),o=[x,floorAt(z)+.012,z];
  const at=(j*W+i)*3;pixels[at]=Math.round(255*seen(o));pixels[at+1]=Math.round(255*open(o,n,2.4));pixels[at+2]=Math.round(255*Math.min(1,Math.sqrt(lamps(o,n)*.5)));
}
await sharp(pixels,{raw:{width:W,height:H,channels:3}}).webp({quality:92,smartSubsample:true}).toFile('public/environments/horizon/deck-light.webp');
for(const [name,kit] of Object.entries(kits)){kit.unit=name==='far'?.008:.003;kit.charted=[K.hull,K.window,K.radiator,K.tile];}
await writeKits('horizon',kits);
console.log('light traced in',((Date.now()-started)/1000).toFixed(1),'s');
