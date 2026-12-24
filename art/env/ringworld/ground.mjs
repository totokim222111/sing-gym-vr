// The ice field as one function of (x, z). The mesh samples its large forms, the light map its fine ones.
import layout from '../../../src/environments/ringworld/layout.json' with {type:'json'};
export const WALK=layout.walk;

export const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
export const mix=(a,b,t)=>a+(b-a)*t;
export function seeded(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}

const perm=new Uint8Array(512),gx=new Float32Array(256),gz=new Float32Array(256);
{const r=seeded(4711),p=Array.from({length:256},(_,i)=>i);
  for(let i=255;i>0;i--){const j=r()*(i+1)|0;[p[i],p[j]]=[p[j],p[i]];}
  for(let i=0;i<512;i++)perm[i]=p[i&255];
  for(let i=0;i<256;i++){const a=r()*Math.PI*2;gx[i]=Math.cos(a);gz[i]=Math.sin(a);}}
/** Gradient noise, about -0.7 to 0.7. */
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j,a=i&255,b=j&255;
  const g=(p,q,du,dv)=>{const h=perm[perm[(a+p)&255]+((b+q)&255)];return gx[h]*du+gz[h]*dv;};
  const s=u*u*u*(u*(u*6-15)+10),t=v*v*v*(v*(v*6-15)+10);
  const l=g(0,0,u,v),r=g(1,0,u-1,v),m=g(0,1,u,v-1),n=g(1,1,u-1,v-1);
  return (l+(r-l)*s)+((m+(n-m)*s)-(l+(r-l)*s))*t;
}

export function half(z){
  const [a,b,c,d]=WALK.taper;
  if(z>=b&&z<=c)return WALK.wide;
  if(z<=a||z>=d)return WALK.narrow;
  return z<b?WALK.narrow+(WALK.wide-WALK.narrow)*(z-a)/(b-a):WALK.narrow+(WALK.wide-WALK.narrow)*(d-z)/(d-c);
}
/** Metres inside the edge of the walk; negative outside it. */
export function inside(x,z){
  const [a,b,c,d]=WALK.taper,slope=z<b&&z>a||z>c&&z<d?.85:1;
  return Math.min((half(z)-Math.abs(x))*slope,z-WALK.front,WALK.back-z);
}

const WIND=[.80,-.60];
// Ground people keep level for work, then the mounds that gather at the foot of things.
const flats=[[-20,-6,17,-.92],[-11,-14,8,-.92],[18,-13,14,-.86],[9.5,-6,6,-.90],[10,2,5,-.90],[0,39,15,-.52],[27,-26,6,-.6]];
export const mounds=[];
const tongues=[{s:-1,z:-14.5,l:4.4,over:.95,h:.20},{s:-1,z:-31,l:6.5,over:.85,h:.24},{s:1,z:-22.5,l:4.2,over:.60,h:.16},{s:-1,z:-55,l:9,over:.8,h:.26},
  {s:1,z:-44,l:7,over:.7,h:.2},{s:-1,z:13.2,l:3.2,over:1.0,h:.22},{s:1,z:17,l:3.6,over:.7,h:.18},{s:-1,z:-2.6,l:2.2,over:.62,h:.17},{s:1,z:5.6,l:2.0,over:.55,h:.15}];

// Vehicle ruts and boot paths, as polylines.
const drives=[[[-8.9,24],[-9.3,8],[-9.2,-4],[-10.2,-14],[-11.0,-26],[-9.6,-42],[-8.5,-64],[-9,-84]],[[-10.2,-14],[-13.6,-22],[-19,-28],[-25,-29]],[[7.8,-2],[11.4,-6.2],[13.4,-12],[14.2,-20],[19,-24],[26,-22]]];
const steps=[[[-7.6,.9],[-9.6,-1.2],[-11.6,-4.6],[-13,-6]],[[-13,-5.7],[-12.4,-9.4],[-12.3,-12.2]],[[7.6,-.6],[8.4,-3.4],[8.2,-7.6],[9.8,-12],[14.6,-14.4]],[[8.4,-3.4],[9.4,-.6],[9.2,2.2]],[[-7.6,1.4],[-8.2,6],[-6.4,14],[-5.2,24]]];
function along(path,x,z){
  let best=1e9,side=0,run=0,at=0;
  for(let i=0;i+1<path.length;i++){
    const [ax,az]=path[i],dx=path[i+1][0]-ax,dz=path[i+1][1]-az,l=Math.hypot(dx,dz);
    const t=clamp(((x-ax)*dx+(z-az)*dz)/(l*l)),px=x-ax-dx*t,pz=z-az-dz*t,d=Math.hypot(px,pz);
    if(d<best){best=d;side=(px*dz-pz*dx)/l;at=run+l*t;}
    run+=l;
  }
  return [best,side,at];
}
const bounds=p=>[Math.min(...p.map(q=>q[0]))-2.5,Math.max(...p.map(q=>q[0]))+2.5,Math.min(...p.map(q=>q[1]))-2.5,Math.max(...p.map(q=>q[1]))+2.5];
const driveBox=drives.map(bounds),stepBox=steps.map(bounds);
const within=(b,x,z)=>x>b[0]&&x<b[1]&&z>b[2]&&z<b[3];

/** Height of the snow. `detail` 0: shape for the mesh, 1: with drifts of a hand's height, 2: with prints and grain. */
export function height(x,z,detail=1){
  const d=Math.abs(x),e=-inside(x,z);
  let h=-.98+smooth(10,60,d)*3.9*(.8+.9*noise(x*.021+5,z*.021))+.42*noise(x*.055+3,z*.055)+.17*noise(x*.14,z*.14+9);
  // A low ridge carries the observatory; the land falls away behind it and rises again far out.
  const over=(z+105)/14;h+=2.9*Math.exp(-over*over)*smooth(58,18,d)+smooth(-125,-185,z)*3;
  h+=smooth(70,150,Math.hypot(x,z))*2.2*(.6+noise(x*.03,z*.03+40));
  let worked=0;
  for(const [fx,fz,r,y] of flats){const w=1-smooth(r*.55,r,Math.hypot(x-fx,z-fz));if(w>0){h=mix(h,y+.10*noise(x*.2,z*.2),w);worked=Math.max(worked,w);}}
  for(const m of mounds){const dx=x-m[0],dz=z-m[1],q=(dx*dx+dz*dz)/(m[2]*m[2]);if(q<6)h+=m[3]*Math.exp(-q);}
  // The wind banks snow against the walk, more on its left.
  if(e>-1&&e<7){const bank=(x<0?.36:.20)*(.8+.9*noise(z*.16,x<0?3:8));h+=bank*Math.exp(-Math.max(0,e)*.75);}
  let tracks=0;
  if(detail>0){
    const a=x*WIND[0]+z*WIND[1],c=-x*WIND[1]+z*WIND[0],warp=noise(a*.11,c*.38+7);
    const field=(.35+.65*smooth(-.32,.30,noise(x*.05+30,z*.05)))*(1-.55*worked);
    const r1=1-Math.abs(noise(a*.26+warp*.9,c*1.02+warp*.7))*2.6,r2=1-Math.abs(noise(a*.62+40+warp,c*2.7))*2.6;
    h+=field*(.115*r1*Math.abs(r1)+.030*r2);
    if(detail>1){
      h+=.0085*noise(a*2.6,c*8.5)*(.4+field)+.0032*noise(x*17,z*17);
      for(let i=0;i<drives.length;i++)if(within(driveBox[i],x,z)){
        const [,side,s]=along(drives[i],x,z),rut=Math.abs(Math.abs(side)-.86),w=1-smooth(.19,.25,rut);
        tracks=Math.max(tracks,w);
        h+=-.060*w-.016*w*(Math.abs((s/.17)%1-.5)<.27?1:0)+.030*smooth(.42,.28,rut)*smooth(.20,.28,rut);
      }
      for(let i=0;i<steps.length;i++)if(within(stepBox[i],x,z)){
        const [,side,s0]=along(steps[i],x,z);
        for(const lane of [0,.52]){ // Out and back.
          const s=s0+lane*.7,q=side-lane+.2+.05*noise(s*.8,lane*9+i),n=Math.floor(s/.39),foot=n%2?.12:-.12,u=(s/.39-n-.5)*.39,v=q-foot-.03*noise(n*1.7,i*5+lane);
          const r=Math.hypot(u/.155,v/(u>0?.066:.058));
          h+=-.052*(1-smooth(.80,1.05,r))+.017*smooth(1.7,1.12,r)*smooth(.95,1.12,r);
          tracks=Math.max(tracks,.7*(1-smooth(.85,1.05,r)));
        }
      }
    }
  }
  if(e<.02&&z<WALK.back+.5&&z>WALK.front-.5)h=Math.min(h,WALK.y-.40);
  // Drifts that have been blown up over the edge beam and out across the plates.
  if(e>-1.6&&e<5&&z>WALK.front+2&&z<WALK.back-1)for(const t of tongues)if(t.s*x>0){
    const k=(z-t.z)/t.l;if(k*k>5)continue;
    const w=Math.exp(-k*k),reach=t.over*w*(1+.5*noise(z*1.1,t.z)),q=e+reach;
    if(q<=0)continue;
    const top=WALK.y-.02+(t.h*w+.045*noise(x*1.4,z*1.4))*smooth(0,1.05,q)*(1+.35*smooth(.1,.9,e));
    h=Math.max(h,mix(top,h,smooth(.6,4.4,e)));
  }
  height.tracks=tracks;return h;
}

/** Polar fan around the player: triangles keep the same size in view from the walk to the horizon. */
export function groundMesh(){
  const seg=180,rings=46,r0=3.4,r1=188,pos=[];
  const at=(j,i)=>{const r=r0*Math.pow(r1/r0,j/rings),a=2*Math.PI*(i+.5*(j%2))/seg,x=Math.sin(a)*r,z=-Math.cos(a)*r;return [x,height(x,z,r<70?1:0),z];};
  const grid=Array.from({length:rings+1},(_,j)=>Array.from({length:seg},(_,i)=>at(j,i)));
  const push=(a,b,c)=>{
    // Nothing is seen under the plates.
    if([a,b,c].every(p=>inside(p[0],p[2])>.45&&p[1]<WALK.y-.1))return;
    const up=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    pos.push(...a,...(up>0?b:c),...(up>0?c:b));
  };
  for(let j=0;j<rings;j++)for(let i=0;i<seg;i++){
    const k=(i+1)%seg,a=grid[j][i],b=grid[j][k],c=grid[j+1][i],d=grid[j+1][k];
    if(j%2){push(a,b,d);push(a,d,c);}else{push(a,b,c);push(b,d,c);}
  }
  return pos;
}
