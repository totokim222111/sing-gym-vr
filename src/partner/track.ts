import {Vector3} from 'three';
import type {BodyNote,Hand,HandNote,PlayChart,PlayNote} from '../game/types';
import {isHandNote} from '../game/types';
import {bodyEnd,guardBeatTime} from '../game/bodyJudge';
import {cutAxes} from '../game/swordLayout';

const limit=(n:number)=>Math.max(0,Math.min(1,n));
export function ease(x:number){const k=limit(x);return k*k*(3-2*k);}
export const sideOf=(hand:Hand)=>hand==='L'?1:-1;
const EPS=1e-6;
export const LEAD=.76;
export const BURST=.19;
export type Cue={t:number;note:PlayNote;index:number;point:Vector3;axis:Vector3};
export type Strike=Cue & {note:HandNote};
export type BodyCue=Cue & {note:BodyNote};

// The avatar looks along +Z. Its anatomical left is +X, hence the reflected chart X.
function strike(note:HandNote,index:number):Strike {
  const s=sideOf(note.hand),point=new Vector3(),axis=new Vector3();
  if(note.k==='slash'){
    point.set(-note.col*.074,.462+(note.row-1)*.094,.381);
    const [x,y]=cutAxes[note.dir];
    if(note.dir==='any')axis.set(s*.67,-.74,0).normalize();
    else axis.set(-x,y,0);
  }else{
    const row=note.row==='high'?1:note.row==='low'?-1:0;
    point.set(s*(note.col===0?.083:.133),.449+row*.056,.223);
    if(note.dir==='F')axis.set(0,0,1);
    else{
      const [x,y]=cutAxes[note.dir];
      axis.set(-x,y,.35).normalize();
    }
  }
  return {t:note.t,index,note,point,axis};
}
function lowerBound(keys:readonly Cue[],time:number){
  let l=0,r=keys.length;
  while(l<r){const m=(l+r)>>>1;if(keys[m].t<time)l=m+1;else r=m;}
  return l;
}

// Each contact remains on its own chart timestamp, including very short one-hand rolls.
// Compress the preparation and recovery only where the neighbouring stroke overlaps.
export class ArmMotion {
  readonly wrist=new Vector3();
  readonly tip=new Vector3();
  readonly hits:Strike[]=[];
  force=0;
  private readonly glove=new Vector3();
  private readonly edge=new Vector3();
  private readonly guard=new Vector3();
  private readonly restTip=new Vector3();
  constructor(readonly sign:number){}
  sample(t:number,guard:number,breath:number,duck:number){
    const keys=this.hits,i=lowerBound(keys,t),last=keys[i-1],next=keys[i];
    const gap=last&&next?Math.max(EPS,next.t-last.t):Infinity;
    this.force=0;
    this.guard.set(this.sign*(.144-.065*guard),.427+.081*guard+breath,.076+.056*guard);
    // The nearer lightstick rests across the little stage, clear of the face.
    if(this.sign>0)this.restTip.set(.31,.365+breath,.35);
    else this.restTip.set(-.245,.658+breath,.324);
    this.wrist.copy(this.guard);this.tip.copy(this.restTip);
    if(last)this.blend(last,t-last.t,Math.min(gap,.27),duck);
    if(next)this.blend(next,t-next.t,Math.min(gap,.245),duck);
    this.force=Math.min(1,this.force);
  }
  private blend(c:Strike,dt:number,span:number,duck:number){
    if(Math.abs(dt)>=span)return;
    const s=this.sign,w=ease(1-Math.abs(dt)/span);
    // The tangent is still non-zero at the centre of the stroke. Scale the arc
    // on fast rolls so a wrist never teleports to the next target.
    const travel=Math.sin(Math.PI*dt/span)*Math.min(1,span/.16);
    if(c.note.k==='slash'){
      this.glove.set(.075*s+c.point.x*.29,.421+(c.point.y-.462)*.35,.138);
      this.glove.addScaledVector(c.axis,travel*.082);
      this.edge.copy(c.point).addScaledVector(c.axis,travel*.41);
      this.edge.sub(this.restTip);this.tip.addScaledVector(this.edge,w);
    }else{
      this.glove.copy(c.point);
      this.glove.z-=.060;
      this.glove.addScaledVector(c.axis,travel*.092);
      this.glove.x+=s*.058*Math.max(0,-travel);
      this.glove.y+=.018*duck;
    }
    this.glove.sub(this.guard);this.wrist.addScaledVector(this.glove,w);
    this.force+=w;
  }
}

export class PartnerTrack {
  readonly left=new ArmMotion(1);
  readonly right=new ArmMotion(-1);
  readonly cues:Cue[]=[];
  private readonly body:BodyCue[]=[];
  private longest=0;
  duck=0;shift=0;guard=0;step=0;impact=0;happy=0;greeting=0;first=0;end=0;
  private readonly wave=new Vector3();
  constructor(readonly chart:PlayChart){
    for(let index=0;index<chart.notes.length;index++){
      const note=chart.notes[index];
      if(isHandNote(note)){
        const c=strike(note,index);
        this.cues.push(c);
        (note.hand==='L'?this.left:this.right).hits.push(c);
      }else{
        const point=new Vector3(0,note.k==='step'?.48:note.k==='guard'?.53:note.k==='weave'?.944:.906,note.k==='guard'?.207:.07);
        const axis=new Vector3();
        const key={t:note.t,index,note,point,axis};
        this.body.push(key);
        this.longest=Math.max(this.longest,bodyEnd(note)-note.t);
        this.cues.push(key);
        if(note.k==='guard')for(let i=1;i<note.count;i++)this.cues.push({...key,t:guardBeatTime(note,i)});
      }
    }
    // Interleaved guard beats are the only additional events. The chart arrays are read-only.
    this.cues.sort((a,b)=>a.t-b.t);
  }
  sample(time:number,beat:number){
    this.guard=this.duck=this.shift=this.step=this.impact=this.happy=0;
    const start=lowerBound(this.body,time-this.longest-.45);
    for(let i=start;i<this.body.length;i++){
      const n=this.body[i].note;
      if(n.t>time+.42)break;
      const d=time-n.t;
      const weight=ease((d+.36)/.32)*ease((bodyEnd(n)-time+.38)/.33);
      if(n.k==='squat')this.duck=Math.max(this.duck,weight);
      if(n.k==='guard')this.guard=Math.max(this.guard,weight);
      if(n.k==='step'){this.step=sideOf(n.side)*weight;this.shift=this.step;}
      if(n.k==='weave'){
        this.shift=(n.dir==='LR'?1:-1)*(1-2*ease((d+.35)/.6))*weight;
        this.duck=Math.max(this.duck,weight*.82);
      }
    }
    const next=lowerBound(this.cues,time+EPS);
    this.first=lowerBound(this.cues,time-BURST);
    this.end=lowerBound(this.cues,time+LEAD);
    for(let i=this.first;i<next;i++)this.impact=Math.max(this.impact,ease(1-(time-this.cues[i].t)/BURST));
    if(next){
      const k=next===this.cues.length?next:next-next%8;
      if(k>0){
        const d=time-this.cues[k-1].t;
        this.happy=ease(d/.085)*ease((.51-d)/.24);
      }
    }
    const breath=Math.sin(beat*2*Math.PI)*.009;
    this.left.sample(time,this.guard,breath,this.duck);
    this.right.sample(time,this.guard,-breath,this.duck);
    this.greeting=ease((time+3.3)/.47)*ease((-.53-time)/.46);
    if(this.greeting){
      const sway=Math.sin((time+2.63)*10.4);
      this.left.wrist.lerp(this.wave.set(.215+.034*sway,.578-.028*sway,.057),this.greeting);
      this.left.tip.lerp(this.wave.set(.35+.14*sway,.843,.217),this.greeting);
      this.happy=.86*this.greeting;
    }
  }
}
