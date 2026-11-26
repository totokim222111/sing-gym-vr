import {pressedHousing} from '../pressedHousing';
import {PAD_RADIUS as R} from '../../../game/punchLayout';
import {lathe,panel,polar,rivet,skin,sphereBack,TAU} from '../shellGeometry';

export const meta={id:'plate',order:4,title:'장갑판 코어'};
export const createHousing=()=>pressedHousing((b,start,shoulder)=>{
  sphereBack(b,shoulder,start,skin.recess,3,16);
  for(let row=0;row<3;row++)for(let k=0;k<7;k++){
    const base=start+.012+row*.62,phase=k+row*.5;
    const point=(u:number,v:number)=>{
      const arch=Math.sin(Math.PI*v);
      const a=base+u*(.638+.125*arch);
      const p=(phase+.035+v*.93+.15*u)*TAU/7;
      const crown=Math.min(1,5*v,5*(1-v));
      const r=R+.001+row*.0015+.010*u+.002*crown;
      return polar(a,p,r);
    };
    // The trailing lip stands proud of the next plate, with a narrow polished land.
    const cuts=[0,.42,.94,1];
    panel(b,3,3,(u,v)=>{
      const step=u*3,i=Math.min(2,Math.floor(step));
      return point(cuts[i]+(cuts[i+1]-cuts[i])*(step-i),v);
    },(_,i)=>i===2?skin.edge:skin.armour);
    panel(b,1,3,(u,v)=>point(1,v).lerp(point(1,v).normalize().multiplyScalar(R+.0004),u),()=>skin.recess);
    if(row===0)rivet(b,base+.45,(phase+.60)*TAU/7,.0045,.010,skin.chrome,6);
  }
},(b,start,shoulder)=>{
  const shell=lathe(b,shoulder);
  for(const angle of [start+.52,start+1.14,start+1.76,2.91])shell.turn(angle,skin.armour,.004);
  shell.finish(skin.armour);
});
