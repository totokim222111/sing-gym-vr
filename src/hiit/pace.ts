import {REACT_SET,random,reactStep,type Exercise,type ExerciseId,type Step} from './routine';

/** The coach's own run through a pattern. Demo and work share it; the work phase lets the player lead. */
export class Leader {
  private steps:readonly Step[]=[];private next=random(7);private pad=-1;
  index=0;hit=0;t=0;touches=0;sets=0;
  constructor(readonly exercise:Exercise,private seed=7){this.restart();}
  restart(){this.index=0;this.hit=0;this.t=0;this.touches=0;this.sets=0;this.pad=-1;this.next=random(this.seed);
    this.steps=this.exercise.id==='react'?Array.from({length:REACT_SET},()=>{const r=reactStep(this.next,this.pad,this.exercise.cross,this.exercise.pads);this.pad=r.pad;return r.step;}):this.exercise.steps;}
  get step(){return this.steps[this.index];}
  get upcoming(){return this.steps[(this.index+1)%this.steps.length];}
  get left(){return this.step.hits-this.hit;}
  /** Moves on by `dt` with one touch taking `duration` seconds. Returns true in the frame the fist meets the block. */
  advance(dt:number,duration:number,reachAt:number){
    const before=this.t;this.t+=dt/duration;const met=before<reachAt&&this.t>=reachAt;
    if(met)this.touches++;
    // A five-punch second at 72 Hz can end a few ulps short of the boundary.
    if(this.t>=1-1e-9){
      this.t=Math.max(0,this.t-1);this.hit++;
      if(this.hit>=this.step.hits){this.hit=0;this.index=(this.index+1)%this.steps.length;if(this.index===0)this.sets++;}
    }
    return met;
  }
}
/** Seconds the coach spends on one touch while she shows the exercise. */
export const demoPace:Record<ExerciseId,number>={squat:1.0,side:1.1,punch:.36,twist:.95,react:1.0};

/** Mixed sets change tempo within the lap. The clock and the demo always use the same duration. */
export function stepTime(id:ExerciseId,step:Step){
  if(step.secondsPerHit!==undefined)return step.secondsPerHit;
  if(step.flow)return step.z===0?.52:.38;
  return step.z===0?1.18:demoPace[step.move??id];
}
