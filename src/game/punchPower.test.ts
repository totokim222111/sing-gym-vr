import {expect,it} from 'vitest';
import {ControllerPowerHistory,MAX_TRACKED_SPEED,powerMultiplier,punchPower,readPowerSpeed} from './punchPower';
import {CONTACT_MIN_SPEED,contactAngles,readContactMargin,withinOpening} from './judge';
import {GameEngine} from './engine';
import {GameEvents} from './events';
import {runFromResult,validRun} from '../records/run';
import type {Chart} from './types';
import { defaultSettings,settingRows,stepSetting } from '../menu/settings';

it('uses each of the six inclusive power brackets',()=>{
  const values=[0,19,20,39,40,59,60,79,80,99,100];
  expect(values.map(powerMultiplier)).toEqual([.5,.5,.6,.6,.7,.7,.8,.8,.9,.9,1]);
});

it('reserves POWER 100 for the configured speed, including just below the threshold',()=>{
  expect([undefined,3,10,12.49,12.5,15,50].map(readPowerSpeed)).toEqual([15,10,10,12,13,15,15]);
  expect(punchPower(CONTACT_MIN_SPEED)).toBe(0);
  expect(punchPower(7.8)).toBe(50);
  expect(punchPower(14.99999)).toBe(99);
  expect(punchPower(15)).toBe(100);
  expect(punchPower(11.99,12)).toBe(99);
  expect(punchPower(12,12)).toBe(100);
  expect(defaultSettings.powerSpeed).toBe(15);
  for(let powerSpeed=10;powerSpeed<=15;powerSpeed++){
    const settings={...defaultSettings,powerSpeed};
    const row=settingRows('play',settings).find(row=>row.key==='powerSpeed')!;
    expect('format' in row&&row.format(settings)).toBe(powerSpeed+' m/s');
    expect(stepSetting(settings,'powerSpeed',1)).toEqual(powerSpeed===15?{}:{powerSpeed:powerSpeed+1});
    expect(stepSetting(settings,'powerSpeed',-1)).toEqual(powerSpeed===10?{}:{powerSpeed:powerSpeed-1});
  }
});

it('finds a supported fast segment before contact and discards stale samples and tracking snaps',()=>{
  const h=new ControllerPowerHistory();
  h.sample(0,0,0,0);h.sample(0,0,-.064,.01);h.sample(0,0,-.14,.02);h.sample(0,0,-.18,.03);
  expect(h.peakAt(.025)).toBeCloseTo(7.6);
  expect(h.peakAt(.12)).toBe(0);
  expect(h.sample(0,0,1,.04)).toBe(false);
  expect(h.peakAt(.04)).toBe(0);
  expect(h.sample(0,0,1,.14)).toBe(false);
  h.sample(0,0,1.10,.15);h.sample(0,0,1,.16);h.sample(0,0,1,.17);
  expect(h.peakAt(.17)).toBe(0);
});

it.each([72,90,120])('registers a supported 50 m/s peak at %d Hz and ignores isolated jumps',hz=>{
  const h=new ControllerPowerHistory(),frame=1/hz;
  h.sample(0,0,0,0);
  h.sample(0,0,-27*frame,frame);
  expect(h.sample(0,0,-77*frame,2*frame)).toBe(true);
  const peak=h.peakAt(1.8*frame);
  expect(peak).toBeCloseTo(50);
  expect(punchPower(peak,50)).toBe(100);
  expect(h.sample(0,0,-(77+MAX_TRACKED_SPEED+1)*frame,3*frame)).toBe(false);
  h.reset();
  h.sample(0,0,0,0);
  h.sample(0,0,0,frame);
  expect(h.sample(0,0,-50*frame,2*frame)).toBe(false);
  expect(h.sample(0,0,0,3*frame)).toBe(false);
  expect(h.peakAt(3*frame)).toBe(0);
  expect(h.sample(0,0,0,3*frame+.066)).toBe(false);
});

it('defaults to wide contact tolerance and keeps each explicitly stored choice',()=>{
  expect(readContactMargin(undefined)).toBe('wide');
  for(const choice of ['wide','normal','narrow'] as const)expect(readContactMargin(choice)).toBe(choice);
  expect(contactAngles).toEqual({wide:88,normal:82,narrow:72});
  const axis={x:0,y:0,z:1};
  const accepts=(angle:number)=>withinOpening(axis,Math.sin(angle*Math.PI/180),0,Math.cos(angle*Math.PI/180));
  expect(accepts(88)).toBe(true);expect(accepts(88.01)).toBe(false);expect(accepts(150)).toBe(false);
});

it('scores from the recent controller peak and keeps timing grades and persistent power stats',()=>{
  const notes=Array.from({length:8},(_,i)=>({t:i+1,b:i*2,k:'punch',hand:'L',dir:'F',row:'mid',col:-1}));
  const chart={songId:'test',title:'Test',duration:10,bpm:120,difficulty:{id:'normal'},notes} as Chart;
  const e=new GameEngine(chart,{height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0},new GameEvents());
  const speeds=[.6,3.5,6.4,9.3,12.2,15];
  for(const [i,peak] of speeds.entries()){
    e.time=notes[i].t;
    expect(e.strike(i,'L',.15,0,0,-.8,i,undefined,undefined,undefined,undefined,undefined,undefined,undefined,undefined,e.time,peak)).toBe(50+i*10);
  }
  e.time=notes[6].t-.20;
  expect(e.strike(6,'L',.15,0,0,-.8,7)).toBeCloseTo((100-55*(.20-.08)/.68)*.5);
  e.break(7,0,0,0,0,8,true);
  const result=e.stats.result(chart,e.profile,10);
  expect(result.counts).toMatchObject({PERFECT:7,MISS:1});
  expect(result.powerCounts).toEqual([2,1,1,1,1,1]);
  expect(result.averagePower).toBeCloseTo(speeds.concat(.8).reduce((sum,speed)=>sum+punchPower(speed),0)/7);
  const saved=runFromResult(result);
  expect(validRun(saved)).toBe(true);
  expect(JSON.parse(JSON.stringify(saved))).toMatchObject({averagePower:result.averagePower,powerCounts:result.powerCounts});
  const {averagePower,powerCounts,...older}=saved;
  expect(validRun(older)).toBe(true);
});
