import * as T from 'three';

/** Everything the coach's body needs for one frame, in metres of the model, facing +Z (towards the player). */
export interface Pose {
  action?:'sitting'|'rising'|'punch';
  plantIn?:number;
  shift:number;drop:number;forward:number;lean:number;side:number;twist:number;
  /** Index 0 is the coach's right hand (the player's left as they face each other), 1 the left. */
  hands:[T.Vector3,T.Vector3];feet:[T.Vector3,T.Vector3];
  curl:[number,number];lookYaw:number;lookPitch:number;
  /** What the pelvis does on top of its share of `lean`, `twist` and `side`; the spine takes it back, so the chest keeps its place. */
  hipLean:number;hipTurn:number;hipTilt:number;
  /** Per side: heel off the floor and turn on the ball of the foot (rad), palm (0 inwards, 1 down), raised shoulder (rad),
   * and how directly the hand goes to its goal (0 hangs on the body, 1 works in the room). */
  heel:[number,number];footTurn:[number,number];palm:[number,number];shrug:[number,number];snap:[number,number];
  /** Per side: 0 lets the elbow hang, 1 lifts it level with the shoulder, for a hook. */
  elbow:[number,number];
  /** Distance past the wrist to the contact point, along the forearm. Zero for bare wrists. */
  extension:[number,number];
  breath:number;
}
export const createPose=():Pose=>({shift:0,drop:0,forward:0,lean:0,side:0,twist:0,
  hands:[new T.Vector3(),new T.Vector3()],feet:[new T.Vector3(),new T.Vector3()],curl:[1,1],lookYaw:0,lookPitch:0,
  hipLean:0,hipTurn:0,hipTilt:0,heel:[0,0],footTurn:[0,0],palm:[0,0],shrug:[0,0],snap:[0,0],elbow:[0,0],extension:[0,0],breath:0});

const names=['C_Hips','C_Spine','C_Chest','C_UpperChest','C_Neck','C_Head',
  'R_Shoulder','R_UpperArm','R_LowerArm','R_Hand','L_Shoulder','L_UpperArm','L_LowerArm','L_Hand',
  'R_UpperLeg','R_LowerLeg','R_Foot','L_UpperLeg','L_LowerLeg','L_Foot'] as const;
type Name=typeof names[number];
const parents:readonly number[]=[-1,0,1,2,3,4,3,6,7,8,3,10,11,12,0,14,15,0,17,18];
interface Joint {bone:T.Object3D;parent:number;p0:T.Vector3;q0:T.Quaternion;rest:T.Quaternion;at0:T.Vector3;q:T.Quaternion;at:T.Vector3}
const sides=['R','L'] as const;

/** A limb never locks: close to its full length it gives less and less, so the knee or elbow does not snap straight. */
const soften=(d:number,full:number)=>{const free=full*.94,rest=full*.055;return d<free?d:free+rest*(1-Math.exp((free-d)/rest));};
const up=new T.Vector3(0,1,0),columns=new T.Matrix4(),third=new T.Vector3();
const frame=(x:T.Vector3,y:T.Vector3,to:T.Quaternion)=>to.setFromRotationMatrix(columns.makeBasis(x,y,third.crossVectors(x,y)));

/** Two-link limbs and a bending trunk on the shared skeleton of the cast. Only the 20 main joints are solved. */
export class CoachRig {
  readonly joints:Joint[]=[];
  readonly eye:number;readonly shoulder:number;readonly arm:number;
  private index={} as Record<Name,number>;
  private hipsParent=new T.Matrix4();private hipsTurn=new T.Quaternion();
  private fingers:{bone:T.Object3D;q0:T.Quaternion;fist:T.Quaternion;side:number}[]=[];
  private a=new T.Vector3();private b=new T.Vector3();private c=new T.Vector3();private d=new T.Vector3();private q=new T.Quaternion();private r=new T.Quaternion();private e=new T.Euler(0,0,0,'YXZ');
  private toes:({bone:T.Object3D;rest:T.Quaternion;at0:T.Vector3}|undefined)[]=[];
  private grips:({basis:T.Quaternion}|undefined)[]=[undefined,undefined];
  constructor(readonly model:T.Object3D){
    const find=(name:string)=>{const bone=model.getObjectByName('J_Bip_'+name);if(!bone)throw Error('뼈대가 없어요: '+name);return bone;};
    model.position.set(0,0,0);model.rotation.set(0,0,0);model.updateMatrixWorld(true);
    const holder=model.parent;if(holder){holder.updateWorldMatrix(true,false);}
    const base=(holder?holder.matrixWorld.clone():new T.Matrix4()).invert();
    const place=(o:T.Object3D)=>new T.Matrix4().multiplyMatrices(base,o.matrixWorld);
    names.forEach((name,i)=>{
      const bone=find(name),m=place(bone),at=new T.Vector3().setFromMatrixPosition(m),q=new T.Quaternion().setFromRotationMatrix(m);
      this.index[name]=i;this.joints.push({bone,parent:parents[i],p0:bone.position.clone(),q0:bone.quaternion.clone(),rest:q.clone(),at0:at.clone(),q,at});
    });
    this.hipsParent.copy(place(find('C_Hips').parent!));this.hipsTurn.setFromRotationMatrix(this.hipsParent);
    const eye=model.getObjectByName('J_Adj_L_FaceEye');
    this.eye=eye?new T.Vector3().setFromMatrixPosition(place(eye)).y:this.joint('C_Head').at0.y+.075;
    this.shoulder=this.joint('R_UpperArm').at0.y;
    this.arm=this.joint('R_UpperArm').at0.distanceTo(this.joint('R_LowerArm').at0)+this.joint('R_LowerArm').at0.distanceTo(this.joint('R_Hand').at0);
    this.toes=[['J_Bip_R_ToeBase','rightToes'],['J_Bip_L_ToeBase','leftToes']].map(list=>{
      const bone=list.map(n=>model.getObjectByName(n)).find(Boolean);if(!bone)return undefined;
      const m=place(bone);return {bone,rest:new T.Quaternion().setFromRotationMatrix(m),at0:new T.Vector3().setFromMatrixPosition(m)};
    });
    sides.forEach((s,side)=>{
      const hand=this.joint(s+'_Hand' as Name),found:{bone:T.Object3D;name:string}[]=[];
      hand.bone.traverse(o=>{const m=/(Index|Middle|Ring|Little|Thumb)/.exec(o.name);if(m&&(o as T.Bone).isBone)found.push({bone:o,name:o.name});});
      const at=(re:RegExp)=>{const f=found.find(x=>re.test(x.name));return f&&new T.Vector3().setFromMatrixPosition(place(f.bone));};
      // A closed fist loses much of its silhouette. Use the sheet's actual finger chain
      // to set a lower bound for the in-game hand, without lengthening the arm or moving IK.
      const middle=at(/Middle(3|Distal)$/);
      if(middle){
        const span=middle.distanceTo(hand.at0);
        if(span>.075)hand.bone.scale.multiplyScalar(T.MathUtils.clamp(.097*this.eye/span,1,1.22));
      }
      const index=at(/Index/),little=at(/Little/),thumb=found.filter(x=>/Thumb/.test(x.name)).at(-1);
      if(!index||!little||!thumb)return;
      // Across the palm from the little finger to the index finger, and the side the thumb leans to.
      const across=index.clone().sub(little).normalize(),along=index.clone().add(little).multiplyScalar(.5).sub(hand.at0).normalize();
      const palm=new T.Vector3().crossVectors(across,along).normalize();
      if(new T.Vector3().setFromMatrixPosition(place(thumb.bone)).sub(hand.at0).dot(palm)<0)palm.negate();
      const axis=new T.Vector3().crossVectors(along,palm).normalize();
      this.grips[side]={basis:frame(along,palm,new T.Quaternion()).invert().multiply(hand.rest)};
      const count:Record<string,number>={},angles=[1.28,1.62,1.05];
      // In a fist the thumb folds over the fingers: the direction of each of its three bones, in the frame of the palm.
      const folds=[[.86,.50,.10],[.72,.42,-.55],[-.25,-.12,-.96]] as const;
      let thumbWorld:T.Quaternion|undefined;
      for(const {bone,name} of found){
        const kind=/(Index|Middle|Ring|Little|Thumb)/.exec(name)![1],n=count[kind]=(count[kind]??0)+1;
        const world=new T.Quaternion().setFromRotationMatrix(place(bone)),q0=bone.quaternion.clone();
        if(kind!=='Thumb'){
          const turn=new T.Quaternion().setFromAxisAngle(axis.clone().applyQuaternion(world.clone().invert()),angles[n-1]??0);
          this.fingers.push({bone,q0,fist:q0.clone().multiply(turn),side});continue;
        }
        const fold=folds[n-1];if(!fold)continue;
        const next=bone.children.find(c=>(c as T.Bone).isBone),from=new T.Vector3().setFromMatrixPosition(place(bone));
        const direction=next?new T.Vector3().setFromMatrixPosition(place(next)).sub(from):from.clone().sub(new T.Vector3().setFromMatrixPosition(place(bone.parent!)));
        const goal=along.clone().multiplyScalar(fold[0]).addScaledVector(palm,fold[1]).addScaledVector(across,fold[2]).normalize();
        const bent=new T.Quaternion().setFromUnitVectors(direction.normalize(),goal).multiply(world);
        const parent=thumbWorld??new T.Quaternion().setFromRotationMatrix(place(bone.parent!));
        this.fingers.push({bone,q0,fist:parent.clone().invert().multiply(bent),side});thumbWorld=bent;
      }
    });
  }
  joint(name:Name){return this.joints[this.index[name]];}
  private refresh(from:number){
    for(let i=from+1;i<this.joints.length;i++){
      const j=this.joints[i];if(j.parent<from)continue;
      const p=this.joints[j.parent];j.at.copy(j.p0).applyQuaternion(p.q).add(p.at);j.q.multiplyQuaternions(p.q,j.bone.quaternion);
    }
  }
  private commit(j:Joint){
    const parent=j.parent<0?this.hipsTurn:this.joints[j.parent].q;
    j.bone.quaternion.copy(parent).invert().multiply(j.q).normalize();
  }
  private turn(name:Name,q:T.Quaternion){const j=this.joint(name);j.q.premultiply(q);this.commit(j);this.refresh(this.index[name]);}
  private euler(name:Name,x:number,y:number,z:number){this.turn(name,this.r.setFromEuler(this.e.set(x,y,z)));}
  private aim(name:Name,next:Name,direction:T.Vector3){
    const j=this.joint(name);this.d.subVectors(this.joint(next).at,j.at).normalize();
    this.turn(name,this.r.setFromUnitVectors(this.d,this.c.copy(direction).normalize()));
  }
  private limb(upper:Name,lower:Name,end:Name,goal:T.Vector3,pole:T.Vector3,extension=0){
    const u=this.joint(upper).at0,l1=u.distanceTo(this.joint(lower).at0),l2=this.joint(lower).at0.distanceTo(this.joint(end).at0)+extension;
    const from=this.a.copy(this.joint(upper).at),v=this.b.subVectors(goal,from);
    // Soft reach belongs to the arms. Softening a supporting leg pulls
    // the planted shoe towards the hip as the knee straightens.
    const far=Math.max(.05,upper.endsWith('Leg')?Math.min(v.length(),(l1+l2)*.999):soften(v.length(),l1+l2));v.normalize();
    const reach=from.clone().addScaledVector(v,far),along=(l1*l1-l2*l2+far*far)/(2*far),up=Math.sqrt(Math.max(0,l1*l1-along*along));
    const side=pole.addScaledVector(v,-pole.dot(v)).normalize();
    this.aim(upper,lower,v.clone().multiplyScalar(along).addScaledVector(side,up));
    this.aim(lower,end,reach.sub(this.joint(lower).at));
  }
  /** Where the ankle goes, in `goal`, and the turn of the foot, in `q`. The ball of the foot stays where it is while the heel comes up and turns around it. */
  private ankle(p:Pose,i:number){
    const out=i===0?-1:1,foot=this.joint(sides[i]+'_Foot' as Name),goal=this.goal.copy(foot.at0).add(p.feet[i]),toe=this.toes[i],flat=out*.18;
    this.q.setFromEuler(this.e.set(toe?p.heel[i]:0,flat+(toe?p.footTurn[i]:0),0));
    if(toe){this.a.subVectors(toe.at0,foot.at0);this.b.copy(this.a).applyAxisAngle(up,flat);goal.add(this.b).sub(this.a.applyQuaternion(this.q));}
    return goal;
  }
  private readonly across=new T.Vector3();
  private readonly vertical=new T.Vector3();
  private readonly front=new T.Vector3();
  private readonly center=new T.Vector3();
  private readonly target=new T.Vector3();
  /** A punch and its return travel outside the ribs, even when the next
   * cue is on the opposite wall. Work in the actual shoulder frame after
   * the legs, belt and back have moved, without feeding IK back to the goal. */
  private strikePath(p:Pose,i:number,out:number){
    const {center,across,front,vertical}=this;
    const v=this.target.copy(p.hands[i]).sub(center);
    const scale=this.eye/1.6;
    const x=v.dot(across),y=v.dot(vertical),z=v.dot(front);
    const close=1-T.MathUtils.smoothstep(Math.abs(x)/scale,.135,.26);
    const chest=T.MathUtils.smoothstep(y/scale,-.5,-.29);
    const clearance=(.17+.055*chest)*scale;
    if(z<clearance&&close>0)v.addScaledVector(front,(clearance-z)*close);
    // Draw the glove back to its own cheek while the other shoulder leads.
    // Blend out on extension so the striking plate can meet the exact mark.
    const guard=1-T.MathUtils.smoothstep(p.extension[i]/scale,0,.085);
    const lock=guard*T.MathUtils.smoothstep(Math.abs(p.twist),.12,.72);
    if(lock>0){
      this.a.copy(across).multiplyScalar(out*.137*scale).addScaledVector(vertical,-.024*scale)
        .addScaledVector(front,.237*scale);
      v.lerp(this.a,lock);
    }
    return v.add(center);
  }
  apply(p:Pose){
    for(let i=0;i<this.joints.length;i++){const j=this.joints[i];j.bone.quaternion.copy(j.q0);j.q.copy(j.rest);j.at.copy(j.at0);}
    const hips=this.joint('C_Hips');
    hips.at.x+=p.shift;hips.at.y-=p.drop;hips.at.z+=p.forward;
    hips.bone.position.copy(hips.at).applyMatrix4(this.r2.copy(this.hipsParent).invert());
    const back=p.hipLean/3,turn=p.hipTurn/3,tilt=p.hipTilt/3;
    this.euler('C_Hips',p.lean*.34+p.hipLean,p.twist*.30+p.hipTurn,p.side*.25+p.hipTilt);
    this.euler('C_Spine',p.lean*.26-back,p.twist*.20-turn,p.side*.3-tilt);
    this.euler('C_Chest',p.lean*.22-back,p.twist*.24-turn,p.side*.25-tilt);
    this.euler('C_UpperChest',p.lean*.18-back-p.breath*.022,p.twist*.26-turn,p.side*.2-tilt);
    // A wide stance lowers the hips: both feet stay on the floor with the knees a little bent.
    let low=0;
    for(let i=0;i<2;i++){
      const s=sides[i],foot=this.joint(s+'_Foot' as Name),hip=this.joint(s+'_UpperLeg' as Name),knee=this.joint(s+'_LowerLeg' as Name),full=(hip.at0.distanceTo(knee.at0)+knee.at0.distanceTo(foot.at0))*.978,goal=this.ankle(p,i);
      const wide=Math.min(full*.8,Math.hypot(goal.x-hip.at.x,goal.z-hip.at.z)),over=hip.at.y-goal.y-Math.sqrt(full*full-wide*wide),m=.02;
      low=Math.max(low,over<-m?0:over>m?over:(over+m)*(over+m)/(4*m));
    }
    if(low>0){hips.at.y-=low;this.refresh(this.index.C_Hips);hips.bone.position.copy(hips.at).applyMatrix4(this.r2.copy(this.hipsParent).invert());}
    // The face stays on the player whatever the trunk does.
    const neck=this.joint('C_Neck'),head=this.joint('C_Head');
    this.q.setFromEuler(this.e.set(p.lookPitch,p.lookYaw,p.side*.2)).multiply(head.rest);
    neck.q.slerp(this.r.setFromEuler(this.e.set(p.lookPitch*.5,p.lookYaw*.5,0)).multiply(neck.rest),.62);this.commit(neck);this.refresh(this.index.C_Neck);
    head.q.copy(this.q);this.commit(head);
    const right=this.joint('R_UpperArm').at,left=this.joint('L_UpperArm').at;
    this.center.lerpVectors(right,left,.5);
    this.across.subVectors(left,right).normalize();
    this.vertical.subVectors(this.center,hips.at);
    this.front.crossVectors(this.across,this.vertical).normalize();
    this.vertical.crossVectors(this.front,this.across);
    for(let i=0;i<2;i++){
      const s=sides[i],out=i===0?-1:1,foot=this.joint(s+'_Foot' as Name),goal=this.ankle(p,i);
      const toe=this.toes[i],flat=out*.18,heel=toe?p.heel[i]:0,spin=toe?p.footTurn[i]:0;
      this.limb(s+'_UpperLeg' as Name,s+'_LowerLeg' as Name,s+'_Foot' as Name,goal,this.pole.set(out*(.115+p.drop*.57)+Math.sin(spin)*.62,0,1));
      foot.q.copy(this.q.setFromEuler(this.e.set(heel,flat+spin,0))).multiply(foot.rest);this.commit(foot);
      if(toe)toe.bone.quaternion.copy(foot.q).invert().multiply(this.q.setFromEuler(this.e.set(0,flat+spin,0)).multiply(toe.rest)).normalize();
      const striking=p.snap[i]>.6||p.extension[i]>0;
      const hand=striking?this.strikePath(p,i,out):p.hands[i],shoulder=this.joint(s+'_UpperArm' as Name).at;
      const high=T.MathUtils.clamp((hand.y-shoulder.y)/.35,0,1);
      const cross=T.MathUtils.clamp(-out*this.a.subVectors(hand,this.center).dot(this.across)/.3,0,1);
      // The shoulder blade goes along: forward with a long reach, up with a raised hand.
      const long=T.MathUtils.clamp((hand.distanceTo(shoulder)/(this.arm+p.extension[i])-.72)/.28,0,1);
      this.euler(s+'_Shoulder' as Name,0,-out*(.20*long*(1-high)-.10*cross),out*(.20*high+p.shrug[i]+p.breath*.012));
      // A fixed world-space elbow pole points through the chest at 90°.
      this.pole.copy(this.across).multiplyScalar(out*(.61+.35*high+.75*p.elbow[i]))
        .addScaledVector(this.vertical,-1+.82*p.elbow[i]).addScaledVector(this.front,-.13+.29*cross);
      this.limb(s+'_UpperArm' as Name,s+'_LowerArm' as Name,s+'_Hand' as Name,hand,this.pole,p.extension[i]);
      this.grip(i,s,out,p.palm[i]);
    }
    for(const f of this.fingers)f.bone.quaternion.copy(f.q0).slerp(f.fist,p.curl[f.side]);
  }
  /** The direction of a closed hand and the side its palm faces. */
  fist(i:number,along:T.Vector3,palm:T.Vector3){
    const s=sides[i],hand=this.joint(s+'_Hand' as Name),g=this.grips[i];along.subVectors(hand.at,this.joint(s+'_LowerArm' as Name).at).normalize();
    if(!g){palm.set(0,-1,0);return;}
    this.q.copy(g.basis).invert().premultiply(hand.q);palm.set(0,1,0).applyQuaternion(this.q);
  }
  /** Turns the fist the way a wrist would: along the forearm, palm in or down. The forearm takes over half of the turn. */
  private grip(i:number,s:'R'|'L',out:number,down:number){
    const g=this.grips[i];if(!g)return;
    const hand=this.joint(s+'_Hand' as Name),lower=this.joint(s+'_LowerArm' as Name),along=this.d.subVectors(hand.at,lower.at).normalize();
    const palm=this.c.set(-out*(1-.75*down),-.30-.70*down,-.20);palm.addScaledVector(along,-palm.dot(along));if(palm.lengthSq()<.02)return;palm.normalize();
    const want=frame(along,palm,this.q).multiply(g.basis),delta=this.want.copy(hand.q).invert().premultiply(want);if(delta.w<0)delta.set(-delta.x,-delta.y,-delta.z,-delta.w);
    const twist=T.MathUtils.clamp(2*Math.atan2(delta.x*along.x+delta.y*along.y+delta.z*along.z,delta.w),-1.7,1.7);
    this.axis.copy(along);this.keep.copy(want);
    this.turn(s+'_LowerArm' as Name,this.r.setFromAxisAngle(this.axis,twist*.55));
    hand.q.copy(this.keep);this.commit(hand);
  }
  private want=new T.Quaternion();private keep=new T.Quaternion();private axis=new T.Vector3();
  private r2=new T.Matrix4();private goal=new T.Vector3();private pole=new T.Vector3();
}
