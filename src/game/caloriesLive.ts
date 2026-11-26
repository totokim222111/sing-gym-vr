import type { Profile } from './types';
import { DEFAULT_CALORIE_WEIGHT } from './motionEnergy';

// Match RunStats.result's 100 ms grid and trailing 10-second activity window.
export class CaloriesLive {
  private readonly times: Float64Array;
  private readonly units: Float64Array;
  private readonly speeds: Float64Array;
  private readonly effortUnits: Float64Array;
  private readonly integrated: Float64Array;
  private dirty = 0;

  constructor(duration: number, private readonly profile: Profile) {
    const size = Math.ceil(duration*10)+2;
    this.times = new Float64Array(size);
    this.units = new Float64Array(size);
    this.speeds = new Float64Array(size);
    this.effortUnits = new Float64Array(size);
    this.integrated = new Float64Array(size+1);
    for(let i=0,t=0;i<size;i++,t+=.1)this.times[i]=t;
  }

  reset() {this.units.fill(0);this.speeds.fill(0);this.effortUnits.fill(0);this.dirty=0;}

  private firstAt(time: number) {
    let lo=0,hi=this.times.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(this.times[mid]<time)lo=mid+1;else hi=mid;}
    return lo;
  }

  add(time: number, units: number, speedDelta: number, effortUnits = 0) {
    const start=this.firstAt(time);
    this.dirty=Math.min(this.dirty,start);
    for(let i=start;i<this.times.length&&time>this.times[i]-10;i++){
      this.units[i]+=units;this.speeds[i]+=speedDelta;this.effortUnits[i]+=effortUnits;
    }
  }

  private rate(i: number) {
    const units=this.units[i];
    const effort=units?Math.max(.6,Math.min(1.25,(this.speeds[i]/this.profile.maxSpeed+this.effortUnits[i])/units)):.6;
    return Math.min(11,2.5+2.05*units/10)*effort*3.5*(this.profile.weight||DEFAULT_CALORIE_WEIGHT)/200/60;
  }

  value(duration: number) {
    const end=this.firstAt(duration);
    if(end===0)return 0;
    const last=end-1;
    for(let i=this.dirty;i<last;i++)this.integrated[i+1]=this.integrated[i]+this.rate(i)*.1;
    this.dirty=Math.max(this.dirty,last);
    return this.integrated[last]+this.rate(last)*Math.min(.1,duration-this.times[last]);
  }
}
