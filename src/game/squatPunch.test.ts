import { expect,it } from 'vitest';
import { bodyFlightY,createBodyPose,SQUAT_TUNNEL_SKIRT,squatLine } from './bodyJudge';
import { readChart,readSongChart } from './chart';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import { DUCK_DEPTHS,shoulderHeight } from './playerHeight';
import { ORB_SCALES,SHELL_RADIUS } from './punchLayout';
import type { Chart,Note,Profile,PunchNote,SquatNote } from './types';

const squat:SquatNote={k:'squat',t:6,b:12,len:2};
const punch:PunchNote={k:'punch',t:6.6,b:13.2,row:'low',hand:'L',dir:'F',col:0};
const hook:PunchNote={...punch,t:7.6,b:15.2,hand:'R',dir:'L'};
const chart=(notes:Note[])=>({format:2,songId:'test',title:'test',audio:'test.ogg',bpm:120,offset:0,
  duration:12,difficulty:{id:'normal',avgHPM:0,peakHPM:0,focus:'full'},notes}) satisfies Chart;
const profile:Profile={height:170,reach:.68,offsetMs:0,weight:65,maxSpeed:4.5};

it('loads two ordinary format-2 punches at the overlap boundaries',()=>{
  const raw=chart([squat,punch,hook]);
  expect(readChart(raw)).toBe(raw);
  expect(readSongChart(raw)).toBe(raw);
  const early=chart([{...squat,t:4,b:8},{...punch,t:5.1,b:10.2}]);
  expect(readSongChart(early).notes).toEqual([]);
});

it('rejects other body overlaps, short holds, entry and exit hits, other rows and uppercuts',()=>{
  for(const notes of [
    [{...squat,len:1.999},punch],
    [squat,{...punch,t:6.599}],
    [squat,{...hook,t:7.601}],
    [squat,{...punch,row:'mid'}],
    [squat,{...punch,dir:'U'}],
    [squat,{...punch,dir:'D'}],
    [{t:6,b:12,k:'guard',count:4,interval:.25},punch],
    [{t:6.4,b:12.8,k:'weave',dir:'LR'},punch],
  ] satisfies Note[][])expect(()=>readChart(chart(notes))).toThrow('스쿼트');
});

it('fits the full shell below the tunnel across size and duck-depth settings',()=>{
  for(const orbScale of ORB_SCALES)for(const duckDepth of DUCK_DEPTHS){
    const e=new GameEngine(chart([squat,punch,hook]),{...profile,orbScale,duckDepth},new GameEvents());
    const bladeBottom=bodyFlightY(squat,e.eye,'normal',duckDepth)-SQUAT_TUNNEL_SKIRT;
    for(const i of [1,2]){
      expect(e.scaleAt(i)).toBe(orbScale);
      expect(e.y(i)+SHELL_RADIUS*orbScale).toBeLessThan(bladeBottom);
      expect(e.y(i)).toBeLessThan(squatLine(e.eye,'normal',duckDepth));
      expect(Math.abs(e.y(i)-shoulderHeight(e.punchEyeAt(i)))).toBeLessThan(.30);
    }
  }
});

it.each([[true,false],[false,true],[true,true]])('judges squat=%s and punch=%s independently', (duck,hit)=>{
  const e=new GameEngine(chart([squat,punch]),{...profile},new GameEvents());
  const pose={...createBodyPose(),hy:e.eye-(duck?.4:0)};
  const resolve:Parameters<GameEngine['advance']>[3]=(i,score,vx,vy,vz,miss)=>e.break(i,score,vx,vy,vz,e.time,miss);
  e.advanceBodies(5.5,5.5,pose);
  e.advanceBodies(punch.t,punch.t,pose);
  expect(e.states[0]).toBe(0);
  if(hit)expect(e.strike(1,'L',e.radiusAt(1),0,0,-15,punch.t)).toBe(100);
  e.advance(7,7,false,resolve);
  expect(e.states[1]).toBe(hit?1:2);
  expect(e.states[0]).toBe(0);
  e.advanceBodies(8.1,8.1,pose);
  expect(e.states[0]).toBe(duck?1:2);
  expect(e.stats.bodySuccess.squat).toBe(Number(duck));
});
