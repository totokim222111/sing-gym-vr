import { CONTACT_PEAK_WINDOW as PEAK_WINDOW,type Point3 } from './judge';

export const ACTIVE_HAND_SPEED=.3;
export const PULLBACK_SPEED=.4;
const INWARD_WINDOW=.12,REST_WINDOW=.30;
const VELOCITY_SPAN=.035,MIN_PEAK_SPAN=.020;
const NOISE_SPAN=Math.sqrt(3)*.006; // The diagonal of the ±3 mm pose noise box.
const RECOIL_SPAN=.030,RECOIL_ALIGNMENT=.90;
const CAPACITY=64;

type Sample={x:number;y:number;z:number;time:number;vx:number;vy:number;vz:number;speed:number;peak:number};

/** Stage-space fist motion for contact eligibility. POWER has its own history. */
export class PunchMotionHistory {
  private readonly samples:Sample[]=Array.from({length:CAPACITY},()=>
    ({x:0,y:0,z:0,time:0,vx:0,vy:0,vz:0,speed:0,peak:0}));
  private count=0;
  private cursor=0;
  readonly direction={x:0,y:0,z:0};
  currentSpeed=0;
  currentInward=0;
  backwardSpeed=0;
  recentPeak=0;
  recentInward=false;
  active=false;

  reset(){this.count=this.cursor=0;}
  private sampleAgo(age:number){return this.samples[(this.cursor+CAPACITY-1-age)%CAPACITY];}

  sample(x:number,y:number,z:number,time:number){
    const current=this.samples[this.cursor];
    current.x=x;current.y=y;current.z=z;current.time=time;
    current.vx=current.vy=current.vz=current.speed=current.peak=0;
    this.cursor=(this.cursor+1)%CAPACITY;
    this.count=Math.min(this.count+1,CAPACITY);
    let bestX=0,bestY=0,bestZ=0;
    for(let age=1;age<this.count;age++){
      const previous=this.sampleAgo(age),dt=time-previous.time;
      const dx=x-previous.x,dy=y-previous.y,dz=z-previous.z,span=Math.hypot(dx,dy,dz);
      if(span>NOISE_SPAN){
        // Preserve the newest resolvable motion when a short stroke reverses.
        if(current.speed&&dx*bestX+dy*bestY+dz*bestZ<=0)break;
        bestX=dx;bestY=dy;bestZ=dz;
        current.vx=dx/dt;current.vy=dy/dt;current.vz=dz/dt;current.speed=span/dt;
        // A short cruise can be briefer than the current-velocity window.
        if(dt>=MIN_PEAK_SPAN)current.peak=Math.max(current.peak,current.speed);
      }
      if(dt>=VELOCITY_SPAN)break;
    }
  }

  measure(time:number,axis:Point3){
    const current=this.sampleAgo(0);
    this.currentSpeed=current.speed;
    this.currentInward=-this.project(current,axis);
    this.backwardSpeed=current.vz;
    this.active=this.recentInward=false;
    this.recentPeak=0;
    let heading=-1,returning=-1;
    for(let age=0;age+1<this.count;age++){
      const sample=this.sampleAgo(age),elapsed=time-sample.time;
      if(elapsed>REST_WINDOW||(elapsed>PEAK_WINDOW&&this.active))break;
      const speed=Math.max(sample.speed,sample.peak);
      if(speed<ACTIVE_HAND_SPEED-1e-9)continue;
      this.active=true;
      if(elapsed>PEAK_WINDOW)break;
      this.recentPeak=Math.max(this.recentPeak,speed);
      if(sample.speed<ACTIVE_HAND_SPEED-1e-9)continue;
      if(heading<0)heading=age;
      if(elapsed>INWARD_WINDOW)continue;
      const inward=-this.project(sample,axis);
      if(inward>=ACTIVE_HAND_SPEED-1e-9)this.recentInward=true;
      if(returning<0&&age>heading&&inward>0&&
        (inward>=ACTIVE_HAND_SPEED-1e-9||this.currentInward>-PULLBACK_SPEED)){
        const stroke=this.sampleAgo(heading);
        const dot=stroke.vx*sample.vx+stroke.vy*sample.vy+stroke.vz*sample.vz;
        if(this.project(stroke,axis)>0&&dot< -RECOIL_ALIGNMENT*stroke.speed*sample.speed&&
          Math.hypot(stroke.x-sample.x,stroke.y-sample.y,stroke.z-sample.z)<=RECOIL_SPAN)returning=age;
      }
    }
    this.direction.x=this.direction.y=this.direction.z=0;
    if(returning>=0){
      this.fitDirection(returning);
      const stroke=this.sampleAgo(heading),d=this.direction;
      // A change of course after repositioning is a new stroke. A compact,
      // opposed recoil retains the fitted direction of the arriving stroke.
      if(stroke.vx*d.x+stroke.vy*d.y+stroke.vz*d.z< -RECOIL_ALIGNMENT*stroke.speed)return;
    }
    if(heading>=0)this.fitDirection(heading);
  }

  private project(sample:Sample,axis:Point3){
    return sample.vx*axis.x+sample.vy*axis.y+sample.vz*axis.z;
  }

  private fitDirection(endAge:number){
    const direction=this.direction;
    direction.x=direction.y=direction.z=0;
    const end=this.sampleAgo(endAge),ux=end.vx/end.speed,uy=end.vy/end.speed,uz=end.vz/end.speed;
    let furthest=0,oldest=endAge;
    for(let age=endAge+1;age<this.count;age++){
      const point=this.sampleAgo(age);
      if(age>endAge+1&&end.time-point.time>PEAK_WINDOW)break;
      const x=end.x-point.x,y=end.y-point.y,z=end.z-point.z;
      const along=x*ux+y*uy+z*uz;
      if(along<furthest-NOISE_SPAN||Math.hypot(x-along*ux,y-along*uy,z-along*uz)>.030+.5*along)break;
      if(along>furthest){furthest=along;oldest=age;}
    }
    if(furthest<=NOISE_SPAN)return;

    // Fit a line in space instead of fitting position against time. A punch
    // can slow or stop without biasing the fit towards the last noisy pose.
    let sx=0,sy=0,sz=0,sp=0,spx=0,spy=0,spz=0;
    const count=oldest-endAge+1;
    for(let age=endAge;age<=oldest;age++){
      const point=this.sampleAgo(age),x=point.x-end.x,y=point.y-end.y,z=point.z-end.z;
      const along=x*ux+y*uy+z*uz;
      sx+=x;sy+=y;sz+=z;sp+=along;
      spx+=along*x;spy+=along*y;spz+=along*z;
    }
    const dx=spx-sp*sx/count,dy=spy-sp*sy/count,dz=spz-sp*sz/count,length=Math.hypot(dx,dy,dz);
    direction.x=dx/length;direction.y=dy/length;direction.z=dz/length;
  }
}
