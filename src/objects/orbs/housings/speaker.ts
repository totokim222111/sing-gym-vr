import * as T from 'three';
import {pressedHousing} from '../pressedHousing';
import {ringPoints} from '../housingGeometry';
import {panel,skin,stud,TAU,turned} from '../shellGeometry';

export const meta={id:'speaker',order:10,title:'스피커 코어'};
const ribs=6;
export const createHousing=()=>pressedHousing((b,_start,shoulder)=>{
  const shell=turned(b,shoulder,20);
  // Half-roll rubber surround, standing just proud of the lens lip.
  shell.to(.1240,.1130,skin.rubber,-.55);
  shell.to(.1330,.1155,skin.rubber,.30);
  shell.to(.1415,.0970,skin.rubber,1.45);
  // Cast flange.
  shell.to(.1525,.0885,skin.cast,.42,true);
  shell.to(.1592,.0790,skin.copper,.95,true);
  shell.to(.1590,.0690,skin.cast,1.57,true);
  // Perforated grille bowed between the flange and the copper ring.
  shell.to(.1575,.0290,skin.grille,1.50,true);
  shell.to(.1470,-.0310,skin.grille,1.95);
  shell.to(.1450,-.0410,skin.copper,1.9,true);
  shell.to(.1000,-.0480,skin.recess,3.0,true);
  // Finned magnet. The shader cuts the bass port into its flat back plate.
  const motor=turned(b,ringPoints(.110,-.047,14,0),14);
  for(const z of [-.060,-.084,-.108]){
    motor.to(.1300,z,skin.magnet,.9,true);
    motor.to(.1300,z-.010,skin.edge,1.57,true);
    if(z>-.1)motor.to(.1120,z-.016,skin.recess,2.6,true);
  }
  motor.cap(.1300,-.1180,skin.magnet);
  for(let k=0;k<ribs;k++)panel(b,2,3,(u,v)=>{
    // Spokes flare into the flange and taper toward the motor.
    const z=.070-.112*u,r=.1590-.0125*u*u;
    const a=(k+.5)*TAU/ribs+(v-.5)*(.235-.080*u);
    const loft=(.0008+.0060*Math.sin(Math.PI*(.12+.88*u))**.6)*Math.min(1,5*v,5*(1-v));
    return new T.Vector3((r+loft)*Math.cos(a),(r+loft)*Math.sin(a),z);
  },()=>skin.cast);
  for(let k=0;k<ribs;k++){
    const a=k*TAU/ribs,n=.55;
    stud(b,new T.Vector3(.1470*Math.cos(a),.1470*Math.sin(a),.0906),
      new T.Vector3(Math.sin(n)*Math.cos(a),Math.sin(n)*Math.sin(a),Math.cos(n)),.0058,.0036,skin.edge,6,false);
  }
},(b,_start,shoulder)=>{
  const shell=turned(b,shoulder);
  shell.to(.1400,.1080,skin.rubber,.5);
  shell.to(.1600,.0800,skin.cast,.9,true);
  shell.to(.1540,-.0380,skin.grille,1.6,true);
  shell.to(.1240,-.1150,skin.magnet,1.75,true);
  shell.cap(.1240,-.1150,skin.recess);
});
