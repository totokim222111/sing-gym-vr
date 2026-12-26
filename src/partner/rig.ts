import * as T from 'three';
import {ease,type PartnerTrack,type ArmMotion} from './track';
import type {Figure} from './figure';

const both=(a:number,b:number)=>T.MathUtils.clamp(a+b,-1.2,1.2);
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

export class PartnerRig implements Figure {
  readonly lane=true;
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
    const boxing=track.chart.mode!=='sword',p=arm.drive;
    const drive=boxing?p.heel:.55*Math.min(1,Math.max(0,-s*(track.left.hip+track.right.hip)));
    const pivot=drive*(1-step*step)*(1-track.duck);
    const heel=.249*pivot,toeYaw=s*(.17-.39*pivot);
    // Rotate about the ball of the foot. The ankle follows a short arc while
    // the toes remain on the platform, unless the chart asks for a side step.
    if(pivot){
      const reach=.076*Math.cos(heel)-.034*Math.sin(heel);
      foot.x+=.076*Math.sin(s*.17)-reach*Math.sin(toeYaw);
      foot.y+=.034*(Math.cos(heel)-1)+.076*Math.sin(heel);
      foot.z+=.076*Math.cos(s*.17)-reach*Math.cos(toeYaw);
    }
    side.leg.solve(foot,s*(.46-.34*pivot),0,1);
    side.leg.extremity.setAbsolute(heel-.09*lift,toeYaw,0);
    if(boxing)side.shoulder.follow(.06*p.shoulder,-s*.40*p.shoulder,s*(.13*p.shoulder+.28*track.cheer),.09);
    else side.shoulder.follow(.04*arm.force,-s*.19*arm.force,0,.12);
    const hand=this.goal.copy(arm.wrist);
    // During a weave the hips travel sideways. The target stays in its own lane.
    const free=boxing?1-arm.force:1;
    hand.x+=.067*track.shift*free;
    hand.y+=lower;
    hand.z+=.012*track.duck*free;
    if(boxing){
      const other=s>0?track.right.drive:track.left.drive;
      const cover=other.guard*(1-arm.force)*(1-track.greeting);
      hand.x-=s*.024*cover;hand.y+=.046*cover;hand.z+=.015*cover;
      side.arm.solve(hand,s*(.30+1.06*p.elbow),-1+.91*p.elbow,-.41);
      side.arm.extremity.setAbsolute(p.pitch,p.yaw-s*1.48,p.roll-s*.07);
    }else{
      side.arm.solve(hand,s*.60,-1,-.36);
      side.arm.extremity.setAbsolute(.10,-s*1.43,-s*.07);
    }
  }
  wrist(sign:number){return (sign>0?this.left:this.right).arm.extremity.p;}
  update(time:number,beat:number,track:PartnerTrack,toPlayer=0){
    this.mixer.setTime((time%this.loop+this.loop)%this.loop);
    const {shift,duck,impact,happy,greeting}=track;
    const glance=track.glance;
    // Split the look between the neck and head. Never turn with head tracking.
    const look=T.MathUtils.clamp(toPlayer,-.91,.91)*glance;
    const stride=Math.sin(beat*2*Math.PI);
    const spring=.5-.5*Math.cos(beat*2*Math.PI);
    const side=Math.sin(beat*Math.PI)*track.groove*(1-greeting);
    const pelvis=this.hips.bone.position;
    pelvis.copy(this.hips.idle.position).lerp(this.hips.bindPosition,.89);
    if(track.chart.mode==='sword'){
      const {left:l,right:r}=track;
      const hip=both(l.hip,r.hip),turn=both(l.turn,r.turn),lag=both(l.lag,r.lag);
      const fold=both(l.fold,r.fold)*(1-duck);
      const hold=r.force-l.force;
      this.heightOffset=-.029-.010*spring-.092*duck+.003*impact;
      // Rise into a wind-up from above, sink with the cut, push up from the
      // knees for a cut from below. The markers keep their own height.
      pelvis.x+=.062*shift+.006*stride+.020*hip+.022*side;
      pelvis.y+=this.heightOffset-(fold>0?.036:.013)*fold-.012;
      pelvis.z-=.044*duck+.010*fold;
      this.hips.follow(.05*fold,hold*.04+.30*hip,-shift*.034-.045*side,.17);
      this.spine.follow(.09+.23*duck+.13*fold,hold*.04+.17*turn,-.084*shift+.030*side,.36);
      this.chest.follow(.045+.095*duck+.09*fold,hold*.05+.21*turn+greeting*.24,.045*turn+.055*side,.45);
      this.upper.follow(.03*fold,hold*.03+.11*turn,.012*stride,.42);
      const rotation=.16*hold+.30*hip+.49*turn;
      this.neck.follow(-.05-.13*duck-.06*glance-.09*fold,-.52*rotation+.40*look,shift*.05,.45);
      this.head.follow(-.020+.036*stride+.065*impact-.10*duck-.14*happy-.12*greeting-.05*fold,
        (.12+.36*happy)*(1-glance)-.34*rotation-.05*lag+.60*look,.035*stride-.10*happy+.050*side,.56);
      for(let i=0;i<this.hair.length;i++)this.hair[i].follow(.047*Math.sin(6*time+i*.38)-.074*impact-.05*fold,.09*(lag-turn),-.075*lag-.03*side);
    }else{
      const l=track.left.drive,r=track.right.drive;
      const hips=r.hips-l.hips,waist=r.waist-l.waist,chest=r.chest-l.chest;
      const weight=r.shift-l.shift,lean=r.lean-l.lean,lag=r.lag-l.lag;
      const bend=Math.max(-.018,Math.min(.050,r.dip+l.dip));
      // Separate body compression from the height of the incoming markers.
      // A spring at the knees and a leading shift drive the subsequent turn.
      this.heightOffset=-.034-.090*duck;
      pelvis.x+=.062*shift+.005*stride+.021*weight+.020*side;
      pelvis.y+=-.044-.009*spring-.087*duck-bend+.002*impact;
      pelvis.z+=-.017-.044*duck+.019*(r.forward+l.forward);
      this.hips.follow(.02,-.048+.314*hips,-.039*shift+.04*weight-.045*side,.13);
      this.spine.follow(.070+.215*duck+.038*(r.forward+l.forward),.151*waist,-.084*shift+.097*lean,.24);
      this.chest.follow(.041+.079*duck,.209*chest+.29*greeting,.031*lean+.055*side,.27);
      this.upper.follow(0,.113*chest,.013*stride,.29);
      const rotation=.314*hips+.151*waist+.322*chest;
      this.neck.follow(-.043-.112*duck-.066*glance,-.51*rotation+.40*look,.045*shift-.078*lean,.35);
      this.head.follow(-.011+.025*stride+.058*impact-.10*duck-.075*happy-.095*greeting,
        (.041+.17*happy)*(1-glance)+.21*greeting-.36*rotation-.062*lag+.60*look,.028*stride-.078*lean-.060*happy+.045*side,.36);
      for(let i=0;i<this.hair.length;i++)this.hair[i].follow(.044*Math.sin(6*time+i*.38)-.062*impact,.071*lag,-.039*lean+.077*lag);
    }
    const lower=this.heightOffset;
    this.poseSide(this.left,track.left,track,lower);
    this.poseSide(this.right,track.right,track,lower);
    const blink=ease(1-Math.abs((time+1.72)%3.81-1.77)/.092);
    // All three shapes share the eyelids and lip. Their total weight must
    // stay within the authored range, even on a blink exactly at contact.
    this.face[this.blink]=blink*(1-happy);
    this.face[this.joy]=happy;
    this.face[this.fun]=(.10+.29*impact)*(1-happy)*(1-blink);
  }
}
