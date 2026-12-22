import {expect,it} from 'vitest';
import {PartnerTrack} from './track';
import type {PlayChart,PlayNote} from '../game/types';

const chart=(notes:PlayNote[])=>({format:2,bpm:125,duration:100,offset:0,notes} as PlayChart);
const punch=(t:number):PlayNote=>({t,b:2*t,k:'punch',dir:'F',hand:'R',row:'mid',col:1});

it('preserves time, hand, lane and direction, with no writes to the player chart',()=>{
  const pair:PlayNote[]=[{t:1,b:2,k:'slash',dir:'UR',hand:'L',row:2,col:-1},
    {t:1,b:2,k:'slash',dir:'DL',hand:'R',row:0,col:2},
    {t:1.125,b:2.25,k:'slash',dir:'any',hand:'L',row:1,col:0}];
  const input=chart(pair),saved=JSON.stringify(input),tr=new PartnerTrack(input);
  tr.sample(1,.25);
  expect(tr.left.force).toBe(1);expect(tr.right.force).toBe(1);
  expect(tr.left.tip.distanceTo(tr.cues[0].point)).toBeLessThan(1e-8);
  expect(tr.right.tip.distanceTo(tr.cues[1].point)).toBeLessThan(1e-8);
  expect(tr.cues[0].axis.x).toBeLessThan(0);expect(tr.cues[0].axis.y).toBeGreaterThan(0);
  expect(tr.left.tip.x).toBeGreaterThan(0);expect(tr.right.tip.y).toBeLessThan(tr.left.tip.y);
  tr.sample(1.125,0);expect(tr.left.tip.distanceTo(tr.cues[2].point)).toBeLessThan(1e-8);
  expect(JSON.stringify(input)).toBe(saved);
});
it('traces a single continuous chord regardless of stack order and keeps every token on time',()=>{
  const stack:PlayNote[]=[-2,-1,1,2].map(col=>({
    t:1,b:2,k:'slash',dir:'R',hand:'R',row:1,col:col as -2|-1|1|2,
  }));
  const a=new PartnerTrack(chart(stack)),b=new PartnerTrack(chart([...stack].reverse()));
  const closest=stack.map(()=>Infinity);
  expect(a.right.hits).toHaveLength(1);
  expect(a.cues.map(c=>c.t)).toEqual([1,1,1,1]);
  for(let i=-45;i<=45;i++){
    const t=1+i*.001;
    a.sample(t,0);b.sample(t,0);
    expect(a.right.tip.distanceTo(b.right.tip)).toBeLessThan(1e-8);
    for(const [j,c] of a.cues.entries())closest[j]=Math.min(closest[j],a.right.tip.distanceTo(c.point));
  }
  expect(Math.max(...closest)).toBeLessThan(.03);
  a.sample(1-.000001,0);
  const tip=a.right.tip.clone(),wrist=a.right.wrist.clone();
  a.sample(1+.000001,0);
  expect(a.right.tip.x).toBeLessThan(tip.x); // reflected chart X
  expect(a.right.tip.distanceTo(tip)).toBeLessThan(.00002);
  expect(a.right.wrist.distanceTo(wrist)).toBeLessThan(.000005);
  expect(a.impact).toBeCloseTo(1,6);
});

it('follows the line between ten-millisecond dots with no return to guard or skipped cues',()=>{
  const chain:PlayNote[]=[-2,-1,1,2].map((col,i)=>({
    t:2+i*.011,b:4+i*.022,k:'slash',dir:i?'any':'R',hand:'L',row:1,col:col as -2|-1|1|2,
  }));
  const a=new PartnerTrack(chart(chain));
  for(const c of a.cues){
    a.sample(c.t,0);
    expect(a.left.tip.distanceTo(c.point)).toBeLessThan(1e-7);
  }
  let x=Infinity;
  for(let i=0;i<=33;i++){
    a.sample(2+i*.001,0);
    expect(a.left.force).toBeCloseTo(1,6);
    expect(a.left.tip.x).toBeLessThan(x);
    x=a.left.tip.x;
  }
});

it('hits every key on a fast roll independently of sampling interval, misses and seeks',()=>{
  const notes=Array.from({length:92},(_,i)=>punch(.24+i*.126));
  const tr=new PartnerTrack(chart(notes));
  for(const hz of [36,72,90,120]){
    const seen=new Set<number>();
    for(let t=0;t<12;t+=1/hz){
      tr.sample(t,0);
      for(let i=tr.first;i<tr.end;i++)if(tr.cues[i].t<=t)seen.add(i);
    }
    expect(seen.size).toBe(notes.length);
    for(const n of [...notes].reverse()){
      tr.sample(n.t,0);
      expect(tr.right.wrist.z).toBeCloseTo(.163,6);
      expect(tr.impact).toBe(1);
    }
  }
});
it('retimes the chamber, extension and return per arm without retaining old strokes',()=>{
  const keys=[punch(1),punch(2),punch(2.162),punch(2.324),punch(4)];
  const tr=new PartnerTrack(chart(keys));
  const [isolated,,roll]=tr.right.hits;
  expect(roll.punch!.before).toBeLessThan(isolated.punch!.before*.4);
  expect(roll.punch!.after).toBeLessThan(isolated.punch!.after*.4);
  tr.sample(2.162,0);
  const arm=tr.right,a=arm.trailStart.clone(),b=arm.wrist.clone();
  expect(arm.trail).toBe(1);
  expect(a.z).toBeLessThan(b.z-.04);
  tr.sample(7,0);expect(arm.trail).toBe(0);
  tr.sample(1,0);tr.sample(2.162,0);
  expect(arm.trailStart).toEqual(a);expect(arm.wrist).toEqual(b);
  expect(tr.left.trail).toBe(0);
});

it('separates hooks, uppercuts and descending strikes at the same height',()=>{
  for(const dir of ['L','U','D'] as const){
    const tr=new PartnerTrack(chart([{k:'punch',dir,hand:'R',row:'mid',col:1,t:2,b:4}]));
    tr.sample(2,0);
    const m=tr.right.drive;
    if(dir==='L'){
      expect(m.elbow).toBeGreaterThan(.75);expect(m.yaw).toBeGreaterThan(.70);
    }else{
      expect(m.pitch*(dir==='U'?-1:1)).toBeGreaterThan(.7);
    }
    const early=tr.right.hits[0].punch!.before*.61;
    tr.sample(2-early,0);
    if(dir==='U')expect(m.dip).toBeGreaterThan(.028);
    if(dir==='D')expect(m.dip).toBeLessThan(0);
  }
});

it('reacts to each guard beat and holds body cues for the authored time',()=>{
  const tr=new PartnerTrack(chart([
    {t:1,b:2,k:'guard',interval:.18,count:4},
    {t:2.5,b:5,k:'squat',len:1.2},punch(3),
    {t:4.3,b:8.6,k:'weave',dir:'LR'},{t:5.5,b:11,k:'step',side:'L'},
  ]));
  expect(tr.cues).toHaveLength(8);
  for(const t of [1,1.18,1.36,1.54]){tr.sample(t,0);expect(tr.guard).toBe(1);expect(tr.impact).toBe(1);}
  tr.sample(3.65,0);expect(tr.duck).toBe(1);
  tr.sample(4.47,0);expect(tr.shift).toBeLessThan(0);
  tr.sample(5.5,0);expect(tr.step).toBe(1);
  tr.sample(0,0);expect(tr.duck+tr.shift+tr.guard+tr.impact).toBe(0);
});

const cut=(t:number,dir:'U'|'D'|'L'|'R',row:0|1|2=1,hand:'L'|'R'='R'):PlayNote=>({t,b:2*t,k:'slash',dir,hand,row,col:hand==='L'?-1:1});
it('leaves the blade low after a down cut when the next one comes up from below',()=>{
  for(const gap of [.4,.5,.7]){
    const tr=new PartnerTrack({...chart([cut(2,'D'),cut(2+gap,'U',0)]),mode:'sword'} as PlayChart);
    for(let t=2.14;t<2+gap-.06;t+=1/72){
      tr.sample(t,0);
      expect(tr.right.tip.y,`${gap} ${t}`).toBeLessThan(.36);
    }
    tr.sample(20,0);expect(tr.right.tip.y).toBeGreaterThan(.6);
  }
});
it('moves the blades and hands without a jump at any spacing and direction',()=>{
  const dirs=['D','U','L','R'] as const;
  for(const gap of [.09,.2,.33,.5,.8,1.4,1.6])for(const a of dirs)for(const b of dirs){
    const tr=new PartnerTrack({...chart([cut(2,a),cut(2+gap,b,0),cut(2+2*gap,a,2)]),mode:'sword'} as PlayChart);
    let tip,wrist;
    for(let t=1;t<4+3*gap;t+=1/288){
      tr.sample(t,2*t);
      if(tip&&wrist){
        expect(tr.right.tip.distanceTo(tip),`${gap} ${a}${b} ${t}`).toBeLessThan(.09);
        expect(tr.right.wrist.distanceTo(wrist)).toBeLessThan(.03);
      }
      tip=tr.right.tip.clone();wrist=tr.right.wrist.clone();
    }
  }
});
it('winds the body up before a sword cut and follows through behind the shoulder that swings',()=>{
  for(const [hand,sign] of [['R',1],['L',-1]] as const){
    const tr=new PartnerTrack({...chart([cut(2,'D',1,hand)]),mode:'sword'} as PlayChart);
    const arm=hand==='L'?tr.left:tr.right;
    tr.sample(1.9,0);expect(arm.turn*sign).toBeLessThan(-.2);expect(arm.fold).toBeLessThan(-.3);
    tr.sample(2,0);expect(arm.hip*sign).toBeGreaterThan(.15);expect(Math.abs(arm.turn)).toBeLessThan(1e-9);
    tr.sample(2.1,0);expect(arm.turn*sign).toBeGreaterThan(.2);expect(arm.fold).toBeGreaterThan(.3);
    tr.sample(3,0);expect([arm.hip,arm.turn,arm.fold].every(v=>v===0)).toBe(true);
  }
});
it('hands a side step over to an overlapping weave without teleporting the hips',()=>{
  const tr=new PartnerTrack(chart([{k:'step',t:1.82,b:4,side:'L'},{k:'weave',t:2.30,b:5,dir:'LR'}] as PlayNote[]));
  let last:number|undefined;
  for(let t=1;t<4;t+=1/72){
    tr.sample(t,0);
    if(last!==undefined)expect(Math.abs(tr.shift-last)).toBeLessThan(.2);
    last=tr.shift;
  }
});
it('sways only while no marker is near',()=>{
  for(const mode of [undefined,'sword'] as const){
    const note=mode?cut(6,'D'):punch(6);
    const tr=new PartnerTrack({...chart([note]),mode} as PlayChart);
    tr.sample(3,1.5);expect(tr.groove).toBe(1);
    for(const t of [5.3,6,6.4]){tr.sample(t,0);expect(tr.groove).toBe(0);}
    tr.sample(8,0);expect(tr.groove).toBeGreaterThan(.5);
  }
});
