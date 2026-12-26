import * as T from 'three';
import {GlovePose} from '../game/glovePose';
import {DEFAULT_FORWARD,fistRadius,gloveDefaults,gloveScale,gloveTuning,migrateGloveCalibration,readGloveSize} from '../game/gloveCalibration';
import {fallbackEye} from '../game/playerHeight';
import {Gloves} from '../objects/orbs/gloves';
import {preloadGlove,readGloveShape,type GloveShape} from '../render/models';
import type {Fist,Point} from './session';
import {readVoiceSettings,voiceGain,voiceDuckGain} from '../coach/voice/settings';

export interface Grip {object:T.Object3D;profiles:readonly string[]}
/** Settings the player already made in the game: hand shape, size, fit and height. They are only read here. */
export type Saved=ReturnType<typeof savedProfile>;
export function savedProfile(){
  let p:Record<string,unknown>={};try{p=JSON.parse(localStorage.getItem('vrgym.profile')||'{}');}catch{/* first visit */}
  const height=typeof p.height==='number'&&p.height>=100&&p.height<=230?p.height/100:0,volume=(v:unknown,d:number)=>typeof v==='number'&&v>=0&&v<=100?v:d;
  const guide=readVoiceSettings(p);
  return {fit:migrateGloveCalibration(p),shape:readGloveShape(p.gloveShape) as GloveShape,size:readGloveSize(p.gloveSize),height,
    music:volume(p.musicVolume,70),hit:volume(p.hitVolume,80),voice:voiceGain(guide),duck:voiceDuckGain(guide.voiceDuck),
    weight:typeof p.weight==='number'&&p.weight>0&&p.weight<=250?p.weight:0};
}

/** Both fists in the player's space: from the controllers in VR, or from the demo player on a screen. */
export class Hands {
  readonly gloves:Gloves;readonly fists:[Fist,Fist]=[0,1].map(()=>({x:0,y:1,z:0,speed:0,tracked:false})) as [Fist,Fist];
  readonly before:[Point,Point]=[{x:0,y:1,z:0},{x:0,y:1,z:0}];radius=.06;
  private poses=[new GlovePose(0),new GlovePose(1)];private v=new T.Vector3();private forward=new T.Vector3();private toWorld=new T.Quaternion();private had=[false,false];
  private worn:(readonly string[]|undefined)[]=[undefined,undefined];private holders=[new T.Group(),new T.Group()];private eye=0;
  /** `grip` is the game's own controller for a hand, in the headset's space. It is followed, never taken over. */
  constructor(private world:T.Group,private saved:Saved,private grip:(hand:number)=>Grip|undefined){
    this.gloves=new Gloves(world);this.holders.forEach((s,h)=>{world.add(s);s.add(this.gloves.roots[h]);});
  }
  /** Takes over what the player changed in the settings since the last workout. */
  async wear(saved:Saved){this.saved=saved;await preloadGlove(saved.shape);this.gloves.setArt('new',saved.shape);this.fit();}
  fit(eye=this.eye||(this.saved.height?fallbackEye(this.saved.height):1.6)){
    this.eye=eye;
    const height=this.saved.height||eye/.936,scale=gloveScale(height,this.saved.size);this.radius=fistRadius(height,this.saved.size);
    for(const h of [0,1]){
      const {angles,position}=gloveTuning(this.saved.fit,h,gloveDefaults(this.worn[h]),gloveDefaults(this.worn[0]??this.worn[1]));
      const pose=this.poses[h];pose.update(this.forward.fromArray((h===0?this.saved.fit.gloveLeft:this.saved.fit.gloveRight)??DEFAULT_FORWARD),angles,scale,position,this.saved.fit.gloveLegacyAxes);
      const root=this.gloves.roots[h];root.position.copy(pose.position);root.quaternion.copy(pose.rotation);root.scale.setScalar(scale);
    }
  }
  /** Call once a frame before the round is judged. `goals` moves the hands when no headset is on. */
  update(dt:number,time:number,camera:T.Camera,goals?:readonly [Point,Point]){
    if(!goals)for(const h of [0,1]){const own=this.grip(h)?.profiles;if(own&&own!==this.worn[h]){this.worn[h]=own;this.fit();}}
    for(const h of [0,1] as const){
      const f=this.fists[h],b=this.before[h],root=this.gloves.roots[h];let tracked=false;
      if(goals){
        const s=this.holders[h];
        this.v.set(goals[h].x,goals[h].y,goals[h].z);tracked=true;
        // The model's own forward is its fingers. Turn it to point ahead, then put the knuckles on the goal.
        this.toWorld.setFromUnitVectors(this.forward.fromArray(DEFAULT_FORWARD),new T.Vector3(-goals[h].x*.5,.05,-1).normalize());
        s.quaternion.copy(this.toWorld);s.position.copy(this.poses[h].knuckles).applyQuaternion(this.toWorld).negate().add(this.v);
      }else{
        const grip=this.grip(h)?.object,s=this.holders[h];tracked=!!grip?.visible;
        if(grip&&tracked){grip.updateWorldMatrix(true,false);grip.matrixWorld.decompose(s.position,s.quaternion,s.scale);this.v.copy(this.poses[h].knuckles).applyQuaternion(s.quaternion).add(s.position);}
      }
      root.visible=tracked;
      if(!tracked){f.tracked=false;f.speed=0;this.had[h]=false;this.gloves.sample(h===0?'L':'R',0,0,0,0,time,false);continue;}
      const fresh=!this.had[h];this.had[h]=true;b.x=fresh?this.v.x:f.x;b.y=fresh?this.v.y:f.y;b.z=fresh?this.v.z:f.z;
      const step=Math.hypot(this.v.x-b.x,this.v.y-b.y,this.v.z-b.z),raw=dt>0?step/dt:0;
      // A tracking jump is not a punch.
      if(step>.6){b.x=this.v.x;b.y=this.v.y;b.z=this.v.z;f.speed=0;}else f.speed=Math.max(raw,f.speed*Math.exp(-dt*22));
      f.x=this.v.x;f.y=this.v.y;f.z=this.v.z;f.tracked=true;this.gloves.sample(h===0?'L':'R',f.x,f.y,f.z,raw,time,true);
    }
    this.gloves.update(time,camera);
  }
}
