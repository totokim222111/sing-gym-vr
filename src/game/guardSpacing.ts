import {bodyEnd} from './bodyJudge';
import type {GuardNote,PlayNote} from './types';

export const GUARD_CHANGE_SECONDS=.5;
const eps=1e-7;
const margin=GUARD_CHANGE_SECONDS+.001;

/** Both hands must be free from the first through the last guard beat. */
export function clearsGuard(t:number,guard:GuardNote){
  return t<guard.t-GUARD_CHANGE_SECONDS-eps||t>bodyEnd(guard)+GUARD_CHANGE_SECONDS+eps;
}

/** Repair a sorted legacy chart without shifting any punch. Keep the guard
 * in its original gap, favour the original pulse, then subdivide on beat.
 * A short gap can still teach a single block. Avoid rapid rolls below 225 ms. */
export function spaceGuards<T extends PlayNote>(notes:T[],bpm:number,duration:number,leadIn:number):T[]{
  if(!notes.some(n=>n.k==='guard'))return notes;
  const beat=60/bpm;
  const out:T[]=[];
  let changed=false,previousPunch=-Infinity,nextPunch=0;
  for(let i=0;i<notes.length;i++){
    const g=notes[i];
    if(g.k==='punch')previousPunch=g.t;
    if(g.k!=='guard'){out.push(g);continue;}
    // A step or weave between the punch and the guard must not hide a conflict.
    nextPunch=Math.max(nextPunch,i+1);
    while(nextPunch<notes.length&&notes[nextPunch].k!=='punch')nextPunch++;
    const prev=out.at(-1),next=notes[i+1];
    if(clearsGuard(previousPunch,g)&&clearsGuard(notes[nextPunch]?.t??Infinity,g)){
      out.push(g);continue;
    }
    changed=true;
    const start=Math.max(leadIn,prev?.k==='punch'?prev.t+margin:prev&&prev.k!=='slash'?bodyEnd(prev)+.7:0);
    const stop=Math.min(duration,next?.k==='punch'?next.t-margin:next?next.t-.7:duration);
    if(stop<start)continue;
    // Pick the longest usable musical subdivision. Keep both sides clear
    // even when milliseconds are rounded on export.
    const steps=[g.interval,beat*2,beat,beat/2,beat/3,beat/4].filter(
      n=>n<=g.interval+eps&&n>=Math.min(.225,g.interval)-eps);
    let count=g.count,interval=g.interval;
    for(;count>1;count--){
      const step=steps.find(n=>n*(count-1)<=stop-start);
      if(step!==undefined){interval=step;break;}
    }
    const last=stop-interval*(count-1);
    let t=Math.max(start,Math.min(g.t,last));
    for(const unit of [beat,beat/2,beat/4]){
      const min=Math.ceil((start-g.t)/unit),max=Math.floor((last-g.t)/unit);
      if(min>max)continue;
      const candidate=g.t+Math.max(min,Math.min(0,max))*unit;
      if(Math.abs(candidate-g.t)<=Math.abs(t-g.t)+beat*.25){t=candidate;break;}
    }
    out.push({...g,t,b:g.b+(t-g.t)/beat,count,interval});
  }
  return changed?out:notes;
}
