import {glows} from '../../render/glow';
import {pbrGLSL} from '../../render/pbr';
import {copyLighting,getSceneLook,lightingUniforms} from '../../render/sceneLook';
import * as T from 'three';
import { toonMat,outlineMat } from '../../render/toon';
import { GRADES } from '../../game/judge';
import { PAD_RADIUS } from '../../game/punchLayout';
import type { Grade,Point3 } from '../../game/judge';
import type { HitImpact } from '../../game/hitImpact';
import type { Hand } from '../../game/types';
import { HAND_COLORS, instances, temp } from './common';
import { textGeometry } from '../../render/type3d';

const N=16;
const BOUNCES=8;
const PARTICLE_FADE_NEAR=.45,PARTICLE_FADE_FAR=.60;
const noise=(v:number)=>{const n=Math.sin(v*127.1+311.7)*43758.5453;return n-Math.floor(n);};

// Face and inverted outline share the same extruded letters. In a frontal view
// the rear cap of the face and the front cap of the outline are both back-culled.
function gradeGeometry(grade:Grade){
  const face=textGeometry(grade,.0525,.42),ink=new T.BufferGeometry();
  const normal=face.getAttribute('normal');
  const front:number[]=[],sides:number[]=[],rear:number[]=[];
  for(let i=0;i<normal.count;i+=3){
    const z=normal.getZ(i);
    const cap=z===normal.getZ(i+1)&&z===normal.getZ(i+2);
    const indices=cap&&z===1?front:cap&&z===-1?rear:sides;
    indices.push(i,i+1,i+2);
  }
  face.setIndex(front.concat(sides,rear));
  ink.setIndex(face.index);
  ink.setAttribute('position',face.getAttribute('position'));ink.setAttribute('normal',normal);
  return {face,ink,front:front.length,rear:rear.length};
}

const soft={
  scale:1,count:1,highlight:0,
  flashDiameter:.62,flashOpacity:.45,flashTime:.04,flashStart:.24/.62,
  rings:[1.22,1.55],ringWidth:.046,ringOpacity:[.46,.34],ringStart:.36,ringDecay:2.1,
  shards:[14,12,10,10],shardMin:.04,shardVar:[.03,.019],shardFront:.046,
  sparks:[20,16,12,12],sparkMin:.08,sparkVar:[.10,.055],sparkWidth:.0045,
};
const normal:typeof soft={
  scale:1,count:1,highlight:1,
  flashDiameter:.80,flashOpacity:.55,flashTime:.05,flashStart:.42,
  rings:[1.6,2.0],ringWidth:.067,ringOpacity:[.85,.85],ringStart:.555,ringDecay:1.42,
  shards:[16,14,12,12],shardMin:.06,shardVar:[.03,.024],shardFront:.060,
  sparks:[20,16,12,12],sparkMin:.12,sparkVar:[.10,.073],sparkWidth:.006,
};
const styles={soft,normal,strong:{...normal,scale:1.3,count:1.3}};
const impactStrengths=new WeakMap<T.Group,HitImpact>();
export function setImpactStrength(stage:T.Group,value:HitImpact){impactStrengths.set(stage,value);}
const punchTints=['#14caa3','#f45539'];

const masks={
  shard:'',
  flash:'pow(1.0 - smoothstep(0.0, 1.0, length(impactUV)), 1.35)',
  ring:`smoothstep(0.0, mix(0.22, 0.13, impact.z), ringBand) *
    (1.0 - smoothstep(mix(0.78, 0.87, impact.z), 1.0, ringBand))`,
  spark:`(1.0 - smoothstep(0.22, 1.0, abs(impactUV.y)))
    * (1.0 - smoothstep(0.10, 1.0, abs(impactUV.x)))`,
};
const shading={
  flash:'outgoingLight *= 2.8;',
  ring:`outgoingLight = mix(outgoingLight, vec3(0.90, 0.93, 0.96),
    (1.0 - smoothstep(0.13, 0.26, min(ringBand, 1.0 - ringBand))) * impact.z);`,
  spark:`outgoingLight = mix(outgoingLight, vec3(0.90, 0.93, 0.96), smoothstep(-0.72, 0.65, impactUV.y) * impact.z);
    outgoingLight *= 1.72;
    if (impact.y > .5) {
      float bevel = smoothstep(.15,.60,abs(impactUV.x));
      outgoingLight = mix(outgoingLight,vec3(.22,.28,.43),bevel*.88);
    }`,
  shard:'outgoingLight = surfaceLight(diffuseColor.rgb,normalize(shardNormal),normalize(cameraPosition-shardWorld),.78,.32,.94) + diffuseColor.rgb*(.16+.32*facetLight);',
};

// All three strengths share the same four instanced batches.
function particles(geometry:T.BufferGeometry,material:T.Material,count:number,parent:T.Group,kind:keyof typeof masks){
  const data=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('impactData',data);
  material.transparent=true;
  material.depthWrite=false;
  material.premultipliedAlpha=true;
  material.forceSinglePass=true;
  const compile=material.onBeforeCompile.bind(material),program=material.customProgramCacheKey();
  const lighting=lightingUniforms();
  const mask=masks[kind],facet=kind==='shard',ring=kind==='ring';
  material.customProgramCacheKey=()=>program+'-impact-'+kind;
  material.onBeforeCompile=(shader,renderer)=>{
    compile(shader,renderer);
    if(facet)Object.assign(shader.uniforms,lighting);
    const varying=facet?'varying vec3 shardNormal,shardWorld;varying float facetLight;\n':'varying vec2 impactUV;\n';
    shader.vertexShader='attribute vec3 impactData; varying vec3 impact;\n'+varying+
      (facet?'attribute float flashFacet;\n':'')+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nimpact = impactData;'+(facet?'\nfacetLight = flashFacet;shardNormal=mat3(modelMatrix*instanceMatrix)*normal;shardWorld=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;':'\nimpactUV = uv * 2.0 - 1.0;'));
    shader.fragmentShader=(facet?pbrGLSL:'')+'\nvarying vec3 impact;\n'+varying+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
      (ring?'float ringBand = (length(impactUV) - 1.0) / impact.y + 1.0;\n':'')+
      'diffuseColor.a *= impact.x;'+(mask?'\ndiffuseColor.a *= '+mask+';':'')+'\n'+shading[kind]+'\n#include <opaque_fragment>');
  };
  const mesh=instances(geometry,material,count,parent);
  if(facet)mesh.onBeforeRender=(_r,scene)=>copyLighting(lighting,getSceneLook(scene).lighting);
  return {mesh,data};
}

type ParticleBatch=ReturnType<typeof particles>;
function shardGeometry(){
  const polygon=new T.Shape();
  // The two tips are one unit apart. Include the extrusion in the maximum diagonal.
  polygon.moveTo(-.50,0);polygon.lineTo(-.10,-.39);polygon.lineTo(.50,0);
  polygon.lineTo(.16,.30);polygon.lineTo(-.30,.33);polygon.closePath();
  const depth=.06,fit=1/Math.hypot(1,depth);
  const shard=new T.ExtrudeGeometry(polygon,{depth,bevelEnabled:false}).translate(0,0,-depth/2).scale(fit,fit,fit);
  const points=shard.getAttribute('position'),normals=shard.getAttribute('normal'),highlight=new Float32Array(points.count);
  // Light one cut of the top of each shard. The other faces retain the hand colour.
  for(let i=0;i<points.count;i+=3){
    if(normals.getZ(i)>.9&&(points.getY(i)+points.getY(i+1)+points.getY(i+2))>.10)highlight.fill(1,i,i+3);
  }
  shard.setAttribute('flashFacet',new T.BufferAttribute(highlight,1));
  return shard;
}
function plateMaterial(){return new T.MeshBasicMaterial({color:'#fff',side:T.DoubleSide});}
function keepOutward(vector:T.Vector3,away:T.Vector3){
  return vector.addScaledVector(away,Math.max(0,-vector.dot(away)));
}

export class HitEffects {
  private born=new Float64Array(N).fill(-100);private positions=new Float32Array(N*3);private vectors=new Float32Array(N*3);private grades=new Uint8Array(N);private hands=new Uint8Array(N);private cursor=0;private streaks=new Uint8Array(N);private onlyLabels=new Uint8Array(N);
  private bounceNormals=new Float32Array(BOUNCES*3);
  private metalShards=new Uint8Array(N);private metalBounce=new Uint8Array(BOUNCES);
  private ringAxis=new Float32Array(N*3);private ringRotation=new T.Quaternion();
  private outward=new Float32Array(N*3);
  private halos:ReturnType<typeof glows>;
  private shards:ParticleBatch;private sparks:ParticleBatch;private flash:ParticleBatch;private waves:ParticleBatch;
  private labels:T.InstancedMesh[]=[];private labelInks:T.InstancedMesh[]=[];
  private labelCaps:{front:number;rear:number}[]=[];
  private frontal=new Uint8Array(GRADES.length);
  private bounceBorn=new Float64Array(BOUNCES).fill(-100);private bounceXYZ=new Float32Array(BOUNCES*3);private bounceAway=new Float32Array(BOUNCES*3);private bounceCursor=0;
  private eye=new T.Vector3(0,1.6,0);private origin=new T.Vector3();private away=new T.Vector3();private gravity=new T.Vector3();
  private vector=new T.Vector3();private direction=new T.Vector3();private zAxis=new T.Vector3(0,0,1);private quaternion=new T.Quaternion();private color=new T.Color();
  private cameraRotation=new T.Quaternion();private inverseCamera=new T.Quaternion();private screenVector=new T.Vector3();
  private white=new T.Color('#fff');private batches:ParticleBatch[];
  readonly additiveMeshes:T.Object3D[]=[];
  private orbScale=1;private scales=new Float32Array(N);private tints=new Array<string|undefined>(N);

  constructor(private parent:T.Group){
    this.halos=glows(parent);
    this.shards=particles(shardGeometry(),new T.MeshBasicMaterial({color:'#fff'}),N*Math.round(normal.shards[0]*styles.strong.count),parent,'shard');
    this.sparks=particles(new T.PlaneGeometry(1,1),plateMaterial(),N*Math.round(normal.sparks[0]*styles.strong.count)+BOUNCES*7,parent,'spark');
    this.flash=particles(new T.PlaneGeometry(1,1),plateMaterial(),N,parent,'flash');
    this.waves=particles(new T.PlaneGeometry(1,1),plateMaterial(),N*2,parent,'ring');
    this.shards.mesh.name='impact-shards';this.sparks.mesh.name='impact-sparks';this.flash.mesh.name='impact-core';this.waves.mesh.name='impact-rings';
    this.batches=[this.shards,this.sparks,this.flash,this.waves];
    for(const {mesh} of this.batches)for(let i=0;i<mesh.instanceMatrix.count;i++)mesh.setColorAt(i,this.white);
    for(let g=0;g<5;g++){
      const geo=gradeGeometry(GRADES[g]);this.labelCaps.push({front:geo.front,rear:geo.rear});
      this.labels.push(instances(geo.face,toonMat(g===0?'#ffd66b':g===4?'#ff7a59':'#fff7e8',{steps:3,emissive:'#fff7e8',emissiveIntensity:.18}),N,parent));
      this.labelInks.push(instances(geo.ink,outlineMat(.00045,'#2b2f4a'),N,parent));
    }
  }

  reset(){this.born.fill(-100);this.bounceBorn.fill(-100);}
  setScale(scale:number){this.orbScale=scale;}
  /** The screen HUD draws its own grade window; the 3D grade words are only for other UI themes. */
  private labelsEnabled=true;
  setLabels(visible:boolean){this.labelsEnabled=visible;}
  private rememberAway(x:number,y:number,z:number,output:Float32Array,offset:number){
    this.away.set(x,y,z).sub(this.eye);
    if(this.away.lengthSq()<1e-6)this.away.set(0,0,-1);
    this.away.normalize().toArray(output,offset);
  }
  deflect(x:number,y:number,z:number,time:number,metal=false,normal?:Point3){
    const i=this.bounceCursor++%BOUNCES,o=i*3;
    this.vector.set(normal?.x??0,normal?.y??0,normal?.z??1).normalize().toArray(this.bounceNormals,o);
    this.metalBounce[i]=Number(metal);this.bounceBorn[i]=time;this.bounceXYZ[o]=x;this.bounceXYZ[o+1]=y;this.bounceXYZ[o+2]=z;
    this.rememberAway(x,y,z,this.bounceAway,o);
  }
  hit(x:number,y:number,z:number,vx:number,vy:number,vz:number,hand:Hand,g:Grade,time:number,streak=0,labelOnly=false,tint?:string,core=false,axis?:T.Vector3){
    const i=this.cursor++%N,o=i*3;
    this.ringAxis[o]=axis?.x??0;this.ringAxis[o+1]=axis?.y??0;this.ringAxis[o+2]=axis?.z??0;
    this.metalShards[i]=Number(core);this.born[i]=time;this.scales[i]=this.orbScale;this.tints[i]=tint;this.streaks[i]=streak;this.onlyLabels[i]=labelOnly?1:0;
    this.positions[o]=x;this.positions[o+1]=y;this.positions[o+2]=z;
    this.rememberAway(x,y,z,this.outward,o);
    const length=Math.hypot(vx,vy,vz)||1;
    this.vectors[o]=vx/length;this.vectors[o+1]=vy/length;this.vectors[o+2]=vz/length;
    this.grades[i]=GRADES.indexOf(g);this.hands[i]=hand==='L'?0:1;
  }
  private write(batch:ParticleBatch,alpha:number,shape=0,highlight=0){
    const {mesh,data}=batch;
    const i=mesh.count++;
    temp.updateMatrix();mesh.setMatrixAt(i,temp.matrix);mesh.setColorAt(i,this.color);data.setXYZ(i,alpha,shape,highlight);
  }
  private nearFade(extent:number){
    return T.MathUtils.smoothstep(this.eye.distanceTo(temp.position)-extent,PARTICLE_FADE_NEAR,PARTICLE_FADE_FAR);
  }
  private spark(width:number,length:number,opacity:number,highlight=0,metal=false){
    const alpha=opacity*this.nearFade(Math.hypot(width,length)*.5);
    if(alpha<.003)return;
    this.screenVector.copy(this.vector).applyQuaternion(this.inverseCamera);
    temp.quaternion.copy(this.cameraRotation);temp.rotateZ(Math.atan2(-this.screenVector.x,this.screenVector.y));
    temp.scale.set(width,length,1);
    this.write(this.sparks,alpha,Number(metal),highlight);
  }
  private burst(i:number,age:number,overlapGain:number,style:typeof normal){
    const o=i*3,grade=this.grades[i],perfect=grade===0,great=grade===1,variation=i*37;
    const tint=this.tints[i]??(style.highlight&&!this.metalShards[i]?punchTints:HAND_COLORS)[this.hands[i]];
    this.origin.fromArray(this.positions,o);
    this.away.fromArray(this.outward,o);
    this.direction.fromArray(this.vectors,o);
    keepOutward(this.direction,this.away);
    if(this.direction.lengthSq()<.01)this.direction.copy(this.away);
    this.direction.normalize();
    this.quaternion.setFromUnitVectors(this.zAxis,this.direction);
    // Gravity may pull toward a low head after a high hit. Keep its outward component only.
    keepOutward(this.gravity.set(0,-1,0),this.away);

    const strength=perfect?1:great?.87:grade===2?.69:.54;
    const diameter=2*PAD_RADIUS*this.scales[i]*style.scale;
    const distance=this.eye.distanceTo(this.origin);
    const visualScale=Math.min(1,distance/.68);
    const streakBoost=1+Math.min(3,Math.floor(this.streaks[i]/3))*.06;
    if(age<.4)for(let j=0;j<Math.round(style.shards[grade]*style.count);j++){
      const angle=j*2.39996,fan=.45+noise(variation+j)*1.2;
      const speed=(.7+noise(j*7+i)*1.3)*strength*streakBoost;
      this.vector.set(Math.sin(fan)*Math.cos(angle),Math.sin(fan)*Math.sin(angle),.48+Math.cos(fan)).applyQuaternion(this.quaternion);
      keepOutward(this.vector,this.away).normalize();
      temp.position.copy(this.origin).addScaledVector(this.vector,style.shardFront+speed*age).addScaledVector(this.gravity,2.3*age*age);
      const size=(style.shardMin+style.shardVar[perfect?0:1]*noise(j+variation)*Math.max(0,1-age/.4))*style.scale;
      const alpha=this.nearFade(size*.5)*(.88*strength)*Math.min(1,(.4-age)/.13);
      if(alpha<.003)continue;
      temp.rotation.set(.7*j+age*(8+j*.5),j+age*7,.3*j+age*11);
      temp.scale.setScalar(size);
      this.color.set(this.metalShards[i]&&j%4===0?(j%8?'#a3b1d0':'#dce8f5'):style.highlight||j%4?tint:'#fff0c4');
      this.write(this.shards,alpha,0,style.highlight);
    }
    if(age<style.flashTime){
      const p=age/style.flashTime,size=diameter*style.flashDiameter*(style.flashStart+(1-style.flashStart)*p)*strength*visualScale;
      temp.position.copy(this.origin).addScaledVector(this.away,.065);
      temp.quaternion.copy(this.cameraRotation);
      temp.scale.set(size,size,1);
      this.color.set(tint).lerp(this.white,this.metalShards[i]?.59:.90);
      const opacity=style.flashOpacity*strength*(1-p)**1.45*overlapGain;
      // Split the existing flash opacity and diameter between the core and a Gaussian shoulder.
      this.write(this.flash,opacity*.84);
      this.halos.put(temp.position.x,temp.position.y,temp.position.z,size*.50,size*.50,this.color,opacity*.16);
    }
    for(let j=0;j<(perfect?2:1);j++){
      const p=(age-j*.018)/(j?.146:.136);
      if(p<0||p>=1)continue;
      // Share one feathered annulus shader while keeping thickness in world metres.
      const size=diameter*style.rings[j]*(style.ringStart+(1-style.ringStart)*p)*strength*visualScale;
      const width=Math.min(diameter*style.ringWidth,size*.22);
      this.vector.fromArray(this.ringAxis,o);
      if(this.vector.lengthSq()>.5){
        temp.position.copy(this.origin);
        temp.quaternion.copy(this.ringRotation.setFromUnitVectors(this.zAxis,this.vector));
      }else{
        temp.position.copy(this.origin).addScaledVector(this.away,.073+(j?(style.highlight?.075:.065):0)+p*.14);
        temp.quaternion.copy(this.quaternion);
      }
      temp.scale.set(size,size,1);
      this.color.set(j&&!style.highlight&&!this.metalShards[i]?'#ffd66b':tint).lerp(this.white,style.highlight?.06:.20);
      const alpha=style.ringOpacity[j]*strength*(1-p)**style.ringDecay*overlapGain;
      if(alpha>=.003)this.write(this.waves,alpha,2*width/Math.max(size,.0001),style.highlight);
    }
    if(age<.20)for(let j=0;j<Math.round(style.sparks[grade]*style.count);j++){
      const angle=j*2.39996,fan=.17+noise(j+variation)*.66,travel=.04+age*(1.7+noise(j*3+variation)*2.65)*strength*streakBoost;
      this.vector.set(Math.cos(angle)*Math.sin(fan),Math.sin(angle)*Math.sin(fan),Math.cos(fan)).applyQuaternion(this.quaternion);
      keepOutward(this.vector,this.away).normalize();
      temp.position.copy(this.origin).addScaledVector(this.vector,travel).addScaledVector(this.gravity,1.05*age*age);
      this.color.set(this.metalShards[i]||style.highlight||j%3?tint:'#ffdc81').lerp(this.white,style.highlight?.10:.28);
      this.spark(style.sparkWidth*style.scale,(style.sparkMin+style.sparkVar[perfect?0:1]*noise(j*9+variation))*style.scale,
        .76*strength*(1-age/.20)**1.45*overlapGain,style.highlight);
    }
  }
  update(time:number,camera:T.Camera){
    camera.getWorldPosition(this.eye);this.parent.worldToLocal(this.eye);
    camera.getWorldQuaternion(this.cameraRotation);this.inverseCamera.copy(this.cameraRotation).invert();
    for(const {mesh} of this.batches)mesh.count=0;
    for(const m of this.labels)m.count=0;
    for(const m of this.labelInks)m.count=0;
    this.frontal.fill(1);
    let punchLabel=-1,bodyLabel=-1,activeBursts=0;
    for(let i=0;i<N;i++){
      const age=time-this.born[i];
      if(age<0||age>.7)continue;
      if(this.onlyLabels[i]){
        if(bodyLabel<0||this.born[i]>this.born[bodyLabel])bodyLabel=i;
      }else{
        if(!this.tints[i]&&(punchLabel<0||this.born[i]>this.born[punchLabel]))punchLabel=i;
        if(this.grades[i]!==4&&age<.20)activeBursts++;
      }
    }
    const overlapGain=1/Math.max(1,activeBursts),style=styles[impactStrengths.get(this.parent)??'normal'];
    for(let i=0;i<N;i++){
      const age=time-this.born[i];
      if(age<0||age>.7)continue;
      if(this.grades[i]!==4&&!this.onlyLabels[i])this.burst(i,age,overlapGain,style);
      if(this.labelsEnabled&&(i===punchLabel||i===bodyLabel)){
        const grade=this.grades[i],label=this.labels[grade],ink=this.labelInks[grade];
        const pop=age<.12?Math.sin(Math.min(1,age/.08)*Math.PI/2)*(1+.22*Math.sin(age/.12*Math.PI)):1,fade=Math.min(1,(.7-age)/.18);
        temp.position.set(this.eye.x,this.eye.y+(this.onlyLabels[i]?-.35:.18)+age*.10,this.eye.z-(this.onlyLabels[i]?.8:1.1));
        temp.quaternion.copy(camera.quaternion);temp.scale.setScalar(Math.min(1,pop)*fade);temp.updateMatrix();
        this.direction.set(0,0,1).applyQuaternion(temp.quaternion);
        if(this.vector.subVectors(this.eye,temp.position).dot(this.direction)<.12)this.frontal[grade]=0;
        label.setMatrixAt(label.count++,temp.matrix);ink.setMatrixAt(ink.count++,temp.matrix);
      }
    }
    for(let i=0;i<BOUNCES;i++){
      const age=time-this.bounceBorn[i],o=i*3;
      if(age<0||age>=.16)continue;
      this.origin.fromArray(this.bounceXYZ,o);this.away.fromArray(this.bounceAway,o);
      this.direction.fromArray(this.bounceNormals,o);
      this.quaternion.setFromUnitVectors(this.zAxis,this.direction);
      const metal=!!this.metalBounce[i];
      if(metal&&age<.065){
        temp.position.copy(this.origin).addScaledVector(this.direction,.02);
        this.color.set('#fff0c5');
        for(let j=0;j<2;j++){
          this.vector.set(j?-.4:1,j?1:.4,0).applyQuaternion(this.cameraRotation);
          this.spark(.021,j?.064:.093,1-age/.075,1,true);
        }
      }
      for(let j=0;j<5;j++){
        const angle=j*2.39996,dy=noise(i*5+j)*1.5-.5;
        this.vector.set(Math.cos(angle),dy,Math.sin(angle));
        if(this.metalBounce[i]){
          this.vector.set(Math.cos(angle),Math.sin(angle),.3+.6*noise(i+j)).normalize().applyQuaternion(this.quaternion);
          temp.position.copy(this.origin).addScaledVector(this.direction,.015).addScaledVector(this.vector,.032+age*1.55);
        }else{
          keepOutward(this.vector,this.away).normalize();
          temp.position.copy(this.origin).addScaledVector(this.vector,.023+age*.7);
        }
        this.color.set(metal?(j%2?'#ffb95c':'#d6ebff'):'#ffe198');
        this.spark(metal?.016:.004,metal?.105:.08,(metal?1:.64)*(1-age/.16)**1.7,Number(metal),metal);
      }
    }
    for(const {mesh,data} of this.batches){
      mesh.visible=mesh.count>0;
      if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;data.needsUpdate=true;}
    }
    for(let i=0;i<this.labels.length;i++){
      const label=this.labels[i],ink=this.labelInks[i];
      label.visible=ink.visible=label.count>0;
      if(label.visible){
        const caps=this.labelCaps[i],count=label.geometry.index!.count,frontal=this.frontal[i];
        label.geometry.setDrawRange(0,count-frontal*caps.rear);
        ink.geometry.setDrawRange(frontal*caps.front,count-frontal*caps.front);
        label.instanceMatrix.needsUpdate=true;ink.instanceMatrix.needsUpdate=true;
      }
    }
  }
}
