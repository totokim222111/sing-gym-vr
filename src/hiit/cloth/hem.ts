import {Int16BufferAttribute,MathUtils,Vector2,Vector3,type Object3D,type SkinnedMesh} from 'three';
import type {CoachRig} from '../rig';
import response from './hem-response.json';

type Panel=typeof response.looks[keyof typeof response.looks];
const {rate}=response;
const {clamp}=MathUtils;

/** Small additive displacement after the sheet's fitted pose. The neural
 * solve runs offline. This filter has three independent inputs and never
 * samples the scene graph or allocates scratch arrays during playback. */
export class HemResponse {
  private readonly flex=new Vector2();
  private readonly before:Vector3[];
  private readonly length:number;
  private readonly history:Float32Array;
  private readonly curve:Float32Array[];
  private readonly offsets:Float32Array[];
  private readonly support?:Float32Array[];
  private readonly leg=new Vector3();
  private readonly mix=new Float32Array(3);
  private readonly last=new Vector3();
  private readonly input=new Vector3();
  private readonly velocity=new Vector3();
  private readonly previous=new Vector3();
  private readonly integrated=new Vector3();
  private readonly delta=new Vector3();
  private applied=false;
  private fresh=true;
  private clock=0;
  private cursor=0;

  static forModel(model:Object3D,look:string){
    if(!Object.hasOwn(response.looks,look))return;
    const panel=response.looks[look as keyof typeof response.looks];
    const joints=panel.names.map(name=>model.getObjectByName(name));
    // A replacement rig must match all rows. Never pull half of a seam.
    if(joints.every((j):j is Object3D=>j!==undefined))return new HemResponse(joints,panel);
  }

  private constructor(private readonly joints:Object3D[],panel:Panel){
    this.before=joints.map(()=>new Vector3());
    this.length=panel.modes[0].curve.length;
    this.history=new Float32Array(3*this.length);
    this.curve=panel.modes.map(m=>Float32Array.from(m.curve,v=>v/1000));
    this.offsets=panel.modes.map(m=>Float32Array.from(m.offsets,v=>v/10000));
    if('support' in panel)this.support=panel.support.map(v=>Float32Array.from(v,x=>x/10000));
  }

  /** In the open jacket the short front panel has no secondary bones.
   * Upload its baked displacement once, then only change two weights. */
  front(mesh:SkinnedMesh){
    if(!this.support||mesh.name!=='still')return;
    const g=mesh.geometry;
    const patch=response.looks.grok.fronts.find(f=>f.count===g.attributes.position.count);
    if(!patch)return;
    const attr=new Int16BufferAttribute(new Int16Array(4*patch.count),4,true);
    const v=patch.values;
    for(let i=0;i<v.length;i+=5){
      if(g.attributes._skin.getX(v[i])>.01)return;
      attr.setXYZW(v[i],v[i+1]/1000,v[i+2]/1000,v[i+3]/1000,v[i+4]/100);
    }
    g.setAttribute('_coat',attr);
    return this.flex;
  }

  restore(){
    if(!this.applied)return;
    for(let i=0;i<this.joints.length;i++)this.joints[i].position.copy(this.before[i]);
    this.applied=false;
  }

  reset(){
    this.restore();
    this.history.fill(0);this.mix.fill(0);
    this.cursor=this.clock=0;this.fresh=true;
    this.velocity.set(0,0,0);
    this.flex.set(0,0);
    this.previous.set(0,0,0);this.integrated.set(0,0,0);
  }

  private sample(){
    // Air drag on descent, inertial lag during a step and belt rotation.
    // Feed velocity changes at the bake rate, independent of XR refresh.
    const dv=this.delta.subVectors(this.integrated,this.velocity);
    this.velocity.copy(this.integrated);
    this.integrated.set(0,0,0);
    const j=this.cursor,h=this.history;
    h[3*j]=clamp(.24*dv.x+.065*this.velocity.x,-.6,.6);
    h[3*j+1]=clamp(-.42*dv.y,-.65,.65);
    h[3*j+2]=clamp(-.089*dv.z,-.6,.6);
    for(let k=0;k<3;k++){
      let value=0,at=j;
      const c=this.curve[k];
      for(let i=0;i<this.length;i++){
        value+=h[3*at+k]*c[i];
        if(--at<0)at=this.length-1;
      }
      this.mix[k]=clamp(value,-.84,.84);
    }
    this.cursor=(j+1)%this.length;
  }

  private pressure(upper:Vector3,knee:Vector3){
    // Use the loaded thigh's elevation in stage space. Tilting the pelvis
    // during a lateral lunge alone must not lift the flap above the belt.
    const v=this.leg.subVectors(knee,upper).normalize();
    return MathUtils.smoothstep(v.y,-.68,.31)*MathUtils.smoothstep(v.z,.08,.53);
  }

  update(rig:CoachRig,turn:number,dt:number,drop:number){
    this.restore();
    const hip=rig.joint('C_Hips'),hips=hip.at;
    // Track downwards velocity, lateral movement and yaw in rig space.
    const v=this.input.set(-hips.y,hips.x,turn);
    if(this.fresh||dt<=0||dt>.09||Math.abs(v.y-this.last.y)>.25||Math.abs(v.x-this.last.x)>.21){
      this.reset();this.last.copy(v);this.fresh=false;
      v.set(0,0,0);
      dt=0;
    }else{
      v.sub(this.last);
      this.last.set(-hips.y,hips.x,turn);
      v.divideScalar(dt);
    }
    // Interpolate the two latest outputs for smooth motion at 72/90/120 Hz.
    for(let left=dt*rate;left>1e-9;){
      const h=Math.min(left,1-this.clock);
      this.integrated.addScaledVector(v,h);
      this.clock+=h;left-=h;
      if(this.clock>=1){
        this.previous.fromArray(this.mix);
        this.sample();this.clock=0;
      }
    }
    const f=this.clock;
    let a=this.previous.x+(this.mix[0]-this.previous.x)*f;
    let b=this.previous.y+(this.mix[1]-this.previous.y)*f;
    let c=this.previous.z+(this.mix[2]-this.previous.z)*f;
    // Let contact and the supported folds dominate when seated.
    const limit=Math.max(1,Math.hypot(a,b,c)/.88)*(1+.75*MathUtils.smoothstep(drop,.18,.44));
    a/=limit;b/=limit;c/=limit;
    let right=0,left=0;
    if(this.support){
      right=this.pressure(rig.joint('R_UpperLeg').at,rig.joint('R_LowerLeg').at);
      left=this.pressure(rig.joint('L_UpperLeg').at,rig.joint('L_LowerLeg').at);
      this.flex.set(right,left);
    }
    if(Math.abs(a)+Math.abs(b)+Math.abs(c)+right+left<.0001)return;
    const x=this.offsets[0],y=this.offsets[1],z=this.offsets[2];
    for(let i=0,j=0;i<this.joints.length;i++,j+=3){
      const p=this.joints[i].position;
      this.before[i].copy(p);
      p.x+=x[j]*a+y[j]*b+z[j]*c;
      p.y+=x[j+1]*a+y[j+1]*b+z[j+1]*c;
      p.z+=x[j+2]*a+y[j+2]*b+z[j+2]*c;
      if(this.support){
        const r=this.support[0],l=this.support[1];
        p.x+=r[j]*right+l[j]*left;
        p.y+=r[j+1]*right+l[j+1]*left;
        p.z+=r[j+2]*right+l[j+2]*left;
      }
    }
    this.applied=true;
  }
}
