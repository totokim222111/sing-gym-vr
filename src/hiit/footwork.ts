import {MathUtils,Vector3} from 'three';
import type {Pose} from './rig';

const {clamp}=MathUtils;
const MAX_STRIDE=.445;
const ease=(x:number)=>x*x*(3-2*x);
const distance=(a:Vector3,b:Vector3)=>Math.hypot(a.x-b.x,a.z-b.z);

/** Floor-space ball-of-foot anchors, relative to the two bind positions.
 * Only the unloaded foot can move. A new cue can change the next step,
 * but can't redirect a foot in flight or drag the supporting foot. */
export class Footwork {
  readonly feet:Pose['feet']=[new Vector3(),new Vector3()];
  private start=new Vector3();
  private end=new Vector3();
  private swing=-1;
  private last=-1;
  private age=0;
  private duration=0;
  private height=0;
  private settle=0;
  compression=0;
  transfer=0;

  private plan(to:Pose['feet'],pelvis?:number,plantIn?:number){
    const [a,b]=this.feet,da=distance(a,to[0]),db=distance(b,to[1]);
    // Ignore breathing and the small weight shifts in the ready stance.
    if(Math.max(da,db)<.036)return false;
    const dx=to[0].x+to[1].x-a.x-b.x;
    let i=this.last<0?(Math.abs(dx)<.04?Number(db>da):Number(dx>0)):1-this.last;
    if((i?db:da)<.036)i=1-i;
    // In a wide stance, close the trailing foot first. In a narrow
    // stance, open the leading foot first. Never cross the legs.
    const gap=b.x-a.x;
    if(Math.abs(dx)>.09&&Math.min(da,db)>.036){
      if(gap>.30)i=Number(dx<0);
      else if(gap<.13)i=Number(dx>0);
    }
    const foot=this.feet[i],d=i?db:da;
    this.start.copy(foot);
    // Open a little more room on the lead step so the next foot can
    // land without an extra corrective shuffle near the centre line.
    const limit=pelvis!==undefined&&Math.max(Math.abs(to[0].x),Math.abs(to[1].x))>.52?.51:MAX_STRIDE;
    const count=Math.ceil(d/limit),lead=dx*(i?1:-1)>.09;
    const length=lead&&count>1?Math.min(limit,d/count+.046):d/count;
    this.end.copy(foot).lerp(to[i],length/d);
    const other=this.feet[1-i];
    this.end.x=i?Math.max(other.x+.015,this.end.x):Math.min(other.x-.015,this.end.x);
    const stride=distance(foot,this.end);
    this.height=Math.min(.092,.029+.16*stride);
    // Leave time for a wide HIIT step to settle before the punch. The
    // song partner, which follows its own beat clock, keeps its timing.
    const settleEarly=pelvis===undefined?0:.022*MathUtils.smoothstep(stride,.18,.34);
    this.duration=.105+.195*stride-settleEarly;
    this.age=0;
    // A live target can reverse without the demonstration's advance cue.
    // Allow the pelvis to leave the loaded shoe before the first lift.
    // Bound this once at takeoff so a rapid new cue cannot stall walking.
    if(pelvis!==undefined&&gap>.21&&Math.abs(dx)>.65){
      const support=other.x+(i===0?.08:-.08);
      const remaining=(support-pelvis)*(i===0?1:-1);
      this.age=-clamp((remaining-.235)*.57,0,.13);
    }
    // Never begin a trailing shuffle that would leave the rear foot in
    // flight on contact. Shorten a small adjustment only within reason.
    if(plantIn!==undefined){
      const time=plantIn+this.age;
      if(time<this.duration*.76)return false;
      this.duration=Math.min(this.duration,time);
    }
    this.swing=i;
    return true;
  }

  advance(to:Pose['feet'],dt:number,fresh:boolean,pelvis?:number,plantIn?:number){
    if(fresh){
      this.feet[0].copy(to[0]);this.feet[1].copy(to[1]);
      this.last=this.swing=-1;this.settle=this.compression=this.transfer=0;
      return;
    }
    this.compression*=Math.exp(-dt*19);
    this.transfer=0;
    if(this.swing<0){
      this.settle-=dt;
      if(this.settle>0||!this.plan(to,pelvis,plantIn))return;
    }
    const i=this.swing,t=clamp((this.age+=dt)/this.duration,0,1);
    const lift=16*t*t*(1-t)*(1-t),foot=this.feet[i];
    foot.lerpVectors(this.start,this.end,ease(t));
    foot.y=this.height*lift;
    // The loaded knee bends. Weight leaves the supporting leg as the
    // other shoe lands, with a short double-support beat before push-off.
    this.transfer=(i===0?1:-1)*lift;
    if(t>=1){
      foot.copy(this.end);this.last=i;this.swing=-1;this.settle=.032;
      this.compression=this.height*.30;
    }
  }
}
