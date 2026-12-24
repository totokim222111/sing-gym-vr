// The hanging city: one plan for the modelled towers (build.mjs) and for the ray-traced distance
// (tools/gen/env/inverted/city.py). Heights are metres below the city ground; x and z are the map's own.
import {writeFile} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
export const plan=JSON.parse(readFileSync('src/environments/inverted/plan.json','utf8'));
export const REACH=1700,NEAR=300;
export function seeded(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}
const hash=(x,z)=>{let h=Math.imul(x|0,374761393)+Math.imul(z|0,668265263)|0;h=Math.imul(h^h>>>13,1274126177);return ((h^h>>>16)>>>0)/4294967296;};
export function noise(x,z){const i=Math.floor(x),k=Math.floor(z);let a=x-i,c=z-k;a=a*a*(3-2*a);c=c*c*(3-2*c);const l=(p,q,t)=>p+(q-p)*t;return l(l(hash(i,k),hash(i+1,k),a),l(hash(i,k+1),hash(i+1,k+1),a),c);}

// ---- Ground plan ---------------------------------------------------------------------
export const TOWER={x:0,z:-92,plaza:47};
export const river=z=>-88+62*Math.sin((z+95)/150);
export const RIVER=19;                       // Half width of the water; the quays add 9 m.
export const LAKE={x:90,z:-62,rx:33,rz:41};
export const PARK=[52,130,-122,-8];          // Around the lake: x0, x1, z0, z1.
/** Street lines on one side of the boulevard, then the cross streets. */
const columns=[],rows=[];
{ let x=14;const w=[54,58,50,62,48,56],g=[12,12,22,12,12,20];for(let i=0;x<REACH;i++){columns.push([x,x+w[i%6]]);x+=w[i%6]+g[i%6];} }
{ let z=11;const d=[50,46,54,48],g=[12,12,20,12];for(let i=0;z<REACH;i++){rows.push([z,z+d[i%4]]);z+=d[i%4]+g[i%4];} }
export const blocks=[];
for(const s of [-1,1])for(const t of [-1,1])for(const [a,b] of columns)for(const [c,d] of rows)
  blocks.push({x0:s<0?-b:a,x1:s<0?-a:b,z0:TOWER.z+(t<0?-d:c),z1:TOWER.z+(t<0?-c:d)});

const inPark=(x0,x1,z0,z1)=>x1>PARK[0]&&x0<PARK[1]&&z1>PARK[2]&&z0<PARK[3];
const wet=(x0,x1,z0,z1)=>{for(let k=0;k<=4;k++){const z=z0+(z1-z0)*k/4,r=river(z);if(x1>r-RIVER-9&&x0<r+RIVER+9)return true;}return false;};

// ---- Towers --------------------------------------------------------------------------
// Volumes of one design about its own centre: [shape, x, z, width, depth, from, to, facade]. Facades: 0 curtain wall,
// 1 punched concrete, 2 ribbon windows, 3 fins, 4 plain wall. The modelled prototype adds its details to the same boxes.
export const DESIGNS={
  spire:{w:24,d:24,h:154,style:0,parts:[['box',0,0,24,24,0,14,1],['box',0,0,21,21,14,70,0],['box',0,0,17,17,70,114,0],['box',0,0,12.5,12.5,114,142,0],['box',0,0,7.5,7.5,142,151,3]]},
  mast:{w:22,d:22,h:128,style:3,parts:[['box',0,0,22,22,0,9,1],['box',0,0,18.5,18.5,9,88,3],['box',0,0,13.5,18.5,88,112,3],['box',0,0,9,12,112,126,3]]},
  slab:{w:42,d:17,h:104,style:2,parts:[['box',0,0,42,17,0,8,1],['box',0,0,39,13.5,8,98,2],['box',-7,0,17,9,98,104,4]]},
  plate:{w:34,d:15,h:72,style:1,parts:[['box',0,0,34,15,0,72,1],['box',6,0,12,8,72,76,4]]},
  twin:{w:44,d:22,h:124,style:0,parts:[['box',0,0,44,22,0,16,2],['box',-12.5,0,14.5,16,16,124,0],['box',12.5,0,14.5,16,16,108,0],['box',0,0,11,6.5,74,81,0]]},
  drum:{w:22,d:22,h:112,style:3,parts:[['box',0,0,22,22,0,7,1],['cyl',0,0,20,20,7,102,3],['cyl',0,0,14,14,102,112,0]]},
  stub:{w:23,d:23,h:62,style:2,parts:[['cyl',0,0,22,22,0,54,2],['cyl',0,0,15,15,54,62,0]]},
  steps:{w:38,d:23,h:84,style:1,parts:[['box',0,0,38,23,0,24,1],['box',-3.5,0,31,20.5,24,44,1],['box',-7,0,24,18,44,64,1],['box',-10,0,16,15,64,84,1]]},
  terrace:{w:23,d:46,h:58,style:2,parts:[['box',0,0,23,46,0,18,2],['box',0,-4.5,23,37,18,32,2],['box',0,-9,23,28,32,45,2],['box',0,-13.5,20,19,45,58,2]]},
  court:{w:40,d:34,h:38,style:1,parts:[['box',-14.5,0,11,34,0,38,1],['box',14.5,0,11,34,0,30,1],['box',0,-12,18,10,0,34,1],['box',0,5,18,24,0,6,4]]},
  loft:{w:23,d:21,h:42,style:1,parts:[['box',0,0,23,21,0,36,1],['box',-3,0,13,14,36,42,2]]},
};
const NAMES=Object.keys(DESIGNS);
const TINTS=['#d9d3c6','#c3c9cf','#cfc3ae','#aeb7c0','#e2ddd2','#b9b3a8'];
export const towers=[],houses=[];
const random=seeded(9127),pick=a=>a[Math.floor(random()*a.length)];
/** Longest building allowed at a point: calm above the lane, tall around the great tower and along the boulevard. */
function limit(x,z){
  const r=Math.hypot(x,z),ahead=Math.exp(-(((Math.abs(x)-60)/70)**2))*Math.exp(-(((z+150)/170)**2));
  let h=50+80*noise(x/150+7,z/150+3)**1.2+46*ahead+48*Math.exp(-((r/420)**2));
  if(r<62)h=Math.min(h,112);
  if(r>560)h*=1-.30*Math.min(1,(r-560)/900);
  return h;
}
for(const b of blocks){
  const cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2,r=Math.hypot(cx,cz);
  if(r>REACH)continue;
  if(Math.hypot(cx-TOWER.x,cz-TOWER.z)<TOWER.plaza+13){ // The corners that the round plaza leaves over: low houses in its curve.
    for(let x=b.x0+6;x<b.x1;x+=12)for(let z=b.z0+6;z<b.z1;z+=12)if(Math.hypot(x-TOWER.x,z-TOWER.z)>TOWER.plaza+9&&!wet(x-6,x+6,z-6,z+6))
      houses.push({x,z,w:10.6,d:10.6,h:7+13*random(),style:pick([1,2,1]),tint:pick(TINTS),seed:random()});
    continue;
  }
  if(inPark(b.x0,b.x1,b.z0,b.z1)){b.park=true;continue;}
  if(wet(b.x0,b.x1,b.z0,b.z1)){b.quay=true;}
  if(!b.quay&&noise(cx/90+31,cz/90+11)>.80&&r>120){b.park=true;continue;}
  const W=b.x1-b.x0,D=b.z1-b.z0,H=limit(cx,cz);
  const lots=!b.quay&&H>112&&random()<.10?[[0,1,0,1]]:random()<.52?[[0,.5,0,1],[.5,1,0,1]]:[[0,.5,0,.5],[.5,1,0,.5],[0,.5,.5,1],[.5,1,.5,1]];
  for(const [u0,u1,v0,v1] of lots){
    const w=W*(u1-u0)-3,d=D*(v1-v0)-3,x=b.x0+W*(u0+u1)/2,z=b.z0+D*(v0+v1)/2,h=limit(x,z)*(.55+.62*random());
    if(wet(x-w/2,x+w/2,z-d/2,z+d/2))continue;
    const fit=NAMES.map(name=>{const g=DESIGNS[name];return [[name,0,g.w,g.d,g.h],[name,1,g.d,g.w,g.h]];}).flat().filter(([,,gw,gd,gh])=>gw<=w+1&&gd<=d+1&&gh<=Math.min(156,h*1.22));
    // Shops and lobbies fill each plot at street level; the tower rises from their roof.
    houses.push({x,z,w:w-.6,d:d-.6,h:4.6+4.8*random(),style:pick([2,1,2]),tint:pick(TINTS),seed:random()});
    if(fit.length&&h>34&&random()<.93){
      fit.sort((p,q)=>Math.abs(p[4]-h)-Math.abs(q[4]-h));const [name,turn,gw,gd]=fit[Math.floor(random()**1.5*Math.min(6,fit.length))];
      const sx=(random()-.5)*Math.max(0,w-gw),sz=(random()-.5)*Math.max(0,d-gd);
      towers.push({name,x:x+sx,z:z+sz,quarter:turn+(random()<.5?2:0),tint:pick(TINTS),seed:random(),h:DESIGNS[name].h});
    }else{
      const hh=9+random()*Math.min(26,h*.5),ww=w*(.72+.28*random()),dd=d*(.72+.28*random());
      houses.push({x,z,w:ww,d:dd,h:hh,style:pick([1,1,2,1]),tint:pick(TINTS),seed:random()});
      if(random()<.6)houses.push({x:x+(random()-.5)*ww*.4,z:z+(random()-.5)*dd*.4,w:ww*.42,d:dd*.45,h:hh+3.4+random()*3,style:4,tint:pick(TINTS),seed:random()});
    }
  }
}
// Long ones beside the bridge, placed by hand: their tips hang into the side views.
const chosen=[['spire',-97,-38,0,0],['mast',-104,26,1,1],['twin',-128,-8,1,4],['spire',64,14,2,4],['drum',86,40,0,1],['mast',118,-4,3,3],['spire',48,-128,0,0],['spire',-46,-150,1,4],['mast',-38,104,0,2],['spire',58,118,2,0]];
for(const list of [towers,houses])for(let i=list.length-1;i>=0;i--){const o=list[i],w=(o.w??DESIGNS[o.name].w)/2+14;if((o.h>12||o.name)&&chosen.some(([,x,z])=>Math.abs(o.x-x)<w&&Math.abs(o.z-z)<w))list.splice(i,1);}
for(const [name,x,z,quarter,tint] of chosen)towers.push({name,x,z,quarter,tint:TINTS[tint],seed:random(),h:DESIGNS[name].h,must:true});
/** Seen from the platform: near enough to be modelled, and long enough to matter. */
const reach=t=>Math.hypot(t.x,t.z);
const candidates=towers.filter(t=>reach(t)<NEAR&&t.h>36).sort((a,b)=>reach(a)-reach(b));
candidates.sort((a,b)=>(b.must?1:0)-(a.must?1:0)).slice(0,112).forEach(t=>{t.near=true;});
export const near=towers.filter(t=>t.near);

/** Everything as axis-aligned solids in world space for the ray tracer: [shape, x, z, half w, half d, y low, y high, facade, tint index, seed, near, top]. */
export function solids(){
  const out=[],C=plan.ceiling;
  const add=(shape,x,z,w,d,y0,y1,style,tint,seed,isNear,top)=>out.push([shape==='cyl'?1:0,x,z,w/2,d/2,C-y1,C-y0,style,TINTS.indexOf(tint),seed,isNear?1:0,top?1:0]);
  for(const t of towers)for(const [shape,x,plus,w,d,y0,y1,style] of DESIGNS[t.name].parts){
    const z=-plus,[dx,dz,ww,dd]=[[x,z,w,d],[z,-x,d,w],[-x,-z,w,d],[-z,x,d,w]][t.quarter];
    add(shape,t.x+dx,t.z+dz,ww,dd,y0,y1,style,t.tint,t.seed,t.near,y1>=t.h-6);
  }
  for(const h of houses)add('box',h.x,h.z,h.w,h.d,0,h.h,h.style,h.tint,h.seed,false,true);
  return out;
}
if(process.argv[1]?.endsWith('city.mjs')){
  const s=solids(),trees=[];
  const r=seeded(77);
  for(const b of blocks){ // Street trees and parks, close enough to be told apart.
    const cx=(b.x0+b.x1)/2,cz=(b.z0+b.z1)/2;if(Math.hypot(cx,cz)>620)continue;
    const add=(x,z,size)=>{if(Math.hypot(x-TOWER.x,z-TOWER.z)<TOWER.plaza-4||Math.abs(x-river(z))<RIVER+3||Math.hypot((x-LAKE.x)/LAKE.rx,(z-LAKE.z)/LAKE.rz)<1.08)return;trees.push([x,z,size*(.75+.5*r())]);};
    if(b.park||b.quay)for(let i=0;i<(b.park?46:14);i++)add(b.x0+r()*(b.x1-b.x0),b.z0+r()*(b.z1-b.z0),3.1);
    else for(let z=b.z0+4;z<b.z1;z+=9)for(const x of [b.x0-1.6,b.x1+1.6])if(r()<.8)add(x,z,1.9);
  }
  for(let z=-600;z<600;z+=8)for(const x of [-3.4,3.4])if(Math.abs(z-TOWER.z)>TOWER.plaza)trees.push([x,z,2.1*(.8+.4*r())]);
  for(let i=0;i<40;i++){const a=i/40*Math.PI*2;trees.push([TOWER.x+Math.cos(a)*41,TOWER.z+Math.sin(a)*41,2.6]);}
  await writeFile('.local/inverted-city.json',JSON.stringify({solids:s,trees,columns,rows,park:PARK,lake:LAKE,tower:TOWER,riverHalf:RIVER,parks:blocks.filter(b=>b.park||b.quay).map(b=>[b.x0,b.x1,b.z0,b.z1])}));
  console.log('towers',towers.length,'near',near.length,'houses',houses.length,'solids',s.length,'trees',trees.length);
  const count={};near.forEach(t=>count[t.name]=(count[t.name]??0)+1);console.log(count);
  console.log('lowest near',near.map(t=>[Math.round(plan.ceiling-t.h),Math.round(t.x),Math.round(t.z),t.name]).sort((a,b)=>a[0]-b[0]).slice(0,30).join(' | '));
}
