import type { Hand, Direction } from './types';
import { PAD_RADIUS } from './punchLayout';
export { PAD_RADIUS } from './punchLayout';
export const GRADES =['PERFECT', 'GREAT', 'GOOD', 'WEAK', 'MISS'] as const;
export type Grade = typeof GRADES[number];
export const CIRCLE_RADIUS = .6, BEAT_REACH_EXTRA = .20, WINDOW_REACH_EXTRA = .30;
export const FIST_RADIUS = .06;
export const CONTACT_MIN_SPEED=.6;
export const CONTACT_PEAK_WINDOW=.15;
export const SWEEP_DEPTH_TOLERANCE=.16;
export const HOOK_UPPER_TILT_DEG = 15;
export const HAMMER_TILT_DEG = 35;
type StrikeDirection = readonly [number, number, number];
function tiltForward(x:number,y:number,degrees:number):StrikeDirection {
  const angle=degrees*Math.PI/180,plane=Math.cos(angle);
  return [x*plane,y*plane,-Math.sin(angle)];
}
export const DIRECTIONS: Record<Direction, StrikeDirection> = {
  F:[0,0,-1], U:tiltForward(0,1,HOOK_UPPER_TILT_DEG), D:tiltForward(0,-1,HAMMER_TILT_DEG),
  L:tiltForward(-1,0,HOOK_UPPER_TILT_DEG), R:tiltForward(1,0,HOOK_UPPER_TILT_DEG),
  UL:tiltForward(-Math.SQRT1_2,Math.SQRT1_2,HOOK_UPPER_TILT_DEG),
  UR:tiltForward(Math.SQRT1_2,Math.SQRT1_2,HOOK_UPPER_TILT_DEG),
  DL:tiltForward(-Math.SQRT1_2,-Math.SQRT1_2,HAMMER_TILT_DEG),
  DR:tiltForward(Math.SQRT1_2,-Math.SQRT1_2,HAMMER_TILT_DEG),
};

export function aimedStrikeDirection(dir:Direction,angleDeg:number):StrikeDirection {
  const angle=angleDeg*Math.PI/180,sin=Math.sin(angle),cos=Math.cos(angle);
  if(dir==='F')return [sin,0,-cos];
  const [x,y,z]=DIRECTIONS[dir];
  return [x*cos-y*sin,x*sin+y*cos,z];
}
export const CORE_GLOW_DIAMETER = 0.70;
export const CORE_FACE_FLATTEN = .06;
const diameterAngle=(ratio:number)=>Math.asin(ratio)*180/Math.PI;
export const CORE_OPENING_DEG = diameterAngle(CORE_GLOW_DIAMETER);
// Saved contactMargin values still control the static practice/menu opening.
export const contactAngles={wide:88,normal:82,narrow:72} as const;
export type ContactMargin = keyof typeof contactAngles;
export const DEFAULT_CONTACT_MARGIN:ContactMargin='wide';
export const readContactMargin = (value: unknown): ContactMargin =>
  value === 'normal' || value === 'narrow' ? value : DEFAULT_CONTACT_MARGIN;
const contactCos=Object.fromEntries(Object.entries(contactAngles).map(([key,deg])=>
  [key,Math.cos(deg*Math.PI/180)])) as Record<ContactMargin,number>;
export interface Point3 {x:number; y:number; z:number}

/** Target-to-head displacement in stage space. Local +Z is the opening normal. */
export function openingAxis(dir:Direction, px:number, py:number, pz:number, out:Point3) {
  const length = Math.hypot(px, py, pz);
  if (length < 1e-8) { px = 0; py = 0; pz = 1; }
  else { px /= length; py /= length; pz /= length; }
  if (dir !== 'F') {
    const d = DIRECTIONS[dir];
    px = .75 * px - d[0]; py = .75 * py - d[1]; pz = .75 * pz - d[2];
  }
  const scale = 1 / Math.hypot(px, py, pz);
  out.x = px * scale; out.y = py * scale; out.z = pz * scale;
  return out;
}

export function withinOpening(axis:Point3, x:number, y:number, z:number, margin:ContactMargin = DEFAULT_CONTACT_MARGIN) {
  const length = Math.hypot(x,y,z);
  return length > 1e-9 && (axis.x*x + axis.y*y + axis.z*z) / length >= contactCos[margin] - 1e-9;
}
export function withinFrontHalf(axis:Point3,x:number,y:number,z:number){
  return axis.x*x+axis.y*y+axis.z*z>=-1e-9;
}
/** For course targets, minPz is the calibrated player displacement at the strike plane. */
export function strikeFaceAxis(housing:string|undefined,dir:Direction,px:number,py:number,pz:number,out:Point3,minPz=-Infinity){
  if(!housing||housing==='core')return openingAxis(dir,px,py,Math.max(pz,minPz),out);
  const d=DIRECTIONS[dir];
  if(housing==='pad'){
    const x=-d[0]*.32,y=-d[1]*.32,z=1-d[2]*.32;
    const length=Math.hypot(x,y,z);
    out.x=x/length;out.y=y/length;out.z=z/length;
  }else{out.x=-d[0];out.y=-d[1];out.z=-d[2];}
  return out;
}
/** The hemisphere is clipped by a face normal to the opening axis. */
export const coreFaceDepth=(padRadius:number)=>padRadius*(1-CORE_FACE_FLATTEN);
export function withinCoreDepth(axis:Point3,x:number,y:number,z:number,padRadius:number,fistRadius=FIST_RADIUS){
  return axis.x*x+axis.y*y+axis.z*z<=coreFaceDepth(padRadius)+fistRadius+1e-9;
}
export function allowedDirection(hand: Hand, dir: Direction) { return dir==='F'||dir==='U'||dir==='D'||(hand==='L' ? dir==='R'||dir==='UR'||dir==='DR' : dir==='L'||dir==='UL'||dir==='DL'); }
export function beatZ(reach: number, radius = PAD_RADIUS) { return -(reach+BEAT_REACH_EXTRA+radius-PAD_RADIUS); }
export function windowStart(reach: number, radius = PAD_RADIUS, center = beatZ(reach,radius)) { return center-CIRCLE_RADIUS-WINDOW_REACH_EXTRA+BEAT_REACH_EXTRA; }
export const LATE_HIT_DEPTH = .40;
export function windowEnd(headZ = 0) { return headZ+LATE_HIT_DEPTH; }
export function hittable(z: number, reach: number, radius = PAD_RADIUS, center = beatZ(reach,radius)) { return z >= windowStart(reach,radius,center)-1e-9 && z <= windowEnd()+1e-9; }
export function capsuleNormalZ(z:number,halfDepth:number){
  return z-Math.max(-halfDepth,Math.min(halfDepth,z));
}

/** Earliest continuous contact, clipped to the distance judgement window.
 * r = previous fist minus previous target; d = relative displacement this frame.
 * A positive halfDepth extends the sphere along the punch orb's Z flight axis.
 */
export function sweepContact(rx:number,ry:number,rz:number,dx:number,dy:number,dz:number,z0:number,z1:number,reach:number,padRadius=PAD_RADIUS,center=beatZ(reach,padRadius),axis?:Point3,fistRadius=FIST_RADIUS,unbounded=false,halfDepth=0,lo=0,hi=1,frontOnly=false):number|null {
  const travel=z1-z0;
  if(!unbounded){
    if(Math.abs(travel)<1e-10){if(!hittable(z0,reach,padRadius,center))return null;}else{
      const a=(windowStart(reach,padRadius,center)-z0)/travel,b=(windowEnd()-z0)/travel;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)return null;
    }
  }
  const radius=fistRadius+padRadius,face=coreFaceDepth(padRadius)+fistRadius;
  if(!halfDepth||Math.abs(dz)<1e-10){
    return sweepSphere(rx,ry,capsuleNormalZ(rz,halfDepth),dx,dy,halfDepth?0:dz,lo,hi,radius,face,axis,frontOnly);
  }
  // The nearest point is on the first cap, the segment, and the last cap in order.
  const cap=dz>0?-halfDepth:halfDepth;
  const enter=(cap-rz)/dz,exit=(-cap-rz)/dz;
  return sweepSphere(rx,ry,rz-cap,dx,dy,dz,lo,Math.min(hi,enter),radius,face,axis,frontOnly)
    ??sweepSphere(rx,ry,0,dx,dy,0,Math.max(lo,enter),Math.min(hi,exit),radius,face,axis,frontOnly)
    ??sweepSphere(rx,ry,rz+cap,dx,dy,dz,Math.max(lo,exit),hi,radius,face,axis,frontOnly);
}

function sweepSphere(rx:number,ry:number,rz:number,dx:number,dy:number,dz:number,lo:number,hi:number,radius:number,face:number,axis:Point3|undefined,frontOnly:boolean):number|null {
  if(lo>hi)return null;
  if(axis){
    const projection=axis.x*rx+axis.y*ry+axis.z*rz;
    const delta=axis.x*dx+axis.y*dy+axis.z*dz;
    const gap=frontOnly?-projection:projection-face,step=frontOnly?-delta:delta;
    if(Math.abs(step)<1e-10){if(gap>1e-9)return null;}
    else if(step<0)lo=Math.max(lo,-gap/step);
    else hi=Math.min(hi,-gap/step);
    if(lo>hi+1e-9)return null;
  }
  const a=dx*dx+dy*dy+dz*dz,b=2*(rx*dx+ry*dy+rz*dz),c=rx*rx+ry*ry+rz*rz-radius*radius;
  if(a<1e-12)return c<=0?lo:null;
  const discriminant=b*b-4*a*c;if(discriminant<0)return null;
  const root=Math.sqrt(discriminant),enter=(-b-root)/(2*a),leave=(-b+root)/(2*a),t=Math.max(lo,enter);
  return t<=Math.min(hi,leave)+1e-9?t:null;
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function timedPunchScore(beatDelta:number){
  const error=Math.abs(beatDelta);
  return 100-55*clamp((error-.08)/.68);
}
export function grade(score: number): Grade { return score >= 90 ? 'PERFECT' : score >= 70 ? 'GREAT' : score >= 45 ? 'GOOD' : 'WEAK'; }
export function multiplier(combo: number) { return combo >= 100 ? 4 : combo >= 50 ? 3 : combo >= 25 ? 2 : combo >= 10 ? 1.5 : 1; }
/** Timestamped four-frame secant. Rotating the grip changes the sampled fist too. */
export class FistHistory {
  private positions = new Float64Array(32);
  private count = 0;
  private cursor = 0;
  vx = 0; vy = 0; vz = 0;
  x=0;y=0;z=0;px=0;py=0;pz=0;previousTime=0;hasPrevious=false;
  get sampleTime(){return this.count?this.positions[((this.cursor+7)%8)*4+3]:undefined;}
  reset() { this.count = this.cursor = 0; this.vx = this.vy = this.vz = 0;this.hasPrevious=false; }
  sample(x: number, y: number, z: number, time: number) {
    // A real tracking gap invalidates history. Four continuously tracked frames
    // may span >150ms in a slow desktop XR emulator and still have valid speed.
    if(this.count>0&&time-this.positions[((this.cursor+7)%8)*4+3]>.15)this.reset();
    this.previousTime=this.count?this.positions[((this.cursor+7)%8)*4+3]:time;
    this.hasPrevious=this.count>0;this.px=this.x;this.py=this.y;this.pz=this.z;this.x=x;this.y=y;this.z=z;
    const i = this.cursor * 4;
    this.positions[i] = x; this.positions[i+1] = y; this.positions[i+2] = z; this.positions[i+3] = time;
    this.cursor = (this.cursor+1)%8; this.count = Math.min(8,this.count+1);
    const oldest = ((this.cursor+8-Math.min(this.count,4))%8)*4;
    const dt = time-this.positions[oldest+3];
    if (dt > 0 && dt < .5) {
      this.vx=(x-this.positions[oldest])/dt; this.vy=(y-this.positions[oldest+1])/dt; this.vz=(z-this.positions[oldest+2])/dt;
    } else this.vx=this.vy=this.vz=0;
  }
}
