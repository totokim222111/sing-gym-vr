import {expect,it} from 'vitest';
import {guard,prepareStep,reach,REACH} from './choreography';
import {Footwork} from './footwork';
import {Momentum} from './motion';
import {Leader,stepTime} from './pace';
import {createPose} from './rig';
import {exercises,type ExerciseId} from './routine';

const body={eye:1.6,shoulder:1.38,arm:.56};
function demo(id:ExerciseId,hz:number,seconds:number){
  const leader=new Leader(exercises.find(e=>e.id===id)!);
  const g=createPose(),next=createPose(),motion=new Momentum(),dt=1/hz;
  guard(g,body,0);motion.update(g,dt);
  return Array.from({length:Math.floor(seconds*hz)},(_,i)=>{
    const t=(i+1)*dt;
    leader.advance(dt,stepTime(id,leader.step),REACH);
    reach(g,body,leader.step,id,leader.t,t,leader.hit);
    if(leader.left===1)prepareStep(g,next,body,leader.step,leader.upcoming,id,leader.t,t);
    const p=motion.update(g,dt);
    return {t,feet:p.feet.map(v=>v.clone()),shift:p.shift,drop:p.drop,heel:p.heel[1],
      belt:p.hipTurn+.3*p.twist,chest:p.twist,glove:p.hands[1].z,elbow:p.elbow[1]};
  });
}

it.each([72,90,120])('walks across the stage one shoe at a time at %i Hz',hz=>{
  const frames=demo('side',hz,1.85),landings:number[]=[];
  let peak=0,travel=0;
  for(let i=1;i<frames.length;i++){
    const a=frames[i-1],b=frames[i];
    expect(Math.min(...b.feet.map((v,j)=>v.distanceTo(a.feet[j])))).toBe(0);
    expect(Math.min(b.feet[0].y,b.feet[1].y)).toBe(0);
    expect(b.feet[0].x).toBeLessThan(b.feet[1].x);
    for(let j=0;j<2;j++){
      if(a.feet[j].y>0&&b.feet[j].y===0&&b.t>.67)landings.push(j);
      peak=Math.max(peak,b.feet[j].y);
    }
    travel=Math.max(travel,Math.abs(b.shift-a.shift)*hz);
  }
  expect(landings).toEqual([0,1,0,1]);
  expect(peak).toBeGreaterThan(.06);expect(travel).toBeLessThan(2.6);
  expect(frames[Math.round(.58*hz)].shift).toBeLessThan(-.4);
  expect(frames[Math.round(1.68*hz)].shift).toBeGreaterThan(.4);
});

it('finishes the current step despite a reversal and resets cleanly on a seek',()=>{
  const steps=new Footwork(),g=createPose(),dt=1/72;
  guard(g,body,0);steps.advance(g.feet,dt,true);
  g.feet[1].x=.43;steps.advance(g.feet,dt,false);
  g.feet[1].x=.1;g.feet[0].x=-.47;
  for(let i=0;i<13;i++)steps.advance(g.feet,dt,false);
  expect(steps.feet[1].x).toBeCloseTo(.43);expect(steps.feet[1].y).toBe(0);
  steps.advance(g.feet,dt,true);
  expect(steps.feet).toEqual(g.feet);expect(steps.compression).toBe(0);
});

it('unloads a wide stance before a live reversal, even if the cue keeps changing',()=>{
  const steps=new Footwork(),g=createPose(),dt=1/72;
  g.feet[0].x=-.52;g.feet[1].x=-.03;
  steps.advance(g.feet,dt,true);
  g.feet[0].x=.03;g.feet[1].x=.52;
  for(let i=0;i<6;i++){
    steps.advance(g.feet,dt,false,-.55);
    expect(steps.feet.map(f=>f.y)).toEqual([0,0]);
  }
  for(let i=0;i<8;i++){
    g.feet[1].x+=.003;
    steps.advance(g.feet,dt,false,-.28);
  }
  expect(steps.feet[0].y).toBeGreaterThan(.02);
  expect(steps.feet[1].x).toBe(-.03);
});

it.each([72,90,120])('rolls the heel down and moves the pelvis before the first return step at %i Hz',hz=>{
  const frames=demo('side',hz,1.04).filter(f=>f.t>.55);
  const lift=frames.findIndex(f=>f.feet[0].y>.004);
  expect(lift).toBeGreaterThan(0);
  const start=frames[0],end=frames[lift];
  expect(end.shift-start.shift).toBeGreaterThan(.15);
  expect(end.heel).toBeLessThan(.12);
  expect(Math.max(...frames.slice(1).map((f,i)=>Math.abs(f.heel-frames[i].heel)*hz))).toBeLessThan(8);
});

it('drives the cross through the rear foot, belt, shoulder and knuckles in order',()=>{
  const cross=demo('punch',120,.71).filter(f=>f.t>.36);
  const foot=cross.findIndex(f=>f.heel>.18),belt=cross.findIndex(f=>f.belt<-.2);
  const chest=cross.findIndex(f=>f.chest<-.4),glove=cross.findIndex(f=>f.glove>.59);
  expect(foot).toBeGreaterThan(0);expect(belt).toBeGreaterThan(foot);
  expect(chest).toBeGreaterThan(belt);expect(glove).toBeGreaterThan(chest);
  const coil=Math.max(...cross.slice(0,belt).map(f=>f.shift));
  expect(coil-cross[glove].shift).toBeGreaterThan(.065);
  expect(Math.max(...cross.slice(0,belt).map(f=>f.drop))-cross[glove].drop).toBeGreaterThan(.034);
  expect(cross[glove].elbow).toBeGreaterThan(.07);
  expect(cross.at(-1)!.glove).toBeLessThan(.37);
});

it('holds both feet on the floor through the low pair, loads the knees and presses up',()=>{
  const squat=demo('squat',72,2.6);
  for(const f of squat)expect(f.feet).toEqual(squat[0].feet);
  expect(squat[35].drop).toBeGreaterThan(.32);
  expect(squat[145].drop).toBeGreaterThan(squat[139].drop);
  expect(squat[161].drop).toBeLessThan(.25);
  expect(squat.at(-1)!.drop).toBeLessThan(.07);
});
