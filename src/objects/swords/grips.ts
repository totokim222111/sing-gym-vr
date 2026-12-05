import {Group,Matrix4,Quaternion,Vector3} from 'three';
import {GlovePose} from '../../game/glovePose';
import {quantizeCalibration,quantizeCalibrationRotation} from '../../game/gloveCalibration';
import {BLADE_ANGLE_LIMIT,BLADE_OFFSET_LIMIT,type BladePose} from '../../game/modes';
import type {GameObjects} from '../types';

export type {BladePose};
export const ZERO_BLADE_POSE:BladePose={angles:[0,0,0],offset:[0,0,0]};

/**
 * The fist's own axes in glove-root space. The glove model's +X runs across the hand
 * (thumb side is +X for the left model and −X for the right), +Y is the back of the hand
 * and +Z points to the wrist. The renderer's fit child holds the neutral rotation, so the
 * same constant frame turns with the tracked wrist.
 */
function fistFrame(hand:number){
  const neutral=new GlovePose(hand).base;
  const thumb=new Vector3(hand===0?1:-1,0,0).applyQuaternion(neutral);
  const forward=new Vector3(0,0,-1).applyQuaternion(neutral);
  const outward=new Vector3(0,1,0).applyQuaternion(neutral);
  return {thumb,forward,outward,
    // Positive angles tip the blade forward, tip it outward and turn its front edge outward.
    pitchAxis:new Vector3().crossVectors(thumb,forward),
    rollAxis:new Vector3().crossVectors(thumb,outward),
    twistAxis:new Vector3().crossVectors(forward,outward),
    // Blade-root basis: +Y along the thumb, +Z toward the wrist.
    upright:new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(
      new Vector3().crossVectors(thumb,forward.clone().negate()),thumb,forward.clone().negate()))};
}
const frames=[fistFrame(0),fistFrame(1)];
const turn=new Quaternion();

/**
 * Blade orientation (+Y is the blade) and grip offset in glove-root space, in metres before glove scale.
 * Both hands share the settings; the left hand is the mirror image of the right.
 */
export function bladeFrame(hand:number,pose:BladePose,rotation:Quaternion,offset:Vector3){
  const f=frames[hand],rad=Math.PI/180,[x,y,z]=pose.angles,[px,py,pz]=pose.offset;
  rotation.setFromAxisAngle(f.pitchAxis,x*rad)
    .multiply(turn.setFromAxisAngle(f.rollAxis,y*rad))
    .multiply(turn.setFromAxisAngle(f.twistAxis,z*rad))
    .multiply(f.upright);
  offset.copy(f.outward).multiplyScalar(px/100).addScaledVector(f.thumb,py/100).addScaledVector(f.forward,pz/100);
  return rotation;
}

/** Invert the blade frame in unscaled glove-root space. Its axis basis already mirrors by hand. */
export function solveBladeCalibration(hand:number,rotation:Quaternion,offset:Vector3,preferred:BladePose){
  const f=frames[hand];
  const basis=new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(f.pitchAxis,f.rollAxis,f.twistAxis));
  const adjustment=basis.clone().invert().multiply(rotation).multiply(f.upright.clone().invert()).multiply(basis);
  const angles=quantizeCalibrationRotation(adjustment,'XYZ',preferred.angles,BLADE_ANGLE_LIMIT);
  const position=quantizeCalibration([offset.dot(f.outward)*100,offset.dot(f.thumb)*100,offset.dot(f.forward)*100],BLADE_OFFSET_LIMIT,1);
  return {angles:angles.values,offset:position.values,clamped:angles.clamped||position.clamped};
}

/**
 * Glove-root rotation that puts the fist model's punch axis on `forward` and its thumb side on `thumb`
 * (perpendicular unit vectors). Used to pose a hand for checks and review shots.
 */
export function fistRotation(hand:number,forward:Vector3,thumb:Vector3,out=new Quaternion()){
  const z=forward.clone().negate(),x=thumb.clone().multiplyScalar(hand===0?1:-1),y=new Vector3().crossVectors(z,x);
  return out.setFromRotationMatrix(new Matrix4().makeBasis(x,y,z)).multiply(neutralInverse[hand]);
}
const neutralInverse=[0,1].map(hand=>new GlovePose(hand).base.clone().invert());

/** Attach in calibrated glove space. Rendering and XR collision share the same transform. */
export function attachSabers(gloves:readonly Group[]):NonNullable<GameObjects['blades']>{
  const sabers=gloves.map((glove,h)=>{
    const root=new Group();root.name=h===0?'left-saber-grasp':'right-saber-grasp';
    glove.add(root);
    return root;
  });
  return {
    fit(h,pose,_length){
      const parent=gloves[h],s=sabers[h];
      bladeFrame(h,pose,s.quaternion,s.position);
      s.position.multiplyScalar(1/parent.scale.x);
      s.scale.setScalar(1/parent.scale.x);
    },
    segment(h,length,base,tip){
      const root=sabers[h];
      root.localToWorld(base.set(0,.12,0));
      root.localToWorld(tip.set(0,length,0));
    },
    rotation(h,out){sabers[h].getWorldQuaternion(out);},
  };
}
