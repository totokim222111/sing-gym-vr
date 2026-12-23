import {glows} from '../../render/glow';
import * as T from 'three';
import { beatZ,coreFaceDepth,DIRECTIONS,strikeFaceAxis,windowEnd,windowStart } from '../../game/judge';
import { orbRadius } from '../../game/punchLayout';
import { ORB_SPEED_MIN } from '../../game/punchSpeed';
import { SPAWN_Z } from '../../game/trajectory';
import type { Hand,PunchNote } from '../../game/types';
import type { Grade,Point3 } from '../../game/judge';
import type { SkinTargets } from '../types';
import { additive,HAND_COLORS,PALETTE,instances,temp } from './common';
import { HitEffects } from './effects';
import { createHousing,housingId } from './housingRegistry';
import {startOrbColor} from './startOrb';
import { coreMaterial } from './coreMaterial';
import { coreGuideGeometry,coreGuideMaterial } from './coreGuide';
import { copyLighting,getSceneLook,lightingUniforms } from '../../render/sceneLook';
import type { LookQuality } from '../../render/sceneLook';
import { floorShadows } from '../../render/floorShadows';

interface NoteFace {dir:PunchNote['dir'];radius:number;arrivalZ?:number;aimEye?:number;tint:string}
const emptyFace=():NoteFace=>({dir:'F',radius:0,tint:HAND_COLORS[0]});
export const HOUSING_LOD_IN=8.5, HOUSING_LOD_OUT=10.5;
const lodBlendSeconds=.070;
const capacity=32;
function instanceAttribute(size:number){
  return new T.InstancedBufferAttribute(new Float32Array(capacity*size),size).setUsage(T.DynamicDrawUsage);
}
function bodyBatch(mesh:T.InstancedMesh){
  return {mesh,count:0,state:instanceAttribute(4),motion:instanceAttribute(3)};
}
function guideBatch(mesh:T.InstancedMesh){
  return {mesh,count:0,state:instanceAttribute(4),path:instanceAttribute(4)};
}

/** Solid and guide share target transforms across housing swaps. */
export class Targets implements SkinTargets {
 private beat={value:0};
 private travel=new T.Vector3();private playerDirection=new T.Vector3();private inverseOrientation=new T.Quaternion();
 private faceByNote=Array.from({length:36},emptyFace);
 private practiceFaces=Array.from({length:32},()=>({x:0,y:0,z:0,index:0}));
 private practiceCount=0;
 private count=0;private tailCount=0;housing='';
 private near:ReturnType<typeof bodyBatch>;private far:ReturnType<typeof bodyBatch>;
 private halos:ReturnType<typeof glows>;private tails:T.InstancedMesh;
 private nearGuide:ReturnType<typeof guideBatch>;private farGuide:ReturnType<typeof guideBatch>;
 private lodByNote=new Uint8Array(36);
 private lodChangedAt=new Float64Array(36).fill(-Infinity);
 private course=new Uint8Array(36);private born=new Float64Array(36).fill(-100);private bounce=new Float32Array(36*3);private time=0;private head=new T.Vector3();private anchor=new T.Vector3();private color=new T.Color();
 private axis=new T.Vector3();private forward=new T.Vector3(0,0,1);private orientation=new T.Quaternion();
 private uniforms={clock:{value:0},pulse:{value:1},detail:{value:1},...lightingUniforms()};private effects:HitEffects;
 private rebounds=Array.from({length:8},()=>({born:-Infinity,origin:new T.Vector3(),velocity:new T.Vector3(),
   rotation:new T.Quaternion(),scale:1,tint:HAND_COLORS[0],index:-1,fxSlot:0}));
 private reboundCursor=0;
 private shadows:ReturnType<typeof floorShadows>;
 private quality:LookQuality='high';
 private scale=1;
 private meshes:T.InstancedMesh[];
 readonly additiveMeshes:T.Object3D[];
 constructor(private parent:T.Group){
  this.near=bodyBatch(instances(new T.BufferGeometry(),new T.MeshBasicMaterial(),capacity,parent));
  this.far=bodyBatch(instances(new T.BufferGeometry(),new T.MeshBasicMaterial(),capacity,parent));
  this.halos=glows(parent);
  this.nearGuide=guideBatch(instances(new T.BufferGeometry(),new T.MeshBasicMaterial(),capacity,parent));
  this.farGuide=guideBatch(instances(new T.BufferGeometry(),new T.MeshBasicMaterial(),capacity,parent));
  this.near.mesh.name='orb-housing';this.far.mesh.name='orb-housing-far';
  this.nearGuide.mesh.name='orb-face-light';this.farGuide.mesh.name='orb-face-light-far';
  this.tails=instances(new T.PlaneGeometry(.13,.9),additive('#fff',.13),32,parent);this.tails.name='orb-speed-tail';
  this.meshes=[this.near.mesh,this.far.mesh,this.nearGuide.mesh,this.farGuide.mesh,this.tails];
  for(const m of this.meshes)m.setColorAt(0,this.color.set('#ffffff'));
  this.shadows=floorShadows(parent);
  this.effects=new HitEffects(parent);this.additiveMeshes=[this.nearGuide.mesh,this.farGuide.mesh,this.tails,this.halos.mesh,...this.effects.additiveMeshes];this.setHousing('core');
 }
 setHousing(id:string){
  id=housingId(id);
  if(id===this.housing)return;
  const {geometry,farGeometry,opening:{radius,lip}}=createHousing(id);
  (this.near.mesh.material as T.Material).dispose();
  if(!this.housing)(this.far.mesh.material as T.Material).dispose();
  const material=coreMaterial(this.uniforms,radius,id);
  for(const batch of [this.near,this.far]){
    // Keep the streaming attributes alive when changing the housing.
    batch.mesh.geometry.deleteAttribute('orbState');
    batch.mesh.geometry.deleteAttribute('orbMotion');
    batch.mesh.geometry.dispose();
    batch.mesh.geometry=batch===this.near?geometry:farGeometry;
    batch.mesh.geometry.setAttribute('orbState',batch.state);
    batch.mesh.geometry.setAttribute('orbMotion',batch.motion);
    batch.mesh.material=material;
  }
  if(!this.housing){
    const material=coreGuideMaterial(this.uniforms,radius,lip+.0005,this.beat);
    for(const batch of [this.nearGuide,this.farGuide]){
      const guide=coreGuideGeometry(batch===this.farGuide);
      guide.setAttribute('orbState',batch.state);
      guide.setAttribute('guidePath',batch.path);
      batch.mesh.geometry.dispose();
      (batch.mesh.material as T.Material).dispose();
      batch.mesh.geometry=guide;
      batch.mesh.material=material;
    }
  }
  this.housing=id;
 }
 setFx(level:'low'|'mid'|'high'){this.effects.setFx(level);}
 setScale(scale:number){this.scale=scale;this.effects.setScale(scale);}
 setLabels(visible:boolean){this.effects.setLabels(visible);}
 reset(count:number){for(const r of this.rebounds)r.born=-Infinity;this.practiceCount=0;count=Math.max(36,count);this.faceByNote=Array.from({length:count},emptyFace);this.course=new Uint8Array(count);this.lodByNote=new Uint8Array(count);this.lodChangedAt=new Float64Array(count).fill(-Infinity);this.born=new Float64Array(count).fill(-100);this.bounce=new Float32Array(count*3);this.effects.reset();}
 recoil(index:number,time:number,out:Point3){
  const age=time-(this.born[index]??-100);
  if(this.course[index]||age<0||age>=.30){out.x=out.y=out.z=0;return;}
  const spring=1.8*Math.sin(age*30)*Math.exp(-age*13),o=index*3;
  out.x=this.bounce[o]*spring;out.y=this.bounce[o+1]*spring;out.z=this.bounce[o+2]*spring;
 }
 begin(time:number,phase:number,hx:number,hy:number,hz:number,ax=0,ay=1.6,az=0){
  this.practiceCount=0;this.beat.value=phase;this.time=time;this.uniforms.clock.value=time;this.uniforms.pulse.value=Math.pow(1-phase,3);this.head.set(hx,hy,hz);this.anchor.set(ax,ay,az);
  this.count=this.tailCount=this.near.count=this.far.count=this.nearGuide.count=this.farGuide.count=0;
  const look=getSceneLook(this.parent);
  this.quality=look.quality;this.uniforms.detail.value=this.quality==='low'?0:1;
  copyLighting(this.uniforms,look.lighting);
  (this.nearGuide.mesh.material as T.Material).blending=this.uniforms.nightAmount.value?T.AdditiveBlending:T.NormalBlending;
  this.halos.begin(this.quality!=='low');
  this.shadows.begin(phase,hx,hz);
 }
 private nearCoverage(index:number,distance:number){
  const old=this.lodByNote[index]; // 0 unseen, 1 near, 2 far
  const boundary=old===1?HOUSING_LOD_OUT:old===2?HOUSING_LOD_IN:(HOUSING_LOD_IN+HOUSING_LOD_OUT)/2;
  const lod=distance>boundary?2:1;
  this.lodByNote[index]=lod;
  if(old&&lod!==old)this.lodChangedAt[index]=this.time;
  const age=this.time-(this.lodChangedAt[index]??-Infinity);
  if(age>=lodBlendSeconds)return lod===1?1:0;
  const blend=T.MathUtils.smoothstep(age,0,lodBlendSeconds);
  return lod===1?blend:1-blend;
 }
 private putBody(batch:ReturnType<typeof bodyBatch>,fade:number,flash:number,gain:number,seed:number,ready:boolean,anticipation:number,coverage:number){
  const i=batch.count++;
  batch.state.setXYZW(i,fade,flash,gain,seed);
  batch.motion.setXYZ(i,ready?1:0,anticipation,coverage);
  batch.mesh.setMatrixAt(i,temp.matrix);
  batch.mesh.setColorAt(i,this.color);
 }
 put(index:number,n:PunchNote,x:number,y:number,z:number,_spawnAge:number,dx=0,dy=0,dz=1,practice=false,sizeScale=this.scale,arrivalZ?:number,speed=ORB_SPEED_MIN,aimEye=this.anchor.y){
  if(this.count>=capacity)return;
  const course=arrivalZ!==undefined;
  this.course[index]=Number(course);
  const radius=orbRadius(sizeScale);
  const face=this.faceByNote[index];
  if(face){face.tint=HAND_COLORS[n.hand==='L'?0:1];face.dir=n.dir;face.radius=radius;face.arrivalZ=arrivalZ;face.aimEye=aimEye;}
  if(course && this.born[index]>-100){
    for(const r of this.rebounds)if(r.index===index && r.born===this.born[index]){
      r.scale=sizeScale;r.tint=face.tint;
      strikeFaceAxis('core',n.dir,this.head.x-r.origin.x,this.head.y-r.origin.y,this.head.z-r.origin.z,this.axis);
      r.rotation.setFromUnitVectors(this.forward,this.axis);
      break;
    }
    return;
  }
  if(practice){
    const slot=this.practiceFaces[this.practiceCount++];
    slot.x=x;slot.y=y;slot.z=z;slot.index=index;
  }
  this.recoil(index,this.time,this.travel);
  const readyZ=z+this.travel.z;
  const strikeZ=arrivalZ??(dz>10?dz+SPAWN_Z:beatZ(.68,radius));
  const windowEdge=strikeZ+(windowStart(0)-beatZ(0));
  const ready=practice||(readyZ>=windowEdge-1e-9&&readyZ<=windowEnd(course?this.head.z:0)+1e-9);
  const anticipation=practice?0:T.MathUtils.smoothstep(z,windowEdge-.19*speed,windowEdge)*(1-T.MathUtils.smoothstep(z,windowEdge,strikeZ));
  const d=DIRECTIONS[n.dir],age=this.time-(this.born[index]??-100);
  x+=this.travel.x;y+=this.travel.y;z+=this.travel.z;
  // Course targets stay at full size near the head while a late hit is still possible.
  const distance=Math.hypot(x-this.head.x,y-this.head.y,z-this.head.z);
  const nearCoverage=this.nearCoverage(index,distance);
  const fade=course?1:Math.min(1,Math.max(0,(distance-.025)/(.125*sizeScale)));
  const scale=fade*sizeScale;
  const menuAccent=practice&&index===32?startOrbColor(this.parent):undefined;
  this.color.set(menuAccent??(practice?PALETTE.yellow:HAND_COLORS[n.hand==='L'?0:1]));
  this.count++;
  const flash=Math.max(0,1-age/.12),gain=Math.min(1,Math.max(.20,age/.20)),seed=(index*0.61803398875)%1;
  this.playerDirection.set(this.anchor.x-x,aimEye-y,this.anchor.z-(course?Math.min(z,strikeZ):z));
  strikeFaceAxis('core',n.dir,this.playerDirection.x,this.playerDirection.y,this.playerDirection.z,this.axis);
  if(menuAccent){
    this.axis.subVectors(this.head,temp.position.set(x,y,z)).normalize();
  }
  this.playerDirection.normalize();
  this.orientation.setFromUnitVectors(this.forward,this.axis);
  temp.position.set(x,y,z);temp.quaternion.copy(this.orientation);temp.scale.setScalar(scale);temp.updateMatrix();
  const materialSeed=menuAccent?-1:seed;
  if(nearCoverage>0)this.putBody(this.near,fade,flash,gain,materialSeed,ready,anticipation,nearCoverage);
  if(nearCoverage<1)this.putBody(this.far,fade,flash,gain,materialSeed,ready,anticipation,nearCoverage===0?1:-nearCoverage);
  if(!menuAccent){
    const guide=nearCoverage>=.5?this.nearGuide:this.farGuide,i=guide.count++;
    if(n.dir==='F')this.travel.copy(this.axis);
    else this.travel.set(-d[0],-d[1],-d[2]);
    const length=this.travel.dot(this.playerDirection)>.82?.225:.45;
    this.inverseOrientation.copy(this.orientation).invert();
    this.travel.applyQuaternion(this.inverseOrientation).multiplyScalar(length);
    guide.state.setXYZW(i,fade,flash,gain,seed);
    guide.path.setXYZW(i,this.travel.x,this.travel.y,this.travel.z,1-T.MathUtils.smoothstep(Math.abs(z-strikeZ),0,.08*speed));
    guide.mesh.setMatrixAt(i,temp.matrix);guide.mesh.setColorAt(i,this.color);
  }
  const front=coreFaceDepth(radius)+.006*scale,charge=(ready?1:.40)*fade*(.75+.25*this.uniforms.pulse.value);
  const width=radius*(ready?2.05:1.12);
  const cx=x+this.axis.x*front,cy=y+this.axis.y*front,cz=z+this.axis.z*front;
  const facing=Math.max(0,this.axis.dot(this.playerDirection));
  this.halos.put(cx,cy,cz,width,width,this.color,charge*(.11+.21*facing)*(ready?1.25:1),false,radius,true);
  const approach=radius*.82;
  this.travel.set(-d[0],-d[1],-d[2]);
  if(n.dir==='F')this.travel.copy(this.axis);
  if(!this.uniforms.nightAmount.value)this.halos.put(cx+this.travel.x*approach,cy+this.travel.y*approach,cz+this.travel.z*approach,
    width*.92,width*.92,this.color,.11*charge,false,radius,n.dir==='F');
  this.shadows.put(x,y,z,radius,radius,fade,this.color);
  if(this.quality==='high'&&!this.uniforms.nightAmount.value&&z<-3){this.axis.set(dx,dy,dz).normalize();const length=Math.min(2,(-z-3)/6)*scale,behind=.18*scale+.45*length;temp.position.set(x-this.axis.x*behind,y-this.axis.y*behind,z-this.axis.z*behind);temp.quaternion.setFromUnitVectors(T.Object3D.DEFAULT_UP,this.axis);temp.scale.set(scale,length,scale);temp.updateMatrix();this.tails.setMatrixAt(this.tailCount,temp.matrix);this.tails.setColorAt(this.tailCount++,this.color);}
 }
 private drawRebounds(){
  for(const r of this.rebounds){
    const age=this.time-r.born;
    if(age<0||age>=.35||this.near.count>=capacity)continue;
    const life=1-age/.35,scale=r.scale*(.22+.78*life);
    temp.position.copy(r.origin).addScaledVector(r.velocity,age);
    this.travel.subVectors(temp.position,this.head);
    if(this.travel.lengthSq()<.000001)this.travel.set(0,0,-1);
    const clearance=1+.20*scale;
    if(this.travel.lengthSq()<clearance*clearance)
      temp.position.copy(this.head).add(this.travel.setLength(clearance));
    temp.quaternion.copy(r.rotation);temp.rotateY(age*4);temp.rotateZ(age*2);
    temp.scale.setScalar(scale);temp.updateMatrix();this.color.set(r.tint);
    this.putBody(this.near,Math.min(1,life*3),0,1,0,false,0,1);
    // Keep the flash on the near shoulder of the moving shell, even when head
    // clearance moves the rendered contact away from its original judge position.
    this.travel.subVectors(this.head,temp.position).normalize().multiplyScalar(.17*scale);
    this.travel.x-=.073*scale*Math.sign(r.velocity.x);
    this.effects.moveDeflectContact(r.fxSlot,r.born,this.travel.add(temp.position),r.tint);
  }
 }
 end(){
  this.drawRebounds();
  this.near.mesh.count=this.near.count;this.far.mesh.count=this.far.count;
  this.nearGuide.mesh.count=this.nearGuide.count;this.farGuide.mesh.count=this.farGuide.count;this.tails.count=this.tailCount;
  for(const m of this.meshes){m.visible=m.count>0;if(m.visible){m.instanceMatrix.needsUpdate=true;m.instanceColor!.needsUpdate=true;}}
  if(this.nearGuide.count){this.nearGuide.path.needsUpdate=true;this.nearGuide.state.needsUpdate=true;}
  if(this.farGuide.count){this.farGuide.path.needsUpdate=true;this.farGuide.state.needsUpdate=true;}
  if(this.near.count){this.near.state.needsUpdate=true;this.near.motion.needsUpdate=true;}
  if(this.far.count){this.far.state.needsUpdate=true;this.far.motion.needsUpdate=true;}
  this.shadows.end();
 }
 hit(x:number,y:number,z:number,vx:number,vy:number,vz:number,hand:Hand,g:Grade,time:number,streak=0,labelOnly=false,tint?:string,index?:number){
  if(index===undefined&&!labelOnly){
    for(let i=0;i<this.practiceCount;i++){
      const slot=this.practiceFaces[i];
      if(Math.hypot(slot.x-x,slot.y-y,slot.z-z)<.002){index=slot.index;break;}
    }
  }
  const face=index===undefined?undefined:this.faceByNote[index];
  const aligned=face&&face.radius>0&&this.uniforms.nightAmount.value&&!labelOnly&&g!=='MISS';
  if(aligned){
    strikeFaceAxis('core',face.dir,this.anchor.x-x,(face.aimEye??this.anchor.y)-y,this.anchor.z-z,this.axis,
      face.arrivalZ===undefined?-Infinity:this.anchor.z-face.arrivalZ);
    const depth=coreFaceDepth(face.radius);
    x+=this.axis.x*depth;y+=this.axis.y*depth;z+=this.axis.z*depth;
  }
  this.effects.hit(x,y,z,vx,vy,vz,hand,g,time,streak,labelOnly,tint,true,aligned?this.axis:undefined);
 }
 deflect(index:number,vx:number,vy:number,vz:number,time:number,x=0,y=1.3,z=-1,metal=false,normal?:Point3,course=!!this.course[index]){
  this.born[index]=time;
  const impulse=.05*this.scale/(Math.hypot(vx,vy,vz)||1),o=index*3;
  this.bounce[o]=-vx*impulse;this.bounce[o+1]=-vy*impulse;this.bounce[o+2]=-vz*impulse;
  const fxSlot=this.effects.deflect(x,y,z,time,metal,normal);
  if(course){
    for(const previous of this.rebounds)if(previous.index===index)previous.born=-Infinity;
    const r=this.rebounds[this.reboundCursor++%this.rebounds.length],face=this.faceByNote[index];
    r.born=time;r.index=index;r.fxSlot=fxSlot;r.scale=face.radius/orbRadius(1)||this.scale;r.origin.set(x,y,z);
    this.axis.set(normal?.x??0,normal?.y??0,normal?.z??1).normalize();
    r.velocity.set(vx,vy,vz).normalize().reflect(this.axis);
    const side=Math.sign(x-this.head.x)||Math.sign(r.velocity.x)||1;
    r.velocity.set(r.velocity.x+side*1.05,Math.abs(r.velocity.y)+.48,-Math.abs(r.velocity.z)-1.25).normalize().multiplyScalar(4);
    strikeFaceAxis('core',face.dir,this.head.x-x,this.head.y-y,this.head.z-z,this.axis);
    r.rotation.setFromUnitVectors(this.forward,this.axis);r.tint=face.tint;
  }
 }
 update(time:number,camera:T.Camera){this.effects.update(time,camera);}
}
