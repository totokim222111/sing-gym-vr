import type {GameMode} from '../game/types';
import type {Ink} from './graphics';

export function modeIcon(c:Ink,mode:GameMode|'hiit',x:number,y:number,size:number,color:string){
  c.save();c.translate(x,y);c.scale(size/40,size/40);
  c.strokeStyle=color;c.lineWidth=2.3;c.lineCap='round';c.lineJoin='round';
  if(mode==='boxing'){
    c.beginPath();c.moveTo(-12,10);c.lineTo(-15,-1);c.quadraticCurveTo(-18,-9,-11,-11);
    c.lineTo(-9,-14);c.quadraticCurveTo(-7,-16,-4,-14);c.quadraticCurveTo(-1,-17,2,-14);
    c.quadraticCurveTo(6,-16,8,-12);c.quadraticCurveTo(13,-13,14,-8);
    c.lineTo(14,2);c.quadraticCurveTo(14,7,9,10);c.lineTo(9,15);c.lineTo(-10,15);
    c.closePath();c.moveTo(-10,10);c.lineTo(9,10);c.moveTo(-10,-4);
    c.quadraticCurveTo(-3,-5,1,1);c.lineTo(1,5);c.stroke();
  }else if(mode==='hiit'){
    // A stopwatch: these rounds run on time, not on the beat.
    c.beginPath();c.arc(0,3,13,0,2*Math.PI);c.moveTo(-4,-17);c.lineTo(4,-17);c.moveTo(0,-17);c.lineTo(0,-10);
    c.moveTo(11,-9);c.lineTo(14,-12);c.moveTo(0,3);c.lineTo(5,-4);c.stroke();
  }else{
    for(const side of [-1,1]){
      c.save();c.scale(side,1);c.rotate(Math.PI/4);
      c.beginPath();c.moveTo(-2.7,3);c.lineTo(-2.7,-14);c.lineTo(0,-20);
      c.lineTo(2.7,-14);c.lineTo(2.7,3);c.moveTo(-6,3);c.lineTo(6,3);
      c.moveTo(0,3);c.lineTo(0,12);c.moveTo(-2,12);c.lineTo(2,12);c.stroke();
      c.restore();
    }
  }
  c.restore();
}
