export const MISS_DOUBLE_SECONDS=.12;
const CUE_INTERVAL=.25;

type PendingMiss={beat:number;sumX:number;count:number;deadline:number};
export type MissCueState={consecutive:number;lastPlayed:number;pending?:PendingMiss};
type MissCueEvent=
  | {kind:'miss';time:number;beat:number;x:number}
  | {kind:'hit'|'flush';time:number};
type Cue={x:number;levelDb:number};

export const initialMissCue:MissCueState={consecutive:0,lastPlayed:-Infinity};

/** Song time drives the cooldown. Only hand-note outcomes enter this reducer. */
export function stepMissCue(state:MissCueState,event:MissCueEvent):{state:MissCueState;cue?:Cue}{
  const {pending}=state;
  if(event.kind==='miss'){
    if(pending?.count===1&&Math.abs(event.beat-pending.beat)<=MISS_DOUBLE_SECONDS+1e-9){
      return {state:{...state,pending:{...pending,sumX:pending.sumX+event.x,count:pending.count+1}}};
    }
    const previous=stepMissCue(state,{kind:'flush',time:event.time});
    return {...previous,state:{...previous.state,pending:{beat:event.beat,sumX:event.x,count:1,deadline:event.time+MISS_DOUBLE_SECONDS}}};
  }
  const play=!!pending&&state.consecutive<2&&event.time-state.lastPlayed>=CUE_INTERVAL-1e-9;
  const cue=play?{x:pending.sumX/pending.count,levelDb:state.consecutive===0?0:-5}:undefined;
  return {state:{
    consecutive:event.kind==='hit'?0:Math.min(2,state.consecutive+(pending?.count??0)),
    lastPlayed:play?event.time:state.lastPlayed,
  },cue};
}
