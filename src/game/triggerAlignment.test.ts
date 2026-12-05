import {Euler,Quaternion,Vector3} from 'three';
import {expect,it} from 'vitest';
import {bladeFrame,solveBladeCalibration} from '../objects/swords/grips';
import {DEFAULT_FORWARD,mirrorGlovePosition,solveGloveCalibration,type GloveAngles} from './gloveCalibration';
import {GlovePose} from './glovePose';
import type {BladePose} from './modes';

const degrees=180/Math.PI,forward=new Vector3(...DEFAULT_FORWARD);
const legacyForward=new Vector3(.21,-.91,-.32).normalize();
const mirrorVector=(v:Vector3)=>new Vector3(-v.x,v.y,v.z);
const mirrorRotation=(q:Quaternion)=>new Quaternion(q.x,-q.y,-q.z,q.w);
const error=(a:readonly number[],b:readonly number[])=>Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const triple=(value:()=>number):GloveAngles=>[value(),value(),value()];
function random(seed:number){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2**32;};
}
function glove(hand:number,angles:GloveAngles,offset:GloveAngles,legacy=false){
  const pose=new GlovePose(hand),neutral=pose.base.clone();
  pose.update(legacy?(hand===0?legacyForward:mirrorVector(legacyForward)):forward,angles,1.17,offset,legacy);
  return {position:pose.position,rotation:pose.rotation.multiply(neutral),base:pose.base};
}
function blade(hand:number,settings:BladePose){
  const rotation=new Quaternion(),position=new Vector3();
  bladeFrame(hand,settings,rotation,position);
  return {rotation,position};
}

for(const mode of ['boxing','sword'] as const)it(`${mode} recovers 200 stored six-axis poses and mirrors both references`,()=>{
  const rng=random(1438),integer=(limit:number)=>Math.floor(rng()*(2*limit+1))-limit;
  let maxAngle=0,maxPosition=0,maxMirroredCm=0,maxMirroredDegrees=0;
  for(let i=0;i<200;i++){
    const [x,y,z]=triple(()=>integer(90)),angles:GloveAngles=[x,i===0?90:i===1?-90:y,z];
    const offset=triple(()=>mode==='boxing'?integer(24)*.5:integer(15)),legacy=i%2===0;
    for(const hand of [0,1]){
      const fist=mode==='boxing'?glove(hand,angles,offset,legacy):undefined;
      const original=fist??blade(hand,{angles,offset});
      const result=fist
        ?solveGloveCalibration(hand,fist.rotation,fist.position,fist.base,legacy,angles)
        :solveBladeCalibration(hand,original.rotation,original.position,{angles,offset});
      const stored='offset' in result?result.offset:result.position;
      maxAngle=Math.max(maxAngle,error(angles,result.angles));
      maxPosition=Math.max(maxPosition,error(offset,stored));
      expect(result.clamped).toBe(false);
      const mirrored=mode==='boxing'?glove(1-hand,result.angles,mirrorGlovePosition(stored),legacy):blade(1-hand,{angles:result.angles,offset:stored});
      maxMirroredCm=Math.max(maxMirroredCm,mirrored.position.distanceTo(mirrorVector(original.position))*100);
      maxMirroredDegrees=Math.max(maxMirroredDegrees,mirrored.rotation.angleTo(mirrorRotation(original.rotation))*degrees);
    }
  }
  expect(maxAngle).toBeLessThanOrEqual(1);
  expect(maxPosition).toBeLessThanOrEqual(mode==='boxing'?.5:1);
  expect(maxMirroredCm).toBeLessThanOrEqual(.5);
  expect(maxMirroredDegrees).toBeLessThanOrEqual(1);
  console.log(`${mode} round trip: ${maxPosition} cm/axis, ${maxAngle}°/axis, mirror ${maxMirroredCm} cm, ${maxMirroredDegrees}°`);
});

for(const mode of ['boxing','sword'] as const)it(`${mode} reconstructs the frozen world pose after randomized controller motion`,()=>{
  const rng=random(1723),sword=mode==='sword',step=sword?1:.5;
  const local=(hand:number,angles:GloveAngles,offset:GloveAngles)=>sword?blade(hand,{angles,offset}):glove(hand,angles,offset);
  const base=new GlovePose(0).base;
  for(const roundedMotion of [true,false]){
    let maxCm=0,maxDegrees=0,overCm=0,overDegrees=0;
    for(let i=0;i<200;i++){
      const hand=i%2,initial=local(hand,[10,-35,20],[-3,6,0]);
      const desired=local(hand,triple(()=>roundedMotion?Math.round(rng()*178-89):rng()*178-89),
        triple(()=>roundedMotion?Math.round((rng()*22-11)/step)*step:rng()*22-11));
      const pressRotation=new Quaternion().setFromEuler(new Euler(...triple(()=>rng()*6-3))),pressPosition=new Vector3(rng(),1+rng(),-rng());
      const frozenRotation=pressRotation.clone().multiply(initial.rotation);
      const frozenPosition=initial.position.clone().applyQuaternion(pressRotation).add(pressPosition);
      const releaseRotation=frozenRotation.clone().multiply(desired.rotation.clone().invert());
      const releasePosition=frozenPosition.clone().sub(desired.position.clone().applyQuaternion(releaseRotation));
      const inverse=releaseRotation.clone().invert();
      const rotation=inverse.clone().multiply(frozenRotation),position=frozenPosition.clone().sub(releasePosition).applyQuaternion(inverse);
      const result=sword?solveBladeCalibration(hand,rotation,position,{angles:[10,-35,20],offset:[-3,6,0]})
        :solveGloveCalibration(hand,rotation,position,hand===0?base:new GlovePose(1).base,false,[10,-35,20]);
      expect(result.clamped).toBe(false);
      const saved=local(hand,result.angles,'offset' in result?result.offset:result.position);
      const cm=frozenPosition.distanceTo(saved.position.applyQuaternion(releaseRotation).add(releasePosition))*100;
      const angle=frozenRotation.angleTo(saved.rotation.premultiply(releaseRotation))*degrees;
      maxCm=Math.max(maxCm,cm);maxDegrees=Math.max(maxDegrees,angle);
      if(cm>.5)overCm++;
      if(angle>1)overDegrees++;
    }
    if(sword&&!roundedMotion){
      // Three independent 1 cm steps can miss the 0.5 cm target with no clamping.
      expect(maxCm).toBeLessThanOrEqual(Math.sqrt(3)*step/2);
      expect(overCm).toBeGreaterThan(0);
    }else expect(maxCm).toBeLessThanOrEqual(.5);
    expect(maxDegrees).toBeLessThanOrEqual(1);
    console.log(`${mode} ${roundedMotion?'on-grid':'off-grid'} motion: ${maxCm} cm, ${maxDegrees}°, over target ${overCm}/200 position, ${overDegrees}/200 angle`);
  }
});

it('reports and clamps angles and offsets outside the existing limits',()=>{
  const g=glove(1,[120,10,-12],[16,-15,.3]);
  const b=blade(0,{angles:[120,12,13],offset:[16,-18,.7]});
  expect(solveGloveCalibration(1,g.rotation,g.position,g.base,false,[0,0,0])).toEqual({
    angles:[90,10,-12],position:[12,-12,.5],clamped:true,
  });
  expect(solveBladeCalibration(0,b.rotation,b.position,{angles:[0,0,0],offset:[0,0,0]})).toEqual({
    angles:[90,12,13],offset:[15,-15,1],clamped:true,
  });
});

it('keeps the rounded orientation within 1° when the outer angle errors add near the pole',()=>{
  const zero:GloveAngles=[0,0,0];
  for(const hand of [0,1]){
    const g=glove(hand,[.49,89.49,-.49],zero),b=blade(hand,{angles:[.49,89.49,.49],offset:zero});
    const fist=solveGloveCalibration(hand,g.rotation,g.position,g.base,false,zero);
    const sword=solveBladeCalibration(hand,b.rotation,b.position,{angles:zero,offset:zero});
    expect(fist.clamped||sword.clamped).toBe(false);
    expect(g.rotation.angleTo(glove(hand,fist.angles,fist.position).rotation)*degrees).toBeLessThanOrEqual(1);
    expect(b.rotation.angleTo(blade(hand,sword).rotation)*degrees).toBeLessThanOrEqual(1);
  }
});

it('preserves the 1 cm blade steps even when the nearest setting is over 0.5 cm away',()=>{
  const desired=blade(0,{angles:[0,0,0],offset:[.49,.49,.49]});
  const saved=solveBladeCalibration(0,desired.rotation,desired.position,{angles:[0,0,0],offset:[0,0,0]});
  expect(saved.clamped).toBe(false);
  expect(saved.offset).toEqual([0,0,0]);
  expect(desired.position.distanceTo(blade(0,saved).position)*100).toBeCloseTo(.49*Math.sqrt(3));
});
