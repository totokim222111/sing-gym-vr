import { Vector3,Quaternion } from 'three';
import { DEFAULT_FORWARD,fitGlove,straightPeak } from '../game/gloveCalibration';
import type { GloveForward } from '../game/types';

const xAxis=new Vector3(1,0,0);

export class GloveAlignment {
  readonly forward=new Vector3(...DEFAULT_FORWARD);
  private readonly from=this.forward.clone();
  private readonly to=this.forward.clone();
  private readonly rotation=new Quaternion();
  private readonly partial=new Quaternion();
  private at=-1;

  set(saved:GloveForward|undefined,tilt:number,time:number,smooth:boolean) {
    this.update(time);
    this.from.copy(this.forward);
    this.to.fromArray(saved??DEFAULT_FORWARD).applyAxisAngle(xAxis,tilt*Math.PI/180);
    this.rotation.setFromUnitVectors(this.from,this.to);
    this.at=smooth?time:-1;
    if(!smooth)this.forward.copy(this.to);
  }

  update(time:number) {
    if(this.at<0)return;
    const p=Math.min(1,Math.max(0,(time-this.at)/.3));
    this.partial.identity().slerp(this.rotation,p*p*(3-2*p));
    this.forward.copy(this.from).applyQuaternion(this.partial);
    if(p===1){this.forward.copy(this.to);this.at=-1;}
  }
}

export class PracticePunches {
  readonly samples:GloveForward[]=[];
  private readonly direction=new Vector3();
  private readonly inverse=new Quaternion();
  private speed=0;
  private straight=false;
  private hit=false;

  resetSwing() {this.speed=0;this.straight=false;this.hit=false;}
  reset() {this.samples.length=0;this.resetSwing();}
  contact() {this.hit=true;}

  sample(velocity:{vx:number;vy:number;vz:number},grip:Quaternion,front:Vector3,center:Vector3,head:Vector3) {
    const {vx,vy,vz}=velocity,speed=Math.hypot(vx,vy,vz);
    if(speed>this.speed){
      this.speed=speed;
      this.straight=straightPeak(vx,vy,vz,front.x,front.y,front.z,center.x-head.x,center.y-head.y,center.z-head.z);
      if(this.straight)this.direction.set(vx,vy,vz).multiplyScalar(1/speed).applyQuaternion(this.inverse.copy(grip).invert());
    }
    if(speed>.9||this.speed===0)return;
    const accepted=this.straight&&this.hit;
    this.resetSwing();
    if(!accepted)return;
    this.samples.push([this.direction.x,this.direction.y,this.direction.z]);
    if(this.samples.length>24)this.samples.shift();
    return {forward:fitGlove(this.samples)};
  }
}
