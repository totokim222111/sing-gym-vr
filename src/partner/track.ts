import {Vector3} from 'three';
import {planPunches,PunchDrive,type PunchTiming} from './boxing';
import type {BodyNote,Hand,HandNote,PlayChart,PlayNote} from '../game/types';
import {isHandNote} from '../game/types';
import {bodyEnd,guardBeatTime} from '../game/bodyJudge';
import {cutAxes} from '../game/swordLayout';

const limit=(n:number)=>Math.max(0,Math.min(1,n));
export function ease(x:number){const k=limit(x);return k*k*(3-2*k);}
/** Wind-up at -1, contact at 0, follow-through at 1. */
const swing=(u:number)=>Math.abs(u)<1?Math.sin(Math.PI*u)*ease(1-Math.abs(u)):0;
export const sideOf=(hand:Hand)=>hand==='L'?1:-1;
const EPS=1e-6;
const sameTime=1e-5;
const flurry=.072;
export const LEAD=.76;
export const BURST=.19;
export type Cue={t:number;note:PlayNote;index:number;point:Vector3;axis:Vector3};
export type Strike=Cue & {note:HandNote;stack?:boolean;punch?:PunchTiming};
export type BodyCue=Cue & {note:BodyNote};

/** An imported map can put two to four targets on a single sweep. The hand
 * traverses their common axis, while each token retains its own time and lane.
 * Fit the two outer points, so changing the order of a stack in a file doesn't
 * reverse the swing or leave the middle of an uneven triple off-centre. */
function sweep(keys:Strike[],first:number,end:number):Strike{
  const key=keys[first],preferred=new Vector3();
  let a=key.point,b=a,lengthSq=0;
  for(let j=first;j<end;j++){
    const target=keys[j];
    if(target.note.k==='slash'&&target.note.dir!=='any')preferred.add(target.axis);
    for(let k=first;k<j;k++){
      const start=keys[k].point,d=start.distanceToSquared(target.point);
      if(d>lengthSq){lengthSq=d;a=start;b=target.point;}
    }
  }
  if(!lengthSq)return key;
  const axis=new Vector3().subVectors(b,a).normalize();
  if(preferred.lengthSq()<EPS)preferred.copy(key.axis);
  const dot=axis.dot(preferred);
  if(dot<-EPS||Math.abs(dot)<=EPS&&(axis.y>EPS||Math.abs(axis.y)<=EPS&&axis.x<0))axis.negate();
  return {...key,point:new Vector3().lerpVectors(a,b,.5),axis,stack:true};
}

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
function lowerBound(keys:readonly {t:number}[],time:number){
  let l=0,r=keys.length;
  while(l<r){const m=(l+r)>>>1;if(keys[m].t<time)l=m+1;else r=m;}
  return l;
}

// Each token keeps its time, including dot rolls and one-hand stacks. Only the
// wrist path is shared across a stack, passing through its centre on the beat.
export class ArmMotion {
  readonly wrist=new Vector3();
  readonly tip=new Vector3();
  readonly hits:Strike[]=[];
  readonly drive=new PunchDrive();
  readonly trailStart=new Vector3();
  private readonly earlier=new PunchDrive();
  trail=0;
  force=0;
  private readonly glove=new Vector3();
  private readonly edge=new Vector3();
  private readonly guard=new Vector3();
  private readonly restTip=new Vector3();
  private readonly from=new Vector3();
  private readonly to=new Vector3();
  /** Body behind a blade. The hips lead, the ribs follow and the hair is last.
   * Positive turns bring the right shoulder forward, a positive fold bends the knees. */
  hip=0;turn=0;lag=0;fold=0;
  constructor(readonly sign:number){}
  compile(){
    const keys=this.hits;
    let count=0;
    for(let i=0;i<keys.length;){
      let j=i+1;
      if(keys[i].note.k==='slash'){
        while(j<keys.length&&keys[j].note.k==='slash'&&keys[j].t-keys[i].t<sameTime)j++;
      }
      keys[count++]=j===i+1?keys[i]:sweep(keys,i,j);
      i=j;
    }
    keys.length=count;
    // A dot following an arrow at 10–70 ms is part of the same sweep. Let the
    // direction of the line govern the free tip instead of snapping to a fixed
    // diagonal. Do not modify the chart-facing cues used to place the tokens.
    for(let i=0;i<count;i++){
      const c=keys[i],prev=keys[i-1],next=keys[i+1];
      if(c.stack||c.note.k!=='slash'||c.note.dir!=='any')continue;
      const a=prev&&c.t-prev.t<flurry?prev:c,b=next&&next.t-c.t<flurry?next:c;
      if(a===b)continue;
      const axis=new Vector3().subVectors(b.point,a.point);
      if(axis.lengthSq()>EPS)keys[i]={...c,axis:axis.normalize()};
    }
  }
  sample(t:number,guard:number,breath:number,boxing:boolean){
    const keys=this.hits,i=lowerBound(keys,t),last=keys[i-1],next=keys[i];
    const gap=last&&next?Math.max(EPS,next.t-last.t):Infinity;
    this.force=this.trail=0;this.drive.reset();
    this.hip=this.turn=this.lag=this.fold=0;
    this.guard.set(this.sign*(.144-.065*guard),.427+.081*guard+breath,.076+.056*guard);
    // The nearer lightstick rests across the little stage, clear of the face.
    if(this.sign>0)this.restTip.set(.31,.365+breath,.35);
    else this.restTip.set(-.245,.658+breath,.324);
    this.wrist.copy(this.guard);this.tip.copy(this.restTip);
    if(next?.punch||last?.punch||boxing&&!keys.length){
      const a=last?.punch&&t-last.t<last.punch.after?last:undefined;
      const b=next?.punch&&(next.t-t<next.punch.before||next.t===t)?next:undefined;
      const strike=b??a;
      if(strike||(!last||last.punch)&&(!next||next.punch)){
        this.wrist.set(this.sign*(.134-.055*guard),.471+.04*guard+breath,.052+.01*this.sign+.064*guard);
        if(strike){
          const dt=t-strike.t;
          this.trailStart.copy(this.wrist);
          this.drive.apply(this.wrist,strike,dt,this.sign);
          this.force=this.drive.reach;
          // Resample the approach, not the previous rendered frame. This
          // stays the same after a seek and at different display rates.
          if(this.force>.04&&dt<.044){
            this.earlier.reset();
            this.earlier.apply(this.trailStart,strike,dt-Math.min(.058,strike.punch!.before*.47),this.sign);
            this.trail=ease((this.force-.04)/.68)*ease((.044-dt)/.04);
          }
        }
        return;
      }
    }
    if(gap<flurry&&last.note.k==='slash'&&next.note.k==='slash'){
      const phase=limit((t-last.t)/gap);
      this.tip.lerpVectors(last.point,next.point,phase);
      this.wrist.set(.075*this.sign+this.tip.x*.29,.421+(this.tip.y-.462)*.35,.138);
      this.force=1;
    }else{
      if(last&&next&&!last.punch&&!next.punch)this.carry(last,next,(t-last.t)/gap,gap);
      if(last)this.blend(last,t-last.t,Math.min(gap,.27));
      if(next)this.blend(next,t-next.t,Math.min(gap,.245));
    }
    this.force=Math.min(1,this.force);
  }
  /** Between two cuts the blade moves from one follow-through to the next
   * wind-up. A down cut leaves it low for the up cut; it only comes back to
   * rest when there is time. A repeated direction returns closer to the body. */
  private carry(last:Strike,next:Strike,phase:number,gap:number){
    const keep=ease((1.5-gap)/.75);
    if(!keep)return;
    const {from,to}=this,s=this.sign,u=ease(phase);
    from.copy(last.point).addScaledVector(last.axis,.34);
    to.copy(next.point).addScaledVector(next.axis,-.34);
    const back=Math.sin(Math.PI*u)*Math.min(1,from.distanceTo(to)/.6);
    // Wait for a high cut with the nearer blade in front of the jacket, below the face.
    if(s>0){from.y=Math.min(from.y,.56);to.y=Math.min(to.y,.56);}
    from.lerp(to,u);from.y=Math.max(.05,from.y);
    from.x+=s*.075*back;from.z-=.10*back;
    this.restTip.lerp(from,keep);
    from.set(.075*s+last.point.x*.29,.421+(last.point.y-.462)*.35,.138).addScaledVector(last.axis,.068);
    to.set(.075*s+next.point.x*.29,.421+(next.point.y-.462)*.35,.138).addScaledVector(next.axis,-.068);
    from.lerp(to,u);from.x+=s*.022*back;from.z-=.030*back;
    this.guard.lerp(from,keep);
    this.tip.copy(this.restTip);this.wrist.copy(this.guard);
  }
  private blend(c:Strike,dt:number,span:number){
    if(c.punch||Math.abs(dt)>=span)return;
    const s=this.sign,w=ease(1-Math.abs(dt)/span);
    // The tangent is still non-zero at the centre of the stroke. Scale the arc
    // on fast rolls so a wrist never teleports to the next target.
    const travel=Math.sin(Math.PI*dt/span)*Math.min(1,span/.16);
    this.glove.set(.075*s+c.point.x*.29,.421+(c.point.y-.462)*.35,.138);
    this.glove.addScaledVector(c.axis,travel*.082);
    this.edge.copy(c.point).addScaledVector(c.axis,travel*.41);
    this.edge.sub(this.restTip);this.tip.addScaledVector(this.edge,w);
    this.glove.sub(this.guard);this.wrist.addScaledVector(this.glove,w);
    this.force+=w;
    // Fast rolls stay in the arms. A cut with room behind it uses the legs.
    const u=dt/span,room=1.6*limit((span-.07)/.15);
    const aim=.65*c.axis.x-.55*s,body=swing(u)*room,twist=aim*room;
    this.hip+=twist*swing(u+.17);this.turn+=aim*body;this.lag+=twist*swing(u-.24);
    this.fold-=c.axis.y*body;
  }
}

export class PartnerTrack {
  readonly left=new ArmMotion(1);
  readonly right=new ArmMotion(-1);
  readonly cues:Cue[]=[];
  private readonly body:BodyCue[]=[];
  private longest=0;
  private readonly rests:{t:number;until:number;spontaneous:boolean}[]=[];
  private lastCheer=-Infinity;
  private comboAt=-Infinity;
  glance=0;cheer=0;
  /** Sways on the beat while no marker is near. */
  groove=0;
  duck=0;shift=0;guard=0;step=0;impact=0;happy=0;greeting=0;first=0;end=0;
  private readonly wave=new Vector3();
  constructor(readonly chart:Pick<PlayChart,'mode'|'notes'|'bpm'|'duration'>){
    const punches:Strike[]=[];
    let busyUntil=-Infinity;
    for(let index=0;index<chart.notes.length;index++){
      const note=chart.notes[index];
      if(index&&note.t-busyUntil>=1.85)this.rest(busyUntil,note.t);
      busyUntil=Math.max(busyUntil,isHandNote(note)?note.t:bodyEnd(note));
      if(isHandNote(note)){
        const c=strike(note,index);
        this.cues.push(c);if(note.k==='punch')punches.push(c);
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
    if(chart.notes.length&&chart.duration-busyUntil>=1.85)this.rest(busyUntil,chart.duration);
    planPunches(punches,chart.bpm);
    // Anchor the pocket over the anticipated stance, just once per cue.
    // Weaving during the approach must never drag a star after the glove.
    if(this.body.length){
      for(const c of punches){
        this.sampleBody(c.t);
        c.point.x+=.078*this.shift;
      }
      this.guard=this.duck=this.shift=this.step=0;
    }
    this.left.compile();this.right.compile();
    // Interleaved guard beats are the only additional events. The chart arrays are read-only.
    this.cues.sort((a,b)=>a.t-b.t);
  }
  private rest(end:number,next:number){
    // Wait for the last recoil. Return to guard before the next marker arrives.
    const t=end+.40;
    const spontaneous=t-this.lastCheer>=9;
    if(spontaneous)this.lastCheer=t;
    this.rests.push({t,until:Math.min(t+1.28,next-.55),spontaneous});
  }
  celebrate(at:number){this.comboAt=at;}
  private react(time:number,boxing:boolean){
    const elapsed=time-this.comboAt;
    const smile=ease(elapsed/.11)*ease((.53-elapsed)/.21);
    this.happy=Math.max(this.happy,.83*smile);
    // A quick nod is enough during a run. Never release the guard to celebrate
    // a combo unless the chart has a real break, including held body notes.
    this.glance=.19*smile;
    this.cheer=0;
    const key=lowerBound(this.rests,time+EPS)-1;
    const rest=this.rests[key];
    if(!rest||time>=rest.until)return;
    const recentCombo=rest.t-this.comboAt;
    if(!rest.spontaneous&&(recentCombo<0||recentCombo>=3.5))return;
    const up=ease((time-rest.t)/.32)*ease((rest.until-time)/.39);
    this.glance=Math.max(this.glance,up);
    this.happy=Math.max(this.happy,up*.93);
    if(!boxing)return;
    this.cheer=up;
    for(let s=-1;s<=1;s+=2){
      const arm=s>0?this.left:this.right;
      arm.wrist.lerp(this.wave.set(s*.247,.61+.01*Math.sin((time-rest.t)*10+s),.048),up);
    }
  }
  private sampleBody(time:number){
    this.guard=this.duck=this.shift=this.step=0;
    const start=lowerBound(this.body,time-this.longest-.45);
    for(let i=start;i<this.body.length;i++){
      const n=this.body[i].note;
      if(n.t>time+.42)break;
      const d=time-n.t;
      const weight=ease((d+.36)/.32)*ease((bodyEnd(n)-time+.38)/.33);
      if(n.k==='squat')this.duck=Math.max(this.duck,weight);
      if(n.k==='guard')this.guard=Math.max(this.guard,weight);
      // Hand over between overlapping moves instead of dropping the first one.
      if(n.k==='step'){
        this.step+=(sideOf(n.side)-this.step)*weight;
        this.shift+=(sideOf(n.side)-this.shift)*weight;
      }
      if(n.k==='weave'){
        this.shift+=((n.dir==='LR'?1:-1)*(1-2*ease((d+.35)/.6))-this.shift)*weight;
        this.duck=Math.max(this.duck,weight*.82);
      }
    }
  }
  sample(time:number,beat:number){
    this.impact=this.happy=0;
    this.sampleBody(time);
    const next=lowerBound(this.cues,time+EPS);
    this.first=lowerBound(this.cues,time-BURST);
    this.end=lowerBound(this.cues,time+LEAD);
    for(let i=this.first;i<next;i++)this.impact=Math.max(this.impact,ease(1-(time-this.cues[i].t)/BURST));
    if(next){
      const k=next===this.cues.length?next:next-next%8;
      if(k>0){
        const at=this.cues[k-1].t,d=time-at;
        // A quick smile between flurries. Keep the eyes open for the next
        // run of notes, even when a double is counted on the same beat.
        const span=k<8||k===this.cues.length ? .51 : Math.min(.51,.22+.13*(at-this.cues[k-8].t));
        this.happy=ease(d/(span*.19))*ease((span-d)/(span*.34));
      }
    }
    const breath=Math.sin(beat*2*Math.PI)*.009;
    const boxing=this.chart.mode!=='sword';
    this.left.sample(time,this.guard,breath,boxing);
    this.right.sample(time,this.guard,-breath,boxing);
    this.react(time,boxing);
    const before=this.cues[next-1],after=this.cues[next];
    this.groove=(before?ease((time-before.t-.45)/.6):1)*(after?ease((after.t-time-.75)/.5):1)
      *(1-this.duck)*(1-this.guard)*(1-Math.abs(this.step))*(1-this.cheer);
    if(this.groove){
      const side=Math.sin(beat*Math.PI)*this.groove;
      for(let s=-1;s<=1;s+=2){
        const arm=s>0?this.left:this.right;
        arm.tip.x+=.075*side;arm.tip.y+=.022*s*side;
        arm.wrist.x+=.016*side;arm.wrist.y+=.014*s*side;
      }
    }
    this.greeting=ease((time+3.3)/.47)*ease((-.53-time)/.46);
    if(this.greeting){
      const sway=Math.sin((time+2.63)*10.4);
      this.left.wrist.lerp(this.wave.set(.215+.034*sway,.578-.028*sway,.057),this.greeting);
      this.left.tip.lerp(this.wave.set(.35+.14*sway,.843,.217),this.greeting);
      this.happy=this.greeting;
    }
  }
}
