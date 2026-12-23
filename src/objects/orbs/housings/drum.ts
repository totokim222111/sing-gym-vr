import * as T from 'three';
import {pressedHousing} from '../pressedHousing';
import {panel,skin,stud,TAU,turned} from '../shellGeometry';

export const meta={id:'drum',order:9,title:'북 코어'};
// The barrel mirrors about its belly. The shader paints seams, tacks and far lacing from the same numbers.
const belly=-.008, tacks=16, lacing=8;
const stave=(z:number)=>.1675-4.03*(z-belly)**2;
const mirror=(z:number)=>2*belly-z;

export const createHousing=()=>pressedHousing((b,_start,shoulder)=>{
  const shell=turned(b,shoulder,20);
  // Hide rolled over the bearing edge, then pulled down the staves.
  shell.to(.1285,.1125,skin.hide,.12);
  shell.to(.1420,.1025,skin.hide,1.05);
  shell.to(.1482,.0715,skin.hide,1.42);
  shell.to(.1465,.0695,skin.recess,2.2,true);
  shell.to(.1548,.0605,skin.hoop,1.22,true);
  shell.to(stave(.054),.0540,skin.hoop,1.80);
  shell.to(stave(.034),.0340,skin.paint,1.22,true);
  shell.to(stave(.008),.0080,skin.lacquer,1.44);
  shell.to(stave(-.024),-.0240,skin.lacquer,1.70);
  shell.to(stave(-.070),-.0700,skin.lacquer,2.02);
  shell.to(.1540,mirror(.0640),skin.hoop,1.69);
  shell.to(.1400,mirror(.0940),skin.hide,1.90,true);
  shell.cap(.1400,mirror(.0940),skin.hide);
  // Taut cord runs between the hoops and rides over the belly.
  for(let k=0;k<lacing*2;k++){
    const flip=k%2;
    panel(b,2,2,(u,v)=>{
      const z=.057+(mirror(.057)-.057)*u,along=flip?1-u:u;
      const a=(k+along)*TAU/(2*lacing)+(v-.5)*.056;
      // Ends tuck down on the hoops; the middle stands clear of the flat facets under it.
      const r=Math.max(stave(z),.1520)+(.0042+.0026*Math.sin(Math.PI*u))*Math.sin(Math.PI*v);
      return new T.Vector3(r*Math.cos(a),r*Math.sin(a),z);
    },()=>skin.rope);
  }
  for(let row=0;row<2;row++)for(let k=0;k<tacks;k++){
    const a=(k+row*.5)*TAU/tacks,r=row?.1464:.1442,tilt=1.38;
    stud(b,new T.Vector3(r*Math.cos(a),r*Math.sin(a),row?.0785:.0915),
      new T.Vector3(Math.sin(tilt)*Math.cos(a),Math.sin(tilt)*Math.sin(a),Math.cos(tilt)),.0054,.0036,skin.tack,6,true);
  }
},(b,_start,shoulder)=>{
  const shell=turned(b,shoulder);
  shell.to(.1430,.1010,skin.hide,.95);
  shell.to(.1515,.0660,skin.hide,1.35);
  shell.to(.1695,belly,skin.laced,Math.PI/2);
  shell.to(.1520,mirror(.0640),skin.laced,1.9);
  shell.cap(.1520,mirror(.0640),skin.hide);
});
