import * as T from 'three';
import {pressedHousing,type Shell} from '../pressedHousing';
import {PAD_RADIUS as R} from '../../../game/punchLayout';
import {rivet,skin,sphereBack} from '../shellGeometry';

export const meta={id:'gyro',order:6,title:'자이로 코어'};
const roll=.48, tilt=.69;

function hoops(b:Parameters<Shell>[0],far:boolean){
  for(const [angle,gap] of [[tilt,.0063],[-tilt,.0112]]){
    const inner=R+gap,outer=inner+.0038,w=.0066;
    // Axial walls stay in shadow. The centre of the outer land carries the hand dye.
    const section=far?[
      [inner,-w,skin.recess],[outer,0,skin.ringLine],[inner,w,skin.ringLine],
    ]:[
      [inner,-w+.0007,skin.recess],[outer-.001,-w,skin.recess],
      [outer,-w+.001,skin.edge],[outer,w-.001,skin.ringLine],
      [outer-.001,w,skin.edge],[inner,w-.0007,skin.recess],
    ];
    for(let i=1;i<section.length;i++){
      const [r0,h0]=section[i-1],[r1,h1,role]=section[i];
      const hoop=new T.LatheGeometry([new T.Vector2(r0,h0),new T.Vector2(r1,h1)],far?10:24);
      hoop.rotateX(Math.PI/2+angle).rotateZ(roll);
      b.add(hoop,role);
    }
  }
}

export const createHousing=()=>pressedHousing((b,start,shoulder)=>{
  sphereBack(b,shoulder,start,skin.chrome,3,16);
  hoops(b,false);
  for(const pivot of [roll,roll+Math.PI])for(const side of [-1,1]){
    const angle=Math.PI/2+side*.018,azimuth=pivot+side*.047;
    rivet(b,angle,azimuth,.0051,.015,skin.brass,6);
  }
},(b,start,shoulder)=>{
  sphereBack(b,shoulder,start,skin.chrome,2,8);
  hoops(b,true);
});
