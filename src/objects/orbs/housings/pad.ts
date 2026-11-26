import {pressedHousing} from '../pressedHousing';
import {PAD_RADIUS as R} from '../../../game/punchLayout';
import {panel,polar,rivet,skin,sphereBack,TAU} from '../shellGeometry';

export const meta={id:'pad',order:2,title:'레더 코어'};
export const createHousing=()=>pressedHousing((b,start,shoulder)=>{
  sphereBack(b,shoulder,start,skin.recess,3,12);
  for(let k=0;k<8;k++){
    // Turned leather edges frame the softly crowned gores. Thread follows the same sweep in the shader.
    panel(b,6,5,(u,v)=>{
      v=.5-.5*Math.cos(Math.PI*v);
      const a=start+.012+(2.94-start)*u,p=(k+.014+.972*v)*TAU/8+.16*Math.sin(a*2);
      const ends=Math.min(1,u*15,(1-u)*15);
      const edge=Math.min(v,1-v);
      const welt=.0036*Math.exp(-(((edge-.085)/.041)**2));
      const loft=(.0035+welt+.005*Math.sin(Math.PI*v)**.7)*Math.sin(a)*ends;
      return polar(a,p,R+loft);
    },()=>skin.leather);
    rivet(b,start+.095,(k+.5)*TAU/8+.16*Math.sin((start+.095)*2),.0054,.0051,skin.brass,6);
  }
},(b,start,shoulder)=>sphereBack(b,shoulder,start,skin.leather,3));
