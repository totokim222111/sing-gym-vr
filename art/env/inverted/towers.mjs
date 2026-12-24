// Towers of the hanging city, modelled standing on their own ground; the build hangs them head down.
// Their boxes come from DESIGNS (city.mjs), so the ray-traced distance shows the same buildings.
import {chamfer,circle,paint,rect,seeded,smooth,lerp,clamp} from './kit.mjs';
import {DESIGNS} from './city.mjs';

const wall=style=>({...paint('#ffffff','facade'),sway:style/255});  // Pigment and seed come from the placement.
const stone=wall(4),roof=paint('#a9a49a','roof'),gravel=paint('#77736b','roof');
export const steel=paint('#6d7780','steel'),pale=paint('#c9ccca','steel'),dark=paint('#2b3138','dark'),copper=paint('#a5673c','copper');
const leaf=['#4f7a32','#6b8f3a','#3e6a35'].map(c=>paint(c,'leaf'));

/** A round head of leaves from twelve or twenty faces. */
export function shrub(k,at,r,m,random,squash=.8,wide=6,high=3){
  const lean=random()*6,p=(i,j)=>{const a=lean+i/wide*6.2832,b=Math.PI*(j+.0)/high,s=1+.22*Math.sin(i*2.4+j*1.7+lean);return [Math.sin(b)*Math.cos(a)*s,Math.cos(b),Math.sin(b)*Math.sin(a)*s];};
  for(let i=0;i<wide;i++)for(let j=0;j<high;j++){
    const q=[p(i,j),p(i+1,j),p(i+1,j+1),p(i,j+1)];
    for(const o of [[0,1,2],[0,2,3]]){
      if(j===0&&o[1]===1||j===high-1&&o[2]===3)continue;
      for(const v of o){const n=q[v];k.vertex([at[0]+n[0]*r,at[1]+n[1]*r*squash,at[2]+n[2]*r],n,{...m,seed:.3+.4*random()},[0,0],.72+.36*(n[1]*.5+.5));}
    }
  }
}
/** What stands on a roof: plant rooms, tanks, skylights or a garden. */
function furnish(k,x,z,w,d,y,random,{garden=false,crane=false,tank=false}={}){
  const fine=!k.far,at=(u,v)=>[x+(u-.5)*(w-2.4),y,z+(v-.5)*(d-2.4)],box=(u,v,bw,bh,bd,m)=>{const p=at(u,v);k.box(bw,bh,bd,[p[0],y+bh/2,p[2]],m,{bevel:0});};
  if(garden){
    for(const [u,v,a,b] of [[.16,.5,.22,.84],[.84,.5,.22,.84]])box(u,v,(w-2.4)*a,.7,(d-2.4)*b,leaf[0]);
    for(let i=0;i<(fine?7:4);i++){const s=i%2?.16:.84,p=at(s+(random()-.5)*.08,.08+.84*(i+.5)/(fine?7:4));shrub(k,[p[0],y+1.7,p[2]],1.25+.7*random(),leaf[i%3],random,.9,fine?6:5);}
    box(.5,.28,w*.26,2.6,d*.2,stone);box(.5,.74,w*.24,.25,d*.26,paint('#5c4632','timber'));
  }else{
    box(.32,.34,w*.30,3.2,d*.30,stone);box(.70,.66,w*.34,1.7,d*.26,pale);
    if(fine){box(.74,.22,w*.16,2.0,d*.16,steel);box(.28,.76,w*.18,1.2,d*.22,dark);box(.52,.50,w*.10,2.4,d*.10,steel);}
  }
  if(tank){const p=at(.80,.18);k.lathe([[1.5,1.6],[1.5,4.6],[0,5.5]],[p[0],y,p[2]],copper,8,{facet:false});for(const s of [-1,1])k.box(.22,1.7,2.4,[p[0]+s*.9,y+.85,p[2]],dark,{bevel:0});}
  if(crane){ // A tower crane, with its long arm over the edge.
    const p=at(.2,.8),h=13;k.box(.7,h,.7,[p[0],y+h/2,p[2]],copper,{bevel:0});k.box(19,.62,.62,[p[0]+5.2,y+h-1,p[2]],copper,{bevel:0});k.box(2.0,1.4,1.2,[p[0]-3.4,y+h-1.4,p[2]],dark,{bevel:0});
    k.sweep([[p[0],y+h+2.2,p[2]],[p[0]+11,y+h-.6,p[2]]],.09,.09,dark,{cap:false});k.box(.5,3,.5,[p[0],y+h+1,p[2]],copper,{bevel:0});k.box(.07,6,.07,[p[0]+12.5,y+h-4,p[2]],dark,{bevel:0});
  }
}
/** One building part: walls, a parapet that stands proud, and the roof inside it. */
function part(k,outline,y0,y1,style,{ledge=.45,smoothWalls=false,rows,at=[0,0,0]}={}){
  const wide=(o,g)=>{const n=o.length,c=o.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n],[0,0]);return o.map(p=>{const dx=p[0]-c[0],dz=p[1]-c[1],l=Math.hypot(dx,dz);return smoothWalls||n>4?[p[0]+dx/l*g*1.1,p[1]+dz/l*g*1.1]:[p[0]+Math.sign(dx)*g,p[1]+Math.sign(dz)*g];});};
  const n=rows??(k.far?1:Math.max(1,Math.round((y1-y0)/26))),ys=Array.from({length:n+1},(_,i)=>y0+(y1-y0)*i/n);
  k.loft(ys.map(y=>[y,outline]),wall(style),{smooth:smoothWalls,at});
  const out=wide(outline,ledge);
  k.loft([[y1-1.3,out],[y1+.5,out]],stone,{smooth:smoothWalls,at});
  if(k.far){k.cap(out,y1+.5,roof,{at});return;}
  const inner=wide(outline,-.55);k.cap(out,y1+.5,stone,{at,inner});
  k.loft([[y1-.25,inner.slice().reverse()],[y1+.5,inner.slice().reverse()]],stone,{at});
  k.cap(inner,y1-.25,roof,{at});
}
const parts=(name)=>DESIGNS[name].parts;
/** A tapering fin that carries the eye from one setback to the next. */
function buttress(k,x,z,nx,nz,y0,y1,deep,m=stone,thick=.7){
  const s=[nz,-nx],P=(a,y,t)=>[x+nx*a+s[0]*t,y,z+nz*a+s[1]*t],h=thick/2;
  k.quad(P(deep,y0,-h),P(deep,y0,h),P(.1,y1,h),P(.1,y1,-h),m,undefined,[nx,.3,nz]);
  for(const t of [-h,h])k.tri(P(deep,y0,t),P(0,y0,t),P(.1,y1,t),m,undefined,[s[0]*Math.sign(t),0,s[1]*Math.sign(t)]);
}
export function tower(name,variant=0){return k=>{
  const random=seeded(name.length*131+variant*77+name.charCodeAt(0)),list=parts(name),garden=variant%2===0;
  list.forEach(([shape,x,z,w,d,y0,y1,style],i)=>{
    const last=!list.some(p=>p!==list[i]&&p[5]>=y1-.1&&Math.abs(p[1]-x)<w/2&&Math.abs(p[2]-z)<d/2);
    const round=shape==='cyl',o=round?circle(w/2,k.far?12:18,x,z):name==='spire'&&i>0&&i<4?chamfer(w,d,w*.16,x,z):name==='mast'&&i===1?chamfer(w,d,1.6,x,z):rect(w,d,x,z);
    part(k,o,y0,y1,style,{ledge:y1-y0<10?.2:.5,smoothWalls:round});
    if(last&&w>9)furnish(k,x,z,w,d,y1,random,{garden:garden?i%2===1||list.length<3:false,tank:!garden,crane:name==='plate'&&variant===1});
    if(!last&&!k.far&&w>14){ // Terrace hedges on the setback.
      for(const s of [-1,1]){k.box(w*.6,.9,.8,[x,y1+.6,z+s*(d/2-1.0)],leaf[i%3],{bevel:0});}
    }
  });
  if(name==='spire'){
    for(const [w,y0,y1,deep] of [[21,70,82,2.0],[17,114,124,2.2]])for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]])for(const t of [-.27,.27])buttress(k,nx*(w/2-2.1)+nz*t*w*.6,nz*(w/2-2.1)+nx*t*w*.6,nx,nz,y0,y1,deep);
    k.lathe([[2.4,151],[1.7,153.5],[.5,155.5],[.28,158],[.12,165]],[0,0,0],pale,k.far?5:8);
    if(!k.far)for(const y of [146,149])k.lathe([[4.6,y],[4.9,y+.3],[4.6,y+.6]],[0,0,0],copper,4,{facet:true,turn:Math.PI/4,squash:1});
  }
  if(name==='mast'){
    for(const s of [-1,1]){k.box(.9,30,5,[s*9.6,103,0],stone,{bevel:0});k.box(.5,16,.5,[s*2.6,134,0],pale,{bevel:0});}
    k.box(5.7,.4,.4,[0,140,0],copper,{bevel:0});
  }
  if(name==='drum'&&!k.far)for(let i=0;i<9;i++){const a=i/9*6.2832;k.box(.7,95,.9,[Math.sin(a)*10.3,54.5,Math.cos(a)*10.3],stone,{bevel:0,yaw:a});}
  if(name==='drum'){k.lathe([[5.4,112],[4.6,116],[0,118.5]],[0,0,0],copper,k.far?8:14);}
  if(name==='twin'&&!k.far)for(const y of [73.6,81])k.box(11,.5,7.4,[0,y,0],pale,{bevel:0});
  if(name==='slab')for(const s of [-1,1])for(const t of [-1,1])k.box(1.0,92,2.2,[s*19.6,53,t*6.2],stone,{bevel:0});
  if(name==='stub'&&!k.far)k.lathe([[7.9,62.4],[8.6,63],[7.9,63.6]],[0,0,0],copper,18);
};}

/** The great tower: it comes down 170 metres and ends in the round station. */
export const GREAT={h:170,lifts:7.4};
export function greatTower(k){
  const random=seeded(5);
  const T=[[38,38,3,0,15,1],[31,31,6,15,40,0],[24.5,24.5,5,40,79,3],[19,19,4.2,79,116,0],[14,14,3.4,116,146,0],[9.6,9.6,2.6,146,163,3]];
  T.forEach(([w,d,c,y0,y1,style],i)=>{
    part(k,chamfer(w,d,c),y0,y1,style,{ledge:.55,rows:Math.max(1,Math.round((y1-y0)/9))});
    const next=T[i+1]?.[0];if(!next)return;
    // Every setback is a garden terrace, held by paired fins.
    const deep=(w-next)/2,rise=Math.min(13,(T[i+1][4]-y1)*.42);
    for(const [nx,nz] of [[1,0],[-1,0],[0,1],[0,-1]]){
      for(const t of [-.30,.30])buttress(k,nx*next/2+nz*t*next,nz*next/2+nx*t*next,nx,nz,y1,y1+rise,deep-.7,stone,.8);
      k.box(nz?next*.42:1.0,.9,nx?next*.42:1.0,[nx*(w/2-1.1),y1+.7,nz*(w/2-1.1)],leaf[i%3],{bevel:0});
      for(const t of [-.13,.13])shrub(k,[nx*(w/2-1.3)+nz*t*w,y1+1.9,nz*(w/2-1.3)+nx*t*w],1.15+.4*random(),leaf[(i+1)%3],random,1,6);
    }
    // Slim ribs run down the corners and tie the tiers together.
    for(const sx of [-1,1])for(const sz of [-1,1]){const n=T[i+1],r=n[0]/2-n[2]/2;k.box(.8,n[4]-n[3]+1,.8,[sx*r,(n[3]+n[4])/2,sz*r],copperish(i),{bevel:0,yaw:Math.PI/4});}
  });
  // The tip: a turned collar that hands the tower to the station roof.
  k.lathe([[5.0,163],[5.6,163.8],[5.6,165.2],[4.7,166.2],[4.5,170],[5.4,171.2]],[0,0,0],pale,24);
  k.lathe([[5.62,164.1],[5.74,164.5],[5.62,164.9]],[0,0,0],copper,24);
  // Two lift shafts climb from the station into the third tier.
  for(const s of [-1,1]){
    k.loft([116,128,140,152,164,174].map(y=>[y,rect(2.3,2.3,s*GREAT.lifts,-2)]),paint('#93a0aa','shaft'));
    for(const x of [-1,1])for(const z of [-1,1])k.box(.22,58,.22,[s*GREAT.lifts+x*1.2,145,-2+z*1.2],pale,{bevel:0});
    for(const y of [124,133,142,151,160])k.box(s*0+2.4,.35,.5,[s*(GREAT.lifts-2.0),y,-2],pale,{bevel:0});
  }
}
const copperish=i=>i%2?pale:copper;
