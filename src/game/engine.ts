import {isHandNote} from './types';
import {cutAxes} from './swordLayout';
import {TrackedBlade,sweepBladeInto,bladeContactMotion,bladeMotion,cutAngle} from './bladeSweep';
import {badRadius,entryRadius,goodRadius,DIRECTION_LIMIT,EARLY_REACH_TIME,
  SwingCut,SwingMotion,SWING_POINTS,SWORD_CUT_MARGIN,CUT_DEPTH} from './swingJudge';
import {BLADE_RADIUS} from '../objects/swords/blades';
import {PreviewStroke} from './swordPreview';
import {modes,readCutSpeed,SWORD_FEEDBACK_SPEED,swordSpread} from './modes';
import type { PlayChart as Chart,Hand,Profile,BodyNote } from './types';
import { GameEvents,energyLevel,multiplierProgress } from './events';
import type { TrackedHand } from './trackedHand';
import type { Point3 } from './judge';
import type { BladeContact,GameEventMap,HitEvent } from './events';
import {Vector3} from 'three';
import { capsuleNormalZ,CONTACT_MIN_SPEED,DIRECTIONS,grade,multiplier,strikeFaceAxis,SWEEP_DEPTH_TOLERANCE,sweepContact,timedPunchScore,windowEnd,windowStart,withinFrontHalf } from './judge';
import { fistRadius } from './gloveCalibration';
import { readOrbSpeed,resolveOrbSpeed,swordSpeedAt } from './punchSpeed';
import { powerMultiplier,punchPower,readPowerSpeed } from './punchPower';
import { ACTIVE_HAND_SPEED,PULLBACK_SPEED,type PunchMotionHistory } from './punchMotion';
import { RunStats } from './results';
import { CaloriesLive } from './caloriesLive';
import { MotionEnergy } from './motionEnergy';
import { layoutPunches,orbRadius,readOrbHeightCm,DEFAULT_ORB_SCALE } from './punchLayout';
import { flightZ,noteApproach,noteFlightLead,readFlightLead,swordApproach,type Approach } from './trajectory';
import { separateFlightLanes } from './flightVisibility';
import { fallbackEye,readDuckDepth,type DuckDepth } from './playerHeight';
import { bodyFlightY,GUARD_STRIKE_Z,bodyUnits,createBodyPose,dodgeSide,judgeGuard,squatLine,sweepDodge,virtualBodyPose,weaveLine } from './bodyJudge';
import type { BodyPose } from './bodyJudge';
const poseKeys=['hx','hy','hz','lx','ly','lz','rx','ry','rz','leftSpeed','rightSpeed'] as const;
const WRONG_HAND_CONTACT=1,REAR_CONTACT=2,FRONT_CONTACT=3,REAR_PASS_ENDED=4;
const REAR_CONTACT_STRIDE=12;
export {SWORD_CUT_MARGIN};
export const SWORD_BLOCK_ANGLE=120;
export type ContactReason='outside'|'hit'|'resting'|'slow'|'outward'|'tracking'|'face'|'wrong_hand'|'reverse';
export type ContactTrace=(i:number,hand:Hand,reason:ContactReason,vx:number,vy:number,vz:number,offset:number,x:number,y:number,z:number,measuredSpeed?:number,incidenceDeg?:number,cutAngleDeg?:number|null)=>void;
export type PreparedLayout = {
  eye:number;
  points:ReturnType<typeof layoutPunches>;
  speed:number;
  /** Dual sword only: how targets and gates rush in before they settle into `speed`. */
  approach?:Approach;
  depth:DuckDepth;
  // The preparation worker still accepts arc-table transfer buffers.
  paths: {cumulative:Float64Array<ArrayBuffer>;tangents:Float64Array<ArrayBuffer>}[];
};
export function prepareLayout(chart:Chart,profile:Profile,eye:number):PreparedLayout {
  const reach=profile.reach||.44*((profile.height||170)/100);
  const sword=chart.mode==='sword';
  const speed=!sword?resolveOrbSpeed(chart.bpm,profile.orbSpeedMode,profile.orbSpeed):
    profile.orbSpeedMode==='manual'?readOrbSpeed(profile.orbSpeed):swordSpeedAt(chart.difficulty?.avgHPM);
  const depth=readDuckDepth(profile.duckDepth);
  const difficulty=chart.difficulty?.id??'normal';
  const points=modes[chart.mode??'boxing'].layout(chart.notes,eye,reach,profile.orbScale??DEFAULT_ORB_SCALE,readOrbHeightCm(profile.orbHeightCm),difficulty,depth,undefined,swordSpread(profile));
  if(!sword)separateFlightLanes(chart.notes,points,eye,speed,difficulty,depth,0,readFlightLead(profile.flightLead));
  return {eye,points,speed,approach:sword?swordApproach(speed,readFlightLead(profile.flightLead)):undefined,depth,paths:[]};
}
interface PendingClang {
  event: GameEventMap['deflect'];
  at: number;
  peak: number;
  angle?: number;
}
export class GameEngine<C extends Chart=import('./types').Chart> {
  trace?:ContactTrace;
  states:Uint8Array;contacts:Uint8Array;guardStep:Uint8Array;
  private readonly rearContacts:Float64Array;
  stats=new RunStats();first=0;time=-5;deflects=0;consecutiveMiss=0;consecutivePerfect=0;
  private hudValue={score:0,combo:0,multiplier:1,progress:0,nextMultiplier:0,energy:0,calories:0,remaining:0};
  private readonly calories:CaloriesLive;
  motionCalories?:MotionEnergy;
  private punchPoints:ReturnType<typeof layoutPunches>;
  private runSpeed:number;
  /** The rush-in of this run's targets and gates (dual sword). */
  flight?:Approach;
  private calibratedEye?:number;
  private readonly bodyReferences=new Map<number,{eye:number;depth:DuckDepth}>();
  private layoutDepth:DuckDepth;
  readonly head={x:0,y:1.6,z:0};
  private readonly contactAxis={x:0,y:0,z:1};
  private readonly sweepAxis={x:0,y:0,z:1};
  private readonly contactHead={x:0,y:0,z:0};
  get fistRadius(){return fistRadius(this.profile.height?this.height:this.eye/.936,this.profile.gloveSize);}
  get speed(){return this.runSpeed;}
  private runLead:number;
  get approach(){return this.runLead;}
  private hitValue:HitEvent={index:0,noteKind:'punch',x:0,y:0,z:0,vx:0,vy:0,vz:0,hand:'L',grade:'MISS',points:0,score:0,power:0,speed:0,streak:0,time:0};
  private bounceValue={index:0,vx:0,vy:0,vz:0,hand:'L' as Hand,time:0,x:0,y:0,z:0,metal:false,normal:{x:0,y:0,z:0}};
  private bladeContact?:BladeContact&{point:Vector3;normal:Vector3;path:Vector3};
  private bladeAxis=new Vector3();
  private bladeEnd=new Vector3();
  private bladeOldPoint=new Vector3();
  private bladeSweep={t:0,u:0};
  private readonly motion=new SwingMotion();
  private readonly pendingClangs=new Map<number,PendingClang>();
  private readonly activeCuts:SwingCut[]=[];
  private readonly spareCuts:SwingCut[]=[];
  private ordinal=0;
  private lastImperfect=0;
  private bladeSpeed={speed:0,recentPeak:0};
  private bladePower={peak:0,dx:0,dy:0,dz:0};
  private clangValue:GameEventMap['deflect']={kind:'clang',metal:true,index:0,hand:'L',x:0,y:0,z:0,vx:0,vy:0,vz:0,time:0};
  private breakValue={combo:0,time:0};private energyValue={level:0,previous:0,time:0};private missValue={index:0,noteKind:'punch',time:0};
  private warningValue:GameEventMap['bodyWarning']={kind:'squat',time:0};private completeValue={index:0,time:0};
  private warned:Uint8Array;private failed:Uint8Array;
  private bodyTime=-5;private previousPose=createBodyPose();private pose=createBodyPose();
  constructor(readonly chart:C,readonly profile:Profile,readonly events:GameEvents,layout?:PreparedLayout){
    this.runLead=readFlightLead(profile.flightLead);
    this.calories=new CaloriesLive(chart.duration,profile);
    if(layout)this.calibratedEye=layout.eye;
    if(!layout||layout.depth!==readDuckDepth(profile.duckDepth))layout=prepareLayout(chart,profile,this.eye);
    this.punchPoints=layout.points;this.runSpeed=layout.speed;this.flight=layout.approach;this.layoutDepth=layout.depth;
    const n=chart.notes.length;this.states=new Uint8Array(n);this.contacts=new Uint8Array(n*2);this.guardStep=new Uint8Array(n);this.warned=new Uint8Array(n);this.failed=new Uint8Array(n);
    this.rearContacts=new Float64Array(chart.mode==='sword'?0:n*2*REAR_CONTACT_STRIDE);
    this.previousPose.hy=this.eye;
  }
  get height(){return (this.profile.height||170)/100;}
  get eye(){return this.calibratedEye??fallbackEye(this.height);}
  get reach(){return this.profile.reach||.44*this.height;}
  get orbHeightCm(){return readOrbHeightCm(this.profile.orbHeightCm);}
  get orbScale(){return this.profile.orbScale??DEFAULT_ORB_SCALE;}get radius(){return orbRadius(this.orbScale);}
  get beatZ(){return this.beatAt(this.first);}
  beatAt(i:number){return this.punchPoints[i]?.z??-.8*this.reach;}
  scaleAt(i:number,_time=this.time){return this.punchPoints[i]?.scale??this.orbScale;}
  punchEyeAt(i:number){return this.punchPoints[i]?.squatEye??this.eye;}
  squatEyeAt(i:number){return this.punchPoints[i]?.squatEye;}
  radiusAt(i:number,time=this.time){return modes[this.chart.mode??'boxing'].radius(this.scaleAt(i,time));}
  leadFor(i:number){return noteFlightLead(this.chart.notes,i,this.runLead);}
  // Opening notes whose lead is extended all appear at zero, keeping this in chart order.
  appearAt(i:number){return this.chart.notes[i].t-this.leadFor(i);}
  x(i:number,_time=this.time){
    const note=this.chart.notes[i];
    return isHandNote(note)?this.punchPoints[i]!.x:0;
  }
  y(i:number,_time=this.time){
    const note=this.chart.notes[i];
    return isHandNote(note)?this.punchPoints[i]!.y:bodyFlightY(note,this.bodyEyeAt(i),this.chart.difficulty.id,this.duckDepthAt(i));
  }
  bodyEyeAt(i:number,_time=this.time){return this.bodyReferences.get(i)?.eye??this.eye;}
  duckDepthAt(i:number){return this.bodyReferences.get(i)?.depth??this.layoutDepth;}
  duckLine(i:number,time=this.time){
    const line=this.chart.notes[i].k==='weave'?weaveLine:squatLine;
    return line(this.bodyEyeAt(i,time),this.chart.difficulty.id,this.duckDepthAt(i));
  }
  setEyeHeight(eye:number,time=this.time){
    if(!Number.isFinite(eye)||eye<=0||Math.abs(eye-this.eye)<1e-6)return;
    this.relayout(eye,this.orbHeightCm,this.layoutDepth,time);
  }
  setOrbHeight(offsetCm:number,time=this.time){
    const next=readOrbHeightCm(offsetCm);
    if(next!==this.orbHeightCm)this.relayout(this.eye,next,this.layoutDepth,time);
  }
  setDuckDepth(depth:DuckDepth,time=this.time){
    if(depth!==this.layoutDepth)this.relayout(this.eye,this.orbHeightCm,depth,time);
  }
  private relayout(eye:number,offsetCm:number,depth:DuckDepth,time:number){
    let start=this.first;
    // Keep the placement already shown to the player, including every beat of an active body cue.
    for(;start<this.chart.notes.length&&this.appearAt(start)<=time;start++){
      if(!this.punchPoints[start]&&!this.bodyReferences.has(start))this.bodyReferences.set(start,{eye:this.eye,depth:this.layoutDepth});
    }
    const points=modes[this.chart.mode??'boxing'].layout(this.chart.notes,eye,this.reach,this.orbScale,offsetCm,this.chart.difficulty.id,depth,this.bodyReferences,swordSpread(this.profile));
    for(let i=this.first;i<start;i++)if(this.punchPoints[i])points[i]=this.punchPoints[i];
    this.calibratedEye=eye;this.profile.orbHeightCm=offsetCm;this.profile.duckDepth=depth;this.layoutDepth=depth;
    if(this.chart.mode!=='sword')separateFlightLanes(this.chart.notes,points,eye,this.speed,this.chart.difficulty.id,depth,start,this.approach);
    this.punchPoints=points;
  }
  z(i:number,time=this.time,segmentOffset=0){
    const n=this.chart.notes[i];
    const arrivalZ=isHandNote(n)?this.beatAt(i):n.k==='guard'?GUARD_STRIKE_Z:0;
    return flightZ(arrivalZ,n.t+segmentOffset,time,this.speed,noteApproach(this.chart.notes,i,this.runLead,this.speed,this.flight));
  }
  reset(){
    this.pendingClangs.clear();
    for(const cut of this.activeCuts){cut.release();this.spareCuts.push(cut);}
    this.activeCuts.length=this.ordinal=this.lastImperfect=0;
    this.motionCalories=undefined;
    this.runLead=readFlightLead(this.profile.flightLead);
    const layout=prepareLayout(this.chart,this.profile,this.eye);
    this.punchPoints=layout.points;this.runSpeed=layout.speed;this.flight=layout.approach;this.layoutDepth=layout.depth;this.bodyReferences.clear();
    this.states.fill(0);this.contacts.fill(0);this.guardStep.fill(0);this.warned.fill(0);this.failed.fill(0);this.stats=new RunStats();this.calories.reset();this.first=this.deflects=this.consecutiveMiss=this.consecutivePerfect=0;this.time=this.bodyTime=-5;this.previousPose=createBodyPose();this.previousPose.hy=this.eye;this.events.emit('reset',{count:this.states.length,cutJudge:this.profile.cutJudge});this.hud();}
  beginMotionCalories(duration:number){this.motionCalories=new MotionEnergy(duration,this.profile.weight,this.eye);}
  result(duration:number){this.finishSwings();return this.stats.result(this.chart,this.profile,duration,this.motionCalories);}
  swing(time:number,speed:number){const i=this.stats.swing(time,speed);if(i>=0&&!this.motionCalories?.measured)this.calories.add(time,1,this.stats.swingSpeeds[i]);return i;}
  updateSwing(i:number,speed:number){const old=this.stats.swingSpeeds[i];this.stats.updateSwing(i,speed);const delta=this.stats.swingSpeeds[i]-old;if(delta&&!this.motionCalories?.measured)this.calories.add(this.stats.swingTimes[i],0,delta);}
  hud(duration=Math.min(this.time,this.chart.duration)){const h=this.hudValue;h.score=this.stats.score;h.combo=this.stats.combo;h.multiplier=multiplier(h.combo);h.progress=Math.max(0,Math.min(1,this.time/this.chart.duration));h.remaining=Math.max(0,this.chart.duration-Math.max(0,this.time));h.nextMultiplier=multiplierProgress(h.combo);h.energy=energyLevel(h.combo);const motion=this.motionCalories;h.calories=motion?.measured?motion.value(motion.elapsed):this.calories.value(duration);this.events.emit('state',h);}
  /** Advance follow-through once per XR frame, including frames with no more visible targets.
   * Poses use the XR clock. Event effects use the game clock, which can pause. */
  updateSwings(frameTime:number,now:number){
    const cuts=this.activeCuts;
    if(!cuts.length)return;
    let pending=0;
    for(let i=0;i<cuts.length;i++){
      const cut=cuts[i];
      if(cut.observe(frameTime))this.awardSwing(cut,now);
      else cuts[pending++]=cut;
    }
    if(pending!==cuts.length){cuts.length=pending;this.hud();}
  }
  finishSwings(){
    for(const i of this.pendingClangs.keys())this.settleClang(i);
    if(!this.activeCuts.length)return;
    for(const cut of this.activeCuts)this.awardSwing(cut,cut.hit.time);
    this.activeCuts.length=0;
    this.hud();
  }
  private awardSwing(cut:SwingCut,now:number){
    const s=this.stats,h=cut.hit,{pre,post,center,total}=cut.points();
    const accuracy=100*total/SWING_POINTS;
    const g=grade(accuracy);
    s.counts[g]++;s.raw+=accuracy;s.swingScore(pre,post,center);
    if(g!=='PERFECT')this.lastImperfect=Math.max(this.lastImperfect,cut.ordinal);
    this.consecutivePerfect=this.ordinal-this.lastImperfect;
    h.streak=Math.max(0,cut.ordinal-this.lastImperfect);
    h.grade=g;h.points=total*cut.multiplier;h.cutPoints=total;h.time=now;
    h.score=s.score+=h.points;
    this.events.emit('swingScore',h);
    cut.release();this.spareCuts.push(cut);
  }
  // A downswing can cross the next up arrow before the wrist turns. Resolve
  // the first bad contact only when this note would otherwise time out, after
  // both hands and any recoverable missing frame have had their last sweep.
  private settleClang(i:number){
    const pending=this.pendingClangs.get(i);
    if(!pending)return false;
    this.pendingClangs.delete(i);
    const n=this.chart.notes[i];
    if(n.k!=='slash'||this.states[i])return false;
    const {event,at,peak,angle}=pending;
    const {hand,x,y,z,vx,vy,vz}=event;
    event.time+=Math.max(0,this.time-at);
    this.trace?.(i,hand,hand===n.hand?'reverse':'wrong_hand',vx,vy,vz,at-n.t,x,y,z,peak,undefined,angle??null);
    this.deflects++;
    this.break(i,0,vx,vy,vz,event.time,true,false,z,true,hand,peak);
    this.events.emit('deflect',event);
    return true;
  }
  strikeBlade(i:number,hand:Hand,input:TrackedBlade,now:number){
    const n=this.chart.notes[i];
    const swing=this.profile.cutJudge!=='fitness';
    if(n.k!=='slash'||(!swing&&hand!==n.hand)||this.states[i]||input.pending||!input.count)return null;
    const q=input.current,p=input.count>1?input.previous:q;
    const x=this.x(i),y=this.y(i),z0=this.z(i,p.songTime),z1=this.z(i,q.songTime);
    const slot=i*2+Number(hand==='R'),radius=this.radiusAt(i),travel=z1-z0,contact=this.bladeSweep;
    const coreRadius=radius+BLADE_RADIUS;
    const cutDepth=hand===n.hand?CUT_DEPTH:0;
    // A long reach may touch an incoming bead beyond the normal play plane.
    // Do not pick up the next beat solely because two notes share a lane.
    const normalFront=windowStart(this.reach,radius,this.beatAt(i));
    const front=swing&&hand===n.hand?Math.min(normalFront,this.z(i,n.t-EARLY_REACH_TIME)):normalFront;
    const back0=z0-windowEnd(p.headZ),back1=z1-windowEnd(q.headZ);
    let lo=0,hi=1;
    if(z1<front||q.songTime<this.appearAt(i)||Math.min(back0,back1)>0)hi=-1;
    if(travel>0)lo=Math.max(lo,(front-z0)/travel,(this.appearAt(i)-p.songTime)/(q.songTime-p.songTime));
    if(back1>0&&back0<=0)hi=Math.min(hi,-back0/(back1-back0));
    if(back0>0&&back1<=0)lo=Math.max(lo,back0/(back0-back1));
    if(this.contacts[slot]&&!sweepBladeInto(p,p,x,y,z0,z0,coreRadius,contact,0,0))this.contacts[slot]=0;
    const outer=swing?goodRadius(radius,BLADE_RADIUS):coreRadius+SWORD_CUT_MARGIN;
    if(!sweepBladeInto(p,q,x,y,z0,z1,outer,contact,lo,hi,cutDepth)){
      this.contacts[slot]=0;this.trace?.(i,hand,'outside',0,0,0,0,x,y,z1);return null;
    }
    let at:number,z:number,angle:number|undefined,clang:boolean;
    let core=false,refined=false;
    for(;;){
      let {t,u}=contact;
      at=p.songTime+(q.songTime-p.songTime)*t;z=z0+travel*t;
      if(input.count<2){this.trace?.(i,hand,'tracking',0,0,0,at-n.t,x,y,z);return null;}
      if(swing){
        const m=this.motion;
        const measured=m.read(input,u,n);
        const reverse=measured&&m.angle>DIRECTION_LIMIT+1e-7;
        if(!core&&hand===n.hand&&(!measured||reverse)&&m.findStroke(input,n,x,y,z0,travel,coreRadius,contact,hi)){
          // Keep timing, direction, cut plane and score on the same material point.
          t=contact.t;u=contact.u;
          at=p.songTime+(q.songTime-p.songTime)*t;z=z0+travel*t;
          refined=true;
        }else if(!measured){
          if(!core&&hand===n.hand)this.trace?.(i,hand,'resting',0,0,0,at-n.t,x,y,z,m.speed);
          return null;
        }else if(!core&&(reverse||hand!==n.hand)){
          // A bad cut must reach the smaller core. Re-read the direction
          // there even if a different point was moving on the outer rim.
          const earliest=travel>0?Math.max(lo,(n.t-.055-p.songTime)/(q.songTime-p.songTime)):lo;
          if(!sweepBladeInto(p,q,x,y,z0,z1,badRadius(radius,BLADE_RADIUS),contact,earliest,hi))return null;
          core=true;continue;
        }
        angle=n.dir==='any'?undefined:m.angle;
        clang=hand!==n.hand||m.angle>DIRECTION_LIMIT+1e-7;
        if(!core&&!refined){
          // Use the extra reach across the cut plane, not along the approach.
          // An off-centre sweep can graze the rim without getting a head start
          // on centre hits. Reuse the pose scratch vectors in the XR loop.
          const base=this.bladeAxis.lerpVectors(p.base,q.base,t);
          const normal=this.bladeEnd.lerpVectors(p.tip,q.tip,t).sub(base)
            .cross(this.bladeOldPoint.set(m.dx,m.dy,m.dz)).normalize();
          const offset=Math.abs(normal.x*(x-base.x)+normal.y*(y-base.y)+normal.z*(z-base.z));
          const entry=entryRadius(radius,BLADE_RADIUS);
          if(offset<radius){
            const reach=entry+(outer-entry)*(offset/radius)**2;
            if(sweepBladeInto(p,q,x,y,z0,z1,reach,contact,t,hi,cutDepth)){
              refined=true;continue;
            }
            // A slanted stroke can enter and leave the rim without ever
            // reaching the centre. Wait for the normal entry while inside,
            // but keep the valid contact on exit. Dots have no direction
            // evidence to distinguish a graze from a neighbouring stack.
            if(n.dir==='any')return null;
            if(sweepBladeInto(p,q,x,y,z0,z1,outer,contact,hi,hi,cutDepth)){
              // A short tip cut can finish here instead of leaving the rim.
              // Require a directed stroke over the bead near the beat.
              if(contact.u!==1||Math.abs(q.songTime-n.t)>.045||m.angle>55||
                Math.hypot(m.dx,m.dy)<.009||Math.hypot(q.tip.x-x,q.tip.y-y)>radius)return null;
            }
            contact.t=t;contact.u=u;
          }
        }
        bladeMotion(input,u,t,this.bladePower);
        this.bladePower.dx=m.dx;this.bladePower.dy=m.dy;this.bladePower.dz=m.dz;
        this.bladePower.peak=Math.max(m.speed,this.bladePower.peak);
        this.bladeSpeed.speed=m.speed;this.bladeSpeed.recentPeak=0;
        break;
      }
      bladeContactMotion(input,u,t,this.bladeSpeed);
      const {speed,recentPeak}=this.bladeSpeed;
      const moving=speed>=ACTIVE_HAND_SPEED-1e-9||recentPeak>=CONTACT_MIN_SPEED-1e-9;
      if(moving){
        bladeMotion(input,u,t,this.bladePower);
        angle=cutAngle(n,this.bladePower.dx,this.bladePower.dy);
        clang=angle!==undefined&&angle-SWORD_BLOCK_ANGLE>1e-9;
        if(!clang)break;
      }
      const m=this.motion;
      if((!moving&&m.read(input,u,n)&&m.angle<=DIRECTION_LIMIT)||
        (!core&&m.findStroke(input,n,x,y,z0,travel,coreRadius,contact,hi))){
        at=p.songTime+(q.songTime-p.songTime)*contact.t;z=z0+travel*contact.t;
        this.bladePower.dx=m.dx;this.bladePower.dy=m.dy;this.bladePower.dz=m.dz;
        this.bladePower.peak=this.bladeSpeed.speed=m.speed;
        angle=n.dir==='any'?undefined:m.angle;
        clang=false;break;
      }
      if(!moving){
        this.trace?.(i,hand,speed||recentPeak?'slow':'resting',0,0,0,at-n.t,x,y,z,Math.max(speed,recentPeak));
        return null;
      }
      clang=true;
      if(core)break;
      if(!sweepBladeInto(p,q,x,y,z0,z1,coreRadius,contact,lo,hi))return null;
      core=true;
    }
    if(clang&&(this.contacts[slot]||this.pendingClangs.has(i)))return null;
    const {t,u}=contact,{peak,dx,dy,dz}=this.bladePower,{speed,recentPeak}=this.bladeSpeed;
    const factor=peak/(Math.hypot(dx,dy,dz)||1),vx=dx*factor,vy=dy*factor,vz=dz*factor;
    const defer=clang&&swing&&input!==this.preview?.input;
    if(!defer)this.trace?.(i,hand,hand!==n.hand?'wrong_hand':clang?'reverse':'hit',vx,vy,vz,at-n.t,x,y,z,Math.max(speed,recentPeak),undefined,angle??null);
    const cut=this.bladeContact??={note:n,scale:1,point:new Vector3(),normal:new Vector3(),path:new Vector3()};
    const {point,path,normal}=cut;
    cut.note=n;cut.scale=this.scaleAt(i);
    const base=this.bladeAxis.lerpVectors(p.base,q.base,t),tip=this.bladeEnd.lerpVectors(p.tip,q.tip,t);
    point.lerpVectors(base,tip,u);
    path.lerpVectors(q.base,q.tip,u).sub(this.bladeOldPoint.lerpVectors(p.base,p.tip,u));
    if(swing)path.set(dx,dy,dz);
    normal.subVectors(tip,base).cross(path).normalize();
    if(normal.lengthSq()<.01)normal.set(dy,-dx,0).normalize();
    if(normal.lengthSq()<.01){const [ax,ay]=cutAxes[n.dir];normal.set(ay,-ax,0).normalize();}
    const ox=point.x-x,oy=point.y-y,oz=point.z-z;
    const distance=Math.hypot(ox,oy,oz),effectRadius=clang?radius:.8*radius;
    if(distance>effectRadius){
      const scale=effectRadius/distance;
      point.set(x+ox*scale,y+oy*scale,z+oz*scale);
    }
    if(defer){
      this.pendingClangs.set(i,{at,peak,angle,event:{kind:'clang',metal:true,index:i,hand,time:now,x,y,z,vx,vy,vz,
        cut:{note:n,scale:cut.scale,point:point.clone(),normal:normal.clone(),path:path.clone()}}});
      return null;
    }
    if(clang){
      this.contacts[slot]=1;this.deflects++;
      const e=this.clangValue;e.index=i;e.hand=hand;e.x=x;e.y=y;e.z=z;e.vx=vx;e.vy=vy;e.vz=vz;e.time=now;e.cut=cut;
      if(swing)this.break(i,0,vx,vy,vz,now,true,false,z,true,hand,peak);
      this.events.emit('deflect',e);return -1;
    }
    if(swing){
      const rating=this.spareCuts.pop()??new SwingCut();
      const offset=normal.x*ox+normal.y*oy+normal.z*oz;
      const {pre,center}=rating.start(input,t,tip.sub(base),normal,offset,radius);
      // Give sound, haptics and particles on contact. Only the settled score
      // reaches the HUD and results. POWER stays an exercise diagnostic.
      this.break(i,(pre+center)*100/85,vx,vy,vz,now,false,false,z,true,hand,peak,cut,rating);
      return this.hitValue;
    }
    this.break(i,timedPunchScore(at-n.t),vx,vy,vz,now,false,false,z,true,hand,peak,cut);
    return this.hitValue;
  }

  private preview?:{stroke:PreviewStroke;input:TrackedBlade};
  /** Desktop rehearsal uses the same paired poses and sweep judge as XR. */
  syntheticCut(i:number,hand:Hand,now:number,speed=readCutSpeed(this.profile.cutSpeed),at=this.chart.notes[i].t){
    const n=this.chart.notes[i];if(n.k!=='slash'||(hand!==n.hand&&this.profile.cutJudge==='fitness')||!Number.isFinite(speed)||speed<=0)return null;
    const {stroke,input}=this.preview??={stroke:new PreviewStroke(),input:new TrackedBlade()};
    input.reset();
    const x=this.x(i),y=this.y(i),z=this.z(i,at);
    const length=this.profile.bladeLength??1;
    if(this.profile.cutJudge!=='fitness'){
      const outer=entryRadius(this.radiusAt(i),BLADE_RADIUS);
      const lever=Math.sqrt(Math.max(.01,(.74*length)**2-outer**2));
      let hit:HitEvent|-1|null=null;
      const step=Math.PI/24;
      // Freeze the target at the keyboard tap and run a real, sampled arc.
      for(let frame=-15;frame<=9;frame++){
        const angle=step*frame;
        stroke.swing(n,x,y,z,length,outer,angle);
        const clock=now+angle*lever/speed;
        input.sample(stroke.base,stroke.tip,clock,at,this.head.z);
        if(!hit)hit=this.strikeBlade(i,hand,input,now);
        if(hit===-1)return hit;
        if(hit)this.updateSwings(clock,now);
      }
      this.finishSwings();
      return hit;
    }
    const distance=this.radiusAt(i)+.03;
    for(const delta of [-.025,0,.025]){
      stroke.place(n,hand,x,y,z,this.eye,length,distance,SWORD_FEEDBACK_SPEED,delta);
      // The demo keeps the same poses and song times while simulating the selected power.
      input.sample(stroke.base,stroke.tip,now+delta*SWORD_FEEDBACK_SPEED/speed,at+delta,this.head.z);
      const result=this.strikeBlade(i,hand,input,now);
      if(result!==null)return result;
    }
    return null;
  }
  strikeTracked(i:number,hand:Hand,input:TrackedHand,now:number){
    const {pose:v,fromSongTime:previousTime,fromHeadZ}=input;
    const sampleTime=v.sampleTime;
    if(input.pending||sampleTime===undefined)return null;
    const n=this.chart.notes[i];if(this.states[i]||n.k!=='punch')return null;
    const contact=i*2+Number(hand==='R');
    if(this.contacts[contact]===REAR_PASS_ENDED){
      if(this.rearContacts[contact*REAR_CONTACT_STRIDE]===sampleTime)return null;
      this.contacts[contact]=0;
    }
    const radius=this.radiusAt(i),fist=this.fistRadius,beat=this.beatAt(i);
    const x=this.x(i),y=this.y(i),z=this.z(i),z0=this.z(i,previousTime);
    const depth=n.dir==='F'?0:SWEEP_DEPTH_TOLERANCE;
    const rx=v.hasPrevious?v.px-x:v.x-x,ry=v.hasPrevious?v.py-y:v.y-y,rz=v.hasPrevious?v.pz-z0:v.z-z;
    const dx=v.x-x-rx,dy=v.y-y-ry,dz=v.z-z-rz;
    // Clip both ends BEFORE solving the sweep. The head and note may cross
    // the late boundary in the same frame as the knuckles cross the face.
    const front=windowStart(this.reach,radius,beat),travel=z-z0;
    const back0=z0-windowEnd(fromHeadZ),back1=z-windowEnd(this.head.z);
    let lo=0,hi=1;
    if(z<front||this.time<previousTime||this.time<this.appearAt(i))hi=-1;
    else if(travel>0)lo=Math.max(0,(front-z0)/travel,(this.appearAt(i)-previousTime)/(this.time-previousTime));
    if(back0>0&&back1>0)hi=-1;
    else if(back1>0)hi=Math.min(hi,-back0/(back1-back0));
    else if(back0>0)lo=Math.max(lo,back0/(back0-back1));
    if(!v.hasPrevious)lo=1;
    const {vx,vy,vz}=v;
    const near=lo<=hi?sweepContact(rx,ry,rz,dx,dy,dz,z0,z,this.reach,radius,beat,undefined,fist,true,depth,lo,hi):null;
    if(near===null){
      const ended=this.finishPunchPass(i,hand,now);
      this.trace?.(i,hand,'outside',vx,vy,vz,0,x,y,z);
      return ended;
    }
    let ended:-1|null=null;
    if(v.hasPrevious&&(lo>0||Math.hypot(rx,ry,capsuleNormalZ(rz,depth))>radius+fist+1e-9)){
      ended=this.finishPunchPass(i,hand,now);
    }
    // All course housings use the same axis. Clip the overlap against its equator.
    const shape=strikeFaceAxis('core',n.dir,-x,this.punchEyeAt(i)-y,-(z0+travel*near),this.sweepAxis,-beat);
    let result=this.strikeTrackedAt(i,hand,input,now,near,x,y,z0,travel,depth,shape);
    if(result===null&&!withinFrontHalf(shape,rx+dx*near,ry+dy*near,capsuleNormalZ(rz+dz*near,depth))){
      const frontAt=sweepContact(rx,ry,rz,dx,dy,dz,z0,z,this.reach,radius,beat,shape,fist,true,depth,near,hi,true);
      if(frontAt!==null)result=this.strikeTrackedAt(i,hand,input,now,frontAt,x,y,z0,travel,depth,shape);
    }
    if(result!==null&&result!==-1)return this.hitValue;
    if(hi<1||Math.hypot(rx+dx,ry+dy,capsuleNormalZ(rz+dz,depth))>radius+fist+1e-9){
      const deflected=this.finishPunchPass(i,hand,now);
      if(deflected===-1){
        ended=deflected;
        // A single sweep can enter and exit. Rejudging that sample cannot replay it.
        this.contacts[contact]=REAR_PASS_ENDED;
        this.rearContacts[contact*REAR_CONTACT_STRIDE]=sampleTime;
      }
      this.trace?.(i,hand,'outside',vx,vy,vz,0,x,y,z);
    }
    return result??ended;
  }
  private strikeTrackedAt(i:number,hand:Hand,input:TrackedHand,now:number,t:number,x:number,y:number,z0:number,travel:number,depth:number,shape:Point3){
    const {pose:v,fromSongTime:previousTime,fromHeadZ,power,motion}=input;
    const at=previousTime+(this.time-previousTime)*t,cz=z0+travel*t;
    const nx=(v.hasPrevious?v.px+(v.x-v.px)*t:v.x)-x;
    const ny=(v.hasPrevious?v.py+(v.y-v.py)*t:v.y)-y;
    const nz=capsuleNormalZ((v.hasPrevious?v.pz+(v.z-v.pz)*t:v.z)-cz,depth);
    const elapsed=(v.sampleTime??now)-v.previousTime;
    if(!v.hasPrevious||elapsed<=0){
      const slot=i*2+Number(hand==='R');
      if(this.contacts[slot]!==WRONG_HAND_CONTACT&&withinFrontHalf(shape,nx,ny,nz))this.contacts[slot]=FRONT_CONTACT;
      this.trace?.(i,hand,'tracking',0,0,0,at-this.chart.notes[i].t,x,y,cz);return null;
    }
    const poseTime=v.previousTime+elapsed*t;
    const peak=power.peakAt(poseTime);
    const head=this.contactHead;
    head.x=this.head.x;head.y=this.head.y;head.z=fromHeadZ+(this.head.z-fromHeadZ)*t;
    return this.strike(i,hand,Math.hypot(nx,ny,nz),v.vx,v.vy,v.vz,now,cz,nx,ny,nz,x,y,head,shape,at,peak,motion,poseTime);
  }
  strike(i:number,hand:Hand,distance:number,vx:number,vy:number,vz:number,now:number,contactZ=this.z(i),nx=0,ny=0,nz=this.radiusAt(i),cx=this.x(i),cy=this.y(i),eye=this.head,shapeAxis?:Point3,sampleTime=this.time,peakSpeed=Math.hypot(vx,vy,vz),motion?:PunchMotionHistory,motionTime=now){
    const n=this.chart.notes[i];if(this.states[i]||n.k!=='punch')return null;
    const radius=this.radiusAt(i),fist=this.fistRadius,contact=i*2+Number(hand==='R');
    if(distance>fist+radius+1e-9||contactZ>windowEnd(eye.z)+1e-9||contactZ<windowStart(this.reach,radius,this.beatAt(i))-1e-9){
      return this.finishPunchPass(i,hand,now);
    }
    if(this.contacts[contact]===WRONG_HAND_CONTACT)return null;
    const axis=shapeAxis??strikeFaceAxis('core',n.dir,-cx,this.punchEyeAt(i)-cy,-contactZ,this.contactAxis,-this.beatAt(i));
    const front=withinFrontHalf(axis,nx,ny,nz);
    if(!front&&hand===n.hand&&this.contacts[contact])return null;
    if(front)this.contacts[contact]=FRONT_CONTACT;
    motion?.measure(motionTime,axis);
    const speed=motion?.currentSpeed??Math.hypot(vx,vy,vz),offset=sampleTime-n.t;
    const backward=motion?.backwardSpeed??vz;
    const faceInward=motion?.currentInward??-(vx*axis.x+vy*axis.y+vz*axis.z);
    const active=motion?.active??(speed>=ACTIVE_HAND_SPEED-1e-9);
    const contactPeak=motion?.recentPeak??speed;
    const direction=motion?.direction;
    const hasDirection=direction?!!(direction.x||direction.y||direction.z):speed>1e-9;
    const ux=direction?.x??vx/(speed||1),uy=direction?.y??vy/(speed||1),uz=direction?.z??vz/(speed||1);
    const incidence=this.trace&&hasDirection?Math.acos(Math.max(-1,Math.min(1,-(ux*axis.x+uy*axis.y+uz*axis.z))))*180/Math.PI:undefined;
    if(motion){
      if(hasDirection){vx=speed*ux;vy=speed*uy;vz=speed*uz;}
      else{
        // An unresolved direction uses the contact normal as a frontal impact.
        const length=Math.hypot(nx,ny,nz);
        if(length>1e-9){const scale=-speed/length;vx=nx*scale;vy=ny*scale;vz=nz*scale;}
        else{vx=-speed*axis.x;vy=-speed*axis.y;vz=-speed*axis.z;}
      }
    }
    let reason:ContactReason|undefined;
    if(!active)reason='resting';
    else if(front&&backward>=PULLBACK_SPEED-1e-9&&faceInward<=-PULLBACK_SPEED+1e-9&&!motion?.recentInward)reason='outward';
    else if(contactPeak<CONTACT_MIN_SPEED-1e-9&&(speed<ACTIVE_HAND_SPEED-1e-9||(front&&faceInward< -1e-9)))reason='slow';
    else if(hand!==n.hand)reason='wrong_hand';
    else if(!front)reason='face';
    if(reason){
      if(reason==='face'){
        if(!this.contacts[contact]){
          this.contacts[contact]=REAR_CONTACT;
          // Save the first eligible rear contact for the trace and effect on exit.
          const data=this.rearContacts,base=contact*REAR_CONTACT_STRIDE;
          data[base]=vx;data[base+1]=vy;data[base+2]=vz;data[base+3]=offset;
          data[base+4]=cx;data[base+5]=cy;data[base+6]=contactZ;
          data[base+7]=nx;data[base+8]=ny;data[base+9]=nz;
          data[base+10]=speed;data[base+11]=incidence??NaN;
        }
        return null;
      }
      this.trace?.(i,hand,reason,vx,vy,vz,offset,cx,cy,contactZ,speed,incidence);
      if(reason!=='wrong_hand')return null;
      this.contacts[contact]=WRONG_HAND_CONTACT;
      return this.punchDeflect(i,hand,now,false,cx,cy,contactZ,nx,ny,nz,vx,vy,vz);
    }
    this.trace?.(i,hand,'hit',vx,vy,vz,offset,cx,cy,contactZ,speed,incidence);
    const timing=timedPunchScore(sampleTime-n.t);
    this.break(i,timing,vx,vy,vz,now,false,false,contactZ,true,hand,peakSpeed);
    return timing*powerMultiplier(punchPower(peakSpeed,readPowerSpeed(this.profile.powerSpeed)));
  }
  private finishPunchPass(i:number,hand:Hand,now:number){
    const slot=i*2+Number(hand==='R'),state=this.contacts[slot];
    this.contacts[slot]=0;
    if(state!==REAR_CONTACT)return null;
    const data=this.rearContacts,base=slot*REAR_CONTACT_STRIDE;
    const vx=data[base],vy=data[base+1],vz=data[base+2],x=data[base+4],y=data[base+5],z=data[base+6];
    const incidence=data[base+11];
    this.trace?.(i,hand,'face',vx,vy,vz,data[base+3],x,y,z,data[base+10],Number.isNaN(incidence)?undefined:incidence);
    return this.punchDeflect(i,hand,now,true,x,y,z,data[base+7],data[base+8],data[base+9],vx,vy,vz);
  }
  private punchDeflect(i:number,hand:Hand,now:number,metal:boolean,x:number,y:number,z:number,nx:number,ny:number,nz:number,vx:number,vy:number,vz:number){
    const radius=this.radiusAt(i),length=Math.hypot(nx,ny,nz)||1;
    const bounce=this.bounceValue;
    bounce.normal.x=nx/length;bounce.normal.y=ny/length;bounce.normal.z=nz/length;
    bounce.index=i;bounce.hand=hand;bounce.time=now;bounce.metal=metal;
    bounce.x=x+radius*bounce.normal.x;bounce.y=y+radius*bounce.normal.y;bounce.z=z+radius*bounce.normal.z;
    bounce.vx=vx;bounce.vy=vy;bounce.vz=vz;
    this.deflects++;
    this.events.emit('deflect',bounce);
    return -1 as const;
  }
  break(i:number,score:number,vx:number,vy:number,vz:number,now:number,miss=false,atBeat=false,contactZ=this.z(i),terminal=true,hand?:Hand,peakSpeed=Math.hypot(vx,vy,vz),cut?:BladeContact,rating?:SwingCut){
    if(this.pendingClangs.size)this.pendingClangs.delete(i);
    if(this.states[i])return;const n=this.chart.notes[i],s=this.stats,g=miss?'MISS':grade(score),oldCombo=s.combo,oldEnergy=energyLevel(s.combo);
    if(terminal&&n.k==='punch'){
      if(miss){this.finishPunchPass(i,'L',now);this.finishPunchPass(i,'R',now);}
      else{this.contacts[i*2]=0;this.contacts[i*2+1]=0;}
    }
    if(miss)this.failed[i]=1;if(terminal)this.states[i]=this.failed[i]?2:1;
    this.ordinal++;
    if(!rating){
      s.counts[g]++;s.raw+=score;
      if(g!=='PERFECT')this.lastImperfect=this.ordinal;
    }
    if(miss){s.combo=0;this.consecutiveMiss++;this.consecutivePerfect=0;}else{s.combo++;this.consecutiveMiss=0;if(!rating)this.consecutivePerfect=g==='PERFECT'?this.consecutivePerfect+1:0;s.maxCombo=Math.max(s.maxCombo,s.combo);}
    const punch=isHandNote(n)&&!miss;
    const power=punch?punchPower(peakSpeed,n.k==='slash'?readCutSpeed(this.profile.cutSpeed):readPowerSpeed(this.profile.powerSpeed)):0;
    if(punch)s.punchPower(power);
    const points=rating?0:score*(punch?powerMultiplier(power):1)*multiplier(s.combo);
    s.score+=points;const h=this.hitValue;h.index=i;h.noteKind=n.k;h.x=isHandNote(n)?this.x(i):0;h.y=isHandNote(n)?this.y(i):this.bodyEyeAt(i)-.35;h.z=isHandNote(n)?(atBeat?this.beatAt(i):contactZ):-.7;h.vx=vx;h.vy=vy;h.vz=vz;h.hand=hand??(isHandNote(n)?n.hand:'L');h.grade=g;h.points=points;h.score=s.score;h.speed=punch||n.k==='slash'&&miss&&hand?peakSpeed:0;h.power=power/100;h.streak=this.consecutivePerfect;h.time=now;
    // Timed-out notes have no contacting hand. Clear the field on every hit
    // because listeners receive a reused payload and a later settled cut.
    h.badCut=n.k==='slash'&&miss&&hand?(hand===n.hand?'direction':'hand'):undefined;
    h.pendingSwing=!!rating;
    if(cut||h.cut)h.cut=cut;
    if(rating){
      h.streak=0;
      rating.multiplier=multiplier(s.combo);
      rating.ordinal=this.ordinal;
      Object.assign(rating.hit,h);
      rating.hit.pendingSwing=false;rating.hit.cut=undefined;
      this.activeCuts.push(rating);
    }
    this.events.emit('hit',h);
    if(miss){const m=this.missValue;m.index=i;m.noteKind=n.k;m.time=now;this.events.emit('miss',m);if(oldCombo){this.breakValue.combo=oldCombo;this.breakValue.time=now;this.events.emit('comboBreak',this.breakValue);}}
    const energy=energyLevel(s.combo);if(energy!==oldEnergy){const e=this.energyValue;e.level=energy;e.previous=oldEnergy;e.time=now;this.events.emit('energy',e);}this.hud();return g;
  }
  advance(time:number,now:number,automatic:boolean,onHit:(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>void,deferMiss=false){
    this.time=time;
    for(let i=this.first;i<this.states.length;i++){const n=this.chart.notes[i];if(time<this.appearAt(i))break;if(this.states[i]||!isHandNote(n))continue;
      if(automatic&&n.t<=time){const d=n.k==='slash'?[...cutAxes[n.dir],0]:DIRECTIONS[n.dir],v=n.k==='slash'?readCutSpeed(this.profile.cutSpeed):readPowerSpeed(this.profile.powerSpeed);onHit(i,100,d[0]*v,d[1]*v,d[2]*v,false);}
      else if(!deferMiss&&this.punchPassed(i)&&!this.settleClang(i))onHit(i,0,0,0,0,true);}
    this.prune();
  }
  private punchPassed(i:number){return this.z(i)>windowEnd(this.head.z)+1e-9;}
  resolveMisses(onHit:(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>void,hands?:readonly Pick<TrackedHand,'pending'|'songTime'|'headZ'>[]){
    for(let i=this.first;i<this.states.length;i++){
      const n=this.chart.notes[i];if(this.time<this.appearAt(i))break;
      if(!isHandNote(n)||this.states[i]||!this.punchPassed(i))continue;
      const hand=hands?.[Number(n.hand==='R')];
      if(hand?.pending&&this.time-hand.songTime<.15&&this.z(i,hand.songTime)<=windowEnd(hand.headZ))continue;
      if(n.k==='slash'&&this.settleClang(i))continue;
      if(n.k==='slash'&&hand&&('count' in hand && !hand.count || hand.pending))this.trace?.(i,n.hand,'tracking',0,0,0,this.time-n.t,this.x(i),this.y(i),this.z(i));
      onHit(i,0,0,0,0,true);
    }
    this.prune();
  }
  private prune(){while(this.first<this.states.length&&this.states[this.first])this.first++;}
  syncPose(current:BodyPose){
    this.bodyTime=this.time;
    for(const key of poseKeys)this.previousPose[key]=current[key];
    this.previousPose.leftTracked=current.leftTracked;this.previousPose.rightTracked=current.rightTracked;
  }
  private sample(i:number,n:BodyNote,t:number,current:BodyPose,automatic:boolean){
    const p=this.pose;if(automatic){virtualBodyPose(n,t,this.bodyEyeAt(i,t),p,this.chart.difficulty.id,this.duckDepthAt(i));return p;}
    const u=this.time>this.bodyTime?Math.max(0,Math.min(1,(t-this.bodyTime)/(this.time-this.bodyTime))):1;
    for(const key of poseKeys)p[key]=this.previousPose[key]+(current[key]-this.previousPose[key])*u;
    p.leftTracked=current.leftTracked;p.rightTracked=current.rightTracked;return p;
  }
  private awardBody(i:number,score:number,now:number,terminal=true){const n=this.chart.notes[i];if(isHandNote(n))return;score=score>=99.9999?100:score;const units=bodyUnits(n.k,n.k==='squat'?n.len:0);this.stats.body(n.k,this.time,units,score,n.k==='squat'?n.len:0);if(score>=0&&!this.motionCalories?.measured)this.calories.add(this.time,Math.fround(units),0,Math.fround(units)*Math.fround(Math.max(.6,score/100)));this.break(i,Math.max(0,score),0,0,0,now,score<0,false,-.7,terminal);}
  advanceBodies(time:number,now:number,current:BodyPose,automatic=false){
    this.time=time;const old=this.bodyTime;
    for(let i=this.first;i<this.states.length;i++){const n=this.chart.notes[i];if(time<this.appearAt(i))break;if(isHandNote(n)||this.states[i])continue;
      if(!this.warned[i]&&time>=n.t-1.6&&time<=n.t){this.warned[i]=1;this.warningValue.kind=n.k;
        this.warningValue.side=dodgeSide(n);
        this.warningValue.time=now;this.events.emit('bodyWarning',this.warningValue);}
      if(n.k==='guard'){
        while(this.guardStep[i]<n.count&&time>=n.t+this.guardStep[i]*n.interval){const at=n.t+this.guardStep[i]*n.interval,p=this.sample(i,n,at,current,automatic);this.guardStep[i]++;this.awardBody(i,judgeGuard(p),now,this.guardStep[i]===n.count);}
        if(this.guardStep[i]===n.count&&!this.failed[i]){this.completeValue.index=i;this.completeValue.time=now;this.events.emit('guardComplete',this.completeValue);}
      }else{
        const eye=this.bodyEyeAt(i),depth=this.duckDepthAt(i);
        const pose=automatic?this.sample(i,n,n.t,current,true):current;
        const result=sweepDodge(n,old,time,automatic?pose:this.previousPose,pose,this.speed,eye,this.chart.difficulty.id,depth);
        if(result.blocked)this.failed[i]=1;
        if(result.passed)this.awardBody(i,this.failed[i]?-1:100,now);
      }
    }
    for(const key of poseKeys)this.previousPose[key]=current[key];this.previousPose.leftTracked=current.leftTracked;this.previousPose.rightTracked=current.rightTracked;this.bodyTime=time;this.prune();
  }
}
