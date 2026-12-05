import type { ContactReason,ContactTrace } from './engine';
import type { Hand } from './types';

export type DebugReason=Exclude<ContactReason,'outside'|'hit'>;
export interface HitRecord {
  kind:'miss'|'deflect';reason:DebugReason;index:number;hand:Hand;speed:number;
  angleDeg:number;cutAngleDeg?:number|null;incidenceDeg:number|null;offsetMs:number;x:number;y:number;z:number;
}
export const reasonLabels:Record<DebugReason,string>={
  resting:'움직임 없음',slow:'속도 낮음',outward:'빠른 회수',tracking:'추적 끊김',face:'타깃 뒷면',wrong_hand:'반대 손',reverse:'베기 방향 반대',
};

/** One record per unresolved contact episode. A later success within the same
 * overlap cancels the provisional miss. All counts are per run, even after eviction. */
export class HitRecorder {
  private pending=new Map<number,HitRecord>();
  misses=0;deflects=0;
  constructor(readonly log:HitRecord[],private publish:(record:HitRecord)=>void){}
  private append(entry:HitRecord){
    if(entry.kind==='miss')this.misses++;else this.deflects++;
    if(this.log.length>=200)this.log.shift();
    this.log.push(entry);this.publish(entry);
  }
  private end(key:number){
    const entry=this.pending.get(key);
    if(entry){this.pending.delete(key);this.append(entry);}
  }
  readonly trace:ContactTrace=(index,hand,reason,vx,vy,vz,offset,x,y,z,measuredSpeed,incidenceDeg,cutAngleDeg)=>{
    const key=index*2+Number(hand==='R');
    if(reason==='outside'){this.end(key);return;}
    if(reason==='hit'){this.pending.delete(key);return;}
    const deflect=reason==='wrong_hand'||reason==='face'||reason==='reverse';
    let entry=this.pending.get(key);
    if(!entry){
      entry={kind:'miss',index,hand,reason,speed:0,angleDeg:0,incidenceDeg:null,offsetMs:0,x,y,z};
      this.pending.set(key,entry);
    }
    entry.reason=reason;entry.x=x;entry.y=y;entry.z=z;entry.offsetMs=offset*1000;
    const magnitude=Math.hypot(vx,vy,vz);
    entry.speed=measuredSpeed??magnitude;
    entry.angleDeg=magnitude?Math.acos(Math.max(-1,Math.min(1,-vz/magnitude)))*180/Math.PI:0;
    entry.incidenceDeg=incidenceDeg??null;
    if(cutAngleDeg!==undefined)entry.cutAngleDeg=cutAngleDeg;
    if(deflect){entry.kind='deflect';this.pending.delete(key);this.append(entry);}
  };
  finishNote(index:number){this.end(index*2);this.end(index*2+1);}
  finish(){for(const key of this.pending.keys())this.end(key);}
  reset(){this.pending.clear();this.misses=this.deflects=0;}
  get summary(){return `판정 기록: 놓침 ${this.misses}, 튕김 ${this.deflects}`;}
}
