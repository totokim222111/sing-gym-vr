import {Vector3} from 'three';
import {cutAxes,SWORD_PLANE} from './swordLayout';
import type {Hand,SlashNote} from './types';

/** Desktop grip and collision endpoints for a synthetic cut, in course coordinates. */
export class PreviewStroke {
  readonly grip=new Vector3();
  readonly axis=new Vector3();
  readonly base=new Vector3();
  readonly tip=new Vector3();
  place(n:SlashNote,hand:Hand,x:number,y:number,z:number,eye:number,length:number,radius:number,speed:number,delta:number){
    const [dx,dy]=cutAxes[n.dir==='any'?'U':n.dir];
    this.axis.set(x-(hand==='L'?-.25:.25),y-eye+.38,SWORD_PLANE+.26).normalize();
    const offset=Math.min(.31,Math.max(-.31,delta*speed))-radius;
    this.grip.set(x+dx*offset,y+dy*offset,z).addScaledVector(this.axis,-.80*length);
    this.base.copy(this.grip).addScaledVector(this.axis,.12);
    this.tip.copy(this.grip).addScaledVector(this.axis,length);
  }
}
