import {existsSync,readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {createProgress,recordTraining,getMilestoneValues,milestones} from '../progress';
import {readProgressJSON} from '../progress/archive';
import {ladder} from '../flow/achievements';
import {coaches} from './names';
import {membersOf} from './supplies';
import {roundsOf} from './course';
import {random} from './routine';

it('큐웬 코스와 이어달리기는 모든 강도에서 실제 시범 코치와 일치한다',()=>{
  for(const intensity of ['easy','normal','hard'] as const){
    const solo=roundsOf('qwen',random(19),[],intensity);
    expect(solo).toHaveLength(12);
    expect(solo.every(r=>r.coach==='qwen')).toBe(true);
    const relay=roundsOf('relay',random(19),[],intensity);
    expect(new Set(relay.map(r=>r.coach))).toEqual(new Set(membersOf('relay')));
    for(const coach of coaches)expect(relay.filter(r=>r.coach===coach.id)).toHaveLength(3);
  }
});

it('예전 HIIT 기록에서 휴식을 뺀 실운동과 참여·열량·타격을 소급하고 같은 저장을 반복해도 중복 지급하지 않는다',()=>{
  const p=createProgress();
  expect(getMilestoneValues(p).hiitSessions).toBe(0);
  p.hiit={sessions:2,workSeconds:240,seconds:1200,kcal:43,hits:190,ids:['2026-12-01T12:00:00Z','2026-12-02T12:00:00Z']};
  const run={title:'HIIT',detail:'이어달리기',createdAt:'2026-12-03T12:00:00.000Z',seconds:360,workSeconds:60,kcal:7,hits:10,misses:0,score:123,partial:true};
  const own=recordTraining(p,run).filter(s=>s.id.startsWith('hiit'));
  expect(own).toHaveLength(8);
  expect(own.every(s=>s.character==='qwen')).toBe(true);
  const copy=readProgressJSON(JSON.stringify(p))!;
  expect(recordTraining(copy,run)).toEqual([]);
  expect(getMilestoneValues(copy)).toMatchObject({hiitSessions:3,hiitMinutes:5,hiitHits:200,hiitKcal:50});
  expect(ladder(copy,'hiitMinutes').level).toBe(2);
  const rewards=milestones.filter(s=>s.character==='qwen');
  expect(rewards).toHaveLength(80);
  const images=new Set(rewards.map(s=>s.imagePath));
  expect(images.size).toBe(20);
  for(const name of images){
    expect(existsSync('public/'+name),name).toBe(true);
    expect(readFileSync('public/'+name).toString('ascii',8,12)).toBe('WEBP');
  }
});

it('큐웬의 안내 99개와 초읽기 4개를 모두 색인하고 재생 파일을 배포한다',async()=>{
  const {default:script}=await import('./lines.json');
  const index=JSON.parse(readFileSync('public/voice-hiit/index.json','utf8')).qwen;
  const ids=Object.entries(script.qwen).flatMap(([k,v])=>v.map((_,i)=>k+'-'+(i+1)));
  ids.push('count_3','count_2','count_1','count_go');
  expect(Object.keys(index).sort()).toEqual(ids.sort());
  for(const id of ids){
    const {path,duration,lufs}=index[id];
    expect(path).toBe('qwen/'+id+'.opus');
    expect(duration).toBeGreaterThan(.1);
    if(id.startsWith('count_'))expect(duration).toBeLessThan(.9);
    expect(lufs).toBeGreaterThan(-24);expect(lufs).toBeLessThan(-14);
    expect(readFileSync('public/voice-hiit/'+path).subarray(0,96).includes(Buffer.from('OpusHead'))).toBe(true);
  }
});
