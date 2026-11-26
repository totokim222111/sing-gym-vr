import type { Chart,Hand,Profile,BodyNote } from './types';
import { GameEvents,energyLevel,multiplierProgress } from './events';
import type { FistHistory,Point3 } from './judge';
import type { GameEventMap,HitEvent } from './events';
import { capsuleNormalZ,CONTACT_MIN_SPEED,DIRECTIONS,grade,multiplier,strikeFaceAxis,SWEEP_DEPTH_TOLERANCE,sweepContact,timedPunchScore,windowEnd,withinCoreDepth,withinOpening } from './judge';
import { fistRadius } from './gloveCalibration';
import { resolveOrbSpeed } from './punchSpeed';
import { powerMultiplier,punchPower,readPowerSpeed,type ControllerPowerHistory } from './punchPower';
import { RunStats } from './results';
import { CaloriesLive } from './caloriesLive';
import { MotionEnergy } from './motionEnergy';
import { layoutPunches,orbRadius,readOrbHeightCm,DEFAULT_ORB_SCALE } from './punchLayout';
import { flightZ,noteFlightLead,readFlightLead } from './trajectory';
import { separateFlightLanes } from './flightVisibility';
import { fallbackEye,readDuckDepth,type DuckDepth } from './playerHeight';
import { bodyFlightY,GUARD_STRIKE_Z,bodyUnits,createBodyPose,dodgeSide,judgeGuard,squatLine,sweepDodge,virtualBodyPose,weaveLine } from './bodyJudge';
import type { BodyPose } from './bodyJudge';
const poseKeys=['hx','hy','hz','lx','ly','lz','rx','ry','rz','leftSpeed','rightSpeed'] as const;
const WITHDRAW_MARGIN=.02;
export type PreparedLayout = {
  eye:number;
  points:ReturnType<typeof layoutPunches>;
  speed:number;
  depth:DuckDepth;
  // The preparation worker still accepts arc-table transfer buffers.
  paths: {cumulative:Float64Array<ArrayBuffer>;tangents:Float64Array<ArrayBuffer>}[];
};
export function prepareLayout(chart:Chart,profile:Profile,eye:number):PreparedLayout {
  const reach=profile.reach||.44*((profile.height||170)/100);
  const speed=resolveOrbSpeed(chart.bpm,profile.orbSpeedMode,profile.orbSpeed);
  const depth=readDuckDepth(profile.duckDepth);
  const difficulty=chart.difficulty?.id??'normal';
  const points=layoutPunches(chart.notes,eye,reach,profile.orbScale??DEFAULT_ORB_SCALE,readOrbHeightCm(profile.orbHeightCm),difficulty,depth);
  separateFlightLanes(chart.notes,points,eye,speed,difficulty,depth,0,readFlightLead(profile.flightLead));
  return {eye,points,speed,depth,paths:[]};
}
export class GameEngine {
  states:Uint8Array;contacts:Uint8Array;deflectAt:Float64Array;guardStep:Uint8Array;
  stats=new RunStats();first=0;time=-5;deflects=0;consecutiveMiss=0;consecutivePerfect=0;
  private hudValue={score:0,combo:0,multiplier:1,progress:0,nextMultiplier:0,energy:0,calories:0,remaining:0};
  private readonly calories:CaloriesLive;
  motionCalories?:MotionEnergy;
  private punchPoints:ReturnType<typeof layoutPunches>;
  private runSpeed:number;
  private calibratedEye?:number;
  private readonly bodyReferences=new Map<number,{eye:number;depth:DuckDepth}>();
  private layoutDepth:DuckDepth;
  readonly head={x:0,y:1.6,z:0};
  private readonly contactAxis={x:0,y:0,z:1};
  private readonly sweepAxis={x:0,y:0,z:1};
  private readonly contactHead={x:0,y:0,z:0};
  get core(){return (this.profile.housing??'core')==='core';}
  get fistRadius(){return fistRadius(this.profile.height?this.height:this.eye/.936,this.profile.gloveSize);}
  get speed(){return this.runSpeed;}
  private runLead:number;
  get approach(){return this.runLead;}
  private hitValue:HitEvent={index:0,noteKind:'punch',x:0,y:0,z:0,vx:0,vy:0,vz:0,hand:'L',grade:'MISS',points:0,score:0,power:0,speed:0,streak:0,time:0};
  private bounceValue={index:0,vx:0,vy:0,vz:0,hand:'L' as Hand,time:0,x:0,y:0,z:0,metal:false,normal:{x:0,y:0,z:0}};
  private breakValue={combo:0,time:0};private energyValue={level:0,previous:0,time:0};private missValue={index:0,noteKind:'punch',time:0};
  private warningValue:GameEventMap['bodyWarning']={kind:'squat',time:0};private completeValue={index:0,time:0};
  private warned:Uint8Array;private failed:Uint8Array;
  private bodyTime=-5;private previousPose=createBodyPose();private pose=createBodyPose();
  constructor(readonly chart:Chart,readonly profile:Profile,readonly events:GameEvents,layout?:PreparedLayout){
    this.runLead=readFlightLead(profile.flightLead);
    this.calories=new CaloriesLive(chart.duration,profile);
    if(layout)this.calibratedEye=layout.eye;
    if(!layout||layout.depth!==readDuckDepth(profile.duckDepth))layout=prepareLayout(chart,profile,this.eye);
    this.punchPoints=layout.points;this.runSpeed=layout.speed;this.layoutDepth=layout.depth;
    const n=chart.notes.length;this.states=new Uint8Array(n);this.contacts=new Uint8Array(n*2);this.deflectAt=new Float64Array(n*2).fill(-100);this.guardStep=new Uint8Array(n);this.warned=new Uint8Array(n);this.failed=new Uint8Array(n);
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
  radiusAt(i:number,time=this.time){return orbRadius(this.scaleAt(i,time));}
  leadFor(i:number){return noteFlightLead(this.chart.notes,i,this.runLead);}
  // Opening notes whose lead is extended all appear at zero, keeping this in chart order.
  appearAt(i:number){return this.chart.notes[i].t-this.leadFor(i);}
  x(i:number,_time=this.time){
    const note=this.chart.notes[i];
    return note.k==='punch'?this.punchPoints[i]!.x:0;
  }
  y(i:number,_time=this.time){
    const note=this.chart.notes[i];
    return note.k==='punch'?this.punchPoints[i]!.y:bodyFlightY(note,this.bodyEyeAt(i),this.chart.difficulty.id,this.duckDepthAt(i));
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
    const points=layoutPunches(this.chart.notes,eye,this.reach,this.orbScale,offsetCm,this.chart.difficulty.id,depth,this.bodyReferences);
    for(let i=this.first;i<start;i++)if(this.punchPoints[i])points[i]=this.punchPoints[i];
    this.calibratedEye=eye;this.profile.orbHeightCm=offsetCm;this.profile.duckDepth=depth;this.layoutDepth=depth;
    separateFlightLanes(this.chart.notes,points,eye,this.speed,this.chart.difficulty.id,depth,start,this.approach);
    this.punchPoints=points;
  }
  z(i:number,time=this.time,segmentOffset=0){
    const n=this.chart.notes[i];
    const arrivalZ=n.k==='punch'?this.beatAt(i):n.k==='guard'?GUARD_STRIKE_Z:0;
    return flightZ(arrivalZ,n.t+segmentOffset,time,this.speed);
  }
  reset(){
    this.motionCalories=undefined;
    this.runLead=readFlightLead(this.profile.flightLead);
    const layout=prepareLayout(this.chart,this.profile,this.eye);
    this.punchPoints=layout.points;this.runSpeed=layout.speed;this.layoutDepth=layout.depth;this.bodyReferences.clear();
    this.states.fill(0);this.contacts.fill(0);this.deflectAt.fill(-100);this.guardStep.fill(0);this.warned.fill(0);this.failed.fill(0);this.stats=new RunStats();this.calories.reset();this.first=this.deflects=this.consecutiveMiss=this.consecutivePerfect=0;this.time=this.bodyTime=-5;this.previousPose=createBodyPose();this.previousPose.hy=this.eye;this.events.emit('reset',{count:this.states.length});this.hud();}
  beginMotionCalories(duration:number){this.motionCalories=new MotionEnergy(duration,this.profile.weight,this.eye);}
  result(duration:number){return this.stats.result(this.chart,this.profile,duration,this.motionCalories);}
  swing(time:number,speed:number){const i=this.stats.swing(time,speed);if(i>=0&&!this.motionCalories?.measured)this.calories.add(time,1,this.stats.swingSpeeds[i]);return i;}
  updateSwing(i:number,speed:number){const old=this.stats.swingSpeeds[i];this.stats.updateSwing(i,speed);const delta=this.stats.swingSpeeds[i]-old;if(delta&&!this.motionCalories?.measured)this.calories.add(this.stats.swingTimes[i],0,delta);}
  hud(duration=Math.min(this.time,this.chart.duration)){const h=this.hudValue;h.score=this.stats.score;h.combo=this.stats.combo;h.multiplier=multiplier(h.combo);h.progress=Math.max(0,Math.min(1,this.time/this.chart.duration));h.remaining=Math.max(0,this.chart.duration-Math.max(0,this.time));h.nextMultiplier=multiplierProgress(h.combo);h.energy=energyLevel(h.combo);const motion=this.motionCalories;h.calories=motion?.measured?motion.value(motion.elapsed):this.calories.value(duration);this.events.emit('state',h);}
  strikeTracked(i:number,hand:Hand,v:FistHistory,now:number,previousTime:number,previousHead:Point3,recoil:Point3,previousRecoil:Point3,power:ControllerPowerHistory){
    const n=this.chart.notes[i];if(this.states[i]||n.k!=='punch')return null;
    const halfDepth=n.dir==='F'?0:SWEEP_DEPTH_TOLERANCE;
    const radius=this.radiusAt(i),fist=this.fistRadius,beat=this.beatAt(i);
    const x=this.x(i)+recoil.x,y=this.y(i)+recoil.y,z=this.z(i)+recoil.z;
    let fraction:number|null=null,x0=x,y0=y,z0=z,dx=0,dy=0,dz=0;
    if(v.hasPrevious&&this.time>=previousTime&&this.time-previousTime<.15){
      x0=this.x(i,previousTime)+previousRecoil.x;y0=this.y(i,previousTime)+previousRecoil.y;z0=this.z(i,previousTime)+previousRecoil.z;
      dx=v.x-v.px-(x-x0);dy=v.y-v.py-(y-y0);dz=v.z-v.pz-(z-z0);
      if(this.core){
        strikeFaceAxis(this.profile.housing,n.dir,-(x0+x)*.5,
          this.punchEyeAt(i)-(y0+y)*.5,-(z0+z)*.5,this.sweepAxis,-beat);
      }
      fraction=sweepContact(v.px-x0,v.py-y0,v.pz-z0,dx,dy,dz,z0,z,this.reach,radius,beat,this.core?this.sweepAxis:undefined,fist,true,halfDepth);
    }
    const t=fraction??1;
    const nx=fraction===null?v.x-x:v.px-x0+dx*t;
    const ny=fraction===null?v.y-y:v.py-y0+dy*t;
    // Distance, face depth and opening all use the same nearest point on the segment.
    const nz=capsuleNormalZ(fraction===null?v.z-z:v.pz-z0+dz*t,halfDepth);
    const newContact=fraction!==null&&Math.hypot(v.px-x0,v.py-y0,capsuleNormalZ(v.pz-z0,halfDepth))>radius+fist+WITHDRAW_MARGIN;
    if(newContact||!v.hasPrevious)this.contacts[i*2+Number(hand==='R')]=0;
    const eye=this.contactHead;
    eye.x=previousHead.x+(this.head.x-previousHead.x)*t;
    eye.y=previousHead.y+(this.head.y-previousHead.y)*t;
    eye.z=previousHead.z+(this.head.z-previousHead.z)*t;
    const sampleTime=previousTime+(this.time-previousTime)*t;
    const peak=power.peakAt(v.previousTime+(now-v.previousTime)*t);
    // The longer contact volume can reach a fist that has just stopped while its secant still reads fast.
    let frameSpeed=Infinity;
    if(halfDepth){
      const elapsed=now-v.previousTime;
      frameSpeed=v.hasPrevious&&elapsed>0?Math.hypot(v.x-v.px,v.y-v.py,v.z-v.pz)/elapsed:0;
    }
    const result=this.strike(i,hand,Math.hypot(nx,ny,nz),v.vx,v.vy,v.vz,now,z0+(z-z0)*t,
      nx,ny,nz,x0+(x-x0)*t,y0+(y-y0)*t,eye,this.core&&fraction!==null?this.sweepAxis:undefined,sampleTime,peak,frameSpeed);
    return result===null||result===-1?result:this.hitValue;
  }
  /** Tracked contacts pass distance and normal relative to the nearest point on the hit shape. */
  strike(i:number,hand:Hand,distance:number,vx:number,vy:number,vz:number,now:number,contactZ=this.z(i),nx=0,ny=0,nz=this.radiusAt(i),cx=this.x(i),cy=this.y(i),eye=this.head,shapeAxis?:Point3,sampleTime=this.time,peakSpeed=Math.hypot(vx,vy,vz),frameSpeed=Infinity){
    const n=this.chart.notes[i];if(this.states[i]||n.k!=='punch')return null;
    const radius=this.radiusAt(i);
    const fist=this.fistRadius;
    const contact=i*2+(hand==='L'?0:1);
    if(distance>fist+radius+WITHDRAW_MARGIN){
      this.contacts[contact]=0;
      return null;
    }
    if(distance>fist+radius+1e-9||contactZ>windowEnd(eye.z)+1e-9||Math.min(Math.hypot(vx,vy,vz),frameSpeed)<CONTACT_MIN_SPEED-1e-9)return null;
    const axis=shapeAxis??strikeFaceAxis(this.profile.housing,n.dir,-cx,this.punchEyeAt(i)-cy,-contactZ,this.contactAxis,-this.beatAt(i));
    if(this.core&&!withinCoreDepth(axis,nx,ny,nz,radius,fist))return null;
    const previous=this.contacts[contact];
    // Metal stays metal until the fist withdraws.
    if(previous===2)return null;
    const hook=n.dir==='L'||n.dir==='R';
    const metal=!withinOpening(axis,nx,ny,nz,this.profile.contactMargin,this.core&&hook);
    if(metal||hand!==n.hand){
      const projection=radius/(Math.hypot(nx,ny,nz)||1);
      nx*=projection;ny*=projection;nz*=projection;
      if(previous)return null;
      if(metal)this.contacts[contact]=2;
      if(now-this.deflectAt[contact]<=.08)return null;
      this.contacts[contact]=metal?2:1;
      this.deflectAt[contact]=now;
      this.deflects++;
      const bounce=this.bounceValue;
      Object.assign(bounce.normal,{x:nx/radius,y:ny/radius,z:nz/radius});
      bounce.index=i;bounce.hand=hand;bounce.time=now;bounce.metal=metal;
      bounce.x=cx+nx;bounce.y=cy+ny;bounce.z=contactZ+nz;
      bounce.vx=vx;bounce.vy=vy;bounce.vz=vz;
      this.events.emit('deflect',bounce);
      return -1;
    }
    if(now-this.deflectAt[contact]<.08)return null;
    const timing=timedPunchScore(sampleTime-n.t);
    this.break(i,timing,vx,vy,vz,now,false,false,contactZ,true,hand,peakSpeed);
    return timing*powerMultiplier(punchPower(peakSpeed,readPowerSpeed(this.profile.powerSpeed)));
  }
  break(i:number,score:number,vx:number,vy:number,vz:number,now:number,miss=false,atBeat=false,contactZ=this.z(i),terminal=true,hand?:Hand,peakSpeed=Math.hypot(vx,vy,vz)){
    if(this.states[i])return;const n=this.chart.notes[i],s=this.stats,g=miss?'MISS':grade(score),oldCombo=s.combo,oldEnergy=energyLevel(s.combo);
    if(miss)this.failed[i]=1;if(terminal)this.states[i]=this.failed[i]?2:1;s.counts[g]++;s.raw+=score;
    if(miss){s.combo=0;this.consecutiveMiss++;this.consecutivePerfect=0;}else{s.combo++;this.consecutiveMiss=0;this.consecutivePerfect=g==='PERFECT'?this.consecutivePerfect+1:0;s.maxCombo=Math.max(s.maxCombo,s.combo);}
    const punch=n.k==='punch'&&!miss;
    const power=punch?punchPower(peakSpeed,readPowerSpeed(this.profile.powerSpeed)):0;
    if(punch)s.punchPower(power);
    const points=score*(punch?powerMultiplier(power):1)*multiplier(s.combo);
    s.score+=points;const h=this.hitValue;h.index=i;h.noteKind=n.k;h.x=n.k==='punch'?this.x(i):0;h.y=n.k==='punch'?this.y(i):this.bodyEyeAt(i)-.35;h.z=n.k==='punch'?(atBeat?this.beatAt(i):contactZ):-.7;h.vx=vx;h.vy=vy;h.vz=vz;h.hand=hand??(n.k==='punch'?n.hand:'L');h.grade=g;h.points=points;h.score=s.score;h.speed=punch?peakSpeed:0;h.power=power/100;h.streak=this.consecutivePerfect;h.time=now;
    this.events.emit('hit',h);
    if(miss){const m=this.missValue;m.index=i;m.noteKind=n.k;m.time=now;this.events.emit('miss',m);if(oldCombo){this.breakValue.combo=oldCombo;this.breakValue.time=now;this.events.emit('comboBreak',this.breakValue);}}
    const energy=energyLevel(s.combo);if(energy!==oldEnergy){const e=this.energyValue;e.level=energy;e.previous=oldEnergy;e.time=now;this.events.emit('energy',e);}this.hud();return g;
  }
  advance(time:number,now:number,automatic:boolean,onHit:(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>void,deferMiss=false){
    this.time=time;for(let i=this.first;i<this.states.length;i++){const n=this.chart.notes[i];if(time<this.appearAt(i))break;if(this.states[i]||n.k!=='punch')continue;
      if(automatic&&n.t<=time){const d=DIRECTIONS[n.dir],v=readPowerSpeed(this.profile.powerSpeed);onHit(i,100,d[0]*v,d[1]*v,d[2]*v,false);}else if(!deferMiss&&this.punchPassed(i))onHit(i,0,0,0,0,true);}
    this.prune();
  }
  private punchPassed(i:number){return this.z(i)>windowEnd(this.head.z)+1e-9;}
  resolveMisses(onHit:(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>void){for(let i=this.first;i<this.states.length;i++){const n=this.chart.notes[i];if(this.time<this.appearAt(i))break;if(n.k==='punch'&&!this.states[i]&&this.punchPassed(i))onHit(i,0,0,0,0,true);}this.prune();}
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
  private awardBody(i:number,score:number,now:number,terminal=true){const n=this.chart.notes[i];if(n.k==='punch')return;score=score>=99.9999?100:score;const units=bodyUnits(n.k,n.k==='squat'?n.len:0);this.stats.body(n.k,this.time,units,score,n.k==='squat'?n.len:0);if(score>=0&&!this.motionCalories?.measured)this.calories.add(this.time,Math.fround(units),0,Math.fround(units)*Math.fround(Math.max(.6,score/100)));this.break(i,Math.max(0,score),0,0,0,now,score<0,false,-.7,terminal);}
  advanceBodies(time:number,now:number,current:BodyPose,automatic=false){
    this.time=time;const old=this.bodyTime;
    for(let i=this.first;i<this.states.length;i++){const n=this.chart.notes[i];if(time<this.appearAt(i))break;if(n.k==='punch'||this.states[i])continue;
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
