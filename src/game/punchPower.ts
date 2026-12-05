import { CONTACT_MIN_SPEED } from './judge';

// 강타(POWER 100) 기준 속도. 사용자가 실기 뒤 10–15 m/s, 1 단위로 정했다(11-26).
export const POWER_SPEED_MIN=10,POWER_SPEED_MAX=15,POWER_SPEED_STEP=1,DEFAULT_POWER_SPEED=15;
export const POWER_WINDOW=.08;
export const MAX_TRACKED_SPEED=64;
const TRACKING_GAP=.065;
const UNCONFIRMED_SWEEP_LIMIT=16;
export const POWER_MULTIPLIERS=[.5,.6,.7,.8,.9,1] as const;
export const POWER_COLORS=['#b4c5e8','#75dcff','#61efbe','#ffd270','#ff83bf','#fff4a8'] as const;
export type PowerCounts=[number,number,number,number,number,number];

export function readPowerSpeed(value:unknown){
  return typeof value==='number'&&Number.isFinite(value)
    ? Math.min(POWER_SPEED_MAX,Math.max(POWER_SPEED_MIN,Math.round(value/POWER_SPEED_STEP)*POWER_SPEED_STEP))
    : DEFAULT_POWER_SPEED;
}
export function punchPower(speed:number,threshold=DEFAULT_POWER_SPEED){
  if(!Number.isFinite(speed)||speed<=CONTACT_MIN_SPEED)return 0;
  if(speed>=threshold-1e-9)return 100;
  return Math.min(99,Math.floor(100*(speed-CONTACT_MIN_SPEED)/(threshold-CONTACT_MIN_SPEED)+1e-10));
}
export function powerTier(power:number){return Math.min(5,Math.max(0,Math.floor(power/20)));}
export function powerMultiplier(power:number){return POWER_MULTIPLIERS[powerTier(power)];}

type Segment={start:number;end:number;x:number;y:number;z:number;speed:number};
function supports(current:Segment,neighbor:Segment|undefined){
  if(!neighbor||neighbor.speed<.5*current.speed)return false;
  const dot=current.x*neighbor.x+current.y*neighbor.y+current.z*neighbor.z;
  return dot>=.5*current.speed*neighbor.speed;
}

/** Stage-space knuckle velocity with tracking discontinuity rejection. */
export class ControllerPowerHistory {
  private x=0;private y=0;private z=0;private time=NaN;
  private segments=Array.from({length:64},()=>({start:0,end:0,x:0,y:0,z:0,speed:0}));
  private count=0;private cursor=0;
  // A slow chord across missed frames can sweep without supporting a POWER peak.
  contactContinuous=false;
  reset(){this.time=NaN;this.count=this.cursor=0;this.contactContinuous=false;}

  sample(x:number,y:number,z:number,time:number){
    if(!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(z)||!Number.isFinite(time)){this.reset();return false;}
    const start=this.time,dt=time-start,dx=x-this.x,dy=y-this.y,dz=z-this.z;
    this.x=x;this.y=y;this.z=z;this.time=time;this.contactContinuous=false;
    if(Number.isNaN(start))return true;
    if(dt<=0||dt>.15){this.count=0;return false;}
    const vx=dx/dt,vy=dy/dt,vz=dz/dt,speed=Math.hypot(vx,vy,vz);
    if(dt>TRACKING_GAP){
      this.count=0;this.contactContinuous=speed<=UNCONFIRMED_SWEEP_LIMIT&&Math.hypot(dx,dy,dz)<=.35;
      return false;
    }
    if(speed>MAX_TRACKED_SPEED+1e-9){this.count=0;return false;}
    const previous=this.count?this.segments[(this.cursor+63)%64]:undefined;
    const current=this.segments[this.cursor];
    current.start=start;current.end=time;current.x=vx;current.y=vy;current.z=vz;current.speed=speed;
    this.contactContinuous=speed<=UNCONFIRMED_SWEEP_LIMIT||supports(current,previous);
    this.cursor=(this.cursor+1)%64;this.count=Math.min(64,this.count+1);
    return this.contactContinuous;
  }

  peakAt(time:number){
    let peak=0,next:Segment|undefined;
    for(let n=1;n<=this.count;n++){
      const index=(this.cursor+64-n)%64,current=this.segments[index];
      if(current.end<time-POWER_WINDOW)break;
      const previous=n<this.count?this.segments[(index+63)%64]:undefined;
      if(current.start<time&&current.speed>peak&&
        (supports(current,previous)||(next&&next.start<time&&supports(current,next))))peak=current.speed;
      next=current;
    }
    return peak;
  }
}
