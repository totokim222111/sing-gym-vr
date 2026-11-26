import * as T from 'three';
import {pressedHousing,type Shell} from '../pressedHousing';
import {PAD_RADIUS as R} from '../../../game/punchLayout';
import {lathe,polar,skin,TAU} from '../shellGeometry';

export const meta={id:'gem',order:3,title:'패싯 코어'};
const cut:Shell=(b,start,shoulder)=>{
  // Stagger the rows and reduce their population toward the rear pole so the
  // cuts stay roughly equilateral over the curved body.
  let previous=shoulder,phase=0;
  const rows=[[start+.070,20,0],[1.29,22,.5],[1.73,20,0],[2.17,14,.5],[2.62,8,0]];
  for(const [angle,count,shift] of rows){
    const next=Array.from({length:count},(_,i)=>polar(angle,TAU*(i+shift)/count));
    const tinted=previous===shoulder;
    const role=tinted?skin.dye:skin.facet;
    for(let i=0,j=0;i<previous.length||j<count;){
      const a=previous[i%previous.length],c=next[j%count];
      if((j+1+shift)/count<=(i+1+phase)/previous.length||i===previous.length){
        b.triangle(a,c,next[++j%count],role);
      }else b.triangle(a,c,previous[++i%previous.length],role);
    }
    previous=next;phase=shift;
  }
  const pole=new T.Vector3(0,0,-R);
  previous.forEach((p,i)=>b.triangle(p,pole,previous[(i+1)%previous.length],skin.facet));
};

export const createHousing=()=>pressedHousing(cut,(b,start,shoulder)=>{
  const shell=lathe(b,shoulder,shoulder.length,true);
  shell.turn(start+.070,skin.dye);
  for(const angle of [1.44,2.03,2.59])shell.turn(angle,skin.facet);
  shell.finish(skin.facet);
});
