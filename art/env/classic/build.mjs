// 클래식 하늘: launch deck of a balloon station above the clouds, placed as one world and lit by casting
// rays through all of it. Run from the repo root:
//   node art/env/classic/build.mjs [--draft]
// Writes public/models/env/classic/scenery.glb, the light map of the boards and the shadows on the clouds.
import * as T from 'three';
import sharp from 'sharp';
import {ambient,disc,Hierarchy,Kit,KIND,lamplight,lerp,light,m,OWNER,seen,split,step,trim,write} from './kit.mjs';
import {basket,flagship,free,lying,marker,moored,PIGMENT} from './balloons.mjs';
import * as S from './station.mjs';
import {BANKS,bearing,DECK,FLAGSHIP,FLEET,FLOOR,GANGWAY,GROUND,JETTY,jettyY,LAMPS,LANDING,LYING,MASTS,MOON,MOORED,PLATFORM,SEA,SHADE,SUN,TOWER} from '../../../src/environments/classic/plan.ts';

const draft=process.argv.includes('--draft'),started=Date.now();
const time=()=>((Date.now()-started)/1000).toFixed(0)+' s';
const LAND=FLOOR+LANDING.y;

// ---- Set, split into parts the view can cull ------------------------------------------
const parts={};
const part=(name,d=2)=>{const k=parts[name]??=new Kit(2);k.detail=d;return k;};
const zone=(x,z)=>z<-21?'ahead':x<-7.9?(z<-1?'landing-front':'landing-back'):z<-1?(x<0?'front-left':'front-right'):z<8?(x<0?'side-left':'side-right'):'rear';
const at=(x,z,d)=>{const l=Math.hypot(x,z);return part(zone(x,z),d??(l<13?2:l<48?1:0));};

// ---- Boards: flat, their planks are drawn by src/environments/classic/deck.ts -----------
const boards=new Kit(2);
{
  const mat=m('#8d7152','boards'),{left:l,right:r,front:f,back:b,cut:c}=DECK;
  const shape=new T.Shape([[l+c,f],[r-c,f],[r,f+c],[r,b],[l,b],[l,f+c]].map(([x,z])=>new T.Vector2(x,-z)));
  shape.holes.push(new T.Path().absarc(0,-PLATFORM.z,PLATFORM.radius-.16,0,2*Math.PI));
  const g=new T.ShapeGeometry(shape,40),p=g.attributes.position,ids=Array.from({length:p.count},(_,i)=>boards.vertex([p.getX(i),FLOOR,-p.getY(i)],[0,1,0],mat,[0,0]));
  for(let i=0;i<g.index.count;i+=3)boards.face(...[0,1,2].map(k=>ids[g.index.getX(i+k)]),[0,1,0]);
  boards.sheet((u,v)=>{const z=lerp(f,JETTY.end,v);return [(2*u-1)*JETTY.half,jettyY(z),z];},1,8,mat,()=>[0,0],[0,1,0]);
  boards.flat([[LANDING.left,LAND,LANDING.front],[LANDING.right,LAND,LANDING.front],[LANDING.right,LAND,LANDING.back],[LANDING.left,LAND,LANDING.back]],mat,[0,1,0]);
}
{ // White nosing along every edge, stringers of the jetty, braces under the landing, steps between the levels.
  const {left:l,right:r,front:f,back:b,cut:c}=DECK,nose=(x0,z0,x1,z1,y0,y1=y0)=>{const L=Math.hypot(x1-x0,z1-z0);at((x0+x1)/2,(z0+z1)/2).box(.20,.24,L+.1,[(x0+x1)/2,(y0+y1)/2-.10,(z0+z1)/2],S.white,{yaw:Math.atan2(x1-x0,z1-z0),bevel:.02});};
  nose(l,f+c,l,GANGWAY.from,FLOOR);nose(l,GANGWAY.to,l,3.5,FLOOR);nose(l,3.5,l,b,FLOOR);nose(r,f+c,r,-1,FLOOR);nose(r,-1,r,b,FLOOR);nose(l,f+c,l+c,f,FLOOR);nose(r,f+c,r-c,f,FLOOR);nose(l+c,f,-JETTY.half,f,FLOOR);nose(r-c,f,JETTY.half,f,FLOOR);
  for(const s of [-1,1])for(let i=0;i<4;i++){const z0=lerp(f,JETTY.end,i/4),z1=lerp(f,JETTY.end,(i+1)/4),y0=jettyY(z0),y1=jettyY(z1),L=Math.hypot(z1-z0,y1-y0),k=at(s*3,(z0+z1)/2);k.box(.16,.26,L+.04,[s*(JETTY.half+.04),(y0+y1)/2-.10,(z0+z1)/2],S.white,{pitch:Math.atan2(y0-y1,z0-z1)*-1,bevel:.02});}
  at(0,JETTY.end).box(2*JETTY.half+.3,.26,.16,[0,jettyY(JETTY.end)-.10,JETTY.end-.05],S.white,{bevel:.02});
  const R=LANDING.right;for(const [z0,z1] of [[LANDING.front,-4],[-4,4],[4,LANDING.back]])at(R,(z0+z1)/2).box(.22,.34,z1-z0,[R,LAND-.14,(z0+z1)/2],S.white,{bevel:.02});
  for(const z of [-9.5,-5.5,-1.0,2.8,6.6]){const k=at(-7.8,z);k.tube([[l+.3,FLOOR-3.2,z],[l-.1,FLOOR-2.2,z],[R-.1,LAND-.35,z]],.10,S.grey,6);k.bar([l,FLOOR-.3,z],[l,FLOOR-7,z],.13,S.grey,6);k.bar([R-.2,LAND-.3,z],[R-.2,LAND-7,z],.13,S.grey,6);k.bar([l,FLOOR-1.6,z],[R-.2,LAND-5,z],.07,S.grey,5);k.bar([l,FLOOR-5.2,z],[R-.2,LAND-1.4,z],.07,S.grey,5);}
  for(let i=0;i<4;i++)at(-7.4,-3.3).box(.42,.05,GANGWAY.to-GANGWAY.from-.1,[l-.14-i*.36,FLOOR-.124*(i+1)-.02,(GANGWAY.from+GANGWAY.to)/2],S.teak,{bevel:.01});
  for(const z of [GANGWAY.from,GANGWAY.to]){const k=at(-7.4,z);k.box(1.62,.24,.07,[(l+R)/2,(FLOOR+LAND)/2-.16,z],S.white,{roll:Math.atan2(-LANDING.y,l-R),bevel:.015,bottom:true});}
}
{ // Railings.
  const {left:l,right:r,front:f,back:b,cut:c}=DECK,e=.1,put=(x,z)=>at(x,z),deck=list=>list.map(([x,z,y=FLOOR])=>[x,y,z]);
  S.rail(put,deck([[-JETTY.half-.02,f+e],[l+c,f+e],[l+e,f+c],[l+e,GANGWAY.from]]));
  S.rail(put,deck([[l+e,GANGWAY.to],[l+e,b-.15],[-5.05,b-.15]]));
  S.rail(put,deck([[JETTY.half+.02,f+e],[r-c,f+e],[r-e,f+c],[r-e,9.7]]));S.rail(put,deck([[r-e,11.05],[r-e,b-.1]]));
  for(const s of [-1,1])S.rail(put,[-8.4,-10.95,-13.5,-16.0,-18.45].map(z=>[s*3.0,jettyY(z),z]),{gap:2.5});
  const [L,R,F,B]=[LANDING.left+.1,LANDING.right-.1,LANDING.front+.1,LANDING.back-.1];
  S.rail(put,deck([[R,GANGWAY.from,LAND],[R,F,LAND],[L,F,LAND],[L,B,LAND],[R,B,LAND],[R,GANGWAY.to,LAND]]),{gap:1.95});
}
{ // Lanterns.
  const [a,b,c,d,e,f,g,h,i,j,n]=LAMPS;
  S.lampPost(at(a[0],a[2]),a,FLOOR,.38);S.lampPost(at(b[0],b[2]),b,FLOOR,-.38);S.lampPost(at(c[0],c[2]),c,FLOOR,.36);S.lampPost(at(d[0],d[2]),d,FLOOR,-.36);
  S.lampPost(at(e[0],e[2]),e,LAND,-.4);S.lampPost(at(f[0],f[2]),f,LAND,.4);S.lampPost(at(g[0],g[2]),g,LAND,.4);
  for(const p of [h,i])S.lantern(at(p[0],p[2]),p,1.0);
  for(const p of [j,n]){const k=part('house',2);S.lantern(k,p,1.05);k.tube([[p[0],p[1]+.12,13.2],[p[0],p[1]+.46,13.08],[p[0],p[1]+.53,12.95],[p[0],p[1]+.40,p[2]]],.016,S.iron,5);}
}
{ // Gear on the deck: always outside the platform and the lane.
  const y=FLOOR,left=part('front-left',2);
  S.mast(left,[-6.35,y,-7.15],6.4);S.streamer(left,[-6.27,y+6.1,-7.15],2.5,.62,[PIGMENT[1],PIGMENT[0]]);
  S.bell(left,[-4.75,y,-6.75],.55);
  S.pinRail(left,[-6.86,y+.78,-6.2],[-6.86,y+.78,-4.45]);for(const z of [-6.1,-4.55])left.box(.09,.76,.09,[-6.86,y+.38,z],S.oak,{bevel:.012});
  S.coil(left,[-5.9,y,-5.6],.34,6);S.coil(left,[-3.5,y,-5.0],.27,5,m('#3d5a80','rope'));
  for(const [x,z,h,yaw,t] of [[-6.55,-1.55,0,.2,0],[-6.6,-1.1,0,-.2,1],[-6.05,-1.35,0,1.4,2],[-6.5,-1.32,.2,.5,1]])S.sandbag(left,[x,y+h,z],yaw,['#b8905c','#a17c4c','#c6a574'][t]);
  const sl=part('side-left',2);S.gasRack(sl,[-6.55,y,1.0],Math.PI/2);S.trunk(sl,[-6.55,y,2.75],Math.PI/2+.06);S.trunk(sl,[-6.5,y+.56,2.72],Math.PI/2-.12,'#5d6b5c',.72);S.coil(sl,[-6.3,y,3.9],.30,5);
  const right=part('front-right',2);
  S.mast(right,[5.75,y,-7.15],7.4);S.windsock(right,[5.80,y+6.9,-7.15]);
  S.foldedCloth(right,[4.65,y,-5.35],-.75);
  basket(right,{x:5.75,y,z:-2.55,yaw:1.45,w:1.45,d:1.1,bags:7,flame:0});S.coil(right,[3.75,y,-6.9],.30,5);
  for(const [x,z,h,yaw,t] of [[6.05,-4.15,0,1.2,1],[5.6,-4.05,0,.2,0],[5.85,-4.1,.2,.7,2]])S.sandbag(right,[x,y+h,z],yaw,['#b8905c','#a17c4c','#c6a574'][t]);
  const sr=part('side-right',2);S.telescope(sr,[5.75,y,1.9],1.95);S.trunk(sr,[6.05,y,.2],Math.PI/2+.1,'#5a4634');S.trunk(sr,[6.0,y,3.5],-Math.PI/2+.05);S.coil(sr,[6.05,y,6.4],.32,5);
  for(const [x,z,h,yaw,t] of [[6.1,5.6,0,.4,0],[5.75,5.75,0,1.8,1]])S.sandbag(sr,[x,y+h,z],yaw,['#b8905c','#a17c4c'][t]);
  const rear=part('rear',2);S.winch(rear,[-4.6,y,9.6]);S.stair(rear,[DECK.right-.05,y,10.38],14,1.2);S.trunk(rear,[4.6,y,12.2],.1);S.trunk(rear,[4.55,y+.56,12.2],-.1,'#5d6b5c',.8);S.trunk(rear,[-6.2,y,12.3],.3,'#6a5038',1.1);
  basket(rear,{x:4.9,y,z:8.9,yaw:.5,w:1.3,d:1.0,bags:4,flame:0});S.coil(rear,[-2.9,y,8.2],.34,6);S.coil(rear,[3.0,y,9.9],.3,5);
  S.bunting(part('bunting',2),[5.75,y+7.1,-7.0],[5.9,FLOOR+6.6,12.2],1.1,[PIGMENT[3],PIGMENT[0],PIGMENT[1],PIGMENT[0],PIGMENT[4],PIGMENT[0]]);
}
S.house(part('house',2),part('house',1),FLOOR);
moored(part('landing-front',2),MOORED,LAND);lying(part('landing-back',2),LYING,LAND);
{ // Working litter on the landing.
  const f=part('landing-front',2);S.trunk(f,[-10.2,LAND,-12.6],.3);S.trunk(f,[-10.3,LAND+.56,-12.6],.1,'#5d6b5c',.8);S.coil(f,[-11.0,LAND,-5.0],.36,6);for(const [x,z,yaw] of [[-13.2,-5.4,.3],[-13.0,-5.9,1.2],[-12.7,-5.45,-.4]])S.sandbag(f,[x,LAND,z],yaw,'#b8905c',1.1);
  const b=part('landing-back',2);S.gasRack(b,[-10.6,LAND,2.4],1.2);S.coil(b,[-10.3,LAND,5.2],.36,6);S.trunk(b,[-9.8,LAND,8.6],1.4);
}
for(const [i,[x,z,balloon]] of MASTS.entries()){
  const k=part('ahead',z>-30?1:0),s=x<0?0:1;S.mooringMast(k,x,z,5.6,[[PIGMENT[3],PIGMENT[0]],[PIGMENT[1],PIGMENT[0]],[PIGMENT[4],PIGMENT[0]]][(i>>1)%3],SEA.y-3);
  if(balloon)marker(k,{x,y:10.2,z,top:5.9,a:s?1:3,b:0,c:s?3:1,design:z>-30?0:4});
}
S.tower(part('tower',0),TOWER,[4.4]);flagship(part('flagship',1),FLAGSHIP);
{ // The pole that carries everything, for shadows on the clouds and for views down the side.
  const k=part('rear',0);for(const [x,z] of [[6.2,9.2],[6.2,12.9]])k.bar([x,FLOOR-.3,z],[x-1,SEA.y-3,z],.22,S.grey,6);
}

// ---- Light ----------------------------------------------------------------------------
const sun=disc(bearing(SUN.azimuth,SUN.elevation),1.0,draft?3:8),moon=disc(bearing(MOON.azimuth,MOON.elevation),1.0,draft?2:5);
const floor=new Kit(0),plate=(x0,x1,z0,z1,y)=>floor.flat([[x0,y,z0],[x1,y,z0],[x1,y,z1],[x0,y,z1]],m('#999999'),[0,1,0]);
floor.lathe([[PLATFORM.radius,-.3],[PLATFORM.radius,-.02],[0,-.02]],[0,0,PLATFORM.z],m('#999999'),40);
const solid=Object.values(parts),world=new Hierarchy([...solid,boards,floor]);
console.log('world',world.pos.length/9,'triangles');
void plate;
// Lights hang inside glass, so the panes must not stop their rays.
const clear=new Hierarchy([...solid.map(k=>split(Object.assign(new Kit(2),k,{idx:[...k.idx]}),(q,i)=>q.kind[i]!==KIND.lamp&&q.kind[i]!==KIND.flame)),boards,floor]);
// Where the eyes of a player on the platform can be.
const heads=[[0,1.6,0]];for(const x of [-1.8,1.8])for(const y of [1.0,2.1])for(const z of [-1.5,2.8])heads.push([x,y,z]);for(const p of [[0,1.6,-1.6],[0,1.6,2.9],[-1.9,1.6,.7],[1.9,1.6,.7]])heads.push(p);
const sway={[OWNER.moored]:.10,[OWNER.lying]:.12,[OWNER.flagship]:.03,[OWNER.marker]:.08,[OWNER.flag]:Infinity,[OWNER.hanging]:Infinity,[OWNER.vane]:Infinity};
for(const [name,k] of Object.entries(parts)){const [a,b]=trim(k,world,heads,(q,i)=>sway[q.extra[i*3]]??0);console.log(name.padEnd(16),String(a).padStart(6),'->',b);}
boards.used=new Uint8Array(boards.count).fill(1);
console.log('trimmed',time());
for(const k of [...solid,boards]){
  light(k,clear,{sun,moon,lamps:LAMPS});
  // Glass, flames and thin things in the wind carry no shade.
  for(let i=0;i<k.count;i++)if(k.kind[i]===KIND.lamp||k.kind[i]===KIND.flame)k.bake[i*4+3]=1;
}
console.log('lit',time());
const out={};
for(const [name,k] of Object.entries(parts)){const cloth=split(k,(q,i)=>q.kind[i]===KIND.balloon);if(k.idx.length)out[name]=k;if(cloth.idx.length){cloth.bake=k.bake;out[name+'-cloth']=cloth;}for(const q of [k,cloth])q.used=q.idx.reduce((u,i)=>(u[i]=1,u),new Uint8Array(q.count));}
out.boards=boards;
for(const [name,d,rows,seg] of [['fleet-near',1,14,2],['fleet-far',0,9,1]]){const k=new Kit(d);free(k,rows,seg);k.used=new Uint8Array(k.count).fill(1);k.bake=new Float32Array(k.count*4).map((_,i)=>i%4===2?0:1);out[name]=k;}
await write('classic',out);

const dir='public/environments/classic/',u8=t=>Math.round(255*Math.min(1,Math.max(0,t)));
{ // Light on the boards: sun or moon, open sky, lamps.
  const px=draft?320:640,[x0,z0,w,d]=GROUND,day=Buffer.alloc(px*px*3),night=Buffer.alloc(px*px*3),up=[0,1,0];
  const few=Array.from({length:draft?8:16},(_,i)=>{const u=(i+.5)/(draft?8:16),a=i*2.399963,r=Math.sqrt(u);return [r*Math.cos(a),r*Math.sin(a),Math.sqrt(1-u)];});
  for(let j=0;j<px;j++)for(let i=0;i<px;i++){
    const x=x0+(i+.5)/px*w,z=z0+(j+.5)/px*d,o=(j*px+i)*3;
    const y=x<LANDING.right+.1?LAND:z<DECK.front?jettyY(z):FLOOR,p=[x,y+.012,z],e=.12;
    const on=Math.hypot(x,z-PLATFORM.z)>PLATFORM.radius-.1&&(x<LANDING.right+e?z>LANDING.front-e&&z<LANDING.back+e:z<DECK.front?Math.abs(x)<JETTY.half+e&&z>JETTY.end-e:x>DECK.left-e&&x<DECK.right+e&&z<DECK.back+e);
    const v=on?[seen(clear,p,sun),seen(clear,p,moon),ambient(clear,p,up,1.5,few),lamplight(clear,p,up,LAMPS)]:[0,0,0,0];
    day[o]=u8(v[0]);night[o]=u8(v[1]);day[o+1]=night[o+1]=u8(v[2]);day[o+2]=night[o+2]=u8(Math.sqrt(v[3]*.5));
  }
  for(const [data,suffix] of [[day,''],[night,'-night']])await sharp(data,{raw:{width:px,height:px,channels:3}}).blur(.6).webp({quality:92,smartSubsample:true}).toFile(dir+'ground'+suffix+'.webp');
  console.log('ground',time());
}
{ // Shadows of the cloud banks, the balloons and the station on the cloud sea: red by day, green by night.
  const px=256,[x0,z0,w,d]=SHADE,data=Buffer.alloc(px*px*3),blobs=[];
  for(const [azimuth,distance,foot,width,height] of BANKS){const a=azimuth*Math.PI/180;blobs.push([Math.sin(a)*distance,-Math.cos(a)*distance,0,Math.max(0,foot+height-SEA.y)*.8,width*.38]);}
  for(const [azimuth,elevation,distance,radius] of FLEET){const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;blobs.push([Math.sin(a)*Math.cos(e)*distance,-Math.cos(a)*Math.cos(e)*distance,Math.sin(e)*distance+1.6-SEA.y,Math.sin(e)*distance+1.6-SEA.y,radius*1.15]);}
  blobs.push([FLAGSHIP.x,FLAGSHIP.z,FLAGSHIP.y-SEA.y,FLAGSHIP.y-SEA.y,FLAGSHIP.radius],[MOORED.x,MOORED.z,30,30,6.5],[LYING.x,6,20,20,6],[0,2,20.5,20.5,9],[.4,16,22,28,7],[-15.8,-2,20,20,10],[TOWER.x,TOWER.z,0,34,5]);
  for(const [channel,l] of [SUN,MOON].entries()){
    const r=l.azimuth*Math.PI/180,t=1/Math.tan(l.elevation*Math.PI/180),dx=-Math.sin(r)*t,dz=Math.cos(r)*t;
    for(let j=0;j<px;j++)for(let i=0;i<px;i++){
      const x=x0+(i+.5)/px*w,z=z0+(j+.5)/px*d;let open=1;
      for(const [bx,bz,h0,h1,radius] of blobs){
        const L=Math.hypot(dx,dz),s=Math.min(h1,Math.max(h0,((x-bx)*dx+(z-bz)*dz)/(L*L))),q=Math.hypot(x-bx-dx*s,z-bz-dz*s),grow=h1>h0?1-.75*(s-h0)/(h1-h0):1,soft=2.5+s*.10;
        open*=1-.92*(1-step(radius*grow-soft,radius*grow+soft,q));
      }
      data[(j*px+i)*3+channel]=u8(open);
    }
  }
  await sharp(data,{raw:{width:px,height:px,channels:3}}).webp({quality:90}).toFile(dir+'shade.webp');console.log('shade',time());
}
