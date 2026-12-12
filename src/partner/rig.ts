import * as T from 'three';
import {ease,type PartnerTrack,type ArmMotion} from './track';

const vec=()=>new T.Vector3();
const quat=()=>new T.Quaternion();

/** All FK and IK run in unscaled model metres. Stage placement cancels from the computation.
 * The small driver objects retain the idle clip's local pose even after an IK correction.
 * Sampling a repeated timestamp, seeking or pausing cannot accumulate joint rotations. */
class Joint {
  readonly idle=new T.Object3D();
  readonly bindPosition=vec();
  readonly p=vec();
  readonly q=quat();
  readonly rest=quat();
  readonly base=vec();
  private readonly bindLocal=quat();
  private readonly angles=new T.Euler(0,0,0,'YXZ');
  private readonly delta=quat();
  constructor(readonly bone:T.Bone,readonly parent?:Joint){
    this.idle.name=bone.name;this.bindPosition.copy(bone.position);
    this.idle.position.copy(bone.position);this.idle.quaternion.copy(bone.quaternion);
    this.bindLocal.copy(bone.quaternion);
    this.place();this.base.copy(this.p);
    if(parent)this.q.multiplyQuaternions(parent.q,this.bindLocal);
    else this.q.copy(this.bindLocal);
    this.rest.copy(this.q);
  }
  place(){
    this.p.copy(this.bone.position);
    if(this.parent)this.p.applyQuaternion(this.parent.q).add(this.parent.p);
  }
  private commit(){
    if(this.parent)this.bone.quaternion.copy(this.parent.q).invert().multiply(this.q);
    else this.bone.quaternion.copy(this.q);
  }
  setAbsolute(x:number,y:number,z:number){
    this.place();
    this.q.setFromEuler(this.angles.set(x,y,z)).multiply(this.rest);
    this.commit();
  }
  follow(x:number,y:number,z:number,amount=1){
    this.place();
    const local=this.bone.quaternion.copy(this.bindLocal).slerp(this.idle.quaternion,amount);
    if(this.parent)this.q.multiplyQuaternions(this.parent.q,local);
    else this.q.copy(local);
    this.q.premultiply(this.delta.setFromEuler(this.angles.set(x,y,z)));
    this.commit();
  }
  aim(from:T.Vector3,to:T.Vector3){
    this.q.setFromUnitVectors(from,to).multiply(this.rest);this.commit();
  }
}

// Analytic two-link solve with a fixed bend plane. Reach is clamped to the
// actual rest lengths. No translation of elbows, wrists, knees or ankles.
class Limb {
  private readonly baseA=vec();
  private readonly baseB=vec();
  private readonly axis=vec();
  private readonly pole=vec();
  private readonly v=vec();
  private readonly end=vec();
  private readonly l1:number;
  private readonly l2:number;
  constructor(readonly upper:Joint,readonly lower:Joint,readonly extremity:Joint){
    this.l1=this.baseA.subVectors(lower.base,upper.base).length();
    this.l2=this.baseB.subVectors(extremity.base,lower.base).length();
    this.baseA.normalize();this.baseB.normalize();
  }
  solve(goal:T.Vector3,px:number,py:number,pz:number){
    const {upper,lower,extremity,l1,l2,axis,pole,v}=this;
    upper.place();axis.subVectors(goal,upper.p);
    const distance=T.MathUtils.clamp(axis.length(),Math.abs(l1-l2)+.0005,l1+l2-.0003);
    axis.normalize();this.end.copy(upper.p).addScaledVector(axis,distance);
    pole.set(px,py,pz);pole.addScaledVector(axis,-pole.dot(axis)).normalize();
    const adjacent=(l1*l1-l2*l2+distance*distance)/(2*distance);
    const height=Math.sqrt(Math.max(0,l1*l1-adjacent*adjacent));
    v.copy(axis).multiplyScalar(adjacent).addScaledVector(pole,height).normalize();
    upper.aim(this.baseA,v);
    lower.place();lower.aim(this.baseB,v.subVectors(this.end,lower.p).normalize());
    extremity.place();
  }
}

export class PartnerRig {
  heightOffset=0;
  private readonly mixer:T.AnimationMixer;
  private readonly loop:number;
  private readonly joints=new Map<string,Joint>();
  private readonly hair:Joint[]=[];
  private readonly hips:Joint;
  private readonly spine:Joint;
  private readonly chest:Joint;
  private readonly upper:Joint;
  private readonly neck:Joint;
  private readonly head:Joint;
  private readonly left;
  private readonly right;
  private readonly goal=vec();
  readonly face:number[];
  private readonly blink:number;
  private readonly joy:number;
  private readonly fun:number;
  constructor(mesh:T.SkinnedMesh,clip:T.AnimationClip){
    const driver=new T.Group();
    const register=(bone:T.Bone):Joint=>{
      const found=this.joints.get(bone.name);if(found)return found;
      const parent=bone.parent instanceof T.Bone?register(bone.parent):undefined;
      const j=new Joint(bone,parent);
      this.joints.set(bone.name,j);driver.add(j.idle);
      if(bone.name.startsWith('J_Sec_Hair'))this.hair.push(j);
      return j;
    };
    for(const bone of mesh.skeleton.bones)register(bone);
    const joint=(name:string)=>{
      const j=this.joints.get('J_Bip_'+name);
      if(!j)throw Error('Missing partner joint '+name);return j;
    };
    this.hips=joint('C_Hips');this.spine=joint('C_Spine');this.chest=joint('C_Chest');
    this.upper=joint('C_UpperChest');this.neck=joint('C_Neck');this.head=joint('C_Head');
    const limbs=(s:'L_'|'R_')=>({
      shoulder:joint(s+'Shoulder'),
      arm:new Limb(joint(s+'UpperArm'),joint(s+'LowerArm'),joint(s+'Hand')),
      leg:new Limb(joint(s+'UpperLeg'),joint(s+'LowerLeg'),joint(s+'Foot')),
    });
    this.left=limbs('L_');this.right=limbs('R_');
    this.loop=clip.duration;
    this.mixer=new T.AnimationMixer(driver);
    this.mixer.clipAction(clip).play();
    const indices=mesh.morphTargetDictionary!;
    this.face=mesh.morphTargetInfluences!;this.blink=indices.blink;this.joy=indices.joy;this.fun=indices.fun;
  }
  private poseSide(side:typeof this.left,arm:ArmMotion,track:PartnerTrack,lower:number){
    const s=arm.sign,step=track.step,advance=Math.max(0,step*s),lift=4*advance*(1-advance);
    const foot=this.goal.set(s*(.082+.070*advance),.044+.036*lift,s*.039-.016);
    side.leg.solve(foot,s*.46,0,1);
    side.leg.extremity.setAbsolute(-.09*lift,s*.17,0);
    side.shoulder.follow(.04*arm.force,-s*.19*arm.force,0,.12);
    const hand=this.goal.copy(arm.wrist);
    hand.x+=.067*track.shift;
    hand.y+=lower;
    hand.z+=.012*track.duck;
    side.arm.solve(hand,s*.60,-1,-.36);
    side.arm.extremity.setAbsolute(.10,-s*1.43,-s*.07);
  }
  wrist(sign:number){return (sign>0?this.left:this.right).arm.extremity.p;}
  update(time:number,beat:number,track:PartnerTrack){
    this.mixer.setTime((time%this.loop+this.loop)%this.loop);
    const {shift,duck,impact,happy,greeting}=track;
    const stride=Math.sin(beat*2*Math.PI);
    const spring=.5-.5*Math.cos(beat*2*Math.PI);
    const turn=track.right.force-track.left.force;
    const lower=-.029-.010*spring-.092*duck+.003*impact;
    this.heightOffset=lower;
    const pelvis=this.hips.bone.position;
    pelvis.copy(this.hips.idle.position).lerp(this.hips.bindPosition,.89);
    pelvis.x+=.062*shift+.006*stride;
    pelvis.y+=lower;pelvis.z-=.044*duck;
    this.hips.follow(0,turn*.12,-shift*.034,.17);
    this.spine.follow(.09+.23*duck,turn*.10,-.084*shift,.36);
    this.chest.follow(.045+.095*duck,turn*.14+greeting*.24,.045*turn,.45);
    this.upper.follow(0,turn*.084,.012*stride,.42);
    this.neck.follow(-.05-.13*duck,-turn*.26,shift*.05,.45);
    // Keep the gaze on the moving targets, with a glance towards the player on a phrase ending.
    this.head.follow(-.020+.036*stride+.065*impact-.10*duck-.14*happy-.12*greeting,.12+.36*happy-.12*turn,.035*stride-.10*happy,.56);
    for(let i=0;i<this.hair.length;i++)this.hair[i].follow(.047*Math.sin(6*time+i*.38)-.074*impact,0,-.051*turn);
    this.poseSide(this.left,track.left,track,lower);
    this.poseSide(this.right,track.right,track,lower);
    const blink=Math.abs((time+1.72)%3.81-1.77);
    this.face[this.blink]=ease(1-blink/.092)*(1-happy);
    this.face[this.joy]=happy*.95;
    this.face[this.fun]=(.10+.29*impact)*(1-happy);
  }
}
