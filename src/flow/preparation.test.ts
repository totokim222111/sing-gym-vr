import { expect,it } from 'vitest';
import { GameEngine,prepareLayout } from '../game/engine';
import { GameEvents } from '../game/events';
import type { Chart,Profile } from '../game/types';
import { countInUnit } from './tuning';

it('transferred routes preserve both hands and calibrated approach timing',()=>{
  const chart={format:2,bpm:157,duration:8,difficulty:{id:'hard'},notes:[
    {t:5,k:'punch',hand:'L',dir:'F',row:'mid',col:-1},{t:5.5,k:'punch',hand:'R',dir:'U',row:'high',col:1},
  ]} as Chart;
  const profile:Profile={height:175,weight:70,reach:.70,offsetMs:0,maxSpeed:4.5};
  const normal=new GameEngine(chart,profile,new GameEvents());normal.setEyeHeight(1.63,-Infinity);
  const layout=structuredClone(prepareLayout(chart,profile,1.63));
  const fresh=new GameEngine(chart,profile,new GameEvents(),layout);
  expect(fresh.approach).toBe(normal.approach);
  expect([fresh.appearAt(0),fresh.appearAt(1)]).toEqual([0,0]);
  for(const [i,note] of chart.notes.entries())for(const t of [-1,0,note.t]){
    expect([fresh.x(i,t),fresh.y(i,t),fresh.z(i,t)]).toEqual([normal.x(i,t),normal.y(i,t),normal.z(i,t)]);
  }
  fresh.states[0]=1;
  expect(new GameEngine(chart,profile,new GameEvents(),layout).states[0]).toBe(0);
});
it.each([60,90,120,157.98,240,300])('keeps a four-pulse count-in on the %i BPM grid',bpm=>{
  const pulse=countInUnit(bpm),beat=60/bpm;
  expect(Math.max(4,Math.ceil(2/pulse))*pulse).toBeGreaterThanOrEqual(2);
  expect(pulse).toBe(beat*(beat<.5?2:1));
  expect(pulse/beat).toBeCloseTo(Math.round(pulse/beat));
});
