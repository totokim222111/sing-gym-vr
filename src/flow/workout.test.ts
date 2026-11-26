import { expect,it } from 'vitest';
import { createProgress,recordRun } from '../progress';
import { run } from '../progress/testFixtures';
import { periods } from './workout';

it('splits a Sunday workout at local midnight for both daily and weekly totals',()=>{
  const monday=new Date(2026,10,23,0,1);
  const progress=createProgress();
  recordRun(progress,run('midnight',{createdAt:monday.toISOString(),duration:180,calories:9}));
  const expected={todaySeconds:60,weekSeconds:60,todayKcal:3,weekKcal:3};
  expect(periods(progress,monday)).toMatchObject(expected);
  delete progress.workoutKcalByDay;
  expect(periods(progress,monday)).toMatchObject(expected);
});
