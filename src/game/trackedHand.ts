import { FistHistory } from './judge';
import { ControllerPowerHistory } from './punchPower';
import { PunchMotionHistory } from './punchMotion';

/** Keep pose, song and head references paired, including across one stale XR pose. */
export class TrackedHand {
  readonly pose=new FistHistory();
  readonly power=new ControllerPowerHistory();
  readonly motion=new PunchMotionHistory();
  fromSongTime=0;fromHeadZ=0;songTime=0;headZ=0;pending=false;
  private unavailable=false;
  missing(time:number){
    const last=this.pose.sampleTime;
    if(last===undefined||time-last>=.15){this.reset();return;}
    this.pending=this.unavailable=true;
  }
  reset(){this.pose.reset();this.power.reset();this.motion.reset();this.pending=this.unavailable=false;}
  sample(x:number,y:number,z:number,time:number,songTime:number,headZ:number){
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||!Number.isFinite(time)){this.reset();return;}
    const p=this.pose,last=p.sampleTime;
    if(last!==undefined&&time<=last){this.pending=true;return;}
    if(!this.pending&&last!==undefined&&time-last<.15&&x===p.x&&y===p.y&&z===p.z){
      this.pending=true;return;
    }
    if(this.unavailable&&Math.hypot(x-p.x,y-p.y,z-p.z)>.35)this.reset();
    this.pending=this.unavailable=false;
    if(!this.power.sample(x,y,z,time)&&!this.power.contactContinuous)p.reset();
    p.sample(x,y,z,time);
    if(!p.hasPrevious)this.motion.reset();
    this.motion.sample(x,y,z,time);
    this.fromSongTime=p.hasPrevious?this.songTime:songTime;
    this.fromHeadZ=p.hasPrevious?this.headZ:headZ;
    this.songTime=songTime;this.headZ=headZ;
  }
}
