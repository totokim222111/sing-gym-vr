// Floating islands: a thick turf cap with a drooping rim over a bundle of faceted, tapering
// rock shards. Ledges cut the shards into strata, so every side has overhangs and shadow.
import {clamp,fbm,lerp,noise,paint,polygonise,reduce,seeded,smooth} from './kit.mjs';

const softMax=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.max(a,b)+h*h*k*.25;};
const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const linear=hex=>[1,3,5].map(i=>{const c=parseInt(hex.slice(i,i+2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});

/** rx, rz: half sizes. depth: how far the rock hangs. ground(x,z): local height law.
 * crags: rock standing out of the turf. grooves: stream beds that notch the rim. */
export function island({seed,x=0,y=0,z=0,rx,rz=rx,depth,ground=()=>0,roll=.35,thick=.8,crags=[],grooves=[],spread=1,ledge=.10,lean=.35,wobble=1}){
  const random=seeded(seed*7919+3),R=Math.min(rx,rz),phase=[0,1,2,3].map(()=>random()*6.283);
  const reach=a=>1+wobble*(.13*Math.sin(2*a+phase[0])+.09*Math.sin(3*a+phase[1])+.05*Math.sin(5*a+phase[2])+.03*Math.sin(9*a+phase[3]));
  const edge=(px,pz)=>{const u=px/rx,v=pz/rz;return (Math.hypot(u,v)-reach(Math.atan2(v,u)))*R;};
  const groove=(px,pz)=>{let g=0;for(const [ax,az,bx,bz,w,d] of grooves){const ex=bx-ax,ez=bz-az,t=clamp(((px-ax)*ex+(pz-az)*ez)/(ex*ex+ez*ez));g=Math.max(g,d*(1-smooth(w*.5,w,Math.hypot(px-ax-ex*t,pz-az-ez*t))));}return g;};
  const height=(px,pz)=>{const e=edge(px,pz);return ground(px,pz)+roll*(fbm(px*.22+seed,1,pz*.22)-.5)*2-groove(px,pz)-R*.055*smooth(-R*.34,R*.05,e);};
  const drip=(px,pz)=>{const a=Math.atan2(pz/rz,px/rx),k=R*1.25;return thick*(.50+1.25*noise(Math.cos(a)*k+seed,3,Math.sin(a)*k)**1.6);};
  const turf=(px,py,pz)=>{
    const e=edge(px,pz)+.22*(noise(px*1.6,py*1.6,pz*1.6)-.5),h=height(px,pz),round=thick*.75;
    return softMax(softMax(py-h,e-thick*.10,round),h-drip(px,pz)*(.45+.55*smooth(-R*.35,0,e))-py,thick*.35)*.8;
  };
  // Shards on a jittered spiral: the long ones hang under the middle.
  const count=Math.round((9+R*1.0)*spread),shards=[];
  for(let i=0;i<count;i++){
    const rho=Math.sqrt((i+.35)/count)*.93,a=i*2.39996+phase[0]+(random()-.5)*.5,k=reach(a)*rho,size=R*(.40+.22*random())*(1.12-.42*rho)*(count<14?1.12:1);
    const sides=5+Math.floor(random()*2.4),turn=random()*6.283,planes=[];
    for(let j=0;j<sides;j++){const b=turn+(j+(random()-.5)*.55)*6.283/sides;planes.push([Math.cos(b),Math.sin(b),size*(.78+.40*random()),(random()-.5)*.20]);}
    const cx=Math.cos(a)*k*rx*.92,cz=Math.sin(a)*k*rz*.92;
    shards.push({cx,cz,planes,size,length:depth*(1.04-.80*rho**1.25)*(.72+.46*random())+R*.10,phase:random(),step:lerp(.55,1.15,random())*Math.max(.9,R*.16),
      leanX:-Math.cos(a)*rho*lean*size+(random()-.5)*size*.5,leanZ:-Math.sin(a)*rho*lean*size+(random()-.5)*size*.5,fat:.55+.25*random()});
  }
  const rock=(px,py,pz)=>{
    const h=height(px,pz)-.10;let d=1e9;
    const wx=px+.30*(noise(px*.7,py*.7,pz*.7)-.5),wz=pz+.30*(noise(px*.7+9,py*.7,pz*.7)-.5);
    for(const s of shards){
      const t=(h-py)/s.length;if(t>1.15)continue;
      const w=t<.0?1:t<s.fat?1-.20*t/s.fat:.80*Math.max(-.2,1-(t-s.fat)/(1-s.fat));
      // Each stratum leans out towards its top and is undercut below.
      const l=(h-py)/s.step+s.phase+.10*px/s.step*.3,f=l-Math.floor(l),band=noise(Math.floor(l)*3.1,s.phase*50,1);
      const cut=ledge*(.45+1.1*band)*(f<.82?.5-f*.9:-.24+(f-.82)*4.1),qx=wx-s.cx-s.leanX*Math.max(0,t),qz=wz-s.cz-s.leanZ*Math.max(0,t);
      let m=-1e9;for(const p of s.planes)m=Math.max(m,qx*p[0]+qz*p[1]-p[2]*(w+cut*w)+p[3]*(h-py)*w*.5);
      d=Math.min(d,m*.82);
    }
    d=Math.max(d,py-h);
    for(const c of crags){
      const base=height(c.x,c.z)-.4,t=(py-base)/c.h;if(t<-.3||t>1.1)continue;
      const l=(py-base)/(c.step??1.1)+c.x,f=l-Math.floor(l),cut=.10*(.5-f),w=Math.max(0,1-Math.max(0,t)**(c.power??1.5)*(c.taper??.62));let m=py-base-c.h-(px-c.x)*.18;
      for(let j=0;j<6;j++){const b=(j+.31*Math.sin(c.x*3+j*2.7))*1.0472+c.z;m=Math.max(m,(wx-c.x-(c.leanX??0)*t)*Math.cos(b)+(wz-c.z-(c.leanZ??0)*t)*Math.sin(b)-c.r*(.82+.26*Math.sin(j*4.1+c.x))*(w+cut));}
      d=Math.min(d,m*.85);
    }
    return d+.10*(noise(px*2.3,py*2.3,pz*2.3)-.5);
  };
  const rim=a=>{const k=reach(a);return [Math.cos(a)*k*rx,Math.sin(a)*k*rz];};
  return {seed,x,y,z,rx,rz,R,depth,thick,turf,rock,height,edge,rim,crags,top:(px,pz)=>y+height(px-x,pz-z)};
}

const GRASS=['#5f9a35','#8fbf45','#3f7d3a'].map(linear),SOIL=['#6b5138','#4d5a2c'].map(linear);
const ROCK=['#ad9780','#94849a','#d3bb94','#6f6886'].map(linear),MOSS=linear('#5b7f3a');
/** Meshes one island in its own frame: turf and rock, each without the parts the other hides. */
export async function islandMesh(k,isle,{cells=62,turf=700,rock=1500,moss=1,path}={}){
  const {rx,rz,R,depth,thick,seed}=isle,wide=1.32,step=Math.max(rx,rz)*2*wide/cells,peak=Math.max(1.2,...isle.crags.map(c=>c.h+1.5+isle.height(c.x,c.z)));
  let top=1;for(let a=0;a<6.28;a+=.4)for(const r of [0,.3,.6,.9])top=Math.max(top,isle.height(Math.cos(a)*r*rx,Math.sin(a)*r*rz)+.8);
  let low=0;for(let a=0;a<6.28;a+=.2){const p=isle.rim(a);low=Math.min(low,isle.height(...p));}
  const cap=polygonise(isle.turf,[-rx*wide,low-thick*2.4,-rz*wide],[rx*wide,top,rz*wide],step*.80);
  const slim=await reduce(cap,turf,50,(...v)=>v.some(p=>isle.rock(...p)>-.10-.45*step));
  const v3=(m,rgb,seedling)=>({...m,rgb,seed:seedling});
  const green=paint('#ffffff','turf'),grey=paint('#ffffff','cliff');
  k.mesh(slim,(p,n)=>{
    const f=fbm(p[0]*.35+seed,p[1]*.2,p[2]*.35),g=fbm(p[0]*1.1,4,p[2]*1.1+seed);
    let c=mix(mix(GRASS[2],GRASS[0],smooth(.3,.5,f)),GRASS[1],smooth(.46,.70,f)*.8+.2*g);
    const worn=path?path(p[0],p[2]):0;c=mix(c,linear('#b39a68'),worn*.85);
    c=mix(c,mix(SOIL[1],SOIL[0],smooth(.35,.6,g)),smooth(.05,-.55,n[1]));
    return v3(green,c,f);
  });
  const body=polygonise(isle.rock,[-rx*wide,-depth*1.32-1,-rz*wide],[rx*wide,peak,rz*wide],step);
  const lean=await reduce(body,rock,34,(...v)=>v.some(p=>isle.turf(...p)>-.06-.45*step));
  k.mesh(lean,(p,n)=>{
    const b=noise(3,(p[1]+.12*p[0])*.85/Math.max(1,R*.14),seed),f=fbm(p[0]*.3,p[1]*.3+seed,p[2]*.3);
    let c=mix(ROCK[0],ROCK[1],smooth(.38,.62,f));c=mix(c,ROCK[2],smooth(.52,.80,b)*.75);c=mix(c,ROCK[3],smooth(0,-depth,p[1])*.55);
    c=mix(c,MOSS,moss*smooth(.35,.85,n[1]+.35*(f-.5))*.9);
    return v3(grey,c,b);
  },(p,n)=>Math.abs(n[0])>Math.abs(n[2])?[p[2],p[1]]:[p[0],p[1]]);
}
export {linear,mix};
