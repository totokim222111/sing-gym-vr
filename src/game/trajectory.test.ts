import {fixtureCharts} from '../chartgen/testCharts';
import {expect,it,vi} from 'vitest';
import {createBodyPose,guardBeatTime,GUARD_STRIKE_Z,squatSpanCount} from './bodyJudge';
import {LEAD_IN_SECONDS,readChart,readSongChart} from './chart';
import {GameEngine} from './engine';
import {GameEvents} from './events';
import {FistHistory} from './judge';
import {ControllerPowerHistory} from './punchPower';
import {orbSpeedAtBpm,readOrbSpeed,resolveOrbSpeed} from './punchSpeed';
import {readFlightLead} from './trajectory';
import type {Chart,Profile,PunchNote} from './types';

const profile:Profile={height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0};
const songs=fixtureCharts();
const openingPunch=(t:number):PunchNote=>({k:'punch',t,b:t*2,hand:'L',dir:'D',row:'mid',col:0});
const openingChart=(notes:Chart['notes']):Chart=>readSongChart({
  format:2,duration:20,bpm:130,difficulty:{id:'normal',avgHPM:3,peakHPM:6},notes,
});

it('centres the same automatic BPM curve at 10 and migrates manual speeds to whole meters per second',()=>{
  expect([60,90,110,130,150,170,200,NaN].map(orbSpeedAtBpm)).toEqual([8.5,8.5,9.25,10,10.75,11.5,11.5,10]);
  expect([1.8,4.5,8.24,8.5,10,14.76,15.9,NaN].map(readOrbSpeed)).toEqual([8,8,8,9,10,15,15,8]);
  expect(resolveOrbSpeed(130,undefined,15)).toBe(10);
  expect(resolveOrbSpeed(130,'manual',15)).toBe(15);
});

it('keeps the first hit at five seconds for every flight lead',()=>{
  const chart=readSongChart({format:2,duration:20,bpm:120,difficulty:{id:'normal',avgHPM:3,peakHPM:6},notes:[
    {k:'punch',t:LEAD_IN_SECONDS,b:10,hand:'L',dir:'D',row:'mid',col:0},
  ]});
  for(const flightLead of [1.6,3,5]){
    const engine=new GameEngine(chart,{...profile,flightLead},new GameEvents());
    expect(engine.chart.notes).toBe(chart.notes);
    expect(engine.chart.notes[0].t).toBe(LEAD_IN_SECONDS);
    expect(engine.chart.difficulty).toMatchObject({avgHPM:3,peakHPM:6});
  }
});

it.each([1.6,3,5])('starts the first punch at zero with a %s s setting and keeps its beat and speed',flightLead=>{
  const chart=openingChart([openingPunch(5),openingPunch(6)]);
  const engine=new GameEngine(chart,{...profile,flightLead},new GameEvents());
  expect(engine.appearAt(0)).toBe(0);
  expect(engine.leadFor(0)).toBe(5);
  expect(engine.beatAt(0)-engine.z(0,0)).toBeCloseTo(engine.speed*5);
  expect(engine.z(0,1)-engine.z(0,0)).toBeCloseTo(engine.speed);
  expect(engine.z(0,5)).toBe(engine.beatAt(0));
  expect(engine.leadFor(1)).toBe(flightLead);
  expect(engine.appearAt(1)).toBe(6-flightLead);
});

it.each([
  [[5,5.1,5.2,5.4,5.5,6],[5,5.1,5.2,5.4,3,3]],
  [[5,5.5,5.501,6],[5,5.5,3,3]],
  [[7,8],[7,3]],
])('extends only the opening notes in %j', (times,leads)=>{
  const engine=new GameEngine(openingChart(times.map(openingPunch)),{...profile},new GameEvents());
  expect(times.map((_,i)=>engine.leadFor(i))).toEqual(leads);
});

it('keeps a distant punch out of tracked contact and waits until the beat to autoplay it',()=>{
  const events=new GameEvents(),chart=openingChart([openingPunch(5)]);
  const engine=new GameEngine(chart,{...profile},events);
  const hit=vi.fn((i,score,vx,vy,vz,miss)=>engine.break(i,score,vx,vy,vz,engine.time,miss));
  const fist=new FistHistory(),power=new ControllerPowerHistory(),stationary={x:0,y:0,z:0};
  fist.sample(0,engine.eye,-.3,0);
  fist.sample(0,engine.eye,-.5,.02);
  engine.advance(0,.02,false,hit,true);
  expect(engine.strikeTracked(0,'L',fist,.02,-.02,engine.head,stationary,stationary,power)).toBeNull();
  engine.resolveMisses(hit);
  engine.advance(4.99,4.99,true,hit);
  expect(hit).not.toHaveBeenCalled();
  engine.advance(5,5,true,hit);
  expect(hit).toHaveBeenCalledExactlyOnceWith(0,100,expect.any(Number),expect.any(Number),expect.any(Number),false);
});

it('flies in an opening guard without an early warning or judgement',()=>{
  const events=new GameEvents(),warning=vi.fn();
  events.on('bodyWarning',warning);
  const engine=new GameEngine(openingChart([{k:'guard',t:5,b:10,count:1,interval:.25}]),{...profile},events);
  expect(engine.appearAt(0)).toBe(0);
  expect(engine.z(0,0)).toBeCloseTo(GUARD_STRIKE_Z-5*engine.speed);
  const pose=createBodyPose();
  engine.advanceBodies(0,0,pose,true);
  expect(warning).not.toHaveBeenCalled();
  engine.advanceBodies(3.4,3.4,pose,true);
  expect(warning).toHaveBeenCalledTimes(1);
  engine.advanceBodies(4.99,4.99,pose,true);
  expect(engine.guardStep[0]).toBe(0);
  engine.advanceBodies(5,5,pose,true);
  expect(engine.stats.counts.PERFECT).toBe(1);
});

it('keeps a visible opening punch in place when realigning and reads the lead again on restart',()=>{
  const settings={...profile,flightLead:3};
  const engine=new GameEngine(openingChart([openingPunch(5),openingPunch(8)]),settings,new GameEvents());
  const [openingY,laterY]=[engine.y(0),engine.y(1)];
  engine.setEyeHeight(engine.eye+.2,0);
  expect(engine.y(0)).toBe(openingY);
  expect(engine.y(1)).not.toBe(laterY);
  settings.flightLead=5;
  expect(engine.leadFor(1)).toBe(3);
  engine.reset();
  expect([engine.appearAt(0),engine.appearAt(1)]).toEqual([0,3]);
  expect(engine.y(0)).not.toBe(openingY);
});

it('clamps preview time and applies it independently of speed',()=>{
  expect([undefined,NaN,0,1.32,3,5.9].map(readFlightLead)).toEqual([3,3,1.6,1.6,3,5]);
  const chart=readChart(songs[0].charts.easy);
  for(const [flightLead,orbSpeed] of [[1.2,8],[1.4,10],[1.6,15],[3,8],[5,15]]){
    const engine=new GameEngine(chart,{...profile,flightLead,orbSpeedMode:'manual',orbSpeed},new GameEvents());
    const lead=Math.max(1.6,flightLead);
    expect(engine.approach).toBe(lead);
    const at=chart.notes[0].t;
    const firstLead=Math.max(lead,at);
    expect(engine.leadFor(0)).toBe(firstLead);
    expect(engine.z(0,at-firstLead)).toBeLessThan(-11.5);
    expect(engine.z(0,at)-engine.z(0,at-firstLead)).toBeCloseTo(firstLead*orbSpeed);
  }
});

for(const song of songs)for(const difficulty of ['easy','normal','hard'] as const){
  it(`${song.id}/${difficulty}: every punch, blade and hold segment keeps one XY and the same world speed`,()=>{
    const chart=readChart(song.charts[difficulty]);
    const e=new GameEngine(chart,profile,new GameEvents());
    const speed=orbSpeedAtBpm(chart.bpm);
    expect(e.speed).toBe(speed);
    let xyError=0,speedError=0,arrivalError=0,leadError=0;
    for(const [i,note] of chart.notes.entries()){
      const offsets=[0];
      if(note.k==='guard')for(let j=1;j<note.count;j++)offsets.push(guardBeatTime(note,j)-note.t);
      if(note.k==='squat'&&note.len){
        const spans=squatSpanCount(note.len,speed);
        for(let j=1;j<=spans;j++)offsets.push(j*note.len/spans);
      }
      const passZ=note.k==='punch'?e.beatAt(i):note.k==='guard'?GUARD_STRIKE_Z:0;
      for(const offset of offsets){
        const lead=offset===0?e.leadFor(i):e.approach;
        const arrival=note.t+offset,start=arrival-lead;
        const x=e.x(i,arrival),y=e.y(i,arrival);
        let before=e.z(i,start,offset);
        arrivalError=Math.max(arrivalError,Math.abs(e.z(i,arrival,offset)-passZ)/speed);
        leadError=Math.max(leadError,Math.abs(passZ-before-speed*lead));
        for(let j=1;j<=41;j++){
          const dt=lead/40,t=start+j*dt;
          const z=e.z(i,t,offset),dx=e.x(i,t)-x,dy=e.y(i,t)-y;
          xyError=Math.max(xyError,Math.hypot(dx,dy));
          speedError=Math.max(speedError,Math.abs((z-before)/dt-speed)/speed);
          before=z;
        }
      }
    }
    expect(xyError).toBeLessThan(.001);
    expect(speedError).toBeLessThan(.001);
    expect(arrivalError).toBeLessThan(.001);
    expect(leadError).toBeLessThan(.001);
  },30_000);
}

it('keeps the selected speed through a run and reads a changed setting on restart',()=>{
  const chart={duration:12,bpm:130,difficulty:{id:'normal'},notes:[]} as unknown as Chart;
  const current={...profile,orbSpeedMode:'manual' as const,orbSpeed:5};
  const engine=new GameEngine(chart,current,new GameEvents());
  current.orbSpeed=15;
  expect(engine.speed).toBe(8);
  engine.reset();
  expect(engine.speed).toBe(15);
});
