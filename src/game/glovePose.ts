import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { DEFAULT_FORWARD, KNUCKLE_DEPTH, ZERO_GLOVE_POSITION, type GloveAngles, type GlovePosition } from './gloveCalibration';

/** Model +Y is the back of the hand, +Z is toward its wrist, and X is across it. */
export class GlovePose {
  readonly base=new Quaternion();
  readonly rotation=new Quaternion();
  readonly position=new Vector3();
  readonly knuckles=new Vector3();
  private readonly neutralInverse=new Quaternion();
  private readonly basis=new Matrix4();
  private readonly across=new Vector3();
  private readonly back=new Vector3();
  private readonly rear=new Vector3();
  private readonly angles=new Euler(0,0,0,'ZYX');
  private readonly adjustment=new Quaternion();
  private readonly mirror:number;

  constructor(hand:number){
    this.mirror=hand===0?1:-1;
    this.fit(new Vector3(...DEFAULT_FORWARD));
    this.neutralInverse.copy(this.base).invert();
  }

  fit(forward:Vector3){
    const side=-this.mirror,roll=this.mirror*32*Math.PI/180;
    this.rear.copy(forward).negate();
    this.back.set(side,0,0).addScaledVector(forward,-side*forward.x);
    if(this.back.lengthSq()<1e-6)this.back.set(0,0,1).addScaledVector(forward,-forward.z);
    this.back.normalize();this.across.crossVectors(this.back,this.rear);
    this.back.multiplyScalar(Math.cos(roll)).addScaledVector(this.across,Math.sin(roll));
    this.across.crossVectors(this.back,this.rear);
    this.base.setFromRotationMatrix(this.basis.makeBasis(this.across,this.back,this.rear));
  }

  update(forward:Vector3,[x,y,z]:GloveAngles,scale:number,position:GlovePosition=ZERO_GLOVE_POSITION,legacyAxes=false){
    this.fit(forward);
    const rad=Math.PI/180;
    // X, then Y, then Z. Reflection across X reverses the Y and Z angle signs.
    this.adjustment.setFromEuler(this.angles.set(x*rad,y*this.mirror*rad,z*this.mirror*rad,'ZYX'));
    this.rotation.copy(this.base);
    // Old calibrations used the fitted model axes. New angles use the grip axes.
    if(legacyAxes)this.rotation.multiply(this.adjustment);
    else this.rotation.premultiply(this.adjustment);
    this.position.fromArray(position).multiplyScalar(.01);
    this.knuckles.set(0,0,-KNUCKLE_DEPTH*scale).applyQuaternion(this.rotation).add(this.position);
    // The renderer's fit child already contains the neutral rotation.
    this.rotation.multiply(this.neutralInverse);
  }
}
