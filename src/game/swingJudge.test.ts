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
      expect(score(hz,-.15)).toEqual([0,1]);
    }
  });
  it('clips wrong-direction and wrong-hand collisions to the small core, and accepts dots from any side',()=>{
    for(const deviation of [-85,-60,0,60,85])expect(simulate({deviation}).result.score).toBe(115);
    for(const deviation of [-85.1,85.1,90,180]){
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
        const x=e.x(0)+(mode==='jump'&&frame<0?-.4:mode==='hold'?Math.min(0,t-4.9)*4:mode==='slow'?(t-5)*.04:mode==='noise'?.002*(frame%2):0);
        const y=e.y(0),z=mode==='depth'?-.2-frame*.02:-.2;
        b.sample({x,y,z},{x,y,z:z-.95},t,t,0);
      }
      expect(e.strikeBlade(0,'L',b,5),mode).toBeNull();
      expect(e.stats.combo).toBe(0);
    }
  });
  it.each([72,90,120])('accepts a light touch and a forward reach in every arrow direction at %i Hz',hz=>{
    for(const dir of Object.keys(cutAxes) as SlashNote['dir'][])for(const speed of [.265,.5]){
      const e=engine([{...note,dir}]),b=new TrackedBlade();
      const [dx,dy]=cutAxes[dir==='any'?'D':dir];
      for(let i=-Math.ceil(.075*hz);i<=0;i++){
        const dt=i/hz,x=e.x(0)+dx*speed*dt,y=e.y(0)+dy*speed*dt,z=-.30-5*dt;
        b.sample({x,y,z},{x,y,z:z-.88},100+dt,5+dt,0);
      }
      expect(e.strikeBlade(0,'L',b,5)).toMatchObject({pendingSwing:true});
      expect(e.strikeBlade(0,'L',b,5)).toBeNull();
      expect(e.result(9).maxCombo).toBe(1);
    }
  });
  it('reads the moving part of a rotating blade when the closest point is at the pivot',()=>{
    const e=engine(),b=new TrackedBlade(),x=e.x(0),y=e.y(0),z=e.beatAt(0);
    for(let i=-3;i<=0;i++){
      const dx=.44*Math.sin(i*.05),dz=.44*Math.cos(i*.05);
      b.sample({x:x-dx,y,z:z+dz},{x:x+dx,y,z:z-dz},5+i/90,5,0);
    }
    expect(e.strikeBlade(0,'L',b,5)).toMatchObject({pendingSwing:true});
  });
  it.each([72,90,120])('keeps the second arrow alive through a diagonal down-up reversal at %i Hz',hz=>{
    for(const hand of ['L','R'] as const)for(const sign of [-1,1])for(const phase of [.03,.27,.56,.90]){
      for(const orbSpeed of [8,10,11,13]){
        const target:SlashNote={...note,hand,col:hand==='L'?-1:1,dir:sign<0?'UL':'UR',t:5.12};
        const e=engine([{...target,t:5,dir:sign<0?'DR':'DL'},target],{orbSpeedMode:'manual',orbSpeed});
        const blade=new TrackedBlade(),hits:number[]=[],grades:number[]=[];
        e.events.on('hit',h=>hits.push(h.index));
        e.events.on('swingScore',h=>grades.push(h.index));
        for(let frame=-Math.ceil(.25*hz);frame<=Math.ceil(.25*hz);frame++){
          const dt=(frame+phase)/hz,t=target.t+dt;
          // One continuous stroke, reversing 56 ms after the second beat.
          const d=(1.9*Math.abs(dt-.056)-.189)*Math.SQRT1_2;
          const x=e.x(1)+sign*d,y=e.y(1)+d;
          blade.sample({x,y,z:-.46},{x,y,z:-1.34},t+100,t,0);
          e.time=t;e.updateSwings(t+100,t);
          for(let i=0;i<2;i++)e.strikeBlade(i,hand,blade,t);
          e.resolveMisses((i,s,a,b,c,miss)=>e.break(i,s,a,b,c,t,miss),[blade,blade]);
        }
        e.finishSwings();
        expect([...e.states],hand+' '+target.dir+' '+phase+' '+orbSpeed).toEqual([1,1]);
        expect(hits).toEqual([0,1]);
        expect(grades.sort()).toEqual([0,1]);
        expect(e.deflects).toBe(0);
        expect(e.stats.combo).toBe(2);
      }
    }
  });
  it.each(['swing','fitness'] as const)('finds an upward edge across a counter-rotating wrist in %s',cutJudge=>{
    for(const side of [-1,1])for(const pivotDepth of [.08,.32]){
      const e=engine([{...note,dir:side<0?'UL':'UR'}],{cutJudge}),b=new TrackedBlade();
      // The nearest point travels downward. The rising portion overlaps
      // the bead only if the rotation axis is less than a radius behind it.
      for(let i=0;i<=1;i++){
        const a=.19*i,t=5+i/90;
        const point=(r:number)=>({x:e.x(0)+side*r*Math.sin(a)*Math.SQRT1_2,
          y:e.y(0)+r*Math.sin(a)*Math.SQRT1_2,z:e.beatAt(0)-pivotDepth-r*Math.cos(a)});
        b.sample(point(-.55),point(.33),t,t,0);
      }
      e.strikeBlade(0,'L',b,5);
      e.finishSwings();
      expect(e.states[0]===1).toBe(pivotDepth===.08);
      expect(e.deflects).toBe(Number(pivotDepth===.32));
    }
  });
  it('keeps the last oblique rim contact without cutting dots or the opposite arrow on a near miss',()=>{
    for(const dir of ['UL','DR','any'] as const){
      const e=engine([{...note,dir}]),b=new TrackedBlade();
      for(let i=-6;i<=6;i++){
        const t=4.94+i/120,d=i*.04*Math.SQRT1_2,x=e.x(0)-d,y=e.y(0)+d,z=e.z(0,t)+.47;
        b.sample({x,y,z:z+.88},{x,y,z},t,t,0);
        e.time=t;e.strikeBlade(0,'L',b,t);
      }
      e.finishSwings();
      expect(e.states[0],dir).toBe(Number(dir==='UL'));
      expect(e.deflects).toBe(0);
    }
  });
  it('shows a positive cut value for a translating rim hit with no wrist rotation',()=>{
    const e=engine(),b=new TrackedBlade(),y=e.y(0)+e.radiusAt(0)+.04,z=e.beatAt(0);
    const points:number[]=[];
    e.events.on('swingScore',hit=>points.push(hit.cutPoints!));
    for(let i=-6;i<=0;i++){
      const x=e.x(0)+i*.38/72;
      b.sample({x,y,z:z+.4},{x,y,z:z-.48},5+i/72,5,0);
      e.strikeBlade(0,'L',b,5);
    }
    const result=e.result(9);
    expect(points).toEqual([1]);
    expect(result.cutStats).toEqual({count:1,before:1,after:0,center:0});
    expect(result.score).toBe(1);
    expect(result.maxCombo).toBe(1);
    expect(result.counts.MISS).toBe(0);
  });
  it('helps the approaching tip without giving the extra depth to a wrong hand or another lane',()=>{
    for(const [gap,offset,hand,hit] of [[.42,0,'L',true],[.42,0,'R',false],[.42,.36,'L',false],[.52,0,'L',false]] as const){
      const e=engine(),b=new TrackedBlade(),y=e.y(0)+offset,z=e.beatAt(0)+gap;
      for(let i=-1;i<=0;i++){
        const x=e.x(0)+i*.04;
        b.sample({x,y,z:z+.88},{x,y,z},5+i/72,5,0);
      }
      e.strikeBlade(0,hand,b,5);
      expect(e.states[0]).toBe(Number(hit));
      e.finishSwings();expect(e.deflects).toBe(0);
    }
  });
  it.each([72,90,120])('reads the first return stroke independently of the backswing at %i Hz',hz=>{
    for(const hand of ['L','R'] as const)for(const dir of ['U','UL','UR','DL','DR'] as const){
      const [ax,ay]=cutAxes[dir];
      for(const last of [.006,.002,-.006]){
        const e=engine([{...note,hand,dir}]),b=new TrackedBlade();
        for(const [i,d] of [.042,0,last].entries()){
          const x=e.x(0)+ax*d,y=e.y(0)+ay*d,z=e.beatAt(0);
          b.sample({x,y,z:z+.4},{x,y,z:z-.48},5+(i-2)/hz,5,0);
        }
        e.strikeBlade(0,hand,b,5);
        expect(e.states[0],hand+dir+last).toBe(Number(last===.006));
      }
    }
  });
  it('finds the directed section between two tangential ends during wrist rotation',()=>{
    const e=engine([{...note,dir:'U'}]),b=new TrackedBlade();
    for(const i of [-1,1]){
      const x=e.x(0),y=e.y(0)+i*.005,z=e.beatAt(0);
      b.sample({x:x-.18*i,y,z:z+.34},{x:x+.18*i,y,z:z-.54},5+i/60,5,0);
    }
    expect(e.strikeBlade(0,'L',b,5)).toMatchObject({pendingSwing:true});
  });
  it('accepts a directed tip that stops in the margin on beat without catching dots or depth pokes',()=>{
    for(const dir of ['UR','DL','any'] as const)for(const stroke of [.04,0]){
      const e=engine([{...note,dir}]),b=new TrackedBlade();
      for(const i of [-1,0]){
        const x=e.x(0)+i*stroke,y=e.y(0)+i*stroke,z=e.beatAt(0)+.47-i*.01;
        b.sample({x,y,z:z+.88},{x,y,z},5+i/90,5,0);
      }
      e.strikeBlade(0,'L',b,5);
      expect(e.states[0]).toBe(Number(dir==='UR'&&stroke>0));
    }
  });
  it('uses an explicit short tracking recovery only if the grip is continuous',()=>{
    for(const mode of ['recover','jump','stale']){
      const e=engine([{...note,dir:'U'}]),b=new TrackedBlade(),x=e.x(0),y=e.y(0);
      b.sample({x,y,z:-.2},{x,y:y-.42,z:-1},10,4.94,0);
      if(mode!=='stale')b.missing(10.04);
      b.sample({x:x+Number(mode==='jump'),y,z:-.2},{x,y:y+.42,z:-1},10.12,5.06,0);
      e.strikeBlade(0,'L',b,5);
      expect(e.states[0]).toBe(Number(mode==='recover'));
    }
  });
  it('bridges a brief missing tracking interval with a continuous grip',()=>{
    const e=engine(),b=new TrackedBlade(),x=e.x(0),y=e.y(0);
    b.sample({x,y,z:-.2},{x:x-.48,y,z:-1},10,4.96,0);
    b.missing(10.03);
    b.sample({x,y,z:-.2},{x:x+.48,y,z:-1},10.08,5.04,0);
    expect(e.strikeBlade(0,'L',b,5)).toMatchObject({pendingSwing:true});
  });
  it.each(['wrong hand','return stroke','reset','timeout'])('gives the correct contact priority after a %s',kind=>{
    const e=engine(),seen:string[]=[];
    e.events.on('hit',h=>seen.push(h.badCut??'hit'));
    e.events.on('deflect',()=>seen.push('clang'));
    const touch=(time:number,hand:Hand,direction:number)=>{
      const b=new TrackedBlade(),y=e.y(0),z=e.beatAt(0);
      for(let i=-1;i<=0;i++){
        const x=e.x(0)+direction*i*.04;
        b.sample({x,y,z:z+.4},{x,y,z:z-.48},time+i/90,time,0);
      }
      e.time=time;
      e.strikeBlade(0,hand,b,time);
      e.resolveMisses(()=>{throw Error('unexpected miss');});
    };
    touch(4.99,kind==='return stroke'?'L':'R',kind==='return stroke'?-1:1);
    expect(seen).toEqual([]);
    if(kind==='reset')e.reset();
    else if(kind!=='timeout')touch(5.05,'L',1);
    e.time=5.08;e.resolveMisses(()=>{throw Error('unexpected miss');});
    if(kind==='timeout'){
      expect(seen).toEqual([]);
      e.time=5.2;e.resolveMisses(()=>{throw Error('duplicate generic miss');});
      expect(seen).toEqual(['hand','clang']);
    }
    e.finishSwings();
    expect(seen).toEqual(kind==='reset'?[]:kind==='timeout'?['hand','clang']:['hit']);
    expect(e.deflects).toBe(Number(kind==='timeout'));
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
