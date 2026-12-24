// The plateau: dust plain, causeway, column walls, cliff, canyon rim and the gate at the end of the lane.
import {Soup,boulder,cells,clamp,column,cross,drum,dot,hash,lerp,linear,noise,smooth,stone,sub,unit} from './rock.mjs';

/** Still pools in the hollows beside the causeway: centre, radii, turn. */
export const POOLS=[[5.7,-13.2,2.9,6.6,.06],[-5.9,-9.8,2.4,4.6,-.10],[-6.4,-25.5,3.0,5.6,.12],[7.2,-32,3.2,6.2,-.05],[-5.2,-45,2.4,6.5,0],[5.6,-55,2.4,7.5,.04],[-13.5,-2.4,2.2,1.5,.3]];
export const pool=(x,z)=>{
  let e=9;for(const [cx,cz,rx,rz,a] of POOLS){const dx=x-cx,dz=z-cz,c=Math.cos(a),s=Math.sin(a);e=Math.min(e,Math.hypot((dx*c-dz*s)/rx,(dx*s+dz*c)/rz));}
  return e+(noise(x*.8,z*.8,4)-.5)*.42;
};
export const rim=x=>10.6+2.6*(noise(x*.13+3,1.5,2)-.5)+1.2*(noise(x*.5,4,2)-.5);
export const cliff=z=>9.6+1.2*Math.sin(z*.35+1)+.9*(noise(z*.45,2,8)-.5);
export const causeway=z=>(z>-4.4?6.75-.35*Math.max(0,z-5):3.35+1.6*Math.exp((z+4.4)*.55))+.0;

/** The rover's way in from the camp: distance to the middle of its tracks. */
const WAY=[[-10,-7.4],[-11.6,-5.2],[-12.0,-2],[-12.3,1.5],[-14.5,5],[-18,7.2],[-26,7.6]];
export const tracks=(x,z)=>{let e=99;for(let i=0;i+1<WAY.length;i++){const [a,b]=WAY[i],[c,d]=WAY[i+1],u=c-a,v=d-b,t=clamp(((x-a)*u+(z-b)*v)/(u*u+v*v));e=Math.min(e,Math.hypot(x-a-u*t,z-b-v*t));}return e;};
export function ground(x,z){
  let y=-.50+.11*(noise(x*.13,z*.13,1)-.5)+.09*(noise(x*.42,z*.42,2)-.5)+.03*(noise(x*1.3,z*1.3,3)-.5);
  y-=.46*(1-smooth(.62,1.22,pool(x,z)));
  y+=1.5*smooth(8.5,15,x)*smooth(-16,-6,z)+1.4*smooth(26,40,Math.hypot(x,z+4))*smooth(7,17,-x);
  y+=.7*smooth(9,15,Math.abs(x))*smooth(-30,-45,z);
  y-=6*smooth(-92,-150,z)*smooth(-92,-150,z);
  if(z>8)y-=60*smooth(0,7,z-rim(x)-.6);
  return y;
}
const DUST=linear('#8a6248'),DUST2=linear('#6d5148');
export const dust=(x,z)=>{const t=clamp(.5+1.4*(noise(x*.09,z*.09,6)-.5));return DUST.map((v,i)=>lerp(v,DUST2[i],t));};

/** Polar sheet: fine near the player, coarse in the distance. */
export function plain(S,water){
  const nr=46,na=120,R=k=>4.3*Math.pow(150/4.3,k/nr),p=(k,i)=>{const a=(i+(k&1)/2)/na*2*Math.PI,r=R(k),x=r*Math.sin(a),z=1-r*Math.cos(a);return [x,ground(x,z),z];};
  const normal=([x,,z])=>{const e=.25;return unit([ground(x-e,z)-ground(x+e,z),2*e,ground(x,z-e)-ground(x,z+e)]);};
  for(let k=0;k<nr;k++)for(let i=0;i<na;i++){
    const o=k&1,a=p(k,i),b=p(k,i+1),c=p(k+1,i),d=p(k+1,i+1);
    for(const t of o?[[a,b,d],[a,d,c]]:[[a,b,c],[b,d,c]]){
      if(Math.min(...t.map(q=>q[2]-rim(q[0])))>1.8||Math.max(...t.map(q=>Math.abs(q[0])))<3&&t[0][2]<3&&t[0][2]>-86)continue;
      const up=cross(sub(t[1],t[0]),sub(t[2],t[0]))[1]>0?t:[t[0],t[2],t[1]];
      const m={rgb:dust(up[0][0],up[0][2]),kind:1,ground:true};S.tri(...up,...up.map(normal),m);
    }
  }
  const N=[0,1,0];
  for(const [cx,cz,rx,rz,a] of POOLS){
    const n=18,q=i=>{const t=i/n*2*Math.PI,x=1.42*rx*Math.cos(t),z=1.42*rz*Math.sin(t),c=Math.cos(a),s=Math.sin(a);return [cx+x*c+z*s,water,cz-x*s+z*c];};
    for(let i=0;i<n;i++)S.tri([cx,water,cz],q(i+1),q(i),N,N,N,{rgb:[.02,.02,.02],kind:2,ground:true});
  }
}

/** The lane: worn column tops, level inside the corridor and loose at both sides. */
export function lane(S,level){
  const list=cells({s:.98,jitter:.19,gap:.045,seed:11,box:[-9,9,-84,9.4],mask:(x,z)=>Math.abs(x)<causeway(z)+(noise(z*.45,x>0?3:9,5)-.5)*2.2&&z<rim(x)-.6});
  for(const c of list){
    const a=Math.abs(c.x),near=Math.hypot(c.x,c.z),free=smooth(2.55,3.5,a)*(near>5.6||c.z>7?1:.35),r=c.r(1);
    const y1=level+(c.r(2)-.5)*.022*(1-free)-free*(r<.22?.02:r<.75?.10+.10*c.r(3):.24+.12*c.r(3))*(.6+.4*smooth(2.6,5,a));
    if(Math.max(...c.poly.map(p=>Math.hypot(c.x+p[0],c.z+p[1]-1.5)))<4.9)continue;
    const tone=.88+.30*c.r(4),wear=clamp((1-smooth(.6,2.6,a))*.35+.25*c.r(5));
    const rgb=stone(c.r(6),.25*c.r(7)).map((v,i)=>lerp(v*tone,dust(c.x,c.z)[i]*.62,wear)),far=near>34;
    column(S,c,{y0:y1-(far?.10:.34),y1,step:9,bevel:far?0:.034,tilt:free>.2?[(c.r(8)-.5)*.10,(c.r(9)-.5)*.10]:[(c.r(8)-.5)*.012,(c.r(9)-.5)*.012],rgb,ground:true,round:.1});
  }
  // Dust has settled between the columns.
  for(let i=0;i<24;i++){const a=8.4-4*i,b=a-4,y=level-.10,n=[0,1,0],q=[[-3.3,y,a],[3.3,y,a],[3.3,y,b],[-3.3,y,b]],m={rgb:dust(0,a).map(v=>v*.62),kind:1,ground:true};S.tri(q[0],q[1],q[2],n,n,n,m,[.55,.55,.55]);S.tri(q[0],q[2],q[3],n,n,n,m,[.55,.55,.55]);}
  // Paving that surfaces from the dust in patches, so the lattice is felt under the whole plain.
  for(const c of cells({s:1.16,jitter:.2,gap:.05,seed:23,box:[-30,14,-66,9.5],mask:(x,z)=>{
    const a=Math.abs(x);return a>causeway(z)+.5&&z<rim(x)-1&&pool(x,z)>1.02&&noise(x*.21,z*.21,12)>.56&&Math.hypot(x,z)<58&&!(x>8.4&&z>-11);}})){
    const g=ground(c.x,c.z),rise=smooth(.56,.74,noise(c.x*.21,c.z*.21,12)),y1=g-.03+.17*rise+.10*c.r(1)*rise;
    column(S,c,{y0:g-.25,y1,step:9,bevel:Math.hypot(c.x,c.z)<22?.05:0,tilt:[(c.r(8)-.5)*.12,(c.r(9)-.5)*.12],rgb:stone(c.r(6),.3*c.r(7)).map((v,i)=>lerp(v,dust(c.x,c.z)[i],.35)),ground:true,round:.1});
  }
}

/** Organ-pipe wall along a line. Front ranks are lower, single pipes have snapped. */
function wall(S,{from,to,width=3,high,s=1.5,seed,rough=.24,snap=.13,lean=0,gaps=()=>1,step=2.6}){
  const d=[to[0]-from[0],to[1]-from[1]],L=Math.hypot(...d),u=[d[0]/L,d[1]/L],n=[-u[1],u[0]],m=[(from[0]+to[0])/2,(from[1]+to[1])/2],face=Math.sign(-(n[0]*m[0]+n[1]*m[1]))||1;
  const chart=(x,z)=>{const q=[x-from[0],z-from[1]];return [(q[0]*u[0]+q[1]*u[1])/L,(q[0]*n[0]+q[1]*n[1])*face];};
  s*=.72;const pad=width+2;
  for(const c of cells({s,jitter:.16,gap:.05,seed,box:[Math.min(from[0],to[0])-pad,Math.max(from[0],to[0])+pad,Math.min(from[1],to[1])-pad,Math.max(from[1],to[1])+pad],
    mask:(x,z)=>{const [t,w]=chart(x,z);return t>-.02&&t<1.02&&Math.abs(w)<width+(noise(t*L*.35,seed,3)-.5)*2.4;}})){
    const [t,w]=chart(c.x,c.z),rank=smooth(width*.98,-width*.15,w),g=ground(c.x,c.z);
    let h=high(clamp(t))*(.16+.84*rank)*(1-rough/2+rough*noise(t*L*.24,w*.5,seed))*gaps(clamp(t));
    h=Math.round(h/.55)*.55+(c.r(2)-.5)*.5;const broken=c.r(1)<snap;if(broken)h*=.42+.4*c.r(3);
    if(h<.3)continue;
    column(S,c,{y0:g-.5,y1:g+h,step,bevel:.09,crown:broken?-.12:.05,tilt:broken?[(c.r(4)-.5)*1.3,(c.r(5)-.5)*1.3]:[(c.r(4)-.5)*.22,(c.r(5)-.5)*.22],
      lean:[lean*n[0]*face+(c.r(6)-.5)*.03,lean*n[1]*face+(c.r(7)-.5)*.03],rgb:stone(c.r(8),.55*noise(c.x*.3,c.z*.3,31)*c.r(9)),wander:.05});
  }
}

export function rocks(S,plan){
  const place=(c,h,o={})=>{const g=ground(c.x,c.z);column(S,c,{y0:g-.4,y1:g+h,step:1.6,bevel:.07,crown:.03,tilt:[(c.r(4)-.5)*.3,(c.r(5)-.5)*.3],rgb:stone(c.r(8),.6*c.r(9)*noise(c.x*.4,c.z*.4,31)),wander:.035,...o});};
  // 1. Tall regular pipes behind the camp, then the long wall that steps down towards the sunset.
  wall(S,{from:[-41,14],to:[-40,-9],width:3.4,s:1.9,seed:41,high:t=>7+5*t+2*Math.sin(t*9)});
  wall(S,{from:[-39,-10],to:[-24.5,-37],width:3.4,s:1.6,seed:42,high:t=>13.2-8.2*smooth(.05,1,t)+1.2*Math.sin(t*14)});
  // 2. Low broken wall on the left of the lane, open in places so the sun reaches the causeway.
  wall(S,{from:[-16.5,-41],to:[-10.8,-72],width:2.3,s:1.25,seed:43,rough:.7,snap:.24,high:t=>5.6-2.5*t,gaps:t=>.35+.65*smooth(.38,.62,noise(t*7.5,2,43))});
  // 3. Right wall, lit from across the lane.
  wall(S,{from:[16.2,-14.5],to:[14.6,-32],width:3.0,s:1.35,seed:44,rough:.42,high:t=>10.6-4.6*t+.8*Math.sin(t*11)});
  wall(S,{from:[13.4,-47],to:[10.9,-74],width:2.5,s:1.3,seed:45,rough:.55,snap:.2,high:t=>6.2-2.9*t});
  // 4. Fan: pipes that splay out of one root.
  for(const c of cells({s:1.05,jitter:.15,gap:.05,seed:46,box:[10,20,-46,-35],mask:(x,z)=>Math.hypot((x-14.6)/3.4,(z+40.2)/3)<1})){
    const dx=c.x-14.6,dz=c.z+40.2,q=Math.hypot(dx,dz);place(c,8.2-1.05*q+1.6*c.r(1),{lean:[dx*.155,dz*.15],bend:[dx*.006,dz*.006],step:1.7,tilt:[(c.r(4)-.5)*.9,(c.r(5)-.5)*.9],crown:-.08});
  }
  // 5. Two slender survivors and their snapped neighbours, whose shadows cross the near lane.
  for(const c of cells({s:1.12,jitter:.14,gap:.05,seed:47,box:[-14,-8,-31,-24],mask:(x,z)=>Math.hypot(x+11,z+27.4)<1.9})){
    const q=Math.hypot(c.x+11,c.z+27.4),h=q<.8?7.4:q<1.35?4.9+1.3*c.r(1):1.0+1.6*c.r(2);place(c,h,{lean:[.075,.02],tilt:[(c.r(4)-.5)*1.1,(c.r(5)-.5)*1.1],crown:-.1});
  }
  // Lone pipes left standing. The low sun lays their shadows across the causeway one after the other,
  // and the great moon lays those of the right-hand pair along it.
  for(const [x,z,q,h,sd] of [[-8.3,-17.5,.95,2.9,90],[-9.3,-22.6,.70,5.0,91],[-10.2,-33.4,1.05,5.6,92],[-9.0,-41.5,.9,4.9,93],[-10.6,-52,1.1,6.0,94],[5.1,-23.6,.85,5.4,95],[4.9,-41.4,.95,5.8,96]])
    for(const c of cells({s:.86,jitter:.16,gap:.045,seed:sd,box:[x-2.5,x+2.5,z-2.5,z+2.5],mask:(a,b)=>Math.hypot(a-x,b-z)<q})){
      const e=Math.hypot(c.x-x,c.z-z);place(c,e<.62?h*(1-.13*c.r(9)):h*(.18+.62*c.r(1)),{lean:[(hash(sd,1)-.5)*.10,(hash(sd,2)-.5)*.08],tilt:[(c.r(4)-.5)*1.2,(c.r(5)-.5)*1.2],crown:-.08});
    }
  for(const c of cells({s:.95,jitter:.16,gap:.05,seed:57,box:[-17,-12,-34,-28],mask:(x,z)=>Math.hypot(x+15.2,z+32)<1.5}))place(c,3.4+1.6*c.r(1)-1.2*Math.hypot(c.x+15.2,c.z+32),{lean:[-.06,.05],tilt:[(c.r(4)-.5)*.9,(c.r(5)-.5)*.9]});
  // 6. Bent bundle, cooled around an old lava tube.
  for(const c of cells({s:.78,jitter:.13,gap:.04,seed:48,box:[7,14,-24,-17],mask:(x,z)=>Math.abs(x-10.4)<1.25&&Math.abs(z+20.6)<1.7}))
    place(c,3.0+1.5*(c.x-9.2)/2.4+.7*c.r(1),{bend:[-.085-.02*c.r(6),.012],step:.75,wander:.01,tilt:[.45,(c.r(5)-.5)*.6]});
  // 7. Worn stumps at the edge of the deck.
  for(const [x,z,q,h,s,sd] of [[-7.7,-2.7,1.35,.95,.74,49],[-10.6,-12.8,1.6,1.5,.88,50],[7.5,4.4,1.5,.85,.8,51],[-8.4,5.8,1.3,.8,.82,52],[8.0,-9.4,1.25,1.15,.78,58],[-9.3,-18.6,1.2,1.25,.8,59]])
    for(const c of cells({s,jitter:.18,gap:.045,seed:sd,box:[x-3,x+3,z-3,z+3],mask:(a,b)=>Math.hypot(a-x,b-z)<q}))place(c,h*(1.08-.62*Math.hypot(c.x-x,c.z-z)/q)*(.55+.6*c.r(1)),{step:.8,bevel:.06});
  precipice(S,place,plan);canyon(S);gate(S);loose(S);
}

/** Right cliff: broken steps, a hollow with pipes hanging from its roof and the notch the sand falls from. */
export const HOLLOW={z:-1.4,half:2.5,roof:3.3};
function precipice(S,place,plan){
  for(const c of cells({s:.98,jitter:.17,gap:.045,seed:60,box:[6,21,-10.5,12.5],mask:(x,z)=>{const d=x-cliff(z);return d>-1.9&&d<8.5&&z<rim(x)+1.2;}})){
    const d=c.x-cliff(c.z),r=c.r(1),inside=Math.abs(c.z-HOLLOW.z)/HOLLOW.half;
    const crest=(8.4+3.4*Math.exp(-(((c.z-2)/5.5)**2))-3.2*smooth(-4.5,-10,c.z)-3.4*smooth(6,12,c.z))*(.86+.28*noise(c.x*.32,c.z*.32,61));
    let h=d<-.5?(r<.45?0:.25+.45*r):d<.5?.55+.75*r:d<1.6?1.5+1.3*r:d<2.5?3.0+2.2*r:crest*(d<3.6?.74+.2*r:1)+(r-.5)*.9;
    const sand=Math.abs(c.z-plan.sand.z)<.95;if(sand&&d>.4)h=d<3.4?.6+.3*r:Math.min(h,6.4+.5*r);
    if(inside<1.12&&d<2.6)h=Math.min(h,d<.4?.35+.3*r:.55*r);
    if(h<.2)continue;
    // Pipes over the hollow keep their feet in the air.
    const over=inside<1&&d>=2.6&&d<5.9;
    if(over){const g=ground(c.x,c.z),y0=g+HOLLOW.roof*(1-.42*inside**2)*(1-.10*(d-2.6))+.75*c.r(3)-.3;
      column(S,c,{y0,y1:g+Math.max(h,5.5),step:1.7,bevel:.08,bottom:true,crown:.10,tilt:[(c.r(4)-.5)*.3,(c.r(5)-.5)*.3],rgb:stone(c.r(8),.5*c.r(9)),wander:.04});continue;}
    place(c,h,{step:1.7,bevel:.08,crown:r<.2?-.12:.05,tilt:r<.2?[(c.r(4)-.5)*1.2,(c.r(5)-.5)*1.2]:[(c.r(4)-.5)*.22,(c.r(5)-.5)*.22],lean:[-.012+.03*(c.r(6)-.5),.03*(c.r(7)-.5)],rgb:stone(c.r(8),.75*noise(c.x*.35,c.z*.35,62)*c.r(9))});
  }
  // Floor and back wall of the hollow read as rock, not dust.
  for(const [x,z,s,k] of [[11.6,-3.1,.42,1],[13.2,.4,.5,2],[12.4,-.2,.3,3],[14.2,-2.6,.55,4]])boulder(S,[x,ground(x,z)+s*.3,z],s,400+k,stone(hash(k,2),.3));
}

/** Behind the player the plateau breaks into a canyon: falling ranks, a landing terrace, side buttresses, two far stacks. */
export const TERRACE={x:5.2,z:24.5,y:-2.75};
function canyon(S){
  const deep=(x,z)=>{
    const d=z-rim(x),e=Math.hypot((x-TERRACE.x)/8.4,(z-TERRACE.z)/8.2)+(noise(x*.3,z*.3,70)-.5)*.34;
    const fall=-.42-1.0*d-.42*Math.max(0,d-2)**1.5,shelf=TERRACE.y-(e<1?0:(e-1)*17);
    return Math.max(Math.min(fall,-.35),Math.min(shelf,-.42-.62*Math.max(0,d)));
  };
  for(const c of cells({s:1.12,jitter:.19,gap:.05,seed:71,box:[-22,20,8,36],mask:(x,z)=>{const d=z-rim(x);return d>-.9&&deep(x,z)>-13;}})){
    const d=c.z-rim(c.x),e=Math.hypot((c.x-TERRACE.x)/8.4,(c.z-TERRACE.z)/8.2),flat=e<.78,y=deep(c.x,c.z);
    const y1=y+(flat?(c.r(1)-.5)*.10:d<.6?(c.r(1)-.35)*.55:(c.r(1)-.5)*1.5);
    column(S,c,{y0:y1-(flat?1.5:5.5),y1,step:2.8,bevel:.08,crown:c.r(2)<.2&&!flat?-.12:.02,tilt:flat?[(c.r(4)-.5)*.03,(c.r(5)-.5)*.03]:[(c.r(4)-.5)*.5,(c.r(5)-.5)*.5],
      rgb:stone(c.r(8),.6*noise(c.x*.3,c.z*.3,72)).map((v,i)=>lerp(v,DUST[i],flat?.42:.12)),wander:.05});
  }
  const mass=(x,z,rx,rz,h,s,seed,foot=-18)=>{s*=.8;for(const c of cells({s,jitter:.17,gap:.07,seed,box:[x-rx-2,x+rx+2,z-rz-2,z+rz+2],mask:(a,b)=>Math.hypot((a-x)/rx,(b-z)/rz)<1+(noise(a*.3,b*.3,seed)-.5)*.35})){
    const q=Math.hypot((c.x-x)/rx,(c.z-z)/rz),y1=h*(1.05-.75*q**2.2)*(.8+.4*noise(c.x*.22,c.z*.22,seed+1))+(c.r(1)-.5)*1.1;
    column(S,c,{y0:foot,y1,step:3.6,bevel:.11,crown:.05,tilt:[(c.r(4)-.5)*.35,(c.r(5)-.5)*.35],rgb:stone(c.r(8),.7*noise(c.x*.2,c.z*.2,73)*c.r(9)),wander:.07});}};
  mass(-21,21,8,8.5,6.2,1.75,74);mass(-31,38,10,9,10.5,2.3,75,-26);
  mass(24.5,24,7.5,9.5,8.8,1.8,76);mass(37,46,11,10,14,2.5,77,-26);
  mass(-7,64,4.6,4.2,3.4,1.9,78,-34);mass(10.5,82,6.5,6,2.0,2.5,79,-40);mass(-26,92,10,8,5.5,3.2,80,-44);
}

/** Two leaning bundles meet 33 m up. A few capstones have slipped and hang between them. */
function gate(S){
  const leg=(cx,cz,rx,rz,seed,s,path,high)=>{
    for(const c of cells({s,jitter:.16,gap:.10,seed,box:[-rx-3,rx+3,-rz-3,rz+3],mask:(x,z)=>Math.hypot(x/rx,z/rz)<1+(noise(x*.3+9,z*.3,seed)-.5)*.3})){
      const q=Math.hypot(c.x/rx,c.z/rz),h=high(c.x,c.z,q,c),y0=ground(cx,cz)-1.5,n=Math.max(2,Math.round(h/4.6)),rings=[];
      const broken=c.r(1)<.35,tilt=[(c.r(4)-.5)*(broken?1.4:.5),(c.r(5)-.5)*(broken?1.4:.5)];
      for(let k=0;k<=n;k++){const t=h*k/n,[px,pz]=path(t,c.x,c.z);rings.push({x:cx+c.x*(1-.006*t)+px+(k?(c.r(k+20)-.5)*.16:0),z:cz+c.z*(1-.004*t)+pz,y:y0+t,s:k===n?1:1-.04*c.r(k+60),tx:k===n?tilt[0]:0,tz:k===n?tilt[1]:0});}
      const top=rings.at(-1);rings.push({...top,y:top.y+.22,s:.84});
      shaftOf(S,c,rings,stone(c.r(8),.8*noise(c.x*.25+seed,c.z*.25,81)*c.r(9)));
    }
  };
  leg(-17.6,-111,7.4,6,82,1.8,(t)=>[.012*t*t+.10*t,.05*t],(x,z,q,c)=>(q>.72?13+13*c.r(2):x<-1.5?25+7*c.r(2):34.5+2.4*c.r(2)-.5*Math.abs(z)));
  leg(17.2,-109.5,6.8,5.6,83,1.75,(t)=>[-.0135*t*t-.02*t,-.03*t],(x,z,q,c)=>(q>.74?9+13*c.r(2):x>1.6?21+7*c.r(2):31+2.5*c.r(2)-.4*Math.abs(z)));
  // Outliers step the gate down into the plain.
  leg(-28,-108,4.6,4,84,1.9,t=>[.05*t,0],(x,z,q,c)=>(15-8*q)*(.7+.5*c.r(2)));leg(26.5,-106.5,4.2,3.6,85,1.8,t=>[-.06*t,0],(x,z,q,c)=>(11.5-6*q)*(.7+.5*c.r(2)));
  leg(-38,-103,4,3.4,86,2,t=>[0,0],(x,z,q,c)=>(8-5*q)*(.6+.6*c.r(2)));leg(35.5,-101,3.8,3.2,87,1.9,t=>[0,0],(x,z,q,c)=>(6.6-4*q)*(.6+.6*c.r(2)));
  // Where they meet, short pipes hang jammed between them with a ragged underside.
  for(const c of cells({s:1.75,jitter:.17,gap:.10,seed:88,box:[-10.5,11,-114.5,-105],mask:(x,z)=>Math.hypot((x-.2)/10.4,(z+109.8)/4.1)<1})){
    const x=c.x-.2,y0=28.4-.105*x*x+2.6*(c.r(1)-.5),y1=36.6-.070*x*x+3.6*(c.r(2)-.5)+1.2*Math.sin(x*.7);if(y1-y0<2)continue;
    column(S,c,{y0,y1,step:4.5,bevel:.16,bottom:true,crown:-.15,tilt:[(c.r(4)-.5)*.9,(c.r(5)-.5)*.6],lean:[-.012*x,0],rgb:stone(c.r(8),.8*c.r(9)),wander:.10});
  }
}
import {shaft} from './rock.mjs';
const shaftOf=(S,c,rings,rgb)=>shaft(S,c.poly,rings,{rgb,seed:c.seed},{crown:-.15,round:.3});

/** Fallen drums, split boulders and scree fans at the feet of the walls. */
function loose(S){
  const on=(x,z,up)=>[x,ground(x,z)+up,z];
  const heap=(x,z,n,seed,r=.5)=>{for(let i=0;i<n;i++){const a=hash(seed,i,1)*6.28,d=1.7*Math.sqrt(hash(seed,i,2)),q=r*(.8+.4*hash(seed,i,3)),px=x+d*Math.cos(a),pz=z+d*Math.sin(a);
    drum(S,on(px,pz,q*(.72+(i>n*.62?1.15:0))),{r:q,length:.9+1.9*hash(seed,i,4),yaw:hash(seed,i,5)*6.28,pitch:Math.PI/2+(hash(seed,i,6)-.5)*.4,spin:hash(seed,i,7),seed:seed*10+i,rgb:stone(hash(seed,i,8),.4*hash(seed,i,9))});}};
  heap(-7.6,-17.2,4,1,.44);heap(8.2,-26.4,6,2,.52);heap(7.6,1.0,3,3,.36);heap(-12.8,-24.4,4,4,.5);heap(12.2,-34.6,5,5,.55);heap(-9.6,-36,4,6,.5);heap(-14,-107,6,7,1.0);heap(13.2,-105.6,6,8,.95);heap(-13.6,6.4,4,9,.45);heap(8.9,9.0,3,10,.42);heap(9.2,-62,4,11,.55);
  const stones=(x,z,w,d,n,size,seed)=>{for(let i=0;i<n;i++){
    const px=x+(hash(seed,i,1)-.5)*w,pz=z+(hash(seed,i,2)-.5)*d,s=size*(.28+.95*hash(seed,i,3)**2.6);
    if(Math.abs(px)<3.3+s||tracks(px,pz)<1.5+s||Math.hypot(px,pz-1.5)<5.4+s||pool(px,pz)<.9&&s<.3||pz>rim(px)-.4)continue;
    boulder(S,on(px,pz,s*.30),s,seed*1000+i,stone(hash(seed,i,4),.45*hash(seed,i,5)),{squash:.55+.35*hash(seed,i,6),cuts:s*18/Math.hypot(px,pz)>.5?11:6});}};
  stones(-10,-3,12,14,46,.42,1);stones(-9,-22,12,24,40,.62,2);stones(10.5,-20,7,18,34,.7,3);stones(8,-6,5,9,24,.42,4);stones(12.6,-46,7,26,34,.8,5);stones(-13,-55,7,36,34,.8,6);
  stones(-31,-22,10,26,40,1.1,7);stones(9.4,1,4.5,14,34,.5,8);stones(-26,2,16,18,30,.7,9);stones(-15.5,-105,16,10,30,1.7,10);stones(15.5,-103.5,15,10,30,1.6,11);
  stones(4,-84,30,20,26,.9,12);stones(-9,8,10,5,20,.45,13);stones(2,9.4,12,3,14,.35,14);
  // The camp and the deck stay clear of these.
  for(let i=0;i<150;i++){const s=i%2?1:-1,z=-3-62*hash(i,3,20)**1.7,x=s*(causeway(z)+.1+3.2*hash(i,4,20)),q=.05+.13*hash(i,5,20)**2.2;if(pool(x,z)<.95||Math.hypot(x,z-1.5)<5.3)continue;boulder(S,on(x,z,q*.25),q,20000+i,stone(hash(i,6,20),.5*hash(i,7,20)),{cuts:4});}
}
