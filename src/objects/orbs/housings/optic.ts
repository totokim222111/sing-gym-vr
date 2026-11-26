import {pressedHousing} from '../pressedHousing';
import {lathe,skin} from '../shellGeometry';

export const meta={id:'optic',order:8,title:'렌즈 코어'};
export const createHousing=()=>pressedHousing((b,start,shoulder)=>{
  const shell=lathe(b,shoulder,20);
  // Optical retaining glass, iris leaves, and a stepped, diamond-cut focusing collar.
  shell.turn(start+.032,skin.glass,.002);
  shell.turn(start+.17,skin.blade,.0004);
  shell.turn(start+.20,skin.edge,.003);
  shell.turn(start+.26,skin.recess,0);
  shell.turn(1.27,skin.edge,.004,1.05,true);
  shell.turn(1.33,skin.barrel,.006);
  shell.turn(1.61,skin.knurl,.006);
  shell.turn(1.65,skin.edge,.005);
  shell.turn(1.68,skin.recess,0,2.4,true);
  for(const a of [1.80,1.98]){
    shell.turn(a,skin.barrel,.003);
    shell.turn(a+.033,skin.edge,.003);
    shell.turn(a+.052,skin.recess,0);
  }
  for(const a of [2.36,2.78])shell.turn(a,skin.barrel);
  shell.finish(skin.barrel);
},(b,start,shoulder)=>{
  const shell=lathe(b,shoulder);
  shell.turn(start+.09,skin.glass,.002);
  shell.turn(start+.26,skin.blade,.001);
  shell.turn(1.57,skin.knurl,.006);
  shell.turn(2.32,skin.barrel,.002);
  shell.finish(skin.barrel);
});
