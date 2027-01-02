import type {CoachId} from './names';
import {random,type Exercise,type ExerciseId} from './routine';
import {workoutDeck,type Intensity} from './intensity';
import {stepTime} from './pace';

/** Each partner sets the exercise order. Intensity weights routes within it and sets the clocks. */
export type Partner=CoachId|'relay';
export interface Course {
  note:string;order:readonly ExerciseId[];
  /** Seconds of work in a round, and the shortest break before a round whose exercise is already known. */
  work:number;rest:number;
  /** One more round after the last one. */
  encore?:{id:ExerciseId;work:number};
}
const S='squat',I='side',P='punch',T='twist',R='react';
export const courses:Readonly<Record<Partner,Course>>={
  relay:{note:'여섯 명이 세 번씩 다른 운동을 이끌어요',work:31,rest:12,order:[S,I,P,T,R,P, S,T,I,P,S,T, I,P,T,I,P,T]},
  chatjip:{note:'다섯 가지를 고르게, 신나게 이어 가요',work:40,rest:13,order:[S,I,P,T,R, S,P,I,T,P, S,P]},
  gemhwang:{note:'짧고 빠르게 몰아치고 금방 또 가요',work:30,rest:11,order:[R,I,S,P,T, P,S,I,P,T, S,I,S,P]},
  claude:{note:'기본 동작을 정확하게, 처음이라면 여기부터',work:40,rest:14,order:[S,I,T,P,R, S,T,I,P,S]},
  deepseek:{note:'끝났나 싶을 때 꼭 하나 더 시켜요',work:40,rest:13,order:[S,T,I,P,R, S,I,T,P,I, S],encore:{id:P,work:25}},
  qwen:{note:'회전과 옆걸음으로 리듬을 타고 연타해요',work:36,rest:12,order:[T,I,P,S,R, T,P,I,S,T, I,P]},
  grok:{note:'펀치가 많고 한 라운드가 가장 길어요',work:45,rest:13,order:[P,S,I,T,R, P,S,T,P,I,T,S,P]},
};
export const relayOrder:readonly CoachId[]=['claude','gemhwang','grok','chatjip','deepseek','qwen'];

export type Mark='half'|'last'|'more';
export interface CourseRound {exercise:Exercise;coach:CoachId;seconds:number;
  /** How often this movement group came up before. */
  seen:number;mark?:Mark}
export function roundsOf(partner:Partner,next=Math.random,recent:readonly string[]=[],level:Intensity='normal'):CourseRound[]{
  const draw=workoutDeck(level,next,recent);
  const {order,work,encore}=courses[partner],seen=new Map<ExerciseId,number>(),half=Math.ceil(order.length/2);
  const make=(id:ExerciseId,i:number,seconds:number,mark?:Mark):CourseRound=>{
    const n=seen.get(id)??0;seen.set(id,n+1);
    // In the relay everyone leads once per lap, each time with another exercise and never twice in a row.
    return {exercise:draw(id,n),coach:partner==='relay'?relayOrder[(i+Math.floor(i/relayOrder.length))%relayOrder.length]:partner,
      seconds:level==='easy'?seconds-5:seconds,seen:n,...(mark?{mark}:{})};
  };
  const out=order.map((id,i)=>make(id,i,work,i===order.length-1?'last':i===half?'half':undefined));
  if(encore)out.push(make(encore.id,out.length,encore.work,'more'));
  return out;
}

/** What is said in the break before a round, and when. Lengths come from the recordings that were drawn. */
export interface Script extends CourseRound {
  /** Said by the coach who led the round before. */
  ending:string;lines:string[];
  /** Seconds into the break: when `lines` start, when the coach starts showing, and when the work begins. */
  at:number;show:number;length:number;change:boolean;ten:string}
export interface Speaker {draw(coach:CoachId,situation:string):string;duration(coach:CoachId,id:string):number}
const FIRST=15,HALF=24,CATCH=.35,GAP=.16,COUNT=3.5;
export function script(partner:Partner,voice:Speaker,next=Math.random,recent:readonly string[]=[],level:Intensity='normal'):Script[]{
  const rounds=roundsOf(partner,next,recent,level),{rest}=courses[partner];
  const hard=level==='hard',easy=level==='easy';
  return rounds.map((r,i)=>{
    const before=rounds[i-1]?.coach,change=before!==undefined&&before!==r.coach,id=r.exercise.id,say=(s:string)=>voice.draw(r.coach,s);
    // The last round and the extra one are announced by whoever leads them, at once. Otherwise the player is told to breathe first.
    const straight=!change&&(r.mark==='last'||r.mark==='more');
    const ending=before&&!straight&&(!hard||r.mark==='half')?voice.draw(before,r.mark==='half'?'half':'rest'):'';
    const opener=r.mark==='last'||r.mark==='more'?say(r.mark):change&&!hard?say('relay'):'';
    // Recorded counts and directions belong only to the drill they describe.
    const {family,key}=r.exercise;
    const precise=key===id+'-first'||id==='punch'&&family!=='combo';
    const cues=id==='react'||r.exercise.grid?['how-react']:hard?['intro-'+id]:family==='combo'?['intro-punch']:family==='pivot'?['intro-twist']:key===id+'-again'?['again-'+id]:family==='forward'?['how-react']:
      ['intro-'+id,...(r.seen===0?[precise?'how-'+id:'how-react']:[])];
    const lines=[...(opener?[opener]:[]),...cues.map(say)];
    const told=ending?voice.duration(before!,ending)+CATCH:0,at=r.mark==='half'?Math.max(hard?4:10,told):told,swap=change?CATCH:0;
    const speech=lines.reduce((s,l)=>s+voice.duration(r.coach,l)+GAP,0);
    const show=at+swap+(opener?voice.duration(r.coach,opener):0);
    // Long continuous drills show a sample, then resume from the first pad on "go".
    const cycle=r.exercise.steps.reduce((n,s)=>n+s.hits*stepTime(id,s),0);
    const demo=r.exercise.grid?Math.min(cycle,hard?5.4:7):cycle;
    const minimum=hard?(i===0?11:r.mark==='half'?14:8):
      (r.mark==='half'?HALF:r.seen===0?FIRST:rest)+(easy?5:0);
    return {...r,ending,lines,at,show,change,ten:say('ten'),
      length:Math.max(minimum,at+swap+speech+COUNT,show+demo+2.6)};
  });
}
export const secondsOf=(rounds:readonly {length:number;seconds:number}[],from=0)=>rounds.slice(from).reduce((s,r)=>s+r.length+r.seconds,0);
/** For the menu, before anything is recorded or drawn: usual lengths of the spoken lines. */
export function minutesOf(partner:Partner,level:Intensity='normal'){
  const usual:Speaker={draw:(_c,s)=>s,duration:(_c,s)=>/^how/.test(s)?4.4:/^again|^more/.test(s)?3.6:2.8};
  return Math.round((8+secondsOf(script(partner,usual,random(7),[],level)))/60);
}
