import { Euler, Matrix4, Quaternion, type Vector3 } from 'three';
import type { GloveForward,Profile } from './types';

export const DEFAULT_FORWARD: GloveForward = [0,-1,0];
export const CALIBRATION_SAMPLES = 6;
export const MAX_GLOVE_TILT=60;
export const GLOVE_ANGLE_LIMIT=90;
export const GLOVE_POSITION_LIMIT=12;
export const GLOVE_POSITION_STEP=.5;
export const GLOVE_AXES=['X','Y','Z'] as const;
export type GloveAngles=readonly [number,number,number];
export type GlovePosition=readonly [number,number,number]; // Grip-space cm
export const ZERO_GLOVE_ANGLES:GloveAngles=[0,0,0];
export const ZERO_GLOVE_POSITION:GlovePosition=[0,0,0];
export const KNUCKLE_DEPTH=.05;
export function readGloveAxis(value:unknown){
  return typeof value==='number'&&Number.isFinite(value)?Math.max(-GLOVE_ANGLE_LIMIT,Math.min(GLOVE_ANGLE_LIMIT,Math.round(value)))||0:0;
}
export function readGlovePosition(value:unknown):GlovePosition|undefined{
  if(!Array.isArray(value)||value.length!==3||!value.every(Number.isFinite))return;
  const axis=(n:number)=>Math.max(-GLOVE_POSITION_LIMIT,Math.min(GLOVE_POSITION_LIMIT,Math.round(n/GLOVE_POSITION_STEP)*GLOVE_POSITION_STEP))||0;
  return [axis(value[0]),axis(value[1]),axis(value[2])];
}
export function mirrorGlovePosition([x,y,z]:GlovePosition):GlovePosition{return [-x||0,y,z];}

function calibrationAngles(rotation:Quaternion,order:'ZYX'|'XYZ',preferred:GloveAngles):GloveAngles{
  const m=new Matrix4().makeRotationFromQuaternion(rotation).elements,zyx=order==='ZYX';
  const sine=zyx?-m[2]:m[8],cosine=Math.hypot(m[0],zyx?m[1]:m[4]);
  const deg=180/Math.PI,y=Math.atan2(sine,cosine)*deg;
  if(cosine>1e-10)return zyx
    ?[Math.atan2(m[6],m[10])*deg,y,Math.atan2(m[1],m[0])*deg]
    :[Math.atan2(-m[9],m[10])*deg,y,Math.atan2(-m[4],m[0])*deg];

  // At ±90° only a sum or difference of the outer angles is observable.
  const sign=Math.sign(sine),coupling=zyx?-sign:sign;
  const wanted=preferred[0]+coupling*preferred[2];
  let combined=Math.atan2(sign*(zyx?m[4]:m[1]),m[5])*deg;
  if(Math.abs(Math.abs(combined)-180)<1e-9&&wanted)combined=Math.sign(wanted)*180;
  const limit=GLOVE_ANGLE_LIMIT;
  const nearest=preferred[0]+(combined-wanted)/2;
  const x=Math.max(-limit,combined-limit,Math.min(limit,combined+limit,nearest));
  return [x,y,coupling*(combined-x)];
}

export function quantizeCalibration(values:GloveAngles,limit:number,step:number){
  const axis=(n:number)=>Math.max(-limit,Math.min(limit,Math.round(n/step)*step))||0;
  const rounded:GloveAngles=[axis(values[0]),axis(values[1]),axis(values[2])];
  return {values:rounded,clamped:values.some(n=>Math.abs(n)>limit+1e-8)};
}

export function quantizeCalibrationRotation(rotation:Quaternion,order:'ZYX'|'XYZ',preferred:GloveAngles,limit:number,mirror=1){
  const [x,y,z]=calibrationAngles(rotation,order,[preferred[0],preferred[1]*mirror,preferred[2]*mirror]);
  const raw:GloveAngles=[x,y*mirror,z*mirror],rounded=quantizeCalibration(raw,limit,1);
  if(rounded.clamped)return rounded;

  const rad=Math.PI/180,euler=new Euler(0,0,0,order),candidate=new Quaternion();
  const match=([x,y,z]:GloveAngles)=>Math.abs(rotation.dot(candidate.setFromEuler(euler.set(x*rad,y*mirror*rad,z*mirror*rad))));
  let best=match(rounded.values),values=rounded.values;
  if(best>=Math.cos(rad/2))return rounded;
  // Near ±90°, both outer rounding errors can add. Check their adjacent grid values against the pose.
  for(const i of [0,2] as const){
    const alternate:[number,number,number]=[...rounded.values],floor=Math.floor(raw[i]);
    alternate[i]=(alternate[i]===floor?Math.ceil(raw[i]):floor)||0;
    if(Math.abs(alternate[i])>limit)continue;
    const score=match(alternate);
    if(score>best){values=alternate;best=score;}
  }
  return {values,clamped:false};
}

/** The desired fist model orientation and root position, both relative to the tracked grip. */
export function solveGloveCalibration(hand:number,rotation:Quaternion,position:Vector3,base:Quaternion,
  legacyAxes:boolean,preferred:GloveAngles){
  const mirror=hand===0?1:-1,inverse=base.clone().invert();
  const adjustment=legacyAxes?inverse.multiply(rotation):rotation.clone().multiply(inverse);
  const angles=quantizeCalibrationRotation(adjustment,'ZYX',preferred,GLOVE_ANGLE_LIMIT,mirror);
  const offset=quantizeCalibration([position.x*100,position.y*100,position.z*100],GLOVE_POSITION_LIMIT,GLOVE_POSITION_STEP);
  return {angles:angles.values,position:offset.values,clamped:angles.clamped||offset.clamped};
}

const GLOVE_CALIBRATION_VERSION=1;
type Calibration=Pick<Profile,'gloveCalibrationVersion'|'gloveLegacyAxes'|'gloveAngles'|'glovePosition'|'gloveRightAngles'|'gloveRightPosition'|'separateHands'|'gloveLeft'|'gloveRight'>;
type GloveDefaults={angles:GloveAngles;position:GlovePosition;outline:'ring'|'ringless'};
// oculus-touch-v3 GLB in grip space: handle axis near (-1, 0, +2.5) cm
// through the palm, with the left hand wrapping outward and toward -Y.
// IWER's Quest 2 ray forward in left grip space is (+.122, -.702, -.702).
// Applying these angles to the old neutral -Y lays the knuckles along that ray.
const touch:GloveDefaults={angles:[45,-10,0],position:[-1.5,-.5,2.5],outline:'ring'};
// The Touch Plus and Pro meshes have nearly identical handle sections in grip
// space and IWER uses the same angular offset for both. Their shells have no ring.
const ringless:GloveDefaults={...touch,outline:'ringless'};
const defaults:Readonly<Record<string,GloveDefaults>>={
  'oculus-touch-v3':touch,
  'meta-quest-touch-plus':ringless,
  'meta-quest-touch-plus-v2':ringless,
  'meta-quest-touch-pro':ringless,
};
export function gloveDefaults(profiles:readonly string[]=[]):GloveDefaults{
  for(const id of profiles)if(Object.hasOwn(defaults,id))return defaults[id];
  return touch;
}
export function migrateGloveCalibration(saved:Readonly<Record<string,unknown>>):Calibration{
  const current=saved.gloveCalibrationVersion===GLOVE_CALIBRATION_VERSION;
  const legacyStep=(value:unknown)=>typeof value==='number'?5*Math.round(value/5):value;
  const readAngles=(value:unknown,tilt?:unknown)=>current?readGloveAngles(value,tilt):
    readGloveAngles(Array.isArray(value)?value.map(legacyStep):value,legacyStep(tilt));
  const left=readAngles(saved.gloveAngles,saved.gloveTilt);
  const right=Array.isArray(saved.gloveRightAngles)?readAngles(saved.gloveRightAngles):undefined;
  const gloveLeft=readGloveForward(saved.gloveLeft),gloveRight=readGloveForward(saved.gloveRight);
  const separateHands=saved.separateHands===true;
  const changedFit=[gloveLeft,gloveRight].some(f=>f&&f[1]>-1+1e-6);
  const legacy=current?saved.gloveLegacyAxes===true:!!(separateHands||left.some(Boolean)||right?.some(Boolean)||changedFit);
  return {
    gloveCalibrationVersion:GLOVE_CALIBRATION_VERSION,gloveLegacyAxes:legacy||undefined,
    gloveAngles:legacy||(current&&Array.isArray(saved.gloveAngles))?left:undefined,
    gloveRightAngles:legacy||(current&&right)?right:undefined,
    glovePosition:readGlovePosition(saved.glovePosition)??(legacy?ZERO_GLOVE_POSITION:undefined),
    gloveRightPosition:readGlovePosition(saved.gloveRightPosition),separateHands,
    gloveLeft:legacy?gloveLeft:undefined,gloveRight:legacy?gloveRight:undefined,
  };
}
export function gloveTuning(profile:Calibration,hand:number,preset:GloveDefaults,shared=preset){
  const leftPosition=profile.glovePosition??shared.position;
  if(hand===0)return {angles:profile.gloveAngles??shared.angles,position:leftPosition};
  if(profile.separateHands)return {
    angles:profile.gloveRightAngles??profile.gloveAngles??preset.angles,
    position:profile.gloveRightPosition??mirrorGlovePosition(profile.glovePosition??preset.position),
  };
  return {angles:profile.gloveAngles??shared.angles,position:mirrorGlovePosition(leftPosition)};
}
export function readGloveAngles(value:unknown,legacyTilt?:unknown):GloveAngles{
  return Array.isArray(value)&&value.length===3?[readGloveAxis(value[0]),readGloveAxis(value[1]),readGloveAxis(value[2])]:[readGloveAxis(legacyTilt),0,0];
}
export function readGloveSize(value:unknown){
  return typeof value==='number'&&Number.isFinite(value)?Math.max(80,Math.min(140,10*Math.round(value/10))):100;
}
export const gloveScale=(heightInMeters:number,sizePercent=100)=>heightInMeters/1.75*sizePercent/100;
export const fistRadius=(heightInMeters:number,sizePercent=100)=>.06*gloveScale(heightInMeters,sizePercent);
const COS_30 = Math.cos(Math.PI/6);

export function readGloveForward(value: unknown): GloveForward | undefined {
  if(!Array.isArray(value)||value.length!==3||!value.every(Number.isFinite))return;
  const length=Math.hypot(value[0],value[1],value[2]);
  if(length<1e-6)return;
  return [value[0]/length,value[1]/length,value[2]/length];
}

export function readGloveTilt(value: unknown) {
  return typeof value==='number'&&Number.isFinite(value)?Math.max(-MAX_GLOVE_TILT,Math.min(MAX_GLOVE_TILT,5*Math.round(value/5))):0;
}

type GloveProfile=Pick<Profile,'gloveTiltBase'|'gloveLeft'|'gloveRight'>;
export function gloveBase(profile:GloveProfile,hand:number){
  return profile.gloveTiltBase?.[hand]??(hand===0?profile.gloveLeft:profile.gloveRight)??DEFAULT_FORWARD;
}
/** Keep the coordinate reference that the player actually tuned in the menu. */
export function pinGloveBase(profile:GloveProfile){
  profile.gloveTiltBase??=[gloveBase(profile,0),gloveBase(profile,1)];
}

export function straightPeak(
  vx:number,vy:number,vz:number, frontX:number,frontY:number,frontZ:number, awayX:number,awayY:number,awayZ:number,
) {
  const speed=Math.hypot(vx,vy,vz);
  return speed>=2.5 && vx*frontX+vy*frontY+vz*frontZ>=speed*COS_30 && vx*awayX+vy*awayY+vz*awayZ>0;
}

export function fitGlove(samples: readonly GloveForward[]): GloveForward | undefined {
  if(samples.length<CALIBRATION_SAMPLES)return;
  let x=0,y=0,z=0;
  for(const [a,b,c] of samples){x+=a;y+=b;z+=c;}
  const average=readGloveForward([x,y,z]);
  if(!average)return;
  x=y=z=0;
  let retained=0;
  for(const [a,b,c] of samples)if(a*average[0]+b*average[1]+c*average[2]>=COS_30){x+=a;y+=b;z+=c;retained++;}
  if(retained)return readGloveForward([x,y,z]);
}
