import { Vector3 } from 'three';
import { CONTACT_PEAK_WINDOW } from './judge';
import type { Point3 } from './judge';
import { cutAxes } from './swordLayout';
import type { SlashNote } from './types';

export class BladePose {
  readonly base=new Vector3();
  readonly tip=new Vector3();
  time=0; songTime=0; headZ=0;
  recovered=false;
}

/** The two endpoints, head and song clock belong to the same observed XR frame. */
export class TrackedBlade {
  private frames=Array.from({length:64},()=>new BladePose());
  private cursor=0;
  count=0;
  generation=0;
  pending=false;
  private unavailable=false;
  get current(){return this.frames[this.cursor];}
  get previous(){return this.at(1);}
  get songTime(){return this.current.songTime;}
  get headZ(){return this.current.headZ;}
  at(age:number){return this.frames[(this.cursor-age+64)%64];}
  reset(){this.generation++;this.count=0;this.pending=this.unavailable=false;}
  missing(time:number){
    if(!this.count||time-this.current.time>=.15)this.reset();
    else this.pending=this.unavailable=true;
  }
  sample(base:Point3,tip:Point3,time:number,songTime:number,headZ:number){
    const p=this.current,dt=time-p.time;
    if(!Number.isFinite(time+songTime+headZ+base.x+base.y+base.z+tip.x+tip.y+tip.z)){this.reset();return;}
    if(this.count){
      if(dt<=0){this.pending=true;return;}
      if(dt>.15||songTime<p.songTime||p.base.distanceTo(base)>64*dt||p.tip.distanceTo(tip)>64*dt||
         (this.unavailable&&p.base.distanceTo(base)>.35))this.reset();
      else if(!this.pending&&p.base.equals(base)&&p.tip.equals(tip)){this.pending=true;return;}
    }
    this.cursor=(this.cursor+1)%64;
    const frame=this.current;
    frame.recovered=this.unavailable&&this.count>0&&dt<.15;
    frame.base.copy(base);frame.tip.copy(tip);frame.time=time;frame.songTime=songTime;frame.headZ=headZ;
    this.count=Math.min(64,this.count+1);this.pending=this.unavailable=false;
  }
}

const a=new Vector3(),axis=new Vector3(),b=new Vector3(),center=new Vector3();
interface SweepContact {t:number;u:number}
function distanceAt(p:BladePose,q:BladePose,t:number,x:number,y:number,z0:number,z1:number,out:SweepContact,cutDepth:number){
  a.lerpVectors(p.base,q.base,t);b.lerpVectors(p.tip,q.tip,t);
  const z=z0+(z1-z0)*t;
  axis.subVectors(b,a);center.set(x,y,z).sub(a);
  out.t=t;out.u=Math.min(1,Math.max(0,center.dot(axis)/(axis.lengthSq()||1)));
  let distanceSq=center.addScaledVector(axis,-out.u).lengthSq();
  // Pad the tip on approach and the heel on exit. Padding the whole shaft
  // would advance normal hits and catch adjacent notes on a partial stroke.
  if(cutDepth>0&&z<b.z){
    const tipSq=(x-b.x)**2+(y-b.y)**2+Math.max(0,b.z-z-cutDepth)**2;
    if(tipSq<distanceSq){out.u=1;distanceSq=tipSq;}
  }
  if(cutDepth>0&&z>a.z){
    const heelSq=(x-a.x)**2+(y-a.y)**2+Math.max(0,z-a.z-cutDepth)**2;
    if(heelSq<distanceSq){out.u=0;distanceSq=heelSq;}
  }
  return Math.sqrt(distanceSq);
}

/** Conservative advancement on the swept axis. r includes the target radius and any blade thickness.
 * Endpoint relative travel bounds the
 * distance lost by any material point on the blade, even when the blade rotates. */
export function sweepBladeInto(p:BladePose,q:BladePose,x:number,y:number,z0:number,z1:number,r:number,
  out:SweepContact,lo=0,hi=1,cutDepth=0){
  if(lo>hi)return false;
  const dz=z1-z0;
  const bound=Math.max(
    Math.hypot(q.base.x-p.base.x,q.base.y-p.base.y,q.base.z-p.base.z-dz),
    Math.hypot(q.tip.x-p.tip.x,q.tip.y-p.tip.y,q.tip.z-p.tip.z-dz),
  );
  let t=lo;
  for(let step=0;step<96;step++){
    const gap=distanceAt(p,q,t,x,y,z0,z1,out,cutDepth)-r;
    if(gap<=.0001)return true;
    if(bound===0||t>=hi||gap>bound*(hi-t)+.0001)return false;
    t=Math.min(hi,t+gap/bound);
  }
  return grazing(p,q,x,y,z0,z1,r,out,bound,t,hi,cutDepth);
}

// Shallow grazing paths can converge slowly. Keep the same Lipschitz bound while subdividing.
function grazing(p:BladePose,q:BladePose,x:number,y:number,z0:number,z1:number,r:number,
  out:SweepContact,bound:number,left:number,right:number,cutDepth:number):boolean{
  const mid=(left+right)/2,distance=distanceAt(p,q,mid,x,y,z0,z1,out,cutDepth),reach=bound*(right-left)/2;
  if(distance-reach>r)return false;
  if(reach<=.0001)return true;
  return grazing(p,q,x,y,z0,z1,r,out,bound,left,mid,cutDepth)||grazing(p,q,x,y,z0,z1,r,out,bound,mid,right,cutDepth);
}

export function sweepBlade(p:BladePose,q:BladePose,x:number,y:number,z0:number,z1:number,r:number,lo=0,hi=1){
  const out={t:0,u:0};
  return sweepBladeInto(p,q,x,y,z0,z1,r,out,lo,hi)?out:null;
}

const point=new Vector3(),old=new Vector3(),delta=new Vector3();
const bladePoint=(out:Vector3,p:BladePose,u:number)=>out.lerpVectors(p.base,p.tip,u);
const bladeNoiseSpan=.011;
const directionNoiseSpan=.012;
const contactPoint=new Vector3();

/** Stage-space speed at the same material point throughout the pose history. */
export function bladeContactMotion(input:TrackedBlade,u:number,t:number,out:{speed:number;recentPeak:number}){
  const end=input.current,start=input.previous,frameTime=end.time-start.time,at=start.time+frameTime*t;
  bladePoint(contactPoint,start,u);
  const frameTravel=contactPoint.distanceTo(bladePoint(old,end,u));
  contactPoint.lerp(old,t);
  // The swept contact lies on a linear interpolation of these poses. Resolve
  // its velocity from the full frame when that displacement clears the noise.
  out.speed=frameTravel>bladeNoiseSpan?frameTravel/frameTime:0;
  out.recentPeak=0;
  for(let i=0;i<input.count-1;i++){
    const q=input.at(i),time=i===0?at:q.time;
    if(time<at-CONTACT_PEAK_WINDOW-1e-9)break;
    if(i===0)point.copy(contactPoint);else bladePoint(point,q,u);
    for(let j=i+1;j<input.count;j++){
      const p=input.at(j),dt=time-p.time;
      if(dt<=0)continue;
      const distance=point.distanceTo(bladePoint(old,p,u));
      if(distance>bladeNoiseSpan){
        const speed=distance/dt;
        if(i===0&&frameTravel<=bladeNoiseSpan)out.speed=speed;
        out.recentPeak=Math.max(out.recentPeak,speed);
        break;
      }
      // Allow a 0.3 m/s stroke to clear the pose noise across several frames.
      if(dt>=.05)break;
    }
  }
}

/** Keep POWER's history window and use the newest measurable motion for direction. */
export function bladeMotion(input:TrackedBlade,u:number,t:number,out:{peak:number;dx:number;dy:number;dz:number}){
  const end=input.current,start=input.previous,at=start.time+(end.time-start.time)*t;
  bladePoint(point,end,u);
  let directionMeasured=false;
  for(let i=1;i<input.count;i++){
    const p=input.at(i);
    if(i>1&&end.time-p.time>.05)break;
    delta.subVectors(point,bladePoint(old,p,u));
    if(i===1){
      out.dx=delta.x;out.dy=delta.y;out.dz=delta.z;
    }
    if(Math.hypot(delta.x,delta.y)<directionNoiseSpan)continue;
    out.dx=delta.x;out.dy=delta.y;out.dz=delta.z;
    directionMeasured=true;
    break;
  }
  let peak=0;
  // An 11 mm dead band rejects tracking jitter. Accumulate short segments before
  // measuring speed so slow, steady arcs survive the same filter.
  for(let i=0;i<input.count-1;i++){
    const q=input.at(i);
    if(q.time<at-CONTACT_PEAK_WINDOW)break;
    bladePoint(point,q,u);
    let j=i+1;
    while(j<input.count-1 && q.time-input.at(j).time<.035 &&
      point.distanceToSquared(bladePoint(old,input.at(j),u))<bladeNoiseSpan**2)j++;
    const p=input.at(j),dt=q.time-p.time;
    delta.subVectors(point,bladePoint(old,p,u));
    const distance=delta.length(),speed=distance/dt;
    if(distance<=bladeNoiseSpan)continue;
    peak=Math.max(peak,speed);
    // If recent movement still qualifies a near-stationary contact, use that
    // movement's direction instead of a sub-noise displacement on this frame.
    if(!directionMeasured&&Math.hypot(delta.x,delta.y)>=directionNoiseSpan){
      out.dx=delta.x;out.dy=delta.y;out.dz=delta.z;
      directionMeasured=true;
    }
    i=j-1;
  }
  out.peak=peak;
}

export function cutAngle(note:SlashNote,dx:number,dy:number){
  const length=Math.hypot(dx,dy);
  if(note.dir==='any'||length<directionNoiseSpan)return undefined;
  const [x,y]=cutAxes[note.dir];
  return Math.acos(Math.min(1,Math.max(-1,(dx*x+dy*y)/length)))*180/Math.PI;
}
