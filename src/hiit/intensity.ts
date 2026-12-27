import {catalog,padsOf,type Pattern} from './patterns';
import {stepTime} from './pace';
import {trails} from './trails';
import {posture,type ExerciseId,type Step} from './routine';

export const levels=[
  {id:'easy',name:'쉬움',note:'저강도 위주 · 휴식 16초 이상'},
  {id:'normal',name:'보통',note:'고르게 혼합 · 휴식 11초 이상'},
  {id:'hard',name:'어려움',note:'고강도 위주 · 휴식 8초 이상'},
] as const;
export type Intensity=typeof levels[number]['id'];
export const levelOf=(id:unknown)=>levels.find(level=>level.id===id)??levels[1];
// Keep old personal bests in the normal column.
export const bestKey=(partner:string,level:Intensity)=>level==='normal'?partner:partner+'/'+level;

export const routes:readonly Pattern[]=[...catalog,...trails];

// Low free-flow pads invite a crouch without imposing a head-position check.
function stance(s:Step){
  const pose=posture(s.need);
  const drop=s.flow?Math.max(0,.70-s.y):pose.drop;
  const turn=Math.atan2(s.x,-s.z)/(Math.PI/2);
  return {...pose,drop,turn};
}

/** Relative movement demand per second at the coach's rhythm, never reported as
 * calories. Include the return to the first pad. One long set with the same
 * cadence and position costs the same per minute as two shorter ones. */
export function effort(p:Pattern){
  if(p.id==='react'){
    const pads=padsOf(p);
    return 1+(p.cross??.28)+pads.reduce((sum,s)=>sum+Math.hypot(s.x,(s.y-.85)*1.6),0)/pads.length;
  }
  let before=stance(p.steps.at(-1)!),work=0,seconds=0;
  for(const s of p.steps){
    const now=stance(s),beat=stepTime(p.id,s),time=beat*s.hits;
    // Rapid punching adds arm work on every stroke. Getting to a station
    // costs only once, regardless of how many times the pad is struck.
    const strike=s.hand==='B'?Math.sqrt(.36/beat):.72;
    const reach=Math.max(0,Math.hypot(s.x,s.z)-.5)+Math.abs(s.y-.85)*.45;
    work+=s.hits*(strike+reach)+time*now.drop*4;
    work+=12*Math.abs(now.drop-before.drop)+7*Math.hypot(now.shift-before.shift,now.forward-before.forward);
    work+=1.45*Math.abs(now.turn-before.turn);
    seconds+=time;
    before=now;
  }
  return work/seconds;
}

// Rank within the coach's movement for this round. Precompute once outside the
// render loop. A family with many permutations shouldn't crowd out other drills.
function rate(id:ExerciseId){
  const items=routes.filter(p=>p.id===id);
  const demand=items.map(effort),low=Math.min(...demand),range=Math.max(...demand)-low;
  const counts=new Map<string,number>();
  for(const p of items)counts.set(p.family,(counts.get(p.family)??0)+1);
  return items.map((p,i)=>{
    const relative=range?(demand[i]-low)/range:.5;
    const balance=1/Math.sqrt(counts.get(p.family)!);
    // Tilt the odds continuously, with positive weight even for the opposite extreme.
    const tilt=Math.exp(3.6*(relative-.5));
    return {p,easy:balance/tilt,normal:balance,hard:balance*tilt};
  });
}
const choices={squat:rate('squat'),side:rate('side'),punch:rate('punch'),twist:rate('twist'),react:rate('react')};
const groupOf=new Map(routes.map(p=>[p.key,p.id]));

/** Avoid up to one course of recent draws per movement, then gradually prefer
 * older routes. Exhausting the entire catalog before a repeat would erase
 * the intensity bias over multiple games. Only entered rounds go into history. */
export function workoutDeck(level:Intensity,next:()=>number,history:readonly string[]){
  const age=new Map<string,number>(),skip=new Set<string>(),shown=new Set<string>();
  const recent={squat:0,side:0,punch:0,twist:0,react:0};
  for(let i=history.length-1;i>=0;i--){
    const key=history[i],id=groupOf.get(key);
    if(!id||age.has(key))continue;
    age.set(key,history.length-i);
    if(++recent[id]<=(id==='react'?1:4))skip.add(key);
  }
  const cumulative:number[]=[];
  return (id:ExerciseId,n:number):Pattern=>{
    const pool=choices[id];
    let total=0;
    for(let i=0;i<pool.length;i++){
      const row=pool[i],{p}=row;
      // "Again" has a recorded reprise cue, so it needs a previous round.
      if(!skip.has(p.key)&&!(n===0&&id!=='react'&&p.key===id+'-again')){
        const freshness=Math.min(1,.45+(age.get(p.key)??Infinity)/170);
        total+=row[level]*freshness*(shown.has(p.title)?.32:1);
      }
      cumulative[i]=total;
    }
    const ticket=next()*total;
    for(let i=0;i<pool.length;i++)if(ticket<cumulative[i]){
      const pick=pool[i].p;
      skip.add(pick.key);shown.add(pick.title);
      return pick;
    }
    throw Error('운동 패턴을 고르지 못했어요.');
  };
}
