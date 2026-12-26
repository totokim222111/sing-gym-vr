import {REACT_LIMIT,REACT_SET,random,reactStep,posture,exercise as baseExercise,type Exercise,type Need,type Step} from './routine';

export type Point={x:number;y:number;z:number};
/** One fist for one frame: knuckle centre, speed (m/s) and whether the controller is tracked. */
export interface Fist extends Point {speed:number;tracked:boolean}
export type RoundEvent=
  |{type:'touch';hand:0|1;step:Step;score:number;power:number;fast:number;last:boolean}
  |{type:'set';count:number;clean:boolean;score:number;streak:number}
  |{type:'wrong';hand:0|1}|{type:'weak';hand:0|1}|{type:'form';need:Need}|{type:'late'}|{type:'next'};

export const BLOCK={half:.088,depth:.040};
/** A burst leaves room for two distinct strike lanes. The same scale drives geometry and collision. */
export const targetScale=(hand:Step['hand'])=>hand==='B'?1.65:1;
export const facing=(x:number,z:number)=>Math.atan2(-x,-z+Math.min(.25,-z*.7));
export interface Movement {x:number;y:number;z:number}
/** Signed distance still needed on each axis, in metres. Shared by the gate and the visible arrow. */
export function remaining(need:Need|undefined,head:Point,eye:number,out:Movement){
  const s=eye/1.6,{shift,drop,forward}=posture(need),upright=need==='stand'||need==='center';
  const center=(v:number,limit:number)=>-Math.sign(v)*Math.max(0,Math.abs(v)-limit*s);
  out.x=need==='center'?center(head.x,.11):shift?Math.sign(shift)*Math.max(0,Math.abs(shift)*s-Math.sign(shift)*head.x):0;
  out.z=need==='center'?center(head.z,.105):forward?-Math.max(0,head.z+forward*s):0;
  out.y=upright?Math.max(0,eye-.13*s-head.y):drop?-Math.max(0,head.y-(eye-drop*s)):0;
  return Math.max(Math.abs(out.x),Math.abs(out.y),Math.abs(out.z))<=1e-6;
}
/** Local X tilt, shared by the target mesh and its hit box. Account for the lowered eye point. */
export function tilt(p:Pick<Step,'x'|'y'|'z'|'need'>){
  const rise=(1-p.y)*1.6-posture(p.need).drop;
  return -Math.min(.72,Math.max(-.24,Math.atan2(rise,Math.hypot(p.x,p.z)+.16)));
}
const PUNCH_SPEED=1.2,RELEASE=.045;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));

/** The work part of one round. Nothing here follows the music: the pattern repeats until the time is up,
 * and points come from how many touches and whole sets fit in. */
export class Round {
  time=0;score=0;touches=0;sets=0;streak=0;bestStreak=0;index=0;hitsLeft=1;late=0;
  readonly reactions:number[]=[];
  private stepAt=0;private clean=true;private armed=[true,true];private quiet={wrong:-9,weak:-9,form:-9};
  private next:()=>number;private pad=-1;private reactCount=0;private current:Step;private following:Step;private followingPad=-1;
  constructor(readonly exercise:Exercise,readonly seconds:number,readonly eye:number,seed=1){
    this.next=random(seed);
    if(exercise.id==='react'){
      const first=reactStep(this.next,-1,exercise.cross,exercise.pads);this.current=first.step;this.pad=first.pad;
      const then=reactStep(this.next,this.pad,exercise.cross,exercise.pads);this.following=then.step;this.followingPad=then.pad;
    }else{this.current=exercise.steps[0];this.following=exercise.steps[1]??this.current;}
    this.hitsLeft=this.current.hits;
  }
  get scale(){return this.eye/1.6;}
  get step(){return this.current;}
  get upcoming(){return this.following;}
  get activePad(){return this.pad;}
  get done(){return this.time>=this.seconds;}
  get left(){return Math.max(0,this.seconds-this.time);}
  get waited(){return this.time-this.stepAt;}
  /** Points still to come in this set, for the dots under the clock. */
  get setSize(){return this.exercise.id==='react'?REACT_SET:this.exercise.steps.length;}
  get setIndex(){return this.exercise.id==='react'?this.reactCount:this.index;}
  place(step:Step,out:Point={x:0,y:0,z:0}){out.x=step.x*this.scale;out.y=step.y*this.eye;out.z=step.z*this.scale;return out;}
  /** Whether the body is where this step wants it. */
  readonly correction:Movement={x:0,y:0,z:0};
  formOk(step:Step,head:Point){return remaining(step.flow?undefined:step.need,head,this.eye,this.correction);}
  private collider?:Step;private centre={x:0,y:0,z:0};
  private cy=1;private sy=0;private cp=1;private sp=0;
  /** Invert Y then X, as in Blocks.add. Reuse this transform across both fists and sweep samples. */
  distance(step:Step,p:Point){
    if(this.collider!==step){
      this.collider=step;const a=this.place(step,this.centre),yaw=facing(a.x,a.z),pitch=tilt(step);
      this.cy=Math.cos(yaw);this.sy=Math.sin(yaw);this.cp=Math.cos(pitch);this.sp=Math.sin(pitch);
    }
    const scale=this.scale*targetScale(step.hand),at=this.centre,h=BLOCK.half*scale,x=p.x-at.x,y=p.y-at.y,z=p.z-at.z;
    const u=x*this.cy-z*this.sy,d=x*this.sy+z*this.cy,v=y*this.cp+d*this.sp,w=d*this.cp-y*this.sp;
    return Math.hypot(Math.max(0,Math.abs(u)-h),Math.max(0,Math.abs(v)-h),Math.max(0,Math.abs(w)-BLOCK.depth*scale));
  }
  private hitAt=[{x:0,y:0,z:0},{x:0,y:0,z:0}];
  private probe={x:0,y:0,z:0};
  /** Follow the next hand in route order, even if two strikes arrive in one XR frame.
   * A new station needs travel, not a return to guard or a particular head pose. */
  private trace(fists:readonly [Fist,Fist],before:readonly [Point,Point],radius:number,events:RoundEvent[]){
    for(const h of [0,1] as const){
      const f=fists[h],p=this.hitAt[h];
      if(!this.armed[h]&&f.tracked&&Math.hypot(f.x-p.x,f.y-p.y,f.z-p.z)>.065*this.scale)this.armed[h]=true;
    }
    for(let strike=0;strike<2&&this.current.flow;strike++){
      const step=this.current,h=step.hand==='L'?0:1,f=fists[h],b=before[h];
      if(!f.tracked||!this.armed[h])return;
      const dx=f.x-b.x,dy=f.y-b.y,dz=f.z-b.z;
      // A gap between samples stays below half a glove radius even on a fast sweep.
      const count=Math.max(1,Math.min(32,Math.ceil(Math.hypot(dx,dy,dz)/Math.max(.02,radius*.5))));
      let contact=false;
      for(let i=1;i<=count;i++){
        const t=i/count,q=this.probe;
        q.x=b.x+dx*t;q.y=b.y+dy*t;q.z=b.z+dz*t;
        if(this.distance(step,q)<=radius){contact=true;break;}
      }
      if(!contact)return;
      const at=this.hitAt[h];at.x=f.x;at.y=f.y;at.z=f.z;
      this.armed[h]=false;this.touch(h,f.speed,events);
    }
  }
  update(dt:number,head:Point,fists:readonly [Fist,Fist],before:readonly [Point,Point],radius:number,events:RoundEvent[]){
    if(this.done)return;
    this.time+=dt;
    if(this.current.flow){this.trace(fists,before,radius,events);return;}
    if(this.exercise.id==='react'&&this.waited>REACT_LIMIT){this.late++;this.clean=false;this.streak=0;events.push({type:'late'});this.advance(events);return;}
    for(const h of [0,1] as const){
      const fist=fists[h];if(!fist.tracked){this.armed[h]=false;continue;}
      const step=this.current,from=before[h];
      let near=Infinity;for(let k=1;k<=4;k++)near=Math.min(near,this.distance(step,{x:from.x+(fist.x-from.x)*k/4,y:from.y+(fist.y-from.y)*k/4,z:from.z+(fist.z-from.z)*k/4}));
      if(near>radius){if(this.distance(step,fist)>radius+RELEASE*this.scale)this.armed[h]=true;continue;}
      if(!this.armed[h])continue;
      // A returning fist may pass through the newly lit station. Count good contacts immediately,
      // but don't interrupt the recovery from the previous strike with a correction.
      const recovering=this.touches>0&&this.waited<.12;
      if(step.hand!=='B'&&step.hand!==(h===0?'L':'R')){
        if(!recovering){this.warn('wrong',{type:'wrong',hand:h},events);this.clean=false;}continue;
      }
      if(!this.formOk(step,head)){if(!recovering)this.warn('form',{type:'form',need:step.need!},events);continue;}
      if(step.hand==='B'&&fist.speed<PUNCH_SPEED){this.warn('weak',{type:'weak',hand:h},events);continue;}
      this.armed[h]=false;this.touch(h,fist.speed,events);
      if(this.done||this.current.flow)return;
    }
  }
  private warn(kind:'wrong'|'weak'|'form',event:RoundEvent,events:RoundEvent[]){
    if(this.time-this.quiet[kind]<.7)return;this.quiet[kind]=this.time;events.push(event);
  }
  private touch(hand:0|1,speed:number,events:RoundEvent[]){
    const step=this.current,power=clamp((speed-1)/5),pace=this.exercise.pace,gap=this.time-this.stepAt;
    let score:number,fast=0;
    if(this.exercise.id==='react'){fast=clamp(1-(gap-.32)/1.5);score=60+Math.round(140*fast);this.reactions.push(gap);}
    else if(step.hand==='B'){score=40+Math.round(50*power);fast=power;}
    else{fast=clamp(1.5-gap/pace);score=100+Math.round(60*fast);}
    this.score+=score;this.touches++;this.hitsLeft--;
    const last=this.hitsLeft<=0;
    events.push({type:'touch',hand,step,score,power,fast,last});
    if(last)this.advance(events);
  }
  private advance(events:RoundEvent[]){
    let whole=false;
    if(this.exercise.id==='react'){
      this.reactCount++;this.current=this.following;this.pad=this.followingPad;const then=reactStep(this.next,this.pad,this.exercise.cross,this.exercise.pads);this.following=then.step;this.followingPad=then.pad;
      if(this.reactCount>=REACT_SET){this.reactCount=0;whole=true;}
    }else{
      const steps=this.exercise.steps;this.index=(this.index+1)%steps.length;whole=this.index===0;
      this.current=steps[this.index];this.following=steps[(this.index+1)%steps.length];
    }
    this.hitsLeft=this.current.hits;this.stepAt=this.time;
    if(whole){
      this.sets++;this.streak=this.clean?this.streak+1:0;this.bestStreak=Math.max(this.bestStreak,this.streak);
      const score=150+50*Math.min(6,this.streak);this.score+=score;events.push({type:'set',count:this.sets,clean:this.clean,score,streak:this.streak});this.clean=true;
    }
    events.push({type:'next'});
  }
}
export interface RoundResult {id:Exercise['id'];title:string;score:number;sets:number;touches:number;streak:number;reaction?:number}
export function resultOf(round:Round):RoundResult{
  const r=[...round.reactions].sort((a,b)=>a-b);
  return {id:round.exercise.id,title:baseExercise(round.exercise.id).title,score:round.score,sets:round.sets,touches:round.touches,streak:round.bestStreak,
    ...(r.length?{reaction:r[r.length>>1]}:{})};
}
/** One line per exercise for the result board, however often it came up. */
export function combine(rounds:readonly RoundResult[]):RoundResult[]{
  const out=new Map<Exercise['id'],RoundResult>(),count=new Map<Exercise['id'],number>();
  for(const r of rounds){
    const own=out.get(r.id);if(!own){out.set(r.id,{...r});count.set(r.id,1);continue;}
    const n=count.get(r.id)!;own.score+=r.score;own.sets+=r.sets;own.touches+=r.touches;own.streak=Math.max(own.streak,r.streak);
    if(r.reaction!==undefined)own.reaction=own.reaction===undefined?r.reaction:(own.reaction*n+r.reaction)/(n+1);count.set(r.id,n+1);
  }
  return [...out.values()];
}
