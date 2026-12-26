import {catalog,deal,type Pattern} from './patterns';
import {trails} from './trails';
import type {ExerciseId,Need,Step} from './routine';

export const levels=[
  {id:'easy',name:'쉬움',note:'작은 동작 · 휴식 16초 이상'},
  {id:'normal',name:'보통',note:'전신 운동 · 휴식 11초 이상'},
  {id:'hard',name:'어려움',note:'큰 동작 · 휴식 8초 이상'},
] as const;
export type Intensity=typeof levels[number]['id'];
export const levelOf=(id:unknown)=>levels.find(level=>level.id===id)??levels[1];
// Keep old personal bests in the normal column.
export const bestKey=(partner:string,level:Intensity)=>level==='normal'?partner:partner+'/'+level;

const family=(...names:string[])=>catalog.filter(e=>names.includes(e.family));
const easySide=family('orbit','side'),easySquat=family('squat','deep','diagonal'),bags=family('fixed','burst','ladder','punch');
const deep=family('rise','deep','burpee','diagonal'),lunges=family('stride','travel','lateral','forward');
const combinations=['deep','pivot','stride','wide'].map(need=>
  family('combo').filter(p=>need==='pivot'?p.steps[1].z===0:p.steps[1].need?.startsWith(need)));
const stride=family('stride'),travel=family('travel'),rise=family('rise');
const rotation=trails.filter(p=>p.family==='spin'&&p.grid===10);
const shapes=trails.filter(p=>p.family!=='spin');
const small=trails.filter(p=>p.grid===4||p.grid===6),medium=trails.filter(p=>p.grid===6||p.grid===8);
const big=shapes.filter(p=>p.grid===10),wide=shapes.filter(p=>p.grid===8||p.grid===10);
const easier:Partial<Record<Need,Need>>={deep:'squat',low:'squat',sink:'squat'};
function compact(s:Step):Step{
  const need=s.need&&(easier[s.need]??s.need);
  return {...s,need,x:s.x*.79,y:Math.max(.64,Math.min(1,s.y)),z:Math.max(-.52,s.z)};
}

/** Choose the eligible pool before applying history. A full history must never
 * turn a recovery workout into deep lunges or displace a scheduled combination. */
export function workoutDeck(level:Intensity,next:()=>number,history:readonly string[]){
  const draw=deal(next,history);
  const pairings=combinations.slice();
  return (id:ExerciseId,n:number):Pattern=>{
    if(id==='react')return draw(id);
    if(level==='easy'){
      if(id==='twist')return draw(id,undefined,small);
      const route=draw(id,undefined,id==='squat'?easySquat:id==='side'?easySide:bags);
      return {...route,steps:route.steps.map(compact),pace:route.pace*1.2,
        ...(id==='squat'?{title:'가벼운 스쿼트',hint:'살짝 앉아 아래로, 다시 서서 위로'}:{})};
    }
    if(level==='hard'){
      if(id==='twist')return draw(id,undefined,n===0?rotation:n===1?big:wide);
      if(id==='side')return draw(id,undefined,n===0?stride:n===1?travel:lunges);
      if(id==='squat')return draw(id,undefined,n===0?rise:deep);
      // Rotate the second movement as well as the count of the opening burst.
      if(!pairings.length)pairings.push(...combinations);
      const [pair]=pairings.splice(Math.floor(next()*pairings.length),1);
      return draw(id,undefined,pair);
    }
    if(id==='twist'&&n===0)return draw(id,undefined,medium);
    const focus=id==='twist'&&n===1?'pivot':id==='punch'&&n===1?'combo':id==='side'&&n===0?'travel':id==='squat'&&n===1?'rise':undefined;
    return draw(id,focus);
  };
}
