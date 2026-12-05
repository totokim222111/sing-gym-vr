import {expect,it} from 'vitest';
import { DUCK_DEPTHS,EyeSamples,shoulderHeight,standingEye } from './playerHeight';
import { HEAD_CLEARANCE,WEAVE_SLOPE,bodyFlightY,squatLine,weaveLine } from './bodyJudge';
import { DEFAULT_ORB_SCALE,ORB_SCALES,directionAtHeight,formatOrbScale,orbRadius,migrateOrbProfile,punchHeightFloor,punchPoint,readOrbHeightCm } from './punchLayout';
import { defaultSettings,settingRows,stepSetting } from '../menu/settings';
import { GameEngine,prepareLayout } from './engine';
import { GameEvents } from './events';
import type { Chart,PunchNote } from './types';

it('remaps size to the 125% physical baseline and migrates old settings once',()=>{
  const fit=migrateOrbProfile({profileVersion:3,orbScale:1.2,powerSpeed:10});
  expect(fit).toEqual({profileVersion:4,orbScale:1.25,orbHeightCm:0,powerSpeed:15});
  expect(migrateOrbProfile(fit)).toEqual(fit);
  expect(migrateOrbProfile({...fit,powerSpeed:12}).powerSpeed).toBe(12);
  expect(migrateOrbProfile({...fit,powerSpeed:50}).powerSpeed).toBe(15);
  expect(migrateOrbProfile({profileVersion:1,orbHeightCm:7}).orbHeightCm).toBe(8);
  expect(migrateOrbProfile({profileVersion:3,orbScale:1.35}).orbScale).toBe(1.375);
  for(const orbScale of [1,1.25,1.50,1.75,2])expect(migrateOrbProfile({orbScale}).orbScale).toBe(orbScale);
  expect(ORB_SCALES.map(formatOrbScale)).toEqual(['80 %','90 %','100 %','110 %','120 %','140 %','160 %']);
  expect(defaultSettings.objectScale).toBe(DEFAULT_ORB_SCALE);
  for(const [i,objectScale] of ORB_SCALES.entries()){
    const settings={...defaultSettings,objectScale};
    const row=settingRows('play',settings).find(row=>row.key==='objectScale')!;
    expect('format' in row&&row.format(settings)).toBe(formatOrbScale(objectScale));
    expect(stepSetting(settings,'objectScale',1)).toEqual(i<ORB_SCALES.length-1?{objectScale:ORB_SCALES[i+1]}:{});
  }
  expect(orbRadius(DEFAULT_ORB_SCALE)).toBeCloseTo(.20);
});

it('rejects invalid pose samples and uses the median headset height, with a height fallback',()=>{
  const samples=new EyeSamples();expect(samples.median(1.6)).toBe(1.6);
  for(const y of [.1,NaN,1.71,1.63,1.62,1.63,1.66])samples.add(y);
  expect(samples.median(1.6)).toBe(1.63);
  samples.clear();expect(samples.median(1.55)).toBe(1.55);
  samples.add(1.81,0);for(let i=0;i<90;i++)samples.add(i<65?1.64:1.42,1+i/30);
  expect(samples.percentile(1.55,.9,1)).toBeCloseTo(1.64);
  expect(standingEye(1.41,1.75)).toBeCloseTo(1.558);
  expect(standingEye(1.41,0)).toBe(1.41);
});

it('sets both collision lines and the available overhead clearance for each duck depth',()=>{
  for(const [i,depth] of DUCK_DEPTHS.entries())for(const level of ['easy','normal'] as const){
    const eye=1.63,k=[.75,1,1.25][i];
    const squat=eye-(level==='easy'?.16:.22)*k,weave=eye-(level==='easy'?.09:.12)*k;
    expect(squatLine(eye,level,depth)).toBeCloseTo(squat);
    expect(weaveLine(eye,level,depth)).toBeCloseTo(weave);
    expect(bodyFlightY({k:'squat',t:0,b:0,len:1},eye,level,depth)).toBeCloseTo(squat+HEAD_CLEARANCE);
    expect(bodyFlightY({k:'weave',t:0,b:0,dir:'LR'},eye,level,depth)).toBeCloseTo(weave+HEAD_CLEARANCE*Math.hypot(1,WEAVE_SLOPE));
  }
});

const punch:PunchNote={t:2,b:4,k:'punch',hand:'L',dir:'F',row:'mid',col:0};
it('places uppercuts by the chin and down strikes by the stomach within both clearance limits',()=>{
  const eye=1.60,shoulder=shoulderHeight(eye);
  for(const dir of ['U','UL','UR'] as const){
    // A full-size uppercut orb keeps its size and rests against the ceiling, in the top band.
    for(const row of ['mid','high'] as const){
      const point=punchPoint({...punch,dir,row},eye,.68,1.2);
      expect(point.scale).toBe(1.2);
      expect(point.y+orbRadius(1.2)).toBeCloseTo(eye-.03);
      expect(point.y).toBeGreaterThan(shoulder-.05);
    }
    // A small orb has room to sit at its authored height above the shoulder.
    expect(punchPoint({...punch,dir},eye,.68,.5).y-shoulder).toBeCloseTo(.035);
    expect(punchPoint({...punch,dir,row:'high'},eye,.68,.5).y-shoulder).toBeCloseTo(.055);
  }
  for(const dir of ['D','DL','DR'] as const){
    expect(punchPoint({...punch,dir},eye,.68,1.2).y-shoulder).toBeCloseTo(-.42);
    expect(punchPoint({...punch,dir,row:'low'},eye,.68,1.2).y-shoulder).toBeCloseTo(-.46);
  }
  const shortEye=.65;
  const down=punchPoint({...punch,dir:'D'},shortEye,.45,2);
  expect(down.scale).toBeLessThan(2);
  expect(down.y).toBeCloseTo(punchHeightFloor('D',shortEye));
  expect(down.y+orbRadius(down.scale)).toBeCloseTo(shortEye-.03);
  // Uppercuts never shrink: the orb slides down under the ceiling instead.
  const up=punchPoint({...punch,dir:'U'},shortEye,.45,2);
  expect(up.scale).toBe(2);
  expect(up.y+orbRadius(2)).toBeCloseTo(shortEye-.03);
  expect(punchPoint(punch,shortEye,.45,2).scale).toBe(2);
});

it('places down strikes low: the top edge is 0.18 m under the shoulder, or the orb rests on its floor',()=>{
  const rows:string[]=[];
  for(let cm=120;cm<=190;cm+=5){
    const eye=cm/100,shoulder=shoulderHeight(eye);
    for(const dir of ['D','DL','DR'] as const)for(const row of ['low','mid'] as const)for(const hand of ['L','R'] as const){
      const point=punchPoint({...punch,dir,row,hand},eye,.68,DEFAULT_ORB_SCALE);
      const top=point.y+orbRadius(point.scale),floored=Math.abs(point.y-punchHeightFloor(dir,eye))<1e-9;
      expect(shoulder-top>=.18-1e-9||floored,`eye ${eye} ${dir} ${row}: ${(shoulder-top).toFixed(3)} m`).toBe(true);
      if(dir==='D'&&hand==='L')rows.push(`${cm} ${row} ${(shoulder-top).toFixed(3)}${floored?' floor':''}`);
    }
    // A high row never carries a down strike.
    for(const dir of ['D','DL','DR'] as const)expect(directionAtHeight('high',dir)).toBe('F');
  }
  console.info('내려치기 윗면 − 어깨 아래 거리 (m)',rows.join(' · '));
});

it('locks visible pads and duck bars and applies calibration to upcoming ones',()=>{
  const chart={duration:12,bpm:120,difficulty:{id:'normal'},notes:[
    punch,{t:2.5,b:5,k:'squat',len:1},{t:8,b:16,k:'weave',dir:'LR'},{...punch,t:10,b:20}
  ]} as Chart;
  const engine=new GameEngine(chart,{height:1.63/.936*100,reach:.68,maxSpeed:4.5,offsetMs:0,weight:0},new GameEvents());
  const at=2,pad=engine.y(0,at),bar=engine.duckLine(1,at),futurePad=engine.y(3,10);
  engine.setEyeHeight(1.43,at);
  expect(engine.y(0,at)).toBeCloseTo(pad);expect(engine.duckLine(1,at)).toBeCloseTo(bar);
  expect(engine.y(0,at+.125)).toBeCloseTo(pad);expect(engine.duckLine(1,at+.125)).toBeCloseTo(bar);
  expect(engine.y(0,at+.25)).toBeCloseTo(pad);expect(engine.duckLine(1,at+.25)).toBeCloseTo(bar);
  expect(engine.y(3,10)).toBeCloseTo(futurePad-.20);
  expect(engine.duckLine(2,at)).toBeCloseTo(1.43-.12);
  engine.setDuckDepth('shallow',at);
  expect(engine.duckLine(1,at+.25)).toBeCloseTo(bar);
  expect(engine.duckLine(2,8)).toBeCloseTo(1.43-.12*.75);
});

it('applies height increments using the relayout path without changing the measured eye or duck line',()=>{
  expect([NaN,99,-99,3,0].map(readOrbHeightCm)).toEqual([0,10,-10,4,0]);
  const chart={duration:12,bpm:120,difficulty:{id:'normal'},notes:[
    punch,{t:2.5,b:5,k:'squat',len:1},{...punch,t:10,b:20}
  ]} as Chart;
  const engine=new GameEngine(chart,{height:1.63/.936*100,reach:.68,maxSpeed:4.5,offsetMs:0,weight:0},new GameEvents());
  const at=2;engine.setOrbHeight(-10,0);const pad=engine.y(0,at),bar=engine.duckLine(1,at),futurePad=engine.y(2,10);
  engine.setOrbHeight(-4,at);
  expect(engine.eye).toBeCloseTo(1.63);expect(engine.duckLine(1,at+.25)).toBeCloseTo(bar);
  expect(engine.y(0,at)).toBeCloseTo(pad);expect(engine.y(0,at+.125)).toBeCloseTo(pad);
  expect(engine.y(0,at+.25)).toBeCloseTo(pad);expect(engine.y(2,10)).toBeCloseTo(futurePad+.06);
});

it('uses the latest duck depth when a retry receives a cached layout',()=>{
  const chart={duration:12,bpm:120,difficulty:{id:'normal'},notes:[{t:4,b:8,k:'squat',len:1}]} as Chart;
  const profile={height:170,reach:.68,maxSpeed:4.5,offsetMs:0,weight:0};
  const cached=prepareLayout(chart,profile,1.63);
  const engine=new GameEngine(chart,{...profile,duckDepth:'deep'},new GameEvents(),cached);
  expect(engine.duckLine(0,4)).toBeCloseTo(1.63-.22*1.25);
});
