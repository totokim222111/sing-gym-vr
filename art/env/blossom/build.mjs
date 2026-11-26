import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';
const cedar=['#775743',.82],end=['#9c7954',.81],iron=['#444955',.40],roof=['#445466',.46],trim=['#81775e',.47],rock=['#92867a',.94],paper=['#d5ad79',.72,.84],paperEdge=['#aa815b',.72,.43];
function lantern(m){
  m.turn([[.30,0],[.34,.05],[.29,.15],[.20,.22],[.13,.25]],[0,0,0],rock,8);
  m.rod([0,.12,0],[0,2.36,0],.092,.067,cedar,8);
  m.rod([-.16,2.34,0],[.72,2.42,0],.073,.057,end,8);
  m.rod([0,1.90,0],[.38,2.38,0],.046,.039,cedar,6);
  m.rod([.55,2.40,0],[.55,2.16,0],.017,.017,iron,6);
  const x=.55,y=1.52;
  m.turn([[.13,0],[.20,.04],[.22,.11],[.22,.47],[.205,.55],[.14,.59]],[x,y,0],paper,16);
  for(const h of [0,.585])m.turn([[.15,0],[.18,.012],[.18,.055],[.14,.067]],[x,y+h-.035,0],iron,14);
  if(!m.far)for(let i=0;i<7;i++){
    const r=i===0||i===6?.211:.223;
    m.turn([[r,0],[r+.001,.013]],[x,y+.069+i*.076,0],paperEdge,14);
  }
  m.rod([x,y-.02,0],[x,y-.18,0],.014,.023,end,6);
}
function bridge(m){
  const arc=z=>.12+.43*(1-(z/2.9)**2);
  for(let i=0;i<19;i++){const z=-2.83+i*.315;m.plate(1.91,.108,.30,[0,arc(z),z],i%4?cedar:end,.022,[-Math.atan(-.86*z/2.9**2),0,0]);}
  for(const x of [-.90,.90]){
    for(let i=0;i<5;i++){
      const z=-2.8+i*1.4,h=arc(z);
      m.plate(.14,.99,.15,[x,h+.44,z],cedar,.019);
      m.turn([[.106,0],[.118,.03],[.091,.09],[.02,.14]],[x,h+.94,z],trim,8);
      if(i===4)continue;
      for(const [dy,r] of [[.86,.066],[.51,.035],[-.10,.109]])m.rod([x,h+dy,z],[x,arc(z+1.4)+dy,z+1.4],r,r,dy>.8?end:cedar,8);
    }
  }
}
function pavilion(m){
  m.plate(5.86,.31,4.88,[0,.15,0],rock,.12);
  m.plate(5.42,.19,4.44,[0,.38,0],cedar,.09);
  for(const x of [-2.38,2.38])for(const z of [-1.9,1.9]){
    m.turn([[.30,0],[.31,.10],[.24,.23],[.185,.26]],[x,.47,z],rock);
    m.rod([x,.69,z],[x,3.79,z],.16,.145,cedar,12);
    m.plate(.62,.19,.48,[x,3.63,z],end);
  }
  for(const z of [-1.93,1.93])m.plate(5.56,.32,.30,[0,3.87,z],cedar,.04);
  // Four gently lifted corners and a ridge; the thick rolled eave is visible underneath.
  for(const s of [-1,1]){
    const pos=[],idx=[],nx=8,ny=4;
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx*2-1,v=j/ny;
      pos.push(u*(1.47+2.11*v),5.92-1.75*Math.sin(v*1.53)+.36*u**4*v**2,s*v*2.87);
      if(i&&j){const k=j*(nx+1)+i;const tri=[k-nx-2,k-1,k,k-nx-2,k,k-nx-1];idx.push(...(s>0?tri:tri.reverse()));}
    }
    const g=new T.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.BufferAttribute(new Float32Array(pos.length/3*2),2));g.computeVertexNormals();m.part(g,roof);
    const ribs=m.far?8:16;
    for(let k=0;k<=ribs;k++){
      const u=k/ribs*2-1;
      const at=v=>[u*(1.47+2.11*v),5.94-1.75*Math.sin(v*1.53)+.36*u**4*v**2,s*v*2.87];
      for(let j=0;j<3;j++)m.rod(at(j/3),at((j+1)/3),.029,.039,['#536271',.52],5);
    }
    for(let k=0;k<8;k++){
      const u=k/4-1,v=u+.25;m.rod([u*3.58,4.17+.36*u**4,s*2.87],[v*3.58,4.17+.36*v**4,s*2.87],.082,.082,trim);
    }
  }
  for(const x of [-1,1]){
    m.profile([[-2.86,0],[0,1.72],[2.86,0]],.21,[x*1.94,4.16,0],cedar,.018,[0,Math.PI/2,0]);
    const hip=new T.BufferGeometry(),corners=[x*1.47,5.92,0,x*3.58,4.54,2.87,x*3.58,4.54,-2.87,x*3.43,4.10,0];
    hip.setAttribute('position',new T.Float32BufferAttribute(corners,3));
    hip.setAttribute('uv',new T.BufferAttribute(new Float32Array(8),2));
    hip.setIndex(x>0?[0,1,3,0,3,2]:[0,3,1,0,2,3]);hip.computeVertexNormals();m.part(hip,roof);
    for(const s of [-1,1])m.rod([x*1.47,5.92,0],[x*3.58,4.54,s*2.87],.091,.081,trim);
  }
  m.rod([-1.75,5.93,0],[1.75,5.93,0],.11,.11,trim);
  m.plate(4.32,3.47,.24,[0,2.16,-1.91],['#262932',.85],.05);
}
function stone(m,shape){
  const g=new T.IcosahedronGeometry(1,m.far?1:3),p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    const v=1+.11*Math.sin(x*3.5+z*2.8+y+shape*1.73)+.047*Math.cos(x*6.1-y*2.2+z*3.8);
    const w=.58+shape*.048,h=.31-shape*.031,d=.46-shape*.043;
    p.setXYZ(i,w*x*v,.17+h*y*v,d*z*v);
    const nx=x/w+.12*Math.sin(4*z),ny=y/h,nz=z/d+.14*Math.sin(3*x);
    const l=Math.hypot(nx,ny,nz);n.setXYZ(i,nx/l,ny/l,nz/l);
  }
  m.part(g,[['#8b8379','#a3988b','#80766c'][shape],.94]);
}
await writeLibrary('blossom',{lantern,bridge,pavilion,stone:m=>stone(m,0),pebble:m=>stone(m,1),riverStone:m=>stone(m,2)});
