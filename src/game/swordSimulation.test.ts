import {describe,it,expect} from 'vitest';
import {Group,Quaternion,Vector3} from 'three';
import {TrackedBlade,BladePose,sweepBlade,cutAngle} from './bladeSweep';
import {cutAxes,slashPoint,slashRadius} from './swordLayout';
import {GameEngine,SWORD_CUT_MARGIN} from './engine';
import {GameEvents} from './events';
import {punchPower,powerMultiplier} from './punchPower';
import type {Profile,SlashNote,SwordChart} from './types';
import {ORB_SCALES,orbRadius} from './punchLayout';
import {CUT_SPEED_DEFAULT,CUT_SPEED_MIN,CUT_SPEED_MAX,CUT_SPEED_STEP,SWORD_FEEDBACK_SPEED,swordSettings,type BladePose as BladeSettings} from './modes';
import {PreviewStroke} from './swordPreview';
import {BLADE_RADIUS,DEFAULT_BLADE_STYLE} from '../objects/swords/blades';
import {HitRecorder,type HitRecord} from './hitRecorder';
import {attachSabers,fistRotation} from '../objects/swords/grips';

const profile:Profile={height:170,weight:70,reach:.7,maxSpeed:5,offsetMs:0,mode:'sword',cutJudge:'fitness'};
const note:SlashNote={t:5,b:10,k:'slash',hand:'L',col:-2,row:1,dir:'R'};
const chart:SwordChart={format:2,mode:'sword',duration:9,songId:'s',title:'연습',audio:'audio.ogg',bpm:120,offset:0,
  difficulty:{id:'hard',avgHPM:60,peakHPM:120,focus:'베기'},notes:[note]};
it('예전 스윙 소리 설정을 무시하고 검 모양을 읽는다',()=>{
  for(const swingHum of [undefined,true,false])for(const swingHumMigrated of [undefined,true,false]){
    const saved={swordBlade:'flame' as const,swingHum,swingHumMigrated};
    expect(swordSettings(saved)).toEqual(swordSettings({swordBlade:'flame'}));
  }
  const unknown:Profile['swordBlade']=JSON.parse('"unknown"');
  expect(swordSettings({swordBlade:unknown}).swordBlade).toBe(DEFAULT_BLADE_STYLE);
});
describe('피트니스 소드 판정',()=>{
  it('lays out all lanes, rows, scales and floor clearance',()=>{
    for(const scale of [1,1.25,2])for(const [col,lane] of [[-2,-1.5],[-1,-.5],[0,0],[1,.5],[2,1.5]] as const)for(const row of [0,1,2] as const){
      const p=slashPoint({...note,col,row},1.6,scale);
      expect(p.x).toBeCloseTo(lane*.50*scale/1.25);expect(p.y).toBeCloseTo([.78,1.26,1.74][row]);
      expect(p.z).toBe(-.95);
    }
    expect(slashPoint({...note,row:0},1,1).y).toBe(.45);
  });
  it('judges sword targets at 95% of the boxing orb radius for every size setting',()=>{
    expect(slashRadius(1.25)).toBe(.19);
    for(const scale of ORB_SCALES)expect(slashRadius(scale)).toBe(.95*orbRadius(scale));
    const e=new GameEngine(chart,{...profile,orbScale:1.5},new GameEvents());
    expect(e.radiusAt(0)).toBeCloseTo(.95*orbRadius(1.5),12);
  });
  it('intersects an interior blade point between missed frames and clips the contact window',()=>{
    const a=new BladePose(),b=new BladePose();
    a.base.set(-.5,1,-.2);a.tip.set(-.5,1,-1.2);b.base.set(.5,1,-.2);b.tip.set(.5,1,-1.2);
    expect(sweepBlade(a,b,0,1,-.8,-.8,.1)?.t).toBeCloseTo(.4);
    expect(sweepBlade(a,b,0,1.2,-.8,-.8,.1)).toBeNull();
    expect(sweepBlade(a,b,0,1,-.8,-.8,.1,0,.35)).toBeNull();
  });
  it('scores shallow and perpendicular cuts, allows free direction and retains slow moving cuts',()=>{
    function judge(angle:number,speed:number,target:SlashNote){
      const e=new GameEngine({...chart,notes:[target]},profile,new GameEvents()),blade=new TrackedBlade();
      const a=angle*Math.PI/180;
      for(let frame=0;frame<=8;frame++){
        const t=5+(frame-8)*.01,offset=(t-5)*speed;
        const x=e.x(0)+offset*Math.cos(a),y=e.y(0)+offset*Math.sin(a),z=e.z(0,t);
        blade.sample({x,y,z:z+.5},{x,y,z:z-.4},t,t,0);
      }
      return e.strikeBlade(0,'L',blade,5);
    }
    expect(judge(75,2,note)).toMatchObject({grade:'PERFECT'});
    expect(judge(75.01,2,note)).toMatchObject({grade:'PERFECT'});
    expect(judge(90,2,note)).toMatchObject({grade:'PERFECT'});
    expect(judge(90.01,2,note)).toMatchObject({grade:'PERFECT'});
    expect(judge(120,2,note)).toMatchObject({grade:'PERFECT'});
    expect(judge(120.01,2,note)).toBe(-1);
    expect(judge(180,2,{...note,dir:'any'})).toMatchObject({grade:'PERFECT'});
    expect(judge(0,.7,note)).toMatchObject({grade:'PERFECT'});
    expect(judge(0,.5,note)).toMatchObject({grade:'PERFECT'});
  });
  it('registers preview swings at the selected POWER reference across the board',()=>{
    for(const cutSpeed of [15,25,35])for(const length of [.8,1,1.2])for(const dir of ['UL','R','D','any'] as const)for(const col of [-2,0,2] as const){
      const target={...note,dir,col};
      const e=new GameEngine({...chart,notes:[target]},{...profile,bladeLength:length,cutSpeed},new GameEvents());
      e.time=target.t;
      expect(e.syntheticCut(0,target.hand,target.t)).toMatchObject({grade:'PERFECT',power:1});
    }
  });
  function pass(e:GameEngine<SwordChart>,blade:TrackedBlade,hand:SlashNote['hand'],from:number,to:number,offset:number,start=5){
    const centre=new Vector3(e.x(0),e.y(0)+offset,e.beatAt(0));
    for(let i=0;i<=24;i++){
      const time=start+i*.01,x=centre.x+from+(to-from)*i/24,y=centre.y,z=centre.z;
      blade.sample({x,y,z:z+.35},{x,y,z:z-.65},time,5,0);
      e.strikeBlade(0,hand,blade,time);
    }
  }
  it('scores a moving capsule 1 cm inside its expanded margin and misses 1 cm outside',()=>{
    for(const [margin,expected] of [[SWORD_CUT_MARGIN+BLADE_RADIUS-.01,1],[SWORD_CUT_MARGIN+BLADE_RADIUS+.01,0]]){
      const e=new GameEngine(chart,profile,new GameEvents());
      expect(e.radiusAt(0)).toBe(.19);
      pass(e,new TrackedBlade(),'L',-.5,.5,.19+margin);
      expect(e.states[0]).toBe(expected);
      expect(e.deflects).toBe(0);
    }
  });
  it('clangs once 1 cm inside the reverse capsule and stays silent 1 cm outside',()=>{
    for(const [margin,expected] of [[BLADE_RADIUS-.01,1],[BLADE_RADIUS+.01,0]]){
      const e=new GameEngine(chart,profile,new GameEvents());
      let clangs=0;e.events.on('deflect',event=>{if(event.kind==='clang')clangs++;});
      pass(e,new TrackedBlade(),'L',.5,-.5,e.radiusAt(0)+margin);
      expect(e.states[0]).toBe(0);
      expect(clangs).toBe(expected);
      expect(e.deflects).toBe(expected);
    }
  });
  it('clangs once per reverse pass through the bead and permits a later forward cut',()=>{
    const e=new GameEngine(chart,profile,new GameEvents()),blade=new TrackedBlade(),log:HitRecord[]=[];
    const recorder=new HitRecorder(log,()=>{});
    e.trace=recorder.trace;
    let clangs=0;e.events.on('deflect',v=>{
      expect(v.kind).toBe('clang');
      expect(v.cut?.note).toBe(note);
      const {point,path,normal}=v.cut!;
      const plane=new Vector3().copy(normal);
      expect(new Vector3().copy(point).distanceTo(new Vector3(e.x(0),e.y(0),e.beatAt(0)))).toBeCloseTo(e.radiusAt(0),3);
      expect(plane.length()).toBeCloseTo(1);expect(plane.dot(new Vector3().copy(path))).toBeCloseTo(0,7);
      clangs++;
    });
    e.stats.combo=9;
    pass(e,blade,'L',.5,-.5,0);
    expect(e.states[0]).toBe(0);expect(e.stats.combo).toBe(9);expect(clangs).toBe(1);
    blade.reset();
    pass(e,blade,'L',.5,-.5,0,5.3);
    expect(clangs).toBe(2);
    expect(log.map(({kind,reason})=>({kind,reason}))).toEqual([
      {kind:'deflect',reason:'reverse'},{kind:'deflect',reason:'reverse'},
    ]);
    blade.reset();
    pass(e,blade,'L',-.5,.5,0,5.6);
    expect(e.states[0]).toBe(1);expect(e.stats.combo).toBe(10);
  });
  it('ignores a reverse pass in the margin and allows the forward cut',()=>{
    const e=new GameEngine(chart,profile,new GameEvents()),blade=new TrackedBlade();
    const reasons:string[]=[];
    e.trace=(_i,_hand,reason)=>{if(reason!=='outside')reasons.push(reason);};
    pass(e,blade,'L',.5,-.5,e.radiusAt(0)+.05);
    expect(e.states[0]).toBe(0);expect(e.deflects).toBe(0);expect(reasons).toEqual([]);
    blade.reset();
    pass(e,blade,'L',-.5,.5,0,5.3);
    expect(e.states[0]).toBe(1);
  });
  it('keeps a later same-hand note outside the existing depth window',()=>{
    const e=new GameEngine({...chart,notes:[note,{...note,t:5.125,b:10.25}]},profile,new GameEvents());
    const blade=new TrackedBlade(),y=e.y(0);
    for(let i=0;i<=24;i++){
      const t=5-.06+i*.005,songTime=Math.min(5,t),x=e.x(0)-.6+i*.05;
      blade.sample({x,y,z:-.7},{x,y,z:-2.5},t,songTime,0);
      e.strikeBlade(0,'L',blade,t);e.strikeBlade(1,'L',blade,t);
    }
    expect([...e.states]).toEqual([1,0]);expect(e.deflects).toBe(0);
    expect(e.syntheticCut(1,'L',5.125)).toMatchObject({grade:'PERFECT'});
  });
  it('carries the margin cut plane through the bead',()=>{
    const e=new GameEngine(chart,profile,new GameEvents());
    const centre=new Vector3(e.x(0),e.y(0),e.beatAt(0)),hits:Vector3[]=[];
    e.events.on('hit',event=>{
      const {point,normal,path}=event.cut!;
      hits.push(new Vector3().copy(point));
      const plane=new Vector3().copy(normal);
      expect(event.cut?.note).toBe(note);
      expect(plane.length()).toBeCloseTo(1);
      expect(plane.dot(new Vector3().copy(path))).toBeCloseTo(0,7);
      expect(Math.abs(normal.y)).toBeCloseTo(1,7);
    });
    pass(e,new TrackedBlade(),'L',-.5,.5,e.radiusAt(0)+.08);
    expect(hits).toHaveLength(1);
    expect(centre.distanceTo(hits[0])).toBeCloseTo(.8*e.radiusAt(0),7);
  });
  it('retains angle diagnostics and six power brackets',()=>{
    for(const angle of [0,75,75.01,90,90.01,180]){
      const a=angle*Math.PI/180;expect(cutAngle(note,Math.cos(a),Math.sin(a))).toBeCloseTo(angle);
    }
    expect(cutAngle({...note,dir:'any'},-1,0)).toBeUndefined();
    expect(cutAngle(note,.003,0)).toBeUndefined();
    expect([0,20,40,60,80,100].map(p=>powerMultiplier(punchPower(.6+(8-.6)*p/100,8)))).toEqual([.5,.6,.7,.8,.9,1]);
  });
  const dirs=['U','D','L','R','UL','UR','DL','DR'] as const;
  it.each(dirs)('applies the reverse angle to %s and permits a thrust on both blade halves',dir=>{
    for(const swing of [...dirs,'thrust' as const])for(const u of [.2,.8]){
      const target={...note,dir},e=new GameEngine({...chart,notes:[target]},profile,new GameEvents());
      const input=new TrackedBlade();
      const bladeAxis=new Vector3(0,swing==='thrust'?1:0,-1).normalize();
      const travel=swing==='thrust'?new Vector3(0,0,-1):new Vector3(...cutAxes[swing],0);
      const normal=travel.clone().negate().addScaledVector(bladeAxis,travel.dot(bladeAxis)).normalize();
      const touch=new Vector3(e.x(0),e.y(0),e.z(0,5)).addScaledVector(normal,e.radiusAt(0)+.03);
      const clashes:string[]=[];
      e.events.on('deflect',event=>clashes.push(event.kind??'deflect'));
      let result;
      for(let frame=-6;frame<=2&&e.states[0]===0;frame++){
        const base=touch.clone().addScaledVector(travel,frame*.04).addScaledVector(bladeAxis,-.88*u);
        const tip=base.clone().addScaledVector(bladeAxis,.88);
        input.sample(base,tip,5+frame*.02,5,0);
        result=e.strikeBlade(0,target.hand,input,5+frame*.02);
      }
      const [dx,dy]=swing==='thrust'?[0,0]:cutAxes[swing];
      const reverse=(cutAngle(target,dx,dy)??0)>120;
      if(reverse){
        expect(e.states[0]).toBe(0);expect(clashes).toEqual(['clang']);
      }else{
        expect(result,dir+' / '+swing+' / '+u).toMatchObject({grade:'PERFECT',cut:{note:target}});
        expect(clashes).toEqual([]);
      }
    }
  });
  it('uses the contact point speed and recent 150 ms peak independently of the POWER setting',()=>{
    function check(speed:number,hold:number,cutSpeed=25){
      const e=new GameEngine(chart,{...profile,cutSpeed},new GameEvents()),input=new TrackedBlade();
      for(let frame=-18;frame<=0;frame++){
        if(hold&&frame===-1)continue;
        const dt=frame*.02,dx=Math.min(0,dt+hold)*speed;
        const x=e.x(0)+dx,y=e.y(0),z=e.beatAt(0)+e.radiusAt(0)+.03;
        input.sample({x,y:y-.35,z},{x,y:y+.53,z},5+dt,5+dt,0);
      }
      return e.strikeBlade(0,'L',input,5);
    }
    expect(check(.04,0)).toBeNull();
    expect(check(.29,0)).toMatchObject({grade:'PERFECT'});
    expect(check(.30,0,35)).toMatchObject({grade:'PERFECT'});
    expect(check(.59,.10)).toBeNull();
    expect(check(.60,.10)).toMatchObject({grade:'PERFECT'});
    expect(check(.60,.18)).toBeNull();
    expect(check(5,0,15)).toMatchObject({grade:'PERFECT',power:.30});
    expect(check(5,0,35)).toMatchObject({grade:'PERFECT',power:.12});
  });
  it('does not cut as the target passes through a blade held still',()=>{
    const e=new GameEngine(chart,profile,new GameEvents()),input=new TrackedBlade();
    const base=new Vector3(e.x(0),e.y(0)-.45,e.beatAt(0)),tip=base.clone().add(new Vector3(0,.88,0));
    for(let i=-18;i<=8;i++){
      const time=5+i*.02;
      input.sample(base,tip,time,time,0);
      expect(e.strikeBlade(0,'L',input,time)).toBeNull();
    }
    expect(e.states[0]).toBe(0);
  });
  it('ignores the other hand through the bead without an event, count or trace',()=>{
    const e=new GameEngine(chart,profile,new GameEvents()),input=new TrackedBlade();
    const clangs:string[]=[],traces:string[]=[];
    e.events.on('deflect',event=>clangs.push(event.kind??'deflect'));
    e.trace=(_i,_hand,reason)=>traces.push(reason);
    pass(e,input,'R',.5,-.5,0);
    expect(clangs).toEqual([]);expect(traces).toEqual([]);expect(e.deflects).toBe(0);expect(e.states[0]).toBe(0);
    expect(e.syntheticCut(0,'R',5)).toBeNull();
    expect(e.syntheticCut(0,'L',5)).toMatchObject({grade:'PERFECT'});
  });
  it('migrates saved speeds outside 15–35 m/s to 25 and keeps the range in 1 m/s steps',()=>{
    expect([CUT_SPEED_MIN,CUT_SPEED_DEFAULT,CUT_SPEED_MAX,CUT_SPEED_STEP]).toEqual([15,25,35,1]);
    expect([3,6,8,12,14,15,25,35,36].map(cutSpeed=>swordSettings({cutSpeed}).cutSpeed))
      .toEqual([25,25,25,25,25,15,25,35,25]);
    expect(swordSettings({cutSpeed:24.6}).cutSpeed).toBe(25);
  });
  it('keeps the guide stroke at the original 6 m/s reference',()=>{
    const strokes=[15,25,35].map(cutSpeed=>{
      const blade=swordSettings({...profile,cutSpeed}),e=new GameEngine(chart,{...profile,cutSpeed},new GameEvents());
      const stroke=new PreviewStroke();
      return [-.04,0,.04].map(delta=>{
        stroke.place(note,note.hand,e.x(0),e.y(0),e.beatAt(0),e.eye,blade.bladeLength,e.radiusAt(0)+.03,SWORD_FEEDBACK_SPEED,delta);
        return [stroke.base.toArray(),stroke.tip.toArray()];
      });
    });
    expect(SWORD_FEEDBACK_SPEED).toBe(6);
    expect(strokes[1]).toEqual(strokes[0]);expect(strokes[2]).toEqual(strokes[0]);
  });
});

type Example='arc'|'flick'|'double'|'crossover'|'wrong_dir'|'wrong_hand'|'rest';
/** How the scripted blade is produced: the original direct endpoints, or a fist through the real grip code. */
type Rig='legacy'|'x90';
const ahead=new Vector3(0,0,-1),worldUp=new Vector3(0,1,0);
/** A real saber grasp on a unit-scale glove, posed by fist position, punch axis and thumb axis. */
function rig(settings:BladeSettings){
  const gloves=[new Group(),new Group()],blades=attachSabers(gloves),base=new Vector3(),tip=new Vector3();
  return (h:number,origin:Vector3,forward:Vector3,thumb:Vector3)=>{
    const glove=gloves[h];glove.position.copy(origin);fistRotation(h,forward,thumb,glove.quaternion);glove.updateMatrixWorld(true);
    blades.fit(h,settings,1);glove.updateMatrixWorld(true);blades.segment(h,1,base,tip);
    return {base,tip};
  };
}
function trial(kind:Example,hz:number,seed:number,mode:Rig='legacy',cutJudge:Profile['cutJudge']='fitness'){
  let state=seed;
  const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const jitter=()=>.003*(2*rand()-1);
  const dir=(['U','D','L','R','UL','DR','DL','UR'] as const)[seed%8];
  const n:SlashNote={...note,dir,hand:seed%2?'L':'R',col:kind==='crossover'?(seed%2?2:-2):0};
  const isDouble=kind==='double',notes:SlashNote[]=[n];
  if(isDouble)notes.push({...n,t:n.t+.09,b:n.b+.18,arc:true});
  const e=new GameEngine({...chart,notes},{...profile,cutJudge},new GameEvents());
  const input=new TrackedBlade(),base=new Vector3(),tip=new Vector3();
  const grasp=mode==='x90'?rig({angles:[90,0,0],offset:[0,0,0]}):undefined;
  const origin=new Vector3(),forward=new Vector3(),thumb=new Vector3();
  let clangs=0,unmeasuredHits=0;
  e.events.on('deflect',v=>{if(v.kind==='clang')clangs++;});
  e.trace=(_i,_hand,reason,_vx,_vy,_vz,_offset,_x,_y,_z,_speed,_incidence,angle)=>{
    if(reason==='hit'&&angle===null)unmeasuredHits++;
  };
  const sign=kind==='wrong_dir'?-1:1,[ax,ay]=cutAxes[dir];
  const hand=kind==='wrong_hand'?(n.hand==='L'?'R':'L'):n.hand;
  const flick=kind==='flick',span=flick ? .15 : .4+.4*rand(),v=flick?2+2*rand():3+9*rand();
  const phase=rand()/hz,x=e.x(0),y=e.y(0);
  for(let frame=0;frame<hz*.65;frame++){
    const time=4.72+frame/hz+phase;
    // Drop two consecutive frames, then repeat a stale XR pose with a fresh song time.
    if(frame%13===seed%13||(frame+1)%13===seed%13){input.missing(time);continue;}
    if(frame%11!==seed%11||input.count===0){
      const travel=kind==='rest'?0:isDouble?Math.max(-.30,Math.min(.30,(time-5.045)*3)):
        Math.max(-span/2,Math.min(span/2,(time-5)*v));
      const angle=travel/.84,along=(d:number)=>Math.sin(angle)*d*sign;
      const jx=jitter(),jy=jitter(),jz=jitter();
      if(grasp){
        // The same blade, held at 칼 각도 X = 90 by a fist at the pivot with its thumb up.
        origin.set(x+jx,y+jy,-.11+jz);
        forward.set(ax*Math.sin(angle)*sign,ay*Math.sin(angle)*sign,-Math.cos(angle)).normalize();
        thumb.copy(worldUp).addScaledVector(forward,-forward.dot(worldUp)).normalize();
        const blade=grasp(Number(hand==='R'),origin,forward,thumb);base.copy(blade.base);tip.copy(blade.tip);
      }else{
        base.set(x+ax*along(.12)+jx,y+ay*along(.12)+jy,-.11-Math.cos(angle)*.12+jz);
        tip.set(x+ax*along(1)+jx,y+ay*along(1)+jy,-.11-Math.cos(angle)+jz);
      }
    }
    input.sample(base,tip,time,time,0);e.time=time;e.updateSwings(time,time);
    for(let i=0;i<notes.length;i++)e.strikeBlade(i,hand,input,time);
  }
  e.finishSwings();
  return {hits:[...e.states].filter(x=>x===1).length,expected:notes.length,clangs,unmeasuredHits};
}
const kinds=['arc','flick','double','crossover','rest','wrong_dir','wrong_hand'] as const;
it('default swing rules keep valid strokes through the grip and reject stale, reversed and wrong-hand contacts',()=>{
  for(const kind of kinds)for(const hz of [72,90,120])for(let seed=1;seed<=96;seed++){
    const r=trial(kind,hz,seed,'x90','swing');
    const bad=kind==='wrong_hand'||kind==='wrong_dir';
    expect(r.hits,`${kind} ${hz} Hz #${seed}`).toBe(bad||kind==='rest'?0:r.expected);
    expect(r.clangs).toBe(Number(bad));
  }
});
function campaign(mode:Rig){
  let good=0,total=0,incorrect=0,unmeasuredReverse=0;
  const report:Record<string,string>={},rows:Record<string,{hits:number;clangs:number}[]>={};
  for(const kind of kinds){
    let hits=0,expected=0;rows[kind]=[];
    for(const hz of [72,90,120])for(let i=1;i<=96;i++){
      const r=trial(kind,hz,i,mode);hits+=r.hits;expected+=r.expected;rows[kind].push({hits:r.hits,clangs:r.clangs});
      if(kind==='rest'||kind==='wrong_hand')expect(r.clangs,`${hz} Hz, seed ${i}`).toBe(0);
      if(kind==='wrong_dir'){
        expect(r.hits,`${hz} Hz, seed ${i}`).toBe(r.unmeasuredHits);
        expect(r.clangs+r.unmeasuredHits,`${hz} Hz, seed ${i}`).toBe(1);
        unmeasuredReverse+=r.unmeasuredHits;
      }
    }
    report[kind]=hits+'/'+expected;
    if(kind==='rest'||kind==='wrong_hand')incorrect+=hits;
    else if(kind!=='wrong_dir'){good+=hits;total+=expected;}
  }
  return {good,total,incorrect,unmeasuredReverse,report,rows};
}
it('registers physical arcs, flicks, same-hand doubles and crossovers across stale and dropped XR poses',()=>{
  const {good,total,incorrect,unmeasuredReverse,report}=campaign('legacy');
  console.info('소드 시뮬레이션',report,{good,total,incorrect,unmeasuredReverse});
  expect(good/total).toBeGreaterThanOrEqual(.995);expect(incorrect).toBe(0);
  expect(report.wrong_dir).toBe(unmeasuredReverse+'/288');
});
it('scores the existing scripted swings exactly the same through the grip at 칼 각도 X = 90',()=>{
  const legacy=campaign('legacy'),held=campaign('x90');
  console.info('소드 시뮬레이션 · 칼 각도 X = 90',held.report);
  expect(held.rows).toEqual(legacy.rows);
});

/**
 * The new upright default: the fist holds the blade along its thumb. A wrist-and-forearm arc
 * rotates the forearm about the elbow and the wrist about the same axis on top of it, so the
 * blade sweeps through the target in the cut direction. At contact the forearm points 45° toward
 * the cut and the blade 45° away from it, both in the plane of the cut and the line of sight.
 */
function uprightTrial(hz:number,seed:number,dir:Exclude<SlashNote['dir'],'any'>,settings:BladeSettings,alongPunch=false,reach=.55,cutJudge:Profile['cutJudge']='fitness'){
  let state=seed;
  const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
  const n:SlashNote={...note,dir,hand:seed%2?'L':'R',col:seed%2?-1:1,row:1};
  const e=new GameEngine({...chart,notes:[n]},{...profile,cutJudge},new GameEvents());
  const input=new TrackedBlade(),grasp=rig(settings),h=Number(n.hand==='R');
  const speeds:number[]=[];e.events.on('hit',v=>{speeds.push(v.speed);});
  const [ax,ay]=cutAxes[dir],cut=new Vector3(ax,ay,0);
  const forearm=ahead.clone().add(cut).normalize(),across=ahead.clone().sub(cut).normalize();
  // Upright: the blade (thumb) lies across the forearm. Along the punch: the blade continues the forearm.
  const blade=alongPunch?forearm:across;
  // Positive rotation about this axis carries points in front of the elbow along the cut.
  const axis=new Vector3().crossVectors(across,cut).normalize();
  const contactAt=5,target=new Vector3(e.x(0),e.y(0),e.z(0,contactAt));
  const wrist=target.clone().addScaledVector(blade,-reach),elbow=wrist.clone().addScaledVector(forearm,-.30);
  // The same joint motion for every pose: omega spans what a 3–12 m/s straight-arm cut needs at 0.85 m.
  const v=3+9*rand(),omega=v/.85,span=.40+.20*rand(),phase=rand()/hz;
  const turn=new Quaternion(),hand=new Vector3(),forward=new Vector3(),thumb=new Vector3();
  for(let frame=0;frame<hz*.65;frame++){
    const time=4.72+frame/hz+phase;
    if(frame%13===seed%13||(frame+1)%13===seed%13){input.missing(time);continue;}
    const theta=Math.max(-span,Math.min(span,(time-contactAt)*omega));
    turn.setFromAxisAngle(axis,.6*theta);
    hand.copy(wrist).sub(elbow).applyQuaternion(turn).add(elbow);
    turn.setFromAxisAngle(axis,theta);
    forward.copy(forearm).applyQuaternion(turn);thumb.copy(alongPunch?across.clone().negate():across).applyQuaternion(turn);
    const {base,tip}=grasp(h,hand,forward,thumb);
    input.sample(base,tip,time,time,0);e.time=time;e.updateSwings(time,time);
    e.strikeBlade(0,n.hand,input,time);
  }
  return {hit:e.states[0]===1,speeds,intended:v};
}
it.each(['fitness','swing'] as const)('scores a wrist-and-forearm arc in all eight directions upright with %s rules',cutJudge=>{
  const report:Record<string,string>={};
  let speedRatio=0,count=0;
  for(const dir of ['U','D','L','R','UL','UR','DL','DR'] as const){
    let hits=0,total=0;
    for(const hz of [72,90,120])for(let i=1;i<=48;i++){
      const r=uprightTrial(hz,i,dir,{angles:[0,0,0],offset:[0,0,0]},false,.55,cutJudge);
      total++;if(r.hit){hits++;speedRatio+=r.speeds[0];count++;}
    }
    report[dir]=hits+'/'+total;
    expect(hits/total,dir).toBeGreaterThanOrEqual(.99);
  }
  console.info('소드 시뮬레이션 · 기본 세운 칼',report,{meanCutSpeed:+(speedRatio/count).toFixed(2)});
});
it('compares how fast the same wrist-and-forearm cut reads upright and along the punch',()=>{
  // Identical joint motion and contact distance from the wrist; only the blade's pose in the fist differs.
  const compare:Record<string,{hits:string;speed:number}>={};
  for(const name of ['upright','x90'] as const){
    let sum=0,hits=0,total=0;
    for(const dir of ['U','D','L','R','UL','UR','DL','DR'] as const)for(const hz of [72,90,120])for(let i=1;i<=24;i++){
      const r=uprightTrial(hz,i,dir,{angles:[name==='x90'?90:0,0,0],offset:[0,0,0]},name==='x90');
      total++;if(r.hit){sum+=r.speeds[0];hits++;}
    }
    compare[name]={hits:hits+'/'+total,speed:+(sum/hits).toFixed(2)};
    expect(hits/total,name).toBeGreaterThanOrEqual(.99);
  }
  console.info('소드 시뮬레이션 · 같은 동작의 판정 속도 (m/s)',compare,{ratio:+(compare.upright.speed/compare.x90.speed).toFixed(3)});
});
