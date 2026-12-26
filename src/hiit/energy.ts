import {MotionEnergy,DEFAULT_CALORIE_WEIGHT} from '../game/motionEnergy';
import type {Fist,Point} from './session';

/** Track valid XR time only. Rest keeps the measured movements but uses the standing
 * baseline (2024 Adult Compendium 07040, 1.3 MET) instead of the game's 2 MET guard. */
export class IntervalEnergy {
  private readonly motion:MotionEnergy;
  readonly kg:number;
  private last?:number;
  work=0;
  rest=0;
  constructor(duration:number,weight:number,eye:number){
    this.kg=Number.isFinite(weight)&&weight>0&&weight<=250?weight:DEFAULT_CALORIE_WEIGHT;
    this.motion=new MotionEnergy(duration,this.kg,eye);
  }
  get elapsed(){return this.work+this.rest;}
  get kcal(){
    const t=this.elapsed;
    if(!t)return 0;
    const {base,arms,legs,move}=this.motion.breakdown(t);
    return base*(this.work+this.rest*1.3/2)/t+arms+legs+move;
  }
  interrupt(eye?:number){this.motion.interrupt(this.elapsed,eye);this.last=undefined;}
  sample(time:number,working:boolean,head:Point|null,fists:readonly Fist[]){
    if(!head||!Number.isFinite(head.x+head.y+head.z+time)||head.y<.3){this.interrupt();return;}
    const dt=time-(this.last??time);
    if(dt<0||dt>.10){this.interrupt();}
    else if(working)this.work+=dt;
    else this.rest+=dt;
    this.last=time;
    const [l,r]=fists;
    this.motion.sample(this.elapsed,head,l.tracked?l:null,r.tracked?r:null,time);
  }
}
