import {pressedHousing,type Shell} from '../pressedHousing';
import {PAD_RADIUS as R} from '../../../game/punchLayout';
import {lathe,panel,polar,skin,sphereBack,TAU} from '../shellGeometry';

export const meta={id:'turbine',order:5,title:'터빈 코어'};
const vanes=(far:boolean):Shell=>(b,start,shoulder)=>{
  const a0=start+.018, end=2.87;
  if(far){
    const back=lathe(b,shoulder,8);
    back.turn((a0+end)/2,skin.recess,-.008);
    back.turn(end,skin.recess,-.004);
    back.finish(skin.recess);
  }else sphereBack(b,shoulder,start,skin.recess,4,12);
  for(let k=0;k<16;k++){
    // Three sections per vane: rising airfoil, burnished leading edge, steep return to the well.
    const sections=[[0,0],[.58,.010],[.69,.013],[.76,0]];
    for(let i=0;i<(far?1:3);i++)panel(b,far?2:6,1,(u,v)=>{
      const a=a0+(end-a0)*u;
      const [x,h]=sections[i],[x1,h1]=sections[i+1];
      const ease=Math.sin(Math.PI*u);
      return polar(a,(k+x+(x1-x)*v)*TAU/16+.93*u,R+.001+(h+(h1-h)*v)*ease);
    },()=>far?skin.heat:[skin.titanium,skin.heat,skin.recess][i]);
  }
};
export const createHousing=()=>pressedHousing(vanes(false),vanes(true));
