import { expect,it } from 'vitest';
import { Euler,Quaternion,Vector3 } from 'three';
import { GloveAlignment,PracticePunches } from './gloveAlignment';
import type { Profile } from '../game/types';
import { fitGlove,gloveBase,pinGloveBase,readGloveTilt } from '../game/gloveCalibration';
import { fistRadius,gloveDefaults,gloveScale,gloveTuning,migrateGloveCalibration,readGloveAngles,readGlovePosition,readGloveSize } from '../game/gloveCalibration';
import { GlovePose } from '../game/glovePose';

it('maps each angle into the fitted grip basis and mirrors the right hand',()=>{
  const forward=new Vector3(.2,-.9,-.39).normalize();
  for(const h of [0,1]){
    const neutral=new GlovePose(h),pose=new GlovePose(h),outside=h===0?-1:1;
    const inverse=neutral.base.clone().invert();
    pose.update(forward,[30,0,0],1,undefined,true);
    expect(pose.knuckles.clone().applyQuaternion(pose.base.clone().invert()).y).toBeCloseTo(.025);
    pose.update(forward,[0,30,0],1,undefined,true);
    expect(pose.knuckles.clone().applyQuaternion(pose.base.clone().invert()).x).toBeCloseTo(outside*.025);
    pose.update(forward,[0,0,30],1,undefined,true);
    const dorsal=new Vector3(0,1,0).applyQuaternion(neutral.base).applyQuaternion(pose.rotation).applyQuaternion(pose.base.clone().invert());
    expect(dorsal.x).toBeCloseTo(outside*.5);
    pose.update(forward,[25,-35,50],1.4,undefined,true);
    expect(pose.rotation.clone().multiply(inverse.clone().invert()).length()).toBeCloseTo(1);
    const modelKnuckle=new Vector3(0,0,-.05*1.4).applyQuaternion(neutral.base).applyQuaternion(pose.rotation);
    expect(modelKnuckle.distanceTo(pose.knuckles)).toBeLessThan(1e-9);
  }
  expect(readGloveAngles(undefined,40)).toEqual([40,0,0]);
  expect(readGloveAngles([88,-96,13],40)).toEqual([88,-90,13]);
  expect(readGloveSize(145)).toBe(140);
  expect(gloveScale(1.60)).toBeCloseTo(160/175);
  expect(fistRadius(1.75)).toBe(.06);
  expect(fistRadius(1.90,140)).toBeCloseTo(.06*190/175*1.4);
});

it('has an identity adjustment at zero and rotates before translating along grip axes',()=>{
  const forward=new Vector3(0,-1,0),pose=new GlovePose(0);
  pose.update(forward,[0,0,0],1);
  expect(pose.rotation.angleTo(new Quaternion())).toBeLessThan(1e-7);
  expect(pose.position.length()).toBe(0);
  const neutral=pose.knuckles.clone();
  const angles=[35,-18,22] as const;
  const rad=Math.PI/180;
  const rotation=new Quaternion().setFromEuler(new Euler(35*rad,-18*rad,22*rad,'ZYX'));
  pose.update(forward,angles,1.2,[1.5,-2,4]);
  const offset=new Vector3(.015,-.02,.04);
  expect(pose.position.distanceTo(offset)).toBeLessThan(1e-9);
  expect(pose.rotation.angleTo(rotation)).toBeLessThan(1e-7);
  expect(pose.knuckles.distanceTo(neutral.multiplyScalar(1.2).applyQuaternion(rotation).add(offset))).toBeLessThan(1e-9);
});

it('reflects a shared pose across grip X and accepts an independent right position',()=>{
  const preset=gloveDefaults(['oculus-touch-v3']),left=new GlovePose(0),right=new GlovePose(1);
  const forward=new Vector3(0,-1,0);
  const profile={gloveAngles:[31,-7,13],glovePosition:[-3,4,-2]} as const;
  const update=(hand:number,tuning:typeof profile|{separateHands:true;gloveRightPosition:readonly [number,number,number]})=>{
    const {angles,position}=gloveTuning(tuning,hand,preset);
    (hand===0?left:right).update(forward,angles,1,position);
  };
  update(0,profile);update(1,profile);
  expect(right.position.toArray()).toEqual([.03,.04,-.02]);
  expect(right.knuckles.distanceTo(left.knuckles.clone().multiply(new Vector3(-1,1,1)))).toBeLessThan(1e-9);
  update(1,{...profile,separateHands:true,gloveRightPosition:[-6,4,2]});
  expect(right.position.toArray()).toEqual([-.06,.04,.02]);
});

it('uses controller defaults for untouched profiles and preserves earlier hand fits and overrides',()=>{
  const preset=gloveDefaults(['oculus-touch-v3']);
  expect(gloveDefaults()).toBe(preset);
  expect(gloveDefaults(['meta-quest-touch-plus-v2','oculus-touch-v3']).outline).toBe('ringless');
  const untouched=migrateGloveCalibration({gloveAngles:[0,0,0],gloveRightAngles:[0,0,0],gloveLeft:[0,-1,0]});
  expect(gloveTuning(untouched,0,preset)).toMatchObject({angles:[45,-10,0],position:[-1.5,-.5,2.5]});
  const tuned=migrateGloveCalibration({gloveTilt:40,gloveRightAngles:[35,-5,15],separateHands:true,gloveLeft:[0,-.8,-.6]});
  expect(tuned).toMatchObject({gloveLegacyAxes:true,gloveAngles:[40,0,0],gloveRightAngles:[35,-5,15],gloveLeft:[0,-.8,-.6]});
  expect(migrateGloveCalibration({gloveTilt:87}).gloveAngles).toEqual([85,0,0]);
  expect(gloveTuning(tuned,0,preset).position).toEqual([0,0,0]);
  const manual={...untouched,gloveAngles:[0,0,0],glovePosition:[1.5,-2,0]};
  expect(migrateGloveCalibration(JSON.parse(JSON.stringify(manual)))).toMatchObject(manual);
  expect(readGlovePosition([18,-23,1.26])).toEqual([12,-12,1.5]);
});

it('recovers a 25° grip error at the peak of six noisy straight punches and excludes two hooks',()=>{
  const grip=new Quaternion().setFromAxisAngle(new Vector3(1,0,0),65*Math.PI/180),front=new Vector3(0,0,-1),head=new Vector3(0,1.6,0),center=new Vector3(.08,1.3,-.6);
  const expected=front.clone().applyQuaternion(grip.clone().invert()),punches=new PracticePunches();
  expect(expected.angleTo(new Vector3(0,-1,0))*180/Math.PI).toBeCloseTo(25);
  function punch(x:number,y:number,z:number){
    punches.sample({vx:x*.6,vy:y*.6,vz:z*.6},grip,front,center,head);
    punches.contact();punches.sample({vx:x,vy:y,vz:z},grip,front,center,head);
    return punches.sample({vx:0,vy:0,vz:0},grip,front,center,head)?.forward;
  }
  let fit;
  for(let i=0;i<8;i++)fit=punch(i===2||i===5?4:Math.sin(i)*.19,Math.cos(i)*.15,-(i===2||i===5?.4:4.4));
  expect(punches.samples).toHaveLength(6);
  expect(new Vector3().fromArray(fit!).angleTo(expected)*180/Math.PI).toBeLessThan(5);
  expect(new Vector3().fromArray(fitGlove([...punches.samples,[1,0,0],[-1,0,0]])!).angleTo(expected)*180/Math.PI).toBeLessThan(5);
});

it('applies positive tilt toward grip −Z and finishes smoothing in .3 seconds',()=>{
  const alignment=new GloveAlignment();alignment.set(undefined,readGloveTilt(26),1,true);
  expect(alignment.forward.toArray()).toEqual([0,-1,0]);
  alignment.update(1.15);expect(alignment.forward.z).toBeCloseTo(-Math.sin(12.5*Math.PI/180));
  alignment.update(1.31);expect(alignment.forward.z).toBeCloseTo(-Math.sin(25*Math.PI/180));
  expect(readGloveTilt(-43)).toBe(-45);expect(readGloveTilt(-62)).toBe(-60);expect(readGloveTilt(62)).toBe(60);
});

it('locks the visible manual angle across both automatic calibrations and a profile reload',()=>{
  const profile:Pick<Profile,'gloveTiltBase'|'gloveLeft'|'gloveRight'>={};
  pinGloveBase(profile);
  const alignment=new GloveAlignment();
  alignment.set(gloveBase(profile,0),40,0,false);
  const manual=alignment.forward.clone();
  profile.gloveLeft=[0,-Math.cos(.7),Math.sin(.7)];
  profile.gloveRight=[0,-Math.cos(.5),Math.sin(.5)];
  const restored=JSON.parse(JSON.stringify(profile)) as typeof profile;
  for(const hand of [0,1]){
    alignment.set(gloveBase(restored,hand),40,1,true);alignment.update(1.4);
    expect(alignment.forward.distanceTo(manual)).toBeLessThan(1e-7);
  }
  alignment.set(gloveBase(restored,0),60,2,false);expect(alignment.forward.angleTo(manual)*180/Math.PI).toBeCloseTo(20);
});
