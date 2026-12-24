// The machine in its pit: masonry, bearings, chain and weight. Local axes as in plan.ts.
import {band,lerp,m,seeded,slab} from './kit.mjs';
import {trim,plain,aged,iron,brass,bright,dull,STONE} from './garden.mjs';
import {MACHINE,PIT,WHEELS} from '../../../src/environments/clockwork/plan.ts';

const back=id=>{const w=WHEELS.find(v=>v.id===id),dx=w.at[0]-MACHINE.x,dz=w.at[2]-MACHINE.z,c=Math.cos(MACHINE.yaw),s=Math.sin(MACHINE.yaw);return [dx*c-dz*s,w.at[1],dx*s+dz*c];};
/** Plummer block: foot, half round housing, cap with two nuts, brass bush. */
function bearing(k,[u,v],w,r,{hang=false}={}){
  const s=hang?-1:1;k.box(r*4.6,r*.7,r*2.0,[u,v-s*r*1.55,w],dull,{bevel:.03,bottom:true});k.box(r*2.8,r*1.5,r*1.7,[u,v-s*r*.8,w],dull,{bevel:.03,bottom:true});
  k.lathe([[r*1.5,-r*.85],[r*1.5,r*.85],[r*1.28,r*.95]],[u,v,w],brass,18,{axis:[0,0,1],crease:.4});k.lathe([[r*1.28,r*.95],[r*1.02,r*1.02],[r*1.0,r*.8]],[u,v,w],bright,18,{axis:[0,0,1],crease:.4});
  for(const e of [-1,1]){k.lathe([[r*.24,0],[r*.24,r*.5],[r*.13,r*.55],[r*.13,r*.95]],[u+e*r*1.75,v-s*r*1.2,w],iron,6);}
}
const course=(k,x0,x1,y,h,z,d,random,wide=1.25)=>{let x=x0;while(x<x1-.02){let e=Math.min(x1,x+wide*(.7+.6*random()));if(x1-e<.35)e=x1;k.box(e-x-.014,h-.012,d,[(x+e)/2,y+h/2,z+(random()-.5)*.03],m(STONE[Math.floor(random()*5)]),{bevel:.028,chip:.02,random,bottom:false});x=e;}};

export function machine(k){
  const random=seeded(91),{x0,x1,z0,z1}=PIT,deep=-4.4;
  // Pit: coursed walls, a dark floor and a raised kerb of single stones.
  const wall=m('#a4977d','stone',.5),w=(a,b,o)=>k.sheet((u,v)=>[lerp(a[0],b[0],u),lerp(deep,.02,v**.6),lerp(a[1],b[1],u)],10,4,wall,(u,v)=>[u*Math.hypot(b[0]-a[0],b[1]-a[1]),lerp(deep,0,v**.6)],o);
  w([x0,z0],[x1,z0],[0,0,1]);w([x0,z1],[x1,z1],[0,0,-1]);w([x0,z0],[x0,z1],[1,0,0]);w([x1,z0],[x1,z1],[-1,0,0]);
  k.sheet((u,v)=>[lerp(x0,x1,u),deep+.02,lerp(z0,z1,v)],8,4,m('#3a3a30'),(u,v)=>[u*20,v*6],[0,1,0]);
  for(const [y,h,o] of [[-.05,.34,.10],[.29,.22,.02]]){
    course(k,x0-.55,x1+.55,y,h,z1+.28,.62+o,random);course(k,x0-.55,x1+.55,y,h,z0-.28,.62+o,random,1.9);
    for(const x of [x0-.28,x1+.28]){let z=z0;while(z<z1){const e=Math.min(z1,z+1.2+random()*.5);k.box(.62+o,h-.012,e-z-.014,[x,y+h/2,(z+e)/2],m(STONE[Math.floor(random()*5)]),{bevel:.028,chip:.02,random});z=e;}}
  }
  // Main shaft: a pier in front, a heavier one behind; the rest hang from an iron-and-stone back wall.
  const [mu,mv]=back('main'),pier=(u,z,wd,d,top)=>{let y=-3.6;while(y<top-.02){const h=Math.min(top-y,.62);k.box(wd+.03*Math.sin(y*9),h-.012,d,[u,y+h/2,z],m(STONE[Math.floor(random()*5)]),{bevel:.03,chip:.025,random});y+=h;}k.box(wd+.26,.18,d+.2,[u,top+.09,z],trim,{bevel:.035,bottom:true});};
  pier(mu,1.72,1.35,.95,mv-.92);bearing(k,[mu,mv],1.72,.34);
  k.lathe([[.21,-2.6],[.21,2.35]],[mu,mv,0],bright,14,{axis:[0,0,1]});k.lathe([[.25,2.2],[.25,2.42],[.17,2.47],[.17,2.6],[0,2.64]],[mu,mv,0],bright,14,{axis:[0,0,1],crease:.4});
  pier(mu,-2.85,1.7,.9,mv-.9);
  // Second shaft runs in a bracket on a tall pier at the right end.
  const [pu,pv]=back('pinion');pier(pu+.15,-2.75,1.55,.9,pv-.72);pier(pu,1.55,1.05,.72,1.05);
  for(const e of [-1,1])k.tube([[pu+e*.42,1.2,1.55],[pu+e*.34,2.1,1.55],[pu+e*.20,pv-.35,1.50]],.075,iron,8);k.box(.95,.16,.42,[pu,pv-.42,1.52],iron,{bevel:.03,bottom:true});bearing(k,[pu,pv],1.5,.22);
  k.lathe([[.15,-2.9],[.15,2.0]],[pu,pv,0],bright,12,{axis:[0,0,1]});k.lathe([[.18,1.86],[.18,2.02],[.10,2.08],[0,2.1]],[pu,pv,0],bright,12,{axis:[0,0,1],crease:.4});bearing(k,[pu,pv],-2.55,.24);
  // Third shaft: cast bracket thrown across from the tall pier, with the fly at its back.
  const [tu,tv]=back('third');pier(tu-.2,-2.85,1.5,.85,tv-.75);k.lathe([[.11,-2.7],[.11,-.55]],[tu,tv,0],bright,10,{axis:[0,0,1]});bearing(k,[tu,tv],-2.75,.2);
  band(k,Array.from({length:9},(_,i)=>{const t=i/8;return [lerp(pu,tu,t),lerp(pv+.55,tv+.42,t)+.55*Math.sin(Math.PI*t)];}),.20,-.72,-.56,iron);for(const [u,v] of [[pu,pv+.42],[tu,tv+.30]])k.lathe([[.24,-.76],[.24,-.52]],[u,v-.36,0],dull,12,{axis:[0,0,1]});
  // Sunk wheel.
  const [su,sv]=back('sunk');pier(su,1.95,1.15,.6,sv-.55);bearing(k,[su,sv],1.95,.27);k.lathe([[.17,-2.6],[.17,2.35]],[su,sv,0],bright,12,{axis:[0,0,1]});pier(su,-2.85,1.4,.85,sv-.6);
  // Gallows for the weight: chain from the drum over two pulleys.
  const gx=su-.72,top=6.9,px=su+3.1;
  for(const e of [-1,1]){pier(e<0?su-3.1:px+.9,-1.9,.95,.95,.55);k.tube([[e<0?su-3.1:px+.9,.7,-1.9],[e<0?su-3.1:px+.9,top,-1.9]],.13,iron,10);k.lathe([[.24,.7],[.24,.85],[.15,1.0]],[e<0?su-3.1:px+.9,0,-1.9],iron,12);k.lathe([[.15,top-.35],[.26,top-.22],[.26,top+.05]],[e<0?su-3.1:px+.9,0,-1.9],iron,12);}
  k.box(px+.9-su+3.1+.9,.36,.40,[(su-3.1+px+.9)/2,top+.18,-1.9],iron,{bevel:.04,bottom:true});k.box(px+.9-su+3.1+1.2,.10,.56,[(su-3.1+px+.9)/2,top+.40,-1.9],dull,{bevel:.02,bottom:true});
  const link=(p,d,flip,s=.115)=>{const n=[0,1,2].map(i=>p[i]);k.tube(Array.from({length:8},(_,i)=>{const a=i*Math.PI/4,x=Math.cos(a)*s*.52,y=Math.sin(a)*s;return [n[0]+(flip?0:x)+d[0]*y,n[1]+d[1]*y,n[2]+(flip?x:0)];}),s*.17,iron,4,{closed:true});};
  const chain=(a,b)=>{const L=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),n=Math.round(L/.185),d=[0,1,2].map(i=>(b[i]-a[i])/L);for(let i=0;i<=n;i++)link([0,1,2].map(j=>lerp(a[j],b[j],i/n)),d,i%2);};
  const cz=1.0;
  // Arms bring the pulleys forward over the drum.
  for(const x of [gx+.36,px-.4]){k.box(.18,.26,3.2,[x,top-.12,-.35],iron,{bevel:.03,bottom:true});k.lathe([[.06,-.16],[.36,-.16],[.36,-.10],[.28,-.05],[.28,.05],[.36,.10],[.36,.16],[.06,.16]],[x,top-.55,cz],brass,18,{axis:[0,0,1],crease:.4});k.box(.10,.62,.07,[x,top-.38,cz+.2],iron,{bevel:.01,bottom:true});}
  chain([gx,sv+.2,cz],[gx,top-.55,cz]);chain([gx+.36,top-.18,cz],[px-.4,top-.18,cz]);chain([px-.04,top-.55,cz],[px-.04,2.75,cz]);
  const wx=px-.04;k.lathe([[0,-.55],[.30,-.50],[.42,-.36],[.42,-.30],[.36,-.26],[.36,.92],[.42,.96],[.42,1.04],[.30,1.16],[.10,1.26],[.06,1.42],[0,1.45]],[wx,1.35,cz],brass,24,{crease:.45});for(const y of [-.05,.32,.69])k.lathe([[.362,y-.05],[.385,y-.03],[.385,y+.03],[.362,y+.05]],[wx,1.35,cz],bright,24,{crease:.5});
}
/** Drum, flywheel and other turned parts that share a shaft with a wheel. Drawn in the wheel's own plane. */
export function drum(k){k.lathe([[.95,-.42],[.95,-.34],[.74,-.32],[.74,.32],[.95,.34],[.95,.42],[.30,.46],[.30,.6],[0,.62]],[0,0,0],brass,26,{axis:[0,0,1],crease:.4});for(let i=0;i<9;i++)k.lathe([[.74,-.29+i*.066],[.785,-.262+i*.066],[.74,-.234+i*.066]],[0,0,0],iron,18,{axis:[0,0,1],crease:2});}
export function fly(k){ // Air brake of four paddles on a boss.
  k.lathe([[.22,-.12],[.22,.16],[.14,.22],[0,.24]],[0,0,0],bright,14,{axis:[0,0,1],crease:.4});
  for(let i=0;i<4;i++){const a=i*Math.PI/2+.3,c=Math.cos(a),s=Math.sin(a),q=(r,v,z)=>[c*r-s*v,s*r+c*v,z];k.bar(q(.2,0,0),q(1.0,0,0),.04,dull,6);for(const f of [1,-1])k.flat([q(.85,-.05*f,-.28),q(1.65,-.05*f,-.28),q(1.65,-.05*f,.28),q(.85,-.05*f,.28)],brass,[s*f,-c*f,0]);k.flat([q(.85,-.05,.28),q(1.65,-.05,.28),q(1.65,.05,.28),q(.85,.05,.28)],bright,[0,0,1]);k.flat([q(1.65,-.05,-.28),q(1.65,.05,-.28),q(1.65,.05,.28),q(1.65,-.05,.28)],bright,[c,s,0]);}
}
void slab;void plain;void aged;
