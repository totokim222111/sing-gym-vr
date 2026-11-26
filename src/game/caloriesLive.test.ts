import { expect,it } from 'vitest';
import { CaloriesLive } from './caloriesLive';
import { RunStats } from './results';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import { createRecordsStore } from '../records/store';
import { runFromResult } from '../records/run';
import type { Chart,Profile } from './types';

it('integrates trailing activity as it happens, including late swing peaks and proportional final ticks',()=>{
  const chart={duration:131.114694,difficulty:{id:'normal'}} as Chart;
  for(const weight of [0,82]){
    const profile:Profile={height:170,reach:.68,maxSpeed:4.5,offsetMs:0,weight};
    const live=new CaloriesLive(chart.duration,profile),stats=new RunStats();
    for(let i=0;i<250;i++){
      const time=i*.48,kind=i%4===0?'squat':'guard';
      const index=stats.swing(time,2.4);live.add(time,1,stats.swingSpeeds[index]);
      live.value(time+.14);
      const before=stats.swingSpeeds[index];stats.updateSwing(index,4.8+i%6*.2);live.add(time,0,stats.swingSpeeds[index]-before);
      if(i%7===0){const units=kind==='guard'?.6:4.5,score=i%3?86:47;stats.body(kind,time,units,score);live.add(time,Math.fround(units),0,Math.fround(units)*Math.fround(Math.max(.6,score/100)));}
      if(i%50===0)expect(live.value(time+.215)).toBeCloseTo(stats.result(chart,profile,time+.215).calories,9);
    }
    expect(live.value(chart.duration)).toBeCloseTo(stats.result(chart,profile,chart.duration).calories,9);
    live.reset();expect(live.value(0)).toBe(0);expect(live.value(13)).toBeCloseTo(new RunStats().result(chart,profile,13).calories,9);
  }
});

it('shares measured kcal between the HUD, unjudged XR movement, and the saved run', () => {
  const chart: Chart = {
    format: 2, songId: 'motion', title: 'Motion', audio: '', notes: [], duration: 2, bpm: 120, offset: 0,
    difficulty: { id: 'normal', avgHPM: 0, peakHPM: 0, focus: '' },
  };
  const profile: Profile = { height: 170, reach: .68, maxSpeed: 4.5, offsetMs: 0, weight: 70 };
  const events = new GameEvents();
  const engine = new GameEngine(chart, profile, events);
  let live = 0;
  events.on('state', state => { live = state.calories!; });
  engine.beginMotionCalories(chart.duration);
  const motion = engine.motionCalories!;
  motion.sample(.01, null, null, null);
  engine.hud(.01);
  expect(engine.result(.01)).not.toHaveProperty('calorieModel');
  expect(engine.result(.01).calories).toBeCloseTo(live, 12);
  const head = { x: 0, y: engine.eye, z: 0 };
  const hand = { x: -.25, y: 1.25, z: 0 };
  for (let i = 2; i <= 201; i++) {
    hand.z = -.35 * Math.sin(Math.PI * i / 40) ** 2;
    motion.sample(i / 100, head, hand, null);
    engine.hud(i / 100);
  }
  const result = engine.result(chart.duration);
  expect(result.punches).toBe(0);
  expect(result.calories).toBe(live);
  expect(result.calorieBreakdown?.arms).toBeGreaterThan(0);
  const record = runFromResult(result);
  const store = createRecordsStore(null, () => new Date(result.createdAt));
  expect(store.addRun(record).todayKcal).toBe(live);
  const restored = createRecordsStore(null);
  restored.importJSON(store.exportJSON());
  expect(restored.runs()[0]).toMatchObject({
    calories: live, calorieModel: 2, calorieBreakdown: result.calorieBreakdown,
  });
});
