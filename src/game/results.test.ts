import { expect,it } from 'vitest';
import { RunStats,calorieShares,resultRank } from './results';
import type { Chart, Profile } from './types';
const chart={songId:'test',title:'Test',duration:30,difficulty:{id:'easy'}} as Chart;
const profile:Profile={height:170,reach:.6,weight:0,offsetMs:0,maxSpeed:4.5};
it('shows Korean shares of movement energy only', () => {
  expect(calorieShares({})).toBe('');
  expect(calorieShares({ calorieModel: 2, calorieBreakdown: { base: 2.7, arms: 0, legs: 0, move: 0 } })).toBe('');
  expect(calorieShares({ calorieModel: 2, calorieBreakdown: { base: 2.7, arms: 3.48, legs: 1.86, move: .66 } }))
    .toBe('팔 58% · 하체 31% · 몸 이동 11%');
});
it('adds body workload and success counts without inflating punch-speed statistics',()=>{const idle=new RunStats(),active=new RunStats();active.body('squat',1,4.5,100,2);active.body('guard',3,.6,100);active.body('step',4,1.2,-1);const r=active.result(chart,profile,10);expect(r.calories).toBeGreaterThan(idle.result(chart,profile,10).calories);expect(r.bodySuccess.squat).toBe(1);expect(r.bodySuccess.guard).toBe(1);expect(r.bodySuccess.step).toBe(0);expect(r.squatHoldSeconds).toBe(2);expect(r.bodyUnits).toBeCloseTo(5.1);expect(r.averageSpeed).toBe(0);expect(r.punches).toBe(0);});
it('applies inclusive S/A accuracy and miss caps, then B/C/D thresholds',()=>{
  expect(resultRank(90,.02)).toBe('S');expect(resultRank(90,.02001)).toBe('A');expect(resultRank(80,.05)).toBe('A');expect(resultRank(89,.05001)).toBe('B');expect(resultRank(65,1)).toBe('B');expect(resultRank(64.99,0)).toBe('C');expect(resultRank(50,0)).toBe('C');expect(resultRank(49.99,0)).toBe('D');
});
it('records peak speed of each swing, rather than its threshold crossing',()=>{
  const stats=new RunStats(),i=stats.swing(1,1.6);stats.updateSwing(i,4.5);stats.updateSwing(i,3);
  stats.swing(2,3);
  const r=stats.result(chart,profile,30);
  expect(r.punches).toBe(2);expect(r.averageSpeed).toBeCloseTo(3.75);expect(r.maxSpeed).toBe(4.5);
});
it('uses actual swings for calories, scales with body weight, and marks estimates',()=>{
  const idle=new RunStats(),active=new RunStats();for(let t=0;t<30;t++)active.swing(t,4.5);
  const a=active.result(chart,profile,30),b=active.result(chart,{...profile,weight:130},30);
  expect(a.calories).toBeGreaterThan(idle.result(chart,profile,30).calories);expect(b.calories).toBeCloseTo(a.calories*2);
  expect(a.defaultWeight).toBe(true);expect(a.weight).toBe(65);expect(a.estimated).toBe(true);expect(b.defaultWeight).toBe(false);
});
it('accuracy includes misses and preview results retain their actual duration',()=>{
  const s=new RunStats();s.counts.PERFECT=1;s.counts.MISS=1;s.raw=100;
  const r=s.result(chart,profile,20);expect(r.accuracy).toBe(50);expect(r.partial).toBe(true);expect(r.duration).toBe(20);
});
