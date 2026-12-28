import * as T from 'three';
import type {Figure} from '../partner/figure';
import type {ArmMotion,PartnerTrack} from '../partner/track';
import {Coach} from './coach';
import {createPose} from './rig';
import {Footwork} from './footwork';
import {lookOf,coachAsset,type CoachId,type Outfit} from './names';

const {clamp}=T.MathUtils,both=(a:number,b:number)=>clamp(a+b,-1.2,1.2);
/** The track is drawn for the chibi. An adult has her shoulders higher and reaches further: how much, for fists and for blades. */
const FISTS={x:.86,y:1.35,z:1.34,out:.034},BLADES={x:1.2,y:1.35,z:1.30,out:0},MIDDLE=.455;
export const companionFile=(id:CoachId,outfit:Outfit)=>coachAsset(`song/${lookOf(id,outfit)}.glb`);

/** One of the coaches beside the player in a song. The same track that moves the chibi says what she does and when;
 * this turns it into the movement of a full-grown body: weight on the legs, hips before shoulders, fists last. */
export class Companion implements Figure {
  readonly root=new T.Group();readonly lane=false;heightOffset=0;
  /** Metres per unit of the stage: with this scale she is as tall as she really is. */
  readonly unit:number;
  private readonly pose=createPose();private readonly level:{fists:number;blades:number};
  private readonly steps=new Footwork();
  private readonly wrists=[new T.Vector3(),new T.Vector3()];private last=NaN;
  private readonly x=new T.Vector3();private readonly along=new T.Vector3();private readonly palm=new T.Vector3();private readonly basis=new T.Matrix4();
  constructor(readonly coach:Coach){
    const {rig}=coach;this.unit=rig.eye/.865;const shoulder=rig.shoulder/this.unit;
    this.level={fists:shoulder-.022,blades:shoulder-.13};
    this.root.name='partner-coach';this.root.scale.setScalar(1/this.unit);this.root.add(coach.root);
  }
  static async parse(id:CoachId,file:ArrayBuffer,folder:string){return new Companion(await Coach.parse(id,file,folder,false));}
  fit(p:T.Vector3,sword:boolean){
    const k=sword?BLADES:FISTS;p.set(p.x*k.x,(sword?this.level.blades:this.level.fists)+(p.y-MIDDLE)*k.y,k.out+p.z*k.z);
  }
  wrist(sign:number){return this.wrists[sign>0?1:0];}
  fist(sign:number,turn:T.Quaternion,at:T.Vector3,sword:boolean){
    const {along,palm,x}=this;this.coach.rig.fist(sign>0?1:0,along,palm);
    palm.multiplyScalar(-sign);x.crossVectors(palm,along);turn.setFromRotationMatrix(this.basis.makeBasis(x,palm,along));
    if(sword)at.addScaledVector(along,.075/this.unit);
  }
  update(time:number,beat:number,track:PartnerTrack,toPlayer=0){
    const jump=time-this.last,fresh=!(jump>=0&&jump<.25),dt=fresh?1/60:jump;this.last=time;
    if(track.chart.mode==='sword')this.cut(beat,track);else this.box(beat,track);
    const {pose:p,coach}=this,{glance,happy,greeting}=track;
    this.steps.advance(p.feet,dt,fresh);
    p.feet[0].copy(this.steps.feet[0]);p.feet[1].copy(this.steps.feet[1]);
    p.drop+=this.steps.compression;p.hipTilt+=.034*this.steps.transfer;
    p.lookYaw=clamp(toPlayer,-1.1,1.1)*glance+(.05+.12*happy)*(1-glance)+.15*greeting;
    p.lookPitch=.03*Math.sin(beat*2*Math.PI)*track.groove+.05*track.impact-.06*happy-.05*greeting;
    p.breath=Math.sin(beat*Math.PI)*.7;coach.joy=happy;
    // Hair and clothes are worked out in her own space, whatever the size and the turn of the stage.
    const parent=coach.root.parent;coach.root.parent=null;
    if(fresh)coach.snap();coach.hold(p,dt);
    coach.root.parent=parent;
    this.wrists.forEach((w,i)=>w.copy(coach.rig.joint(i?'L_Hand':'R_Hand').at).divideScalar(this.unit));
  }
  private hand(arm:ArmMotion,track:PartnerTrack,free:number,sword:boolean){
    const i=arm.sign>0?1:0,h=this.pose.hands[i].copy(arm.wrist);this.fit(h,sword);
    h.x+=.085*track.shift*free;h.y+=this.heightOffset;h.z+=.02*track.duck*free;h.multiplyScalar(this.unit);return i;
  }
  /** Commit once as the cue rises. Keep the stance until it releases.
   * The support foot follows with a shorter step under the hips. */
  private foot(i:number,x:number,z:number,step:number){
    const s=i?1:-1,dir=Math.abs(step)>.21?Math.sign(step):0;
    this.pose.feet[i].set(s*x+dir*(dir===s?.15:.068),0,z);
  }
  private box(beat:number,track:PartnerTrack){
    const {pose:p,unit}=this,{duck,shift,step,greeting,cheer}=track,l=track.left.drive,r=track.right.drive;
    const hips=r.hips-l.hips,waist=r.waist-l.waist,chest=r.chest-l.chest,weight=r.shift-l.shift,lean=r.lean-l.lean,forward=r.forward+l.forward;
    const dip=clamp(r.dip+l.dip,-.018,.05),spring=.5-.5*Math.cos(beat*2*Math.PI),sway=Math.sin(beat*Math.PI)*track.groove;
    this.heightOffset=-.012-.115*duck;
    // Left foot in front, the chest a little turned away behind the leading shoulder.
    const turned=1-.75*Math.max(greeting,cheer);
    p.twist=-.24*turned+.40*hips+.20*waist+.40*chest;p.hipTurn=-.34*turned+.46*hips-.30*p.twist;
    p.lean=.12+.40*duck+.09*forward-.05*cheer;p.side=-.15*shift+.05*weight+.15*lean-.03*sway;p.hipTilt=.04*weight-.06*sway;p.hipLean=.10*duck;
    p.shift=unit*(.092*shift+.028*weight+.024*sway);p.drop=.045+.016*spring+.20*duck+unit*1.3*dip-.03*cheer;p.forward=unit*(-.055*duck+.026*forward);
    this.foot(1,.075,.19,step);this.foot(0,.085,-.19,step);
    for(const arm of [track.left,track.right]){
      const s=arm.sign,d=arm.drive,other=s>0?r:l,i=this.hand(arm,track,1-arm.force,false),h=p.hands[i];
      // The hand that does not strike closes the guard at the chin.
      const cover=other.guard*(1-arm.force)*(1-greeting)*unit;h.x-=s*.030*cover;h.y+=.040*cover;h.z+=.012*cover;
      const pivot=d.heel*(1-step*step)*(1-duck);
      p.heel[i]=(i?0:.16)*(1-duck)*turned+.52*pivot;p.footTurn[i]=(i?-.08:-.42)*turned-s*(i?.45:.80)*pivot;
      p.palm[i]=.12+.80*d.reach*(1-Math.min(1,Math.max(0,-d.pitch)*1.7));p.elbow[i]=d.elbow;p.shrug[i]=.10*d.shoulder+.16*cheer;p.curl[i]=1;
    }
  }
  private cut(beat:number,track:PartnerTrack){
    const {pose:p,unit}=this,{duck,shift,step,greeting,left:l,right:r}=track;
    const hip=both(l.hip,r.hip),turn=both(l.turn,r.turn),fold=both(l.fold,r.fold)*(1-duck),hold=r.force-l.force;
    const spring=.5-.5*Math.cos(beat*2*Math.PI),sway=Math.sin(beat*Math.PI)*track.groove;
    this.heightOffset=-.012-.115*duck;
    p.twist=.14*hold+.34*hip+.52*turn+.22*greeting;p.hipTurn=.05*hold+.42*hip-.30*p.twist;
    p.lean=.09+.38*duck+.26*fold;p.side=-.14*shift+.05*turn+.05*sway;p.hipTilt=-.06*sway;p.hipLean=.05*fold+.08*duck;
    p.shift=unit*(.092*shift+.032*hip+.030*sway);p.drop=.04+.014*spring+.19*duck+unit*(fold>0?.055:.020)*fold;p.forward=unit*(-.05*duck-.014*fold);
    this.foot(1,.10,.10,step);this.foot(0,.10,-.10,step);
    for(const arm of [l,r]){
      const s=arm.sign,i=this.hand(arm,track,1,true),drive=Math.min(1,Math.max(0,-s*(l.hip+r.hip)))*(1-step*step)*(1-duck);
      p.heel[i]=.42*drive;p.footTurn[i]=s*.12-s*.45*drive;p.palm[i]=.45;p.elbow[i]=.22*Math.min(1,arm.force);p.shrug[i]=.05*arm.force;p.curl[i]=1;
    }
  }
  dispose(){
    this.root.removeFromParent();
    for(const m of this.coach.meshes){const mat=m.material as T.MeshBasicMaterial;m.geometry.dispose();m.skeleton.dispose();mat.map?.dispose();mat.dispose();}
  }
}
