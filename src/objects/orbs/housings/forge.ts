import {pressedHousing} from '../pressedHousing';
import {lathe,rivet,skin,TAU} from '../shellGeometry';

export const meta={id:'forge',order:7,title:'단조 코어'};
export const createHousing=()=>pressedHousing((b,start,shoulder)=>{
  const shell=lathe(b,shoulder,20);
  shell.turn(start+.044,skin.edge,.003,start-.32);
  shell.turn(start+.17,skin.iron,.004);
  shell.turn(start+.20,skin.edge,0,start+.86,true);
  for(let i=1;i<=7;i++)shell.turn(start+.2+(Math.PI-start-.2)*i/8,skin.iron);
  shell.finish(skin.iron);
  for(let k=0;k<12;k++)rivet(b,start+.11,k*TAU/12,.006,.0035,skin.edge,6);
},(b,start,shoulder)=>{
  const shell=lathe(b,shoulder);
  shell.turn(start+.16,skin.iron,.003);
  for(const angle of [1.45,2.01,2.58])shell.turn(angle,skin.iron);
  shell.finish(skin.iron);
});
