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
  private last?:{x:number;y:number;z:number;time:number};
  private segments:Segment[]=[];

  reset(){this.last=undefined;this.segments.length=0;}

  /** Returns whether the latest segment can be used for contact. */
  sample(x:number,y:number,z:number,time:number){
    if(![x,y,z,time].every(Number.isFinite)){this.reset();return false;}
    const previous=this.last;
    this.last={x,y,z,time};
    if(!previous)return true;
    const dt=time-previous.time;
    if(dt<=0||dt>TRACKING_GAP){this.segments.length=0;return false;}
    const vx=(x-previous.x)/dt,vy=(y-previous.y)/dt,vz=(z-previous.z)/dt;
    const speed=Math.hypot(vx,vy,vz);
    if(speed>MAX_TRACKED_SPEED+1e-9){this.segments.length=0;return false;}
    const current={start:previous.time,end:time,x:vx,y:vy,z:vz,speed};
    // Hold on to an unsupported fast frame so a subsequent matching sample can
    // establish a real stroke. Its unconfirmed displacement cannot sweep a pad.
    const sweep=speed<=UNCONFIRMED_SWEEP_LIMIT||supports(current,this.segments.at(-1));
    this.segments.push(current);
    // Keep one neighboring segment for confirming the oldest velocity in the window.
    while(this.segments.length>2&&this.segments[1].end<time-POWER_WINDOW-TRACKING_GAP)this.segments.shift();
    return sweep;
  }

  peakAt(time:number){
    let peak=0;
    for(let i=0;i<this.segments.length;i++){
      const current=this.segments[i];
      if(current.start>=time||current.end<time-POWER_WINDOW||current.speed<=peak)continue;
      // An isolated jump or a jump followed by a snap back cannot set the peak.
      for(const neighbor of [this.segments[i-1],this.segments[i+1]]){
        if(neighbor&&neighbor.start<time&&supports(current,neighbor)){peak=current.speed;break;}
      }
    }
    return peak;
  }
}
