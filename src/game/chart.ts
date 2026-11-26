import type { Chart } from './types';
import { allowedDirection,DIRECTIONS } from './judge';
import { directionAtHeight,squatPunchIndices } from './punchLayout';
import { chartStats } from '../records/chartStats';
import { bodyEnd,isSquatPunch } from './bodyJudge';

export const LEAD_IN_SECONDS=5;

export function trimLeadIn<T extends Chart>(chart:T):T {
  if(!chart.notes.length||chart.notes[0].t>=LEAD_IN_SECONDS)return chart;
  const owners=squatPunchIndices(chart.notes);
  const notes=chart.notes.filter((note,i)=>{
    const owner=owners.get(i);
    return note.t>=LEAD_IN_SECONDS&&(owner===undefined||chart.notes[owner].t>=LEAD_IN_SECONDS);
  });
  const stats=chartStats({...chart,notes});
  return {...chart,notes,difficulty:{...chart.difficulty,avgHPM:Number(stats.avgHPM.toFixed(2)),peakHPM:stats.peakHPM}};
}

export function readSongChart(value:unknown):Chart {
  return trimLeadIn(readChart(value));
}

export function readChart(value:unknown):Chart {
  const c=value as Chart;
  if(!c||c.format!==2||!Array.isArray(c.notes)||!(c.duration>0)||!(c.bpm>0)||!['easy','normal','hard'].includes(c.difficulty?.id))throw Error('format 2 채보가 필요합니다.');
  let previous=-Infinity;
  let notes:Chart['notes']|undefined;
  for(const [index,n] of c.notes.entries()){
    if(!Number.isFinite(n.t)||n.t<previous||n.t<0||!Number.isFinite(n.b))throw Error('노트 시각이 올바르지 않습니다.');previous=n.t;
    if(n.k==='punch'){
      if(!Object.hasOwn(DIRECTIONS,n.dir)||!['L','R'].includes(n.hand)||!['low','mid','high'].includes(n.row)||!(n.hand==='L'?[-1,0]:[0,1]).includes(n.col))throw Error('방향·손·위치가 올바르지 않은 채보입니다.');
      const direction=directionAtHeight(n.row,n.dir);
      if(!allowedDirection(n.hand,direction))throw Error('방향·손·위치가 올바르지 않은 채보입니다.');
      if(direction!==n.dir){
        notes??=c.notes.slice();
        notes[index]={...n,dir:direction};
      }
    }
    else if(n.k==='squat'){if(!Number.isFinite(n.len)||n.len<0||n.len>8||n.t+n.len>c.duration)throw Error('스쿼트 길이가 올바르지 않습니다.');}
    else if(n.k==='weave'){if(!['LR','RL'].includes(n.dir))throw Error('위빙 방향이 올바르지 않습니다.');}
    else if(n.k==='step'){if(!['L','R'].includes(n.side))throw Error('스텝 방향이 올바르지 않습니다.');}
    else if(n.k==='guard'){if(!Number.isInteger(n.count)||n.count<1||n.count>8||!Number.isFinite(n.interval)||n.interval<=0||n.interval>2||n.t+(n.count-1)*n.interval>c.duration)throw Error('가드 연타가 올바르지 않습니다.');}
    else throw Error('알 수 없는 타깃입니다.');
  }
  const bodies=c.notes.filter(note=>note.k!=='punch');
  let nextBody=0;
  let active:typeof bodies=[];
  for(const note of c.notes){
    if(note.k!=='punch')continue;
    while(bodies[nextBody]?.t<=note.t)active.push(bodies[nextBody++]);
    active=active.filter(body=>bodyEnd(body)>=note.t-1e-9);
    // Legacy song lead-ins can contain body cues that are discarded before play.
    if(active.some(body=>!isSquatPunch(body,note)&&(body.t>=LEAD_IN_SECONDS||note.t<LEAD_IN_SECONDS)))
      throw Error('몸 동작 중에는 긴 스쿼트의 유지 구간에서만 낮은 직선 펀치나 훅을 배치할 수 있습니다.');
  }
  return notes?{...c,notes}:c;
}
