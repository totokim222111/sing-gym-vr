import { expect,it } from 'vitest';
import { createProgress,recordRun } from '../progress';
import { run } from '../progress/testFixtures';
import { periods,playerSummary } from './workout';

it('splits a Sunday workout at local midnight for both daily and weekly totals',()=>{
  const monday=new Date(2026,10,23,0,1);
  const progress=createProgress();
  recordRun(progress,run('midnight',{createdAt:monday.toISOString(),duration:180,calories:9}));
  const expected={todaySeconds:60,weekSeconds:60,todayKcal:3,weekKcal:3};
  expect(periods(progress,monday)).toMatchObject(expected);
  delete progress.workoutKcalByDay;
  expect(periods(progress,monday)).toMatchObject(expected);
});

it('sums up a returning player for the title: streak and today, the week, or the total after a break',()=>{
  const progress=createProgress();
  expect(playerSummary(progress)).toEqual([]);
  const at=(day:number)=>new Date(2026,10,day,20).toISOString();
  recordRun(progress,run('mon',{createdAt:at(23),duration:600,calories:80}));
  recordRun(progress,run('tue',{createdAt:at(24),duration:130,calories:1017.4}));
  expect(playerSummary(progress,new Date(2026,10,24,21))).toEqual([
    {name:'연속 운동',value:'2일째'},{name:'오늘',value:'2:10 · 1,017 kcal'},{name:'이번 주',value:'12:10 · 1,097 kcal'}]);
  expect(playerSummary(progress,new Date(2026,10,26,9))).toEqual([{name:'이번 주',value:'12:10 · 1,097 kcal'}]);
  expect(playerSummary(progress,new Date(2026,11,20,9))).toEqual([{name:'지금까지',value:'12:10 · 1,097 kcal'}]);
});
