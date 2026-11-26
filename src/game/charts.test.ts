import { fixtureCharts } from '../chartgen/testCharts';
import { describe,expect,it } from 'vitest';
import { checkGeneratedRules } from '../../tools/songs/checkRules';
import { levels } from '../chartgen/generate';
import type { PunchNote } from './types';
import { LEAD_IN_SECONDS,readChart,readSongChart } from './chart';
import { layoutPunches,MAX_PUNCH_X,orbRadius,ORB_SCALES,punchHeightFloor,PAIR_CLEARANCE,PAIR_WINDOW,SHELL_RADIUS } from './punchLayout';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import { noteStats } from '../songs/format';
const bundled = fixtureCharts().flatMap(({id,charts}) => levels.map(difficulty => ({
 id, difficulty, chart: charts[difficulty],
})));

describe('format 2 mixed-body charts',()=>{
 for(const {id,difficulty,chart} of bundled)it(`${id}/${difficulty}: schema, recovery and migrated stats`,()=>{
  expect(readChart(chart)).toBe(chart);
  expect(() => readChart({...chart, format: 1})).toThrow();
  expect(chart.songId).toBe(id);
  expect(chart.difficulty.id).toBe(difficulty);
  checkGeneratedRules(chart);
  expect(noteStats(chart)).toMatchObject({notes:chart.notes.length,peakHPM:chart.difficulty.peakHPM});
  expect(readSongChart(chart)).toBe(chart);
 });
});

describe('body-relative punch volume',()=>{
 for(const {id,difficulty,chart} of bundled){
  it(`${id}/${difficulty}: every target stays in bounds and visible punches have clearance`,()=>{
   const engine=new GameEngine(chart,{height:170,reach:.68,weight:0,maxSpeed:4.5,offsetMs:0},new GameEvents());
   for(let i=0;i<chart.notes.length;i++){
     const note=chart.notes[i];if(note.k!=='punch')continue;
     for(const p of [0,.15,.30,.50,.83,1,1.08]){
       const at=note.t-(1-p)*engine.leadFor(i);
       expect(engine.y(i,at)+engine.radiusAt(i,at)).toBeLessThanOrEqual(engine.eye-.03+1e-9);
     }
   }
   for(const [height,reach] of [[1,0],[1.54,.57],[1.70,.68],[2.3,1.15]])for(const scale of ORB_SCALES){
     const eye=height*.936,arm=reach||.44*height,points=layoutPunches(chart.notes,eye,arm,scale);
     for(let i=0;i<chart.notes.length;i++){
       const note=chart.notes[i],point=points[i];if(note.k!=='punch'||!point)continue;
       expect(Math.abs(point.x)).toBeLessThanOrEqual(MAX_PUNCH_X);
       expect(point.y+orbRadius(point.scale)).toBeLessThanOrEqual(eye-.03+1e-9);
       if(/^[UD]/.test(note.dir))expect(point.y).toBeGreaterThanOrEqual(punchHeightFloor(note.dir,eye)-1e-9);
       expect(-point.z/arm).toBeCloseTo(note.dir==='F'?.80:.72);
       for(let j=i+1;j<chart.notes.length&&chart.notes[j].t-note.t<=PAIR_WINDOW+1e-9;j++){
         const next=chart.notes[j],other=points[j];if(next.k!=='punch'||next.hand===note.hand||!other)continue;
         expect(Math.hypot(point.x-other.x,point.y-other.y,point.z-other.z))
           .toBeGreaterThanOrEqual(orbRadius(point.scale)+orbRadius(other.scale)+PAIR_CLEARANCE-1e-9);
       }
     }
   }
  },30_000);
 }
 it('moves and shrinks only near-simultaneous pairs, including the 120 ms boundary',()=>{
  const left:PunchNote={t:1,b:2,k:'punch',row:'mid',dir:'F',hand:'L',col:0};
  for(const dt of [0,.060,.120,.121])for(const size of ORB_SCALES){
   const points=layoutPunches([left,{...left,hand:'R',t:1+dt},{...left,t:4}],1.7,.68,size);
   const [a,b,solo]=points.map(point=>point!);
   expect(solo.scale).toBe(size);expect(solo.x).toBe(-.09);
   expect(Math.abs(a.x)).toBeLessThanOrEqual(MAX_PUNCH_X);expect(b.x).toBeLessThanOrEqual(MAX_PUNCH_X);
   if(dt<=PAIR_WINDOW)expect(b.x-a.x).toBeGreaterThanOrEqual((a.scale+b.scale)*SHELL_RADIUS+PAIR_CLEARANCE-1e-9);
   else expect(a).toEqual(solo);
   if(dt<=PAIR_WINDOW&&size>=1.5)expect(a.scale).toBeLessThan(size);
  }
 });
});

it('repairs hand-authored high and low directions, while keeping middle directions',()=>{
  const notes=[['high','D','L','F'],['high','DL','R','F'],['high','DR','L','F'],['low','U','R','F'],['low','UL','R','F'],['low','UR','L','F'],['mid','D','L','D'],['mid','U','R','U']] as const;
  const authored=JSON.stringify({format:2,duration:10,bpm:120,difficulty:{id:'normal'},notes:notes.map(([row,dir,hand],i)=>({t:i,b:i,k:'punch',row,dir,hand,col:0}))});
  const raw=JSON.parse(authored),result=readChart(raw);
  expect(result.notes.map(note=>note.k==='punch'?note.dir:null)).toEqual(notes.map(note=>note[3]));
  expect(JSON.stringify(raw)).toBe(authored);
  expect(readChart(result)).toBe(result);
});

it('trims legacy song notes by start time and preserves early internal fixtures',()=>{
  const raw={format:2,duration:20,bpm:120,difficulty:{id:'normal',avgHPM:99,peakHPM:99},notes:[
    {k:'punch',t:1,b:2,hand:'L',dir:'F',row:'mid',col:0},
    {k:'squat',t:4,b:8,len:2},{k:'weave',t:4.25,b:8.5,dir:'LR'},
    {k:'step',t:4.5,b:9,side:'L'},{k:'guard',t:4.75,b:9.5,count:2,interval:.5},
    {k:'punch',t:LEAD_IN_SECONDS,b:10,hand:'R',dir:'F',row:'mid',col:0},
    {k:'guard',t:6,b:12,count:2,interval:.5},
  ]};
  expect(readChart(raw)).toBe(raw);
  const song=readSongChart(raw);
  expect(song.notes).toEqual(raw.notes.slice(-2));
  expect(song.difficulty).toMatchObject({avgHPM:9,peakHPM:18});
  expect(raw.notes).toHaveLength(7);
});
