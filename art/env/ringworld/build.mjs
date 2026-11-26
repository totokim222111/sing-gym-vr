import * as T from 'three';
import {writeLibrary} from '../model-kit.mjs';

const enamel=['#e2dfd7',.52], steel=['#8395a4',.36], seal=['#344450',.71];
const foil=['#baa179',.45], glass=['#526d83',.18], lamp=['#d8ebf2',.33,.93];

function beacon(m){
  m.turn([[.33,0],[.34,.09],[.25,.15],[.18,.24],[.16,.28]],[0,0,0],steel,10);
  m.plate(.18,.83,.19,[0,.65,0],enamel,.033);
  m.plate(.21,.09,.24,[0,.87,0],seal,.022);
  m.plate(.19,.08,.215,[0,.99,0],lamp,.014);
  m.plate(.25,.055,.27,[0,1.065,0],steel,.024);
}

function mast(m){
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3, x=Math.cos(a)*1.21,z=Math.sin(a)*1.21;
    m.turn([[.27,0],[.29,.07],[.14,.15]],[x,0,z],steel,8);
    m.rod([x,.14,z],[0,1.52,0],.07,.11,steel);
    m.rod([x*.85,.28,z*.85],[0,.32,0],.041,.042,seal);
  }
  m.turn([[.26,.24],[.26,.57],[.20,.68],[.18,1.77],[.12,1.86],[.10,3.94]],[0,0,0],enamel,12);
  m.plate(.86,.94,.54,[.31,1.08,0],foil,.10);
  for(let i=0;i<5;i++)m.plate(.61,.035,.08,[.32,.83+i*.105,.29],seal,.01);
  m.rod([0,3.14,0],[.85,3.86,0],.084,.08,steel);
  const tilt=.94;
  m.turn([[.02,-.12],[.28,-.11],[.58,-.025],[.84,.17],[.84,.21],[.62,.083],[.33,-.013],[.02,-.07]],
    [.77,3.78,0],enamel,24,[tilt,0,0]);
  m.rod([.78,3.74,0],[.78,4.05,.45],.031,.025,seal);
  for(const s of [-1,1])m.rod([.78+s*.48,3.85,.15],[.78,4.05,.45],.017,.017,steel,5);
  // Ring-stiffened antenna back, feed horn and three supports.
  const mount=new T.Vector3(.77,3.78,0),axis=new T.Vector3(1,0,0);
  function dishPoint(x,y,z){return new T.Vector3(x,y,z).applyAxisAngle(axis,tilt).add(mount).toArray();}
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,cs=Math.cos(a),sn=Math.sin(a);
    m.rod(dishPoint(cs*.13,-.15,sn*.13),dishPoint(cs*.82,.15,sn*.82),.032,.022,steel,5);
    if(i%3===0)m.rod(dishPoint(cs*.70,.16,sn*.70),dishPoint(0,.67,0),.021,.014,seal,5);
  }
  m.rod(dishPoint(0,.66,0),dishPoint(0,.78,0),.080,.051,steel,8);
  m.rod([0,3.95,0],[0,4.69,0],.04,.015,steel);
}

function lander(m){
  // Foil-wrapped descent stage, pressure cabin, paired radiators and splayed shock struts.
  m.turn([[.98,1.10],[1.52,1.36],[1.60,2.02],[1.26,2.24]],[0,0,0],foil,8);
  m.turn([[1.15,2.20],[1.27,2.38],[1.08,3.28],[.72,3.76],[.67,3.84],[.02,3.84]],[0,0,0],enamel,8);
  m.turn([[.41,.63],[.46,.67],[.21,1.24]],[0,0,0],seal,12);
  m.plate(1.04,.94,.17,[.13,2.29,1.31],seal,.13);
  m.plate(.88,.77,.18,[.13,2.30,1.38],enamel,.11);
  m.plate(.22,.046,.09,[.42,2.31,1.52],steel,.017);
  for(const x of [-.56,.57])m.rod([x,2.47,1.09],[x,3.15,1.03],.018,.018,seal,6);
  for(const y of [1.49,1.83,2.11])m.turn([[1.57,y],[1.59,y+.023]],[0,0,0],seal,8);
  for(const x of [-.31,.53])m.rod([x,.24,2.27],[x,1.91,1.49],.036,.036,steel);
  for(let i=0;i<5;i++)m.rod([-.31,.38+i*.31,2.20-i*.14],[.53,.38+i*.31,2.20-i*.14],.032,.032,steel);
  m.turn([[.038,3.77],[.041,4.48],[.02,4.57]],[.49,0,.1],steel,8);
  m.turn([[.04,-.1],[.32,-.03],[.54,.14],[.54,.18],[.31,.05],[.04,-.058]],[.48,4.52,.12],enamel,20,[.98,0,-.24]);
  // Offset the navigation blister from the taller service module.
  m.profile([[-.54,-.22],[.44,-.22],[.57,.13],[.33,.27],[-.43,.22]],.16,[-.24,3.10,1.035],seal,.04,[-.16,0,0]);
  m.profile([[-.45,-.145],[.38,-.145],[.47,.10],[.29,.18],[-.36,.15]],.17,[-.24,3.10,1.087],glass,.025,[-.16,0,0]);
  m.plate(.056,.33,.06,[-.40,3.1,1.20],steel,.013,[-.16,0,-.19]);
  m.plate(.73,1.11,.93,[.94,3.25,.04],foil,.09);
  for(let i=0;i<6;i++)m.plate(.62,.051,.97,[.96,2.89+i*.13,.03],seal,.015);
  m.turn([[.25,2.08],[.31,2.24],[.31,2.88],[.22,3.0]],[1.24,0,.67],steel,12);
  m.rod([-1.04,2.94,-.25],[-1.04,4.48,-.25],.067,.035,seal,6);
  m.rod([-1.04,4.45,-.25],[-1.04,5.22,-.25],.036,.01,steel,6);
  for(const side of [-1,1]){
    m.rod([side*.86,2.35,0],[side*2.75,2.55,0],.12,.10,steel);
    for(let j=0;j<3;j++){
      const x=side*(2.03+j);
      m.plate(.98,.084,1.26,[x,2.58,0],steel,.02,[.88,0,0]);
      for(const tile of [-1,1])m.plate(.435,.02,1.17,[x+tile*.235,2.62,.036],glass,.015,[.88,0,0]);
    }
    for(const back of [-1,1]){
      const x=side*1.76,z=back*1.66;
      m.rod([x*.54,1.83,z*.54],[x,.19,z],.13,.096,enamel);
      m.rod([x*.73,1.06,z*.28],[x,.26,z],.066,.064,steel);
      m.turn([[.38,.01],[.43,.07],[.22,.16],[.09,.18]],[x,0,z],foil,10);
      m.rod([x*.72,1.26,z*.69],[x*.9,.54,z*.9],.085,.069,steel,7);
    }
  }
  m.turn([[.20,3.84],[.12,4.01],[.05,4.3]],[0,0,0],steel,8);
}
function pressureIce(m){
  for(const [x,z,h,r,lean,yaw] of [[0,0,1.9,.67,.28,.5],[.77,.23,1.18,.45,-.16,1.3],[-.63,-.34,.88,.46,.43,-.88]]){
    const shape=new T.CylinderGeometry(r*.70,r,h,5).toNonIndexed();
    shape.computeVertexNormals();
    m.part(shape,['#b5cdd8',.61],[x,h*.39,z],[.12,yaw,lean]);
    m.part(new T.ConeGeometry(r*.73,h*.43,5).toNonIndexed().rotateY(yaw),['#d1e0e3',.65],
      [x-Math.sin(lean)*h*.54,h*.95,z+.09*h],[.12,0,lean]);
  }
}
await writeLibrary('ringworld',{beacon,mast,lander,pressureIce});
