import {describe,expect,it,vi} from 'vitest';
import {Group,InstancedMesh,Matrix4,Quaternion,Vector3} from 'three';
import {GlovePose} from '../../game/glovePose';
import {DEFAULT_FORWARD,gloveDefaults,gloveTuning} from '../../game/gloveCalibration';
import type {BladePose} from '../../game/modes';
import {attachSabers,fistRotation} from './grips';
import {artFinish,SwordSabers,SwordStrokes} from '../swordArt';

// These geometry tests have no browser font loader.
vi.mock('../../render/style',()=>({PALETTE:{mint:'#3fd6b0',coral:'#ff7a59'}}));

const deg=180/Math.PI,up=new Vector3(0,1,0),ahead=new Vector3(0,0,-1);
const pose=(angles:[number,number,number]=[0,0,0],offset:[number,number,number]=[0,0,0]):BladePose=>({angles,offset});

/** A neutral handshake fist: punching forward, thumb up, at a shoulder-height grip. */
function handshake(){
  const gloves=[new Group(),new Group()];
  gloves.forEach((glove,h)=>{
    glove.position.set(h?.25:-.25,1.2,-.4);glove.quaternion.copy(fistRotation(h,ahead,up));glove.scale.setScalar(1.17);
    glove.updateMatrixWorld(true);
  });
  return {gloves,blades:attachSabers(gloves)};
}
function blade(blades:ReturnType<typeof attachSabers>,gloves:Group[],h:number,value:BladePose,length=1){
  blades.fit(h,value,length);gloves[h].updateMatrixWorld(true);
  const base=new Vector3(),tip=new Vector3();blades.segment(h,length,base,tip);
  const rotation=new Quaternion();blades.rotation(h,rotation);
  return {base,tip,axis:tip.clone().sub(base).normalize(),rotation};
}

describe('blade pose',()=>{
  it('stands upright in a neutral handshake fist and keeps the grip in the fist',()=>{
    const {gloves,blades}=handshake();
    for(const h of [0,1]){
      const {base,axis}=blade(blades,gloves,h,pose());
      expect(axis.angleTo(up)*deg).toBeLessThan(5);
      expect(base.distanceTo(gloves[h].position.clone().addScaledVector(up,.12))).toBeLessThan(1e-9);
    }
  });

  it('turns with the wrist: the default follows the thumb, not world up',()=>{
    const {gloves,blades}=handshake();
    const thumb=new Vector3(.6,.8,0).normalize();
    gloves[1].quaternion.copy(fistRotation(1,ahead,thumb));gloves[1].updateMatrixWorld(true);
    expect(blade(blades,gloves,1,pose()).axis.angleTo(thumb)*deg).toBeLessThan(1e-6);
  });

  it('matches the old blade (along the punch, pitch 0) at 칼 각도 X = 90 on both Touch grips',()=>{
    const controller=new Group(),gloves=[new Group(),new Group()];
    controller.position.set(.27,1.12,-.31);controller.rotation.set(-.23,.11,-.12);controller.add(...gloves);
    const blades=attachSabers(gloves);
    for(const model of ['oculus-touch-v3','meta-quest-touch-plus'])for(const h of [0,1]){
      const tuning=gloveTuning({},h,gloveDefaults([model])),glovePose=new GlovePose(h),glove=gloves[h];
      glovePose.update(new Vector3(...DEFAULT_FORWARD),tuning.angles,1.17,tuning.position);
      glove.position.copy(glovePose.position);glove.quaternion.copy(glovePose.rotation);glove.scale.setScalar(1.17);
      controller.updateMatrixWorld(true);
      // The old default: the knuckle direction, rotated by the controller, from the glove origin.
      const forward=glovePose.knuckles.clone().sub(glovePose.position).normalize().applyQuaternion(controller.quaternion);
      const origin=glove.getWorldPosition(new Vector3());
      const {base,tip,axis}=blade(blades,gloves,h,pose([90,0,0]));
      expect(axis.angleTo(forward)*deg).toBeLessThan(2);
      expect(base.distanceTo(origin.clone().addScaledVector(forward,.12))).toBeLessThan(1e-3);
      expect(tip.distanceTo(origin.clone().addScaledVector(forward,1))).toBeLessThan(1e-3);
    }
  });

  it('moves the tip in each setting\'s named direction, mirrored for the left hand',()=>{
    const {gloves,blades}=handshake();
    for(const h of [0,1]){
      const out=h?1:-1,rest=blade(blades,gloves,h,pose());
      const delta=(value:BladePose)=>blade(blades,gloves,h,value).tip.sub(rest.tip);
      // The blade root's −Z is the blade's front edge (the punch side of the fist at rest).
      const front=(value:BladePose)=>new Vector3(0,0,-1).applyQuaternion(blade(blades,gloves,h,value).rotation);
      // 칼 각도 X (앞뒤): the tip tips forward.
      const x=delta(pose([30,0,0]));expect(x.z).toBeLessThan(-.4);expect(Math.abs(x.x)).toBeLessThan(1e-9);
      // 칼 각도 Y (좌우): the tip leans outward (right hand to the right, left hand to the left).
      const y=delta(pose([0,30,0]));expect(y.x*out).toBeGreaterThan(.4);expect(Math.abs(y.z)).toBeLessThan(1e-9);
      // 칼 각도 Z (비틀기): a twist about the blade itself; the tip stays and the front edge turns outward.
      expect(delta(pose([0,0,30])).length()).toBeLessThan(1e-9);
      expect(front(pose([0,0,30])).x*out).toBeGreaterThan(.45);
      expect(Math.abs(front(pose()).x)).toBeLessThan(1e-9);
      // 칼 위치 X (좌우), Y (위아래), Z (앞뒤) in centimetres.
      expect(delta(pose(undefined,[10,0,0])).distanceTo(new Vector3(.1*out,0,0))).toBeLessThan(1e-9);
      expect(delta(pose(undefined,[0,10,0])).distanceTo(new Vector3(0,.1,0))).toBeLessThan(1e-9);
      expect(delta(pose(undefined,[0,0,10])).distanceTo(new Vector3(0,0,-.1))).toBeLessThan(1e-9);
      // Negative values go the other way.
      expect(delta(pose([-30,0,0])).z).toBeGreaterThan(.4);
      expect(delta(pose([0,-30,0])).x*out).toBeLessThan(-.4);
    }
  });

  it('aligns the visible blade and hit segment across poses, lengths and grips',()=>{
    const controller=new Group(),gloves=[new Group(),new Group()];
    controller.position.set(.27,1.12,-.31);controller.rotation.set(-.23,.11,-.12);controller.add(...gloves);
    const blades=attachSabers(gloves);
    const finish=artFinish(),sabers=new SwordSabers(finish),strokes=new SwordStrokes();
    const rotation=new Quaternion(),matrix=new Matrix4();
    const mesh=sabers.root.children[1] as InstancedMesh;
    for(const model of ['oculus-touch-v3','meta-quest-touch-plus'])for(const h of [0,1]){
      const tuning=gloveTuning({},h,gloveDefaults([model])),glovePose=new GlovePose(h),glove=gloves[h];
      glovePose.update(new Vector3(...DEFAULT_FORWARD),tuning.angles,1.17,tuning.position);
      glove.position.copy(glovePose.position);glove.quaternion.copy(glovePose.rotation);glove.scale.setScalar(1.17);
      for(const value of [pose(),pose([90,0,0]),pose([-37,52,-90],[15,-7,3]),pose([12,-90,41],[-15,15,-15])])for(const length of [.8,1,1.2]){
        controller.updateMatrixWorld(true);
        const {base,tip}=blade(blades,gloves,h,value,length);
        blades.rotation(h,rotation);
        sabers.poseSegment(h===0?'L':'R',base,tip,rotation,0,strokes);
        mesh.getMatrixAt(h,matrix);
        expect(new Vector3().applyMatrix4(matrix).distanceTo(base)).toBeLessThan(1e-6);
        expect(new Vector3(0,1,0).applyMatrix4(matrix).distanceTo(tip)).toBeLessThan(1e-6);
        expect(tip.distanceTo(base)).toBeCloseTo(length-.12);
      }
    }
    sabers.dispose();strokes.dispose();finish.material.dispose();
  });
});
