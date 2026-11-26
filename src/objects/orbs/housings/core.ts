import {pressedHousing} from '../pressedHousing';
import {lathe} from '../shellGeometry';

export const meta={id:'core',order:1,title:'메탈 코어'};
export const createHousing=()=>pressedHousing(undefined,(b,_start,shoulder)=>{
  const shell=lathe(b,shoulder,10);
  shell.turn(Math.PI/2,0);
  shell.turn(2.31,0);
  shell.finish(0);
});
