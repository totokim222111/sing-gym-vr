import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';
const steel=['#71818c',.34],sun=['#dad3c4',.76],shadow=['#3c5366',.38],glass=['#7798ad',.24];
const edge=['#afbfca',.30],marker=['#d8e6ee',.30,.69],amber=['#ffcc81',.30,.72];
const concrete=['#9d9f9d',.89];
function rail(m){
  m.plate(.16,.16,4.79,[0,.08,0],shadow);
  m.plate(.095,.078,4.79,[0,1.15,0],edge);
  for(const z of [-2.30,0,2.30]){
    m.plate(.12,1.09,.10,[0,.61,z],steel);
    m.plate(.27,.062,.28,[0,.032,z],shadow);
    m.plate(.22,.11,.24,[0,.17,z],steel);
    if(!m.far)m.plate(.17,.07,.16,[0,.89,z],edge);
  }
  if(!m.far)m.plate(.08,.024,.26,[0,1.20,-1.87],marker);
}
function pylon(m){
  m.plate(1.23,.14,1.42,[0,.07,0],shadow,.09);
  m.plate(1.10,.37,1.28,[0,.27,0],concrete,.10);
  m.profile([[-.48,.40],[.48,.40],[.56,6.36],[.43,7.10],[.16,7.10]],.69,[0,0,0],concrete,.075);
  m.profile([[-.31,.47],[-.18,.47],[.30,6.32],[.23,6.48],[.10,6.08]],.72,[0,0,0],steel,.026);
  for(const [x,y,w] of [[-.03,1.33,.84],[.08,2.83,.76],[.20,4.25,.62],[.30,5.65,.51]]){
    m.plate(w,.042,.713,[x,y,0],shadow,.012);
    if(!m.far)m.plate(.18,.31,.716,[x+.1,y-.22,0],steel,.036);
  }
  m.rod([-.28,.43,.35],[.27,6.9,.35],.065,.047,steel);
  for(const sign of [-1,1])for(let i=0;i<3;i++){
    const z=sign*(7.3-i*1.83),y=6.72-i*.70;
    m.rod([.34,y,sign*.24],[0,.25,z],.033,.027,edge,6);
    m.plate(.28,.25,.37,[0,.14,z],shadow,.05);
    m.rod([0,.24,z],[.024,.68,z-sign*.50],.070,.048,steel,6);
  }
  for(const s of [-1,1])for(let i=0;i<3;i++){
    m.plate(.62,.34,.26,[.33,6.72-i*.70,s*.37],shadow,.055);
    m.plate(.40,.18,.29,[.33,6.72-i*.70,s*.39],edge,.036);
  }
  m.plate(.24,.068,.27,[.33,6.76,0],amber,.025);
  m.plate(.094,.05,.23,[-.61,.42,.12],marker,.012);
}
function gantry(m){
  for(const z of [-1.35,1.35]){
    m.rod([0,-1.7,z],[1.65,-.08,z],.099,.095,steel);
    m.rod([0,-.13,z],[1.67,-.13,z],.10,.10,edge);
    m.rod([1.59,-.06,z],[1.59,.98,z],.048,.048,shadow);
  }
  m.plate(1.72,.12,2.94,[.84,-.03,0],steel,.065);
  m.rod([1.59,.93,-1.40],[1.59,.93,1.40],.056,.056,edge);
  m.plate(.54,.56,1.12,[1.0,.31,.19],shadow);
  for(let i=0;i<4;i++)m.plate(.76,.043,.88,[1.0,.35+i*.10,.18],shadow);
}
function tower(m){
  // Clipped corners catch the sun down the full height of each setback.
  function octagon(w,d,h,x,y,z,paint){
    const a=w*.5,b=d*.5,k=Math.min(a,b)*.25;
    const plan=[[-a+k,-b],[a-k,-b],[a,-b+k],[a,b-k],[a-k,b],[-a+k,b],[-a,b-k],[-a,-b+k]];
    m.profile(plan,h,[x,y,z],paint,0,[-Math.PI/2,0,0]);
  }
  const bronze=['#b89565',.48],cornice=['#d8bf98',.72],soffit=['#394859',.62];
  for(const [y,w,h,d] of [[-3,3.94,6,3.52],[-7.8,2.99,3.6,2.73],[-10.62,1.85,2.05,1.76],[-12.17,.96,1.05,.91]]){
    octagon(w,d,h,0,y,0,glass);
    octagon(w+.18,d+.18,.15,0,y-h/2+.08,0,cornice);
    octagon(w+.08,d+.08,.12,0,y-h/2-.03,0,soffit);
    for(const s of [-1,1]){
      for(const side of [-1,1]){
        m.part(new T.BoxGeometry(.085,h,.105),bronze,[s*w*.31,y,side*d*.5]);
        m.part(new T.BoxGeometry(.095,h,.082),bronze,[side*w*.5,y,s*d*.30]);
      }
    }
  }
  for(const s of [-1,1]){
    octagon(.73,1.16,5.1,s*1.76,-4.3,.24,bronze);
    octagon(.46,.83,1.36,s*1.76,-7.5,.24,glass);
  }
  m.rod([0,-12.68,0],[0,-13.76,0],.46,.12,cornice,8);
  m.rod([0,-13.70,0],[0,-15.05,0],.077,.015,bronze,6);
  m.rod([.55,-11.67,.47],[.55,-13.13,.47],.039,.012,steel,6);
}
function crossbeam(m){
  for(const z of [-.53,.53]){
    for(const y of [-.36,.36])m.rod([-5.68,y,z],[5.68,y,z],.075,.075,shadow);
    for(let i=0;i<8;i++){
      const x=-5.60+i*1.4,h=i%2?.35:-.35;
      m.rod([x,h,z],[x+1.40,-h,z],.057,.057,shadow);
    }
  }
  for(const x of [-5.54,-2.76,0,2.76,5.54])m.rod([x,.36,-.53],[x,.36,.53],.055,.055,shadow);
}
await writeLibrary('inverted',{rail,pylon,gantry,tower,crossbeam});
