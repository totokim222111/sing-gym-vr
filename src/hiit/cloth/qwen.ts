import {Object3D,Quaternion,Vector3} from 'three';
import type {CoachRig} from '../rig';

interface Sample {a:number;p:Vector3;q:Quaternion}
interface Track {bone:Object3D;curve:number;keys:Sample[]}
type Driver={axes:'cloth'|'arm'|'hair'|'joint';group:0|1;frames:number[][]};

/** The sheet exports stage-space NeDO bones. The game pack converts them to
 * joint-relative samples. Apply these after IK, so moving a planted foot or
 * reaching across the body never plays a second root or shoulder animation. */
export function qwenMotion(rig:CoachRig){
  const tracks:Track[]=[],angles=new Float32Array(7),identity=new Quaternion();
  const joints=['R_LowerLeg','L_LowerLeg','R_LowerArm','L_LowerArm'] as const;
  const bends=joints.map(name=>rig.joint(name).bone.quaternion);
  rig.model.traverse(bone=>{
    const d=bone.userData.nedo as Driver|undefined;
    if(!d)return;
    const curve=d.axes==='arm'?2+d.group:d.axes==='joint'?d.group:d.axes==='hair'?6:4+d.group;
    tracks.push({bone,curve,keys:d.frames.map(f=>({
      a:f[0],p:new Vector3().fromArray(f,1),q:new Quaternion().fromArray(f,4).normalize(),
    }))});
  });
  if(!tracks.length)throw Error('큐웬 의상 동작 데이터가 없어요.');

  let fresh=true;
  function update(dt:number){
    for(let i=0;i<4;i++)angles[i]=bends[i].angleTo(identity);
    // Delay only the free surface. Joint correctives are synchronous with contact.
    const follow=fresh?1:1-Math.exp(-42*dt);
    for(let i=0;i<2;i++)angles[4+i]+=(angles[i]-angles[4+i])*follow;
    angles[6]+=((angles[0]+angles[1])*.5-angles[6])*(fresh?1:1-Math.exp(-12*dt));
    fresh=false;
    for(const {bone,curve,keys} of tracks){
      const angle=angles[curve];
      if(keys.length===1){bone.position.copy(keys[0].p);bone.quaternion.copy(keys[0].q);continue;}
      let i=1;
      while(i<keys.length-1&&angle>keys[i].a)i++;
      const a=keys[i-1],b=keys[i],u=Math.max(0,Math.min(1,(angle-a.a)/Math.max(1e-6,b.a-a.a)));
      bone.position.copy(a.p).lerp(b.p,u);
      bone.quaternion.copy(a.q).slerp(b.q,u);
    }
  }
  return {update,reset(){fresh=true;},restore(){/* absolute keys, no accumulation */},dispose(){tracks.length=0;}};
}
