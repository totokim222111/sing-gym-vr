import { writeFileSync } from 'node:fs';
import { expect,it } from 'vitest';
import { Vector3 } from 'three';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import { readChart } from './chart';
import { coreFaceDepth,DIRECTIONS,openingAxis,sweepContact } from './judge';
import { readStemPhrases } from '../chartgen/stemPhrases';
import { generate } from '../chartgen/generate';
import type { Analysis } from '../chartgen/analysis';
import type { Chart,Direction,Hand,PunchRow } from './types';

function randomFrom(seed:number){
  return ()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return ((seed>>>0)+.5)/4294967296;};
}
function tangents(axis:Vector3){
  const u=new Vector3(0,0,1).cross(axis);
  if(u.lengthSq()<1e-8)u.set(0,1,0).cross(axis);
  return [u.normalize(),axis.clone().cross(u)] as const;
}

it('scores forward-tilted punches and straight approaches that reach the shaped targets’ front half',()=>{
  const trials=1200,reach=.68,height=175,eye=1.63,beat=5;
  const families:{name:string;dirs:Direction[]}[]=[
    {name:'hook',dirs:['L','R']},{name:'straight',dirs:['F']},{name:'uppercut',dirs:['U','UL','UR']},{name:'down',dirs:['D','DL','DR']},
  ];
  const rows:PunchRow[]=['low','mid','high'];
  const random=randomFrom(0x522541be),gauss=()=>Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());
  const report=[];
  for(const family of families){
    const counts={hit:0,metal:0,straight:0},samples=family.dirs.length*rows.length*trials;
    let eligible=0,rear=0,straightFront=0,pullback=0;
    for(const dir of family.dirs)for(const row of rows){
      const hand:Hand=['L','UL','DL'].includes(dir)?'R':'L',d=new Vector3(...DIRECTIONS[dir]);
      const chart={duration:9,bpm:122.99595,difficulty:{id:'normal'},notes:[{k:'punch',hand,dir,row,col:0,t:beat,b:10}]} as Chart;
      const e=new GameEngine(chart,{height,reach,weight:0,offsetMs:0,maxSpeed:4.5},new GameEvents());
      e.setEyeHeight(eye);e.time=beat;e.head.y=eye;
      const [swingU,swingV]=tangents(d);
      const x=e.x(0),y=e.y(0),z=e.z(0);
      const axis=new Vector3();openingAxis(dir,-x,eye-y,-z,axis);
      for(let j=0;j<trials;j++){
        const missX=gauss()*.04,missY=gauss()*.04,turn=gauss()*20*Math.PI/180,spin=random()*Math.PI*2;
        const velocity=d.clone().multiplyScalar(Math.cos(turn)).addScaledVector(swingU,Math.sin(turn)*Math.cos(spin))
          .addScaledVector(swingV,Math.sin(turn)*Math.sin(spin)).multiplyScalar(1.5+random()*3);
        for(const straight of [false,true]){
          const radius=e.radiusAt(0),fist=e.fistRadius,padSpeed=straight?0:e.speed;
          const swing=straight?new Vector3(0,0,-3):velocity;
          const normal=swing.clone().normalize().negate();
          const [a,b]=tangents(normal),aim=normal.clone().multiplyScalar((straight?radius:coreFaceDepth(radius))+fist-.028)
            .addScaledVector(a,missX).addScaledVector(b,missY);
          const path=straight?normal.clone().multiplyScalar(-3):velocity.clone().add(new Vector3(0,0,-padSpeed));
          const span=.105,start=aim.addScaledVector(path,-.05),motion=path.multiplyScalar(span);
          const z0=z-padSpeed*.05,z1=z0+padSpeed*span;
          const f=sweepContact(start.x,start.y,start.z,motion.x,motion.y,motion.z,z0,z1,reach,radius,z,axis,fist,true);
          if(f===null)continue;
          const contact=start.addScaledVector(motion,f),atZ=z0+(z1-z0)*f;
          e.states[0]=0;e.contacts.fill(0);
          const score=e.strike(0,hand,contact.length(),swing.x,swing.y,swing.z,0,atZ,
            contact.x,contact.y,contact.z,x,y,{x:0,y:eye,z:atZ-z},axis,beat-.05+f*span);
          if(contact.dot(axis)<-1e-9){rear++;if(score===-1)counts.metal++;continue;}
          if(swing.dot(axis)>=.4-1e-9){expect(score).toBeNull();pullback++;continue;}
          eligible++;if(score!==null&&score>=0)counts.hit++;
          if(straight){straightFront++;if(score!==null&&score>=0)counts.straight++;}
        }
      }
    }
    const ratios={hit:counts.hit/eligible,metal:rear?counts.metal/rear:1,straight:counts.straight/straightFront};
    report.push({family:family.name,samples,counts,ratios,eligible,rear,straightFront,pullback});
  }
  if(process.env.PLAY5_SIM_REPORT)writeFileSync(process.env.PLAY5_SIM_REPORT,JSON.stringify({positionSigmaM:.04,angleSigmaDeg:20,
    swingMps:[1.5,4.5],frontHalfDeg:90,report},null,2)+'\n');
  for(const row of report){
    expect(row.ratios.hit,row.family).toBeGreaterThanOrEqual(.995);
    expect(row.ratios.metal,row.family).toBe(1);
    expect(row.ratios.straight,row.family).toBe(1);
  }
},15000);

it('scores all 36 alternating punches at six per second and every measured sixteenth PERFECT', () => {
  const duration = 19, bpm = 120, offset = 0;
  const settings = { id: 'fitness-sim', title: 'Fitness simulation', audio: 'audio.wav', bpm, offset };
  const sixteenths = Array.from({ length: 24 }, (_, i) => ({ t: 12 + i / 8, strength: 1, voice: 'mid' as const }));
  const analysis: Analysis = { duration, bpm, offset, rawTrackerBPM: bpm, hopSeconds: .1,
    energy: Array(duration * 10).fill(.3), waveform: [], sections: [], trackedBeats: [], beats: [],
    onsetBands: { low: [], mid: [], high: [] }, stems: {
      events: { vocals: sixteenths, drums: [], bass: [], other: [] },
      holds: [], bars: [], levels: { vocals: Array(duration * 10).fill(.1), drums: [], bass: [], other: [] },
    } };
  const ruleChart = generate(analysis, settings, 'hard');
  const run = readStemPhrases(analysis.stems!, duration, bpm, offset).runs[0];
  const measured = ruleChart.notes.filter((n) => n.k === 'punch' && n.t >= 12 && n.t <= sixteenths.at(-1)!.t);
  expect(run.events).toEqual(sixteenths);
  expect(measured.map((n) => n.t)).toEqual(sixteenths.map((e) => e.t));
  const work = Array.from({ length: 36 }, (_, i) => {
    const t = 5 + i / 6;
    return { k: 'punch' as const, t, b: t * 2, hand: i % 2 ? 'R' as const : 'L' as const,
      dir: 'F' as const, row: 'mid' as const, col: 0 };
  });
  const chart = readChart({ ...ruleChart, notes: [...work, ...measured] });
  for (const speed of [5, 10, 15]) {
    const eye = 1.63;
    const engine = new GameEngine(chart, { height: eye / .936 * 100, reach: .68, weight: 0, maxSpeed: 4.5, offsetMs: 0,
      orbSpeedMode: 'manual', orbSpeed: speed }, new GameEvents());
    for (const [i, n] of chart.notes.entries()) {
      if (n.k !== 'punch') continue;
      engine.advance(n.t, n.t, false, () => { throw Error('Perfect player missed a target'); });
      const x = engine.x(i), y = engine.y(i), z = engine.z(i), radius = engine.radiusAt(i);
      const axis = new Vector3();
      openingAxis(n.dir, -x, eye - y, -z, axis);
      const contact = axis.clone().multiplyScalar(coreFaceDepth(radius) + engine.fistRadius - .015);
      const velocity = new Vector3(...DIRECTIONS[n.dir]).multiplyScalar(3);
      const start = contact.clone().addScaledVector(velocity, -.03).add(new Vector3(0, 0, speed * .03));
      const motion = velocity.clone().add(new Vector3(0, 0, -speed)).multiplyScalar(.03);
      expect(sweepContact(start.x, start.y, start.z, motion.x, motion.y, motion.z,
        z - speed * .03, z, .68, radius, z, axis, engine.fistRadius, true)).not.toBeNull();
      engine.strike(i, n.hand, contact.length(), velocity.x, velocity.y, velocity.z, n.t,
        z, contact.x, contact.y, contact.z, x, y, { x: 0, y: eye, z: 0 }, axis, n.t);
    }
    expect(engine.stats.counts.PERFECT).toBe(60);
    expect(engine.stats.maxCombo).toBe(60);
  }
});
