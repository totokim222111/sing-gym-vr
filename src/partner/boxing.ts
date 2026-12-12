import type {Vector3} from 'three';
import type {Strike} from './track';

const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const ease=(v:number)=>{const u=clamp(v);return u*u*(3-2*u);};
const arch=(u:number)=>u<=0||u>=1?0:16*u*u*(1-u)*(1-u);

export type PunchTiming={
  before:number;after:number;power:number;hook:boolean;lift:number;cross:boolean;
};

/** Plan with the actual gaps in seconds. Tempo only affects the maximum
 * wind-up for isolated notes. A pair of hands shares time but never a clock.
 * Each arm is home between two of its own strikes, including 80 ms pairs. */
export function planPunches(hits:Strike[],bpm:number){
  const beat=60/Math.min(215,Math.max(65,bpm||120));
  const maxLead=Math.min(.325,.183+.25*beat);
  const maxTail=Math.min(.355,.18+.31*beat);
  const last=[-Infinity,-Infinity],next=[Infinity,Infinity];
  for(let i=0;i<hits.length;i++){
    const c=hits[i],n=c.note;
    if(n.k!=='punch')continue;
    const hand=n.hand==='L'?0:1;
    const own=c.t-last[hand],near=c.t-(hits[i-1]?.t??-Infinity);
    last[hand]=c.t;
    const hook=n.dir==='L'||n.dir==='R';
    const lift=n.dir.startsWith('U')?1:n.dir.startsWith('D')?-1:0;
    const cross=!!hand&&n.dir==='F';
    // At most half of a same-hand interval belongs to either gesture.
    // Each side of an alternating flurry can already be preparing during recovery.
    c.punch={before:Math.min(maxLead,own*.50,near>.001?near*1.16+.021:Infinity),
      after:maxTail,power:1,hook,lift,cross};
  }
  for(let i=hits.length-1;i>=0;i--){
    const c=hits[i],p=c.punch;
    if(!p)continue;
    const hand=c.note.hand==='L'?0:1;
    const own=next[hand]-c.t,near=(hits[i+1]?.t??Infinity)-c.t;
    next[hand]=c.t;
    p.after=Math.min(maxTail,own*.50,near>.001?near*1.12+.016:Infinity);
    const room=ease((Math.min(p.before,p.after)-.068)/.177);
    p.power=(.58+.42*room)*(p.hook?1.12:p.lift?1.06:p.cross?1.04:.87);
    if(p.hook){
      c.point.x*=.86;c.point.z=.206+.022*room;
    }else if(p.lift){
      if(p.lift<0)c.point.y=.365+.46*(c.point.y-.449);
      else c.point.y+=.010;
      c.point.z=.207+.016*room;
    }else c.point.z=.223+room*(p.cross?.047:.039);
  }
}

// A cue is evaluated in absolute song time. No spring state, no extra event
// queues and no allocations in the render loop. Turning starts at the hips,
// then reaches the rib cage and the clavicle before the mitt meets its mark.
function drive(u:number,peak:number,release:number){
  return ease((u+.74)/(.74+peak))*ease((release-u)/(release-peak));
}

export class PunchDrive {
  hips=0;waist=0;chest=0;shoulder=0;heel=0;
  lean=0;dip=0;forward=0;shift=0;load=0;
  reach=0;elbow=0;guard=0;pitch=0;yaw=0;roll=0;lag=0;
  reset(){
    this.hips=this.waist=this.chest=this.shoulder=this.heel=0;
    this.lean=this.dip=this.forward=this.shift=this.load=0;
    this.reach=this.elbow=this.guard=this.pitch=this.yaw=this.roll=this.lag=0;
  }
  apply(wrist:Vector3,key:Strike,dt:number,s:number){
    const {before,after,power,hook,lift,cross}=key.punch!;
    const u=dt===0?0:dt/(dt<0?before:after);
    if(u<=-1||u>=1)return;
    const coil=arch((u+1)/.61),load=arch((u+1)/.77);
    const hip=drive(u,-.27,.83),waist=drive(u,-.17,.89);
    const rib=drive(u,-.093,.91),reach=drive(u,-.035,.87);
    const jab=!cross&&!hook&&!lift;
    const twist=power*(jab?.76:hook?1.12:1);
    this.hips=(hip-.42*coil)*twist;
    this.waist=(waist-.35*coil)*twist;
    this.chest=(rib-.31*load)*twist;
    this.shoulder=(reach-.19*load)*power;
    this.heel=(jab?0:hip)*power;
    this.shift=(hip-.89*load)*power;
    this.lean=(rib-.48*coil)*power;
    this.forward=(waist-.53*load)*power;
    this.load=load*power;
    this.lag=(drive(u,.15,1)-rib)*power;
    this.dip=(load*(lift>0?.044:hook?.025:lift<0?-.008:.012)
      +waist*(lift>0?-.014:lift<0?.038:hook?.008:-.004))*power;
    this.guard=reach*power;
    this.elbow=hook?drive(u,-.16,.84):lift<0?load*.64:0;

    const hit=ease((u+.63)/.63)*ease((.92-u)/.88);
    const turn=drive(u,-.035,.80);
    const arc=arch((u+.86)/.86);
    this.reach=hit;
    // Artist-space forearm normals. The mitt is 5 cm ahead of the wrist.
    // A rising/falling strike tilts the palm. A hook turns it across the lane.
    this.yaw=hook?Math.sign(key.axis.x)*.82*turn:s*.12*load;
    this.pitch=lift?-.86*lift*turn:hook?-.07*turn:-.12*load;
    this.roll=s*(lift>0?.93:hook?.45:-.29)*turn;
    const z=Math.cos(this.pitch)*Math.cos(this.yaw);
    const x=Math.cos(this.pitch)*Math.sin(this.yaw),y=-Math.sin(this.pitch);
    const point=key.point,axis=key.axis;
    // The motion passes through the target with a non-zero tangent. Both
    // sides use the same velocity at contact, even with uneven beat spacing.
    const slope=Math.min(2.25,.26/Math.max(before,after,.001));
    const travel=dt*slope*(u<0?ease(1+u/.48):ease(1-u/.49));
    wrist.x+=(point.x-.05*x-wrist.x)*hit+s*(hook?.083*arc:.016*load)+axis.x*travel;
    wrist.y+=(point.y-.05*y-wrist.y)*hit+(hook?.018:lift?-.067*lift:-.010)*load+axis.y*travel;
    wrist.z+=(point.z-.060*z-wrist.z)*hit-.032*load+(hook?.029:lift?.023:0)*arc+axis.z*travel;
  }
}
