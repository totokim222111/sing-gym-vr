import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { runFromResult, validRun } from '../records/run';
import { GameEngine } from './engine';
import { TrackedBlade } from './bladeSweep';
import { GameEvents } from './events';
import { swingPoints } from './swingJudge';
import { swordSettings } from './modes';
import { cutAxes } from './swordLayout';
import type { Hand, Profile, SlashNote, SwordChart } from './types';

const profile:Profile={height:170,weight:70,reach:.7,maxSpeed:5,offsetMs:0,mode:'sword'};
const note:SlashNote={t:5,b:10,k:'slash',hand:'L',col:-1,row:1,dir:'R'};
function engine(notes: SlashNote[] = [note], settings: Partial<Profile> = {}) {
  const chart:SwordChart={format:2,mode:'sword',duration:9,songId:'s',title:'스윙',audio:'audio.ogg',bpm:120,offset:0,
    difficulty:{id:'hard',avgHPM:60,peakHPM:120,focus:'베기'},notes};
  return new GameEngine(chart, {...profile,...settings}, new GameEvents());
}

interface Arc {
  hz?:number; speed?:number; offset?:number; deviation?:number; hand?:Hand; note?:SlashNote;
  start?:number; end?:number; phase?:number; shift?:number; skip?:number; cutSpeed?:number;
}

function simulate(options:Arc={}) {
  const {hz=90,speed=12,offset=0,deviation=0,hand='L',note:target=note,start=-2.5,end=1.45,phase=0,shift=0,skip=0,cutSpeed=25}=options;
  const e=engine([target],{cutSpeed}),blade=new TrackedBlade();
  const [dx,dy]=cutAxes[target.dir==='any'?'R':target.dir];
  const direction=Math.atan2(dy,dx)+deviation*Math.PI/180;
  const x=Math.cos(direction),y=Math.sin(direction);
  const pivot=new Vector3(e.x(0)-offset*y,e.y(0)+offset*x,-.24);
  const events:string[]=[];
  let impact=0,scoreAt=0,immediate=-1,badCut:string|undefined;
  e.events.on('hit',h=>{badCut=h.badCut;events.push(h.grade==='MISS'?'miss':'contact');impact=h.time;immediate=e.stats.combo;});
  e.events.on('deflect',()=>events.push('bad'));
  e.events.on('swingScore',h=>{events.push('score');scoreAt=h.time;expect(h.cutPoints).toBe(h.points);});
  for(let i=-Math.ceil(.45*hz);i<=Math.ceil(.42*hz);i++){
    const t=5+(i+phase)/hz,angle=Math.max(start,Math.min(end,(t-5-shift)*speed));
    const axis=new Vector3(x*Math.sin(angle),y*Math.sin(angle),-Math.cos(angle));
    // The XR timestamp and song clock deliberately have different origins.
    const clock=t+197;
    if(skip&&i%skip===0)blade.missing(clock);
    else blade.sample(pivot.clone().addScaledVector(axis,.10),pivot.clone().addScaledVector(axis,.97),clock,t,0);
    e.time=t;
    e.updateSwings(clock,t);
    e.strikeBlade(0,hand,blade,t);
    e.strikeBlade(0,hand,blade,t);
    e.resolveMisses((j,s,a,b,c,miss)=>e.break(j,s,a,b,c,t,miss),[blade,blade]);
  }
  const result=e.result(9);
  expect(e.result(9).score).toBe(result.score);
  return {e,result,events,impact,scoreAt,immediate,badCut};
}

describe('스윙 판정과 점수',()=>{
  it('uses swing by default, while the existing fitness rules remain selectable',()=>{
    expect(swordSettings({}).cutJudge).toBe('swing');
    expect(swordSettings({cutJudge:'fitness'}).cutJudge).toBe('fitness');
    expect(swingPoints(100,60,0,.16)).toEqual({pre:70,post:30,center:15,total:115});
    expect(swingPoints(50,30,.08,.16)).toEqual({pre:35,post:15,center:8,total:58});
    expect(swingPoints(500,200,-.30,.15).total).toBe(100);
  });
  it.each([36,60,72,80,90,120,144])('scores complete strokes at %i Hz once, after immediate hit feedback',hz=>{
    for(const dir of Object.keys(cutAxes) as SlashNote['dir'][])for(const phase of [0,.25,.6,.94]){
      const {e,result,events,impact,scoreAt,immediate}=simulate({hz,phase,note:{...note,dir}});
      expect(events,dir+' '+phase).toEqual(['contact','score']);
      expect(immediate).toBe(1);
      expect(scoreAt).toBeGreaterThan(impact);
      expect(scoreAt-impact).toBeLessThan(.25+1/hz);
      expect(result.score).toBe(115);
      expect(result.cutStats).toEqual({count:1,before:70,after:30,center:15});
      expect(result.counts.PERFECT).toBe(1);
      expect(result.accuracy).toBe(100);
      expect(e.stats.combo).toBe(1);
    }
  });
  it('scores the cut plane and the actual follow-through rather than timing or POWER',()=>{
    const full=simulate(),edge=simulate({offset:full.e.radiusAt(0)*.8});
    expect(edge.result.cutStats?.center).toBe(3);
    expect(edge.result.score).toBe(103);
    expect(simulate({end:.1}).result.cutStats!.after).toBeLessThan(23);
    expect(simulate({start:-.85}).result.cutStats!.before).toBeLessThan(40);
    for(const shift of [-.012,.015,.035])for(const cutSpeed of [15,35])
      expect(simulate({shift,cutSpeed}).result.score).toBe(115);
    expect(simulate({speed:22,hz:72,skip:5}).result.score).toBe(115);
  });
  it('judges every dot in a wide same-hand stack independently, including on a partial sweep',()=>{
    const stack:SlashNote[]=([-2,-1,1,2] as const).map(col=>({...note,col,dir:'any'}));
    const score=(hz:number,end:number)=>{
      const e=engine(stack,{orbSpeedMode:'manual',orbSpeed:11}),blade=new TrackedBlade();
      const phase=.37,seen:number[]=[],center=new Vector3(0,e.y(0),e.beatAt(0)+.69);
      e.events.on('swingScore',h=>seen.push(h.index));
      for(let frame=-Math.ceil(.30*hz);frame<=Math.ceil(.32*hz);frame++){
        const delta=(frame+phase)/hz,t=5+delta;
        const a=Math.max(-2.4,Math.min(end,18*delta));
        const grip=center.clone();
        grip.x=Math.max(-.24,Math.min(.24,2.4*Math.min(end/18,delta)));
        const direction=new Vector3(Math.sin(a),0,-Math.cos(a));
        blade.sample(grip.clone().addScaledVector(direction,.12),grip.add(direction),t+40,t,0);
        e.time=t;e.updateSwings(t+40,t);
        for(let i=0;i<stack.length;i++)e.strikeBlade(i,'L',blade,t);
        e.resolveMisses((i,s,a,b,c,miss)=>e.break(i,s,a,b,c,t,miss),[blade,blade]);
      }
      e.finishSwings();
      return seen.sort();
    };
    for(const hz of [72,90,120]){
      expect(score(hz,1.55)).toEqual([0,1,2,3]);
      expect(score(hz,.1)).toEqual([0,1]);
    }
  });
  it('clips wrong-direction and wrong-hand collisions to the small core, and accepts dots from any side',()=>{
    for(const deviation of [-60,60,0])expect(simulate({deviation}).result.score).toBe(115);
    for(const deviation of [-60.1,60.1,180]){
      const bad=simulate({deviation});
      expect(bad.events).toEqual(['miss','bad']);
      expect(bad.badCut).toBe('direction');
      expect(bad.e.states[0]).toBe(2);
      expect(bad.result.counts.MISS).toBe(1);
      expect(bad.result.score).toBe(0);
      expect(simulate({deviation,note:{...note,dir:'any'}}).result.score).toBe(115);
    }
    expect(simulate({hand:'R'})).toMatchObject({events:['miss','bad'],badCut:'hand'});
    const r=engine().radiusAt(0);
    expect(simulate({offset:r+.03,hand:'R'})).toMatchObject({events:['miss'],badCut:undefined});
    expect(simulate({offset:r+.03}).events).toEqual(['contact','score']);
  });
  it.each([72,90,120])('catches a passing stroke outside the rim once at %i Hz without extending bad cuts',hz=>{
    const r=engine().radiusAt(0);
    for(const phase of [0,.45,.9])for(const side of [-1,1]){
      const stroke={hz,phase,offset:side*(r+.14)};
      const hit=simulate(stroke);
      expect(hit.events).toEqual(['contact','score']);
      expect(hit.result.cutStats?.center).toBe(0);
      expect(simulate({...stroke,hand:'R'}).events).toEqual(['miss']);
      expect(simulate({...stroke,deviation:180}).events).toEqual(['miss']);
      expect(simulate({...stroke,offset:side*(r+.16)}).events).toEqual(['miss']);
    }
  });
  it('does not convert a poke, stale peak, slow drift or tracking jump into a cut',()=>{
    for(const mode of ['depth','hold','jump','slow','noise']){
      const e=engine(),b=new TrackedBlade();
      for(let frame=-16;frame<=0;frame++){
        const t=5+frame/90;
        const x=e.x(0)+(mode==='jump'&&frame<0?-.4:mode==='hold'?Math.min(0,t-4.9)*4:mode==='slow'?frame/180:mode==='noise'?.002*(frame%2):0);
        const y=e.y(0),z=mode==='depth'?-.2-frame*.02:-.2;
        b.sample({x,y,z},{x,y,z:z-.95},t,t,0);
      }
      expect(e.strikeBlade(0,'L',b,5),mode).toBeNull();
      expect(e.stats.combo).toBe(0);
    }
  });
  it('settles only the witnessed follow-through on reversal, reset, pause or end',()=>{
    for(const action of ['reverse','lost','end','reset']){
      const e=engine(),b=new TrackedBlade();
      const sample=(angle:number,time:number)=>{
        const x=e.x(0),y=e.y(0),z=-.20;
        b.sample({x,y,z},{x:x+Math.sin(angle),y,z:z-Math.cos(angle)},time,5,0);
        e.updateSwings(time,time);
      };
      for(let j=-20;j<=-3;j++)sample(.1*j,5+.01*j);
      expect(e.strikeBlade(0,'L',b,5)).toMatchObject({pendingSwing:true});
      if(action==='reset'){e.reset();e.updateSwings(10,10);expect(e.stats.score).toBe(0);continue;}
      if(action==='lost'){b.reset();sample(1,5);}
      if(action==='reverse'){sample(-.51,5);sample(.65,5.03);}
      const r=e.result(5);
      expect(r.cutStats!.after).toBeLessThan(6);
      expect(r.score).toBeGreaterThanOrEqual(74);
      expect(r.score).toBeLessThan(90);
      expect(r.maxCombo).toBe(1);
    }
  });
  it('saves validated per-cut averages and rejects out-of-range imported records',()=>{
    const run=runFromResult(simulate().result);
    expect(validRun(run)).toBe(true);
    expect(validRun({...run,cutStats:{...run.cutStats,center:16}})).toBe(false);
    expect(validRun({...run,mode:'boxing'})).toBe(false);
  });
  it('settles two hands independently and preserves the combo multiplier at contact',()=>{
    const e=engine([note,{...note,hand:'R',col:1},{...note,t:5.2}]);
    e.stats.combo=8;
    const blades=[new TrackedBlade(),new TrackedBlade()];
    for(let j=-22;j<=12;j++){
      const t=5+.01*j;
      for(let i=0;i<2;i++){
        const x=e.x(i),y=e.y(i),z=-.20,angle=.1*j;
        blades[i].sample({x,y,z},{x:x+Math.sin(angle),y,z:z-Math.cos(angle)},t,5,0);
        e.strikeBlade(i,i?'R':'L',blades[i],t);
      }
      e.updateSwings(t,t);
      if(j===0){expect(e.stats.combo).toBe(10);e.break(2,0,0,0,0,t,true);}
    }
    expect(e.stats.combo).toBe(0);
    expect(e.stats.score).toBe(115+115*1.5);
    expect(e.result(9).counts).toMatchObject({PERFECT:2,MISS:1});
  });
  it('desktop preview crosses the same contact volume and produces one scored stroke',()=>{
    for(const bladeLength of [.8,1,1.2])for(const cutSpeed of [15,25,35])for(const dir of Object.keys(cutAxes) as SlashNote['dir'][]){
      const e=engine([{...note,dir}],{bladeLength,cutSpeed});
      expect(e.syntheticCut(0,'L',5)).toMatchObject({grade:'PERFECT'});
      expect(e.result(9).score).toBe(115);
    }
  });
});
