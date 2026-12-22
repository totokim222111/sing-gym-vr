import {glows} from '../../render/glow';
import {pbrGLSL} from '../../render/pbr';
import {copyLighting,getSceneLook,lightingUniforms} from '../../render/sceneLook';
import * as T from 'three';
import { toonMat,outlineMat } from '../../render/toon';
import { GRADES } from '../../game/judge';
import { PAD_RADIUS } from '../../game/punchLayout';
import type { Grade,Point3 } from '../../game/judge';
import type { FxLevel } from '../../game/events';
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
  flashDiameter:.62,flashOpacity:.72,flashTime:.055,flashStart:.24/.62,
  rings:[1.22,1.55],ringWidth:.024,ringOpacity:[.56,.22],ringStart:.36,ringDecay:1.8,
  shards:[7,7,6,6],shardMin:.033,shardVar:[.03,.019],shardFront:.046,
  sparks:[7,6,5,4],sparkMin:.07,sparkVar:[.055,.04],sparkWidth:.006,
};
const normal:typeof soft={
  scale:1,count:1,highlight:1,
  flashDiameter:.88,flashOpacity:.98,flashTime:.067,flashStart:.42,
  rings:[1.32,1.64],ringWidth:.034,ringOpacity:[.94,.34],ringStart:.555,ringDecay:1.15,
  shards:[9,8,7,6],shardMin:.045,shardVar:[.03,.024],shardFront:.060,
  sparks:[7,6,5,4],sparkMin:.085,sparkVar:[.068,.049],sparkWidth:.009,
};
const styles={soft,normal,strong:{...normal,scale:1.3,count:1.3}};
const impactStrengths=new WeakMap<T.Group,HitImpact>();
export function setImpactStrength(stage:T.Group,value:HitImpact){impactStrengths.set(stage,value);}
// Object skins receive subsequent settings events. On construction use the
// same URL override and saved profile used for the first rendered HUD frame.
function initialFxLevel():FxLevel{
  if(typeof window==='undefined')return 'high';
  const query=new URLSearchParams(window.location.search).get('fx');
  if(query==='low'||query==='mid'||query==='high')return query;
  try{
    const saved=JSON.parse(window.localStorage.getItem('vrgym.profile')??'{}')?.fx;
    if(saved==='low'||saved==='mid')return saved;
  }catch{/* A fresh or inaccessible profile uses the high tier. */}
  return 'high';
}
const punchTints=[new T.Color('#14caa3'),new T.Color('#f45539')];

const masks={
  shard:'',
  flash:'pow(1.0 - smoothstep(0.0, 1.0, length(impactUV)), 1.35)',
  ring:`smoothstep(0.0, mix(0.22, 0.13, impact.z), ringBand) *
    (1.0 - smoothstep(mix(0.78, 0.87, impact.z), 1.0, ringBand))`,
  spark:`(1.0 - smoothstep(0.22, 1.0, abs(impactUV.y)))
    * (1.0 - smoothstep(0.10, 1.0, abs(impactUV.x)))`,
};
const shading={
  flash:`float r=length(impactUV);
    outgoingLight=diffuseColor.rgb*(1.5+1.65*exp(-5.*r*r))+vec3(.88,.83,.74)*exp(-29.*r*r);`,
  ring:`float crest=1.0-smoothstep(0.08,0.45,abs(ringBand-0.5));
    outgoingLight=diffuseColor.rgb*(1.12+0.78*crest*impact.z);`,
  spark:`outgoingLight = mix(outgoingLight, vec3(0.90, 0.93, 0.96), smoothstep(-0.72, 0.65, impactUV.y) * impact.z);
    outgoingLight *= 1.72;
    if (impact.y > .5) {
      float bevel = smoothstep(.15,.60,abs(impactUV.x));
      outgoingLight = mix(outgoingLight,vec3(.22,.28,.43),bevel*.88);
    }`,
  shard:`vec3 v=normalize(cameraPosition-shardWorld),n=normalize(shardNormal);
    vec3 alloy=mix(vec3(.19,.23,.29),diffuseColor.rgb*.72,min(1.,facetLight)*.87);
    vec3 r=reflect(-v,n);
    float card=exp(-8.*abs(r.y-.63+.25*r.x));
    outgoingLight=surfaceLight(alloy,n,v,.97,.28,.92)+alloy*(.06+.66*card)
      +diffuseColor.rgb*(.055+.31*pow(1.-abs(dot(n,v)),3.));
    outgoingLight+=diffuseColor.rgb*(facetLight>1.5?1.45:facetLight*.52);`,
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
  const depth=.25,fit=1/Math.hypot(1,depth);
  const shard=new T.ExtrudeGeometry(polygon,{depth,bevelEnabled:true,bevelSize:.055,bevelThickness:.045,bevelSegments:1}).translate(0,0,-depth/2).scale(fit,fit,fit);
  const points=shard.getAttribute('position'),normals=shard.getAttribute('normal'),highlight=new Float32Array(points.count);
  // Leave a steel face and tint the fracture faces and bevels on both sides.
  for(let i=0;i<points.count;i+=3){
    if(Math.abs(normals.getZ(i))<.90)highlight.fill(2,i,i+3);
    else if(points.getY(i)+points.getY(i+1)+points.getY(i+2)>-.08)highlight.fill(1,i,i+3);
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
  private bounceTints=new Array<string|undefined>(BOUNCES);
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
  private fx=initialFxLevel();
  setFx(level:FxLevel){this.fx=level;}
  private orbScale=1;private scales=new Float32Array(N);
  /** How hard each hit landed, 0 for a tap (2 m/s) to 1 for a full punch (9 m/s). An ordinary punch is the middle. */
  private forces=new Float32Array(N);private tints=new Array<string|undefined>(N);

  constructor(private parent:T.Group){
    this.halos=glows(parent);
    this.shards=particles(shardGeometry(),new T.MeshBasicMaterial({color:'#fff'}),N*Math.round(normal.shards[0]*styles.strong.count),parent,'shard');
    this.sparks=particles(new T.PlaneGeometry(1,1),plateMaterial(),N*Math.round(normal.sparks[0]*styles.strong.count)+BOUNCES*7,parent,'spark');
    this.flash=particles(new T.PlaneGeometry(1,1),plateMaterial(),N,parent,'flash');
    this.waves=particles(new T.PlaneGeometry(1,1),plateMaterial(),N*2+BOUNCES,parent,'ring');
    this.flash.mesh.material.blending=T.AdditiveBlending;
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
    const i=this.bounceCursor++%BOUNCES,o=i*3;this.bounceTints[i]=undefined;
    this.vector.set(normal?.x??0,normal?.y??0,normal?.z??1).normalize().toArray(this.bounceNormals,o);
    this.metalBounce[i]=Number(metal);this.bounceBorn[i]=time;this.bounceXYZ[o]=x;this.bounceXYZ[o+1]=y;this.bounceXYZ[o+2]=z;
    this.rememberAway(x,y,z,this.bounceAway,o);
    return i;
  }
  moveDeflectContact(i:number,born:number,p:T.Vector3,tint:string){
    if(this.bounceBorn[i]!==born)return;
    p.toArray(this.bounceXYZ,3*i);this.bounceTints[i]=tint;
  }
  hit(x:number,y:number,z:number,vx:number,vy:number,vz:number,hand:Hand,g:Grade,time:number,streak=0,labelOnly=false,tint?:string,core=false,axis?:T.Vector3){
    const i=this.cursor++%N,o=i*3;
    this.ringAxis[o]=axis?.x??0;this.ringAxis[o+1]=axis?.y??0;this.ringAxis[o+2]=axis?.z??0;
    this.metalShards[i]=Number(core);this.born[i]=time;this.scales[i]=this.orbScale;this.tints[i]=tint;this.streaks[i]=streak;this.onlyLabels[i]=labelOnly?1:0;
    this.positions[o]=x;this.positions[o+1]=y;this.positions[o+2]=z;
    this.rememberAway(x,y,z,this.outward,o);
    const length=Math.hypot(vx,vy,vz)||1;
    this.forces[i]=T.MathUtils.smoothstep(length,2,9);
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
    const hand=this.hands[i],tint=this.tints[i];
    this.color.set(tint??HAND_COLORS[hand]);
    if(tint===undefined)this.color.lerp(punchTints[hand],style.highlight&&!this.metalShards[i]?1:.58);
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
    // The blow sets how far and how bright the hit bursts; the timing grade keeps its share in `strength`.
    const force=this.forces[i],reach=.76+.48*force,drive=.55+.90*force;
    if(age<.25)for(let j=0;j<Math.min(this.fx==='low'?6:this.fx==='mid'?8:10,Math.round(style.shards[grade]*style.count));j++){
      const angle=j*2.39996,fan=.45+noise(variation+j)*1.2;
      const speed=(.7+noise(j*7+i)*1.3)*strength*streakBoost*drive;
      this.vector.set(Math.sin(fan)*Math.cos(angle),Math.sin(fan)*Math.sin(angle),.48+Math.cos(fan)).applyQuaternion(this.quaternion);
      keepOutward(this.vector,this.away).normalize();
      temp.position.copy(this.origin).addScaledVector(this.vector,style.shardFront+speed*age).addScaledVector(this.gravity,2.3*age*age);
      const size=(style.shardMin+style.shardVar[perfect?0:1]*noise(j+variation)*Math.max(0,1-age/.25))*style.scale*(.84+.32*force);
      const alpha=this.nearFade(size*.5)*(.88*strength)*Math.min(1,(.25-age)/.09);
      if(alpha<.003)continue;
      temp.rotation.set(.7*j+age*(8+j*.5),j+age*7,.3*j+age*11);
      temp.scale.setScalar(size);
      this.write(this.shards,alpha,0,style.highlight);
    }
    if(age<style.flashTime){
      const p=age/style.flashTime,size=diameter*style.flashDiameter*(style.flashStart+(1-style.flashStart)*p)*strength*visualScale*reach;
      temp.position.copy(this.origin).addScaledVector(this.away,.065);
      temp.quaternion.copy(this.cameraRotation);
      temp.scale.set(size,size,1);
      const opacity=Math.min(1,style.flashOpacity*strength*(.66+.68*force))*(1-p*p)*overlapGain*this.nearFade(size*.5);
      if(opacity>=.003)this.write(this.flash,opacity*(this.fx==='low'?.60:.93));
      if(this.fx!=='low')this.halos.put(temp.position.x,temp.position.y,temp.position.z,size*.58,size*.58,this.color,opacity*.21);
    }
    if(age<.18){
      this.vector.fromArray(this.ringAxis,o);
      temp.position.copy(this.origin);
      if(this.vector.lengthSq()>.5)temp.quaternion.copy(this.ringRotation.setFromUnitVectors(this.zAxis,this.vector));
      else temp.quaternion.copy(this.cameraRotation);
      for(let j=0;j<(this.fx==='low'?1:2);j++){
        const p=age/(j?.18:.15);
        if(p>=1)continue;
        const size=diameter*style.rings[j]*(style.ringStart+(1-style.ringStart)*p)*strength*visualScale*reach;
        const width=Math.min(diameter*style.ringWidth*(j?1.65:1),size*.22);
        const alpha=Math.min(1,style.ringOpacity[j]*strength*(.40+1.2*force))*(1-p)**style.ringDecay*overlapGain;
        temp.scale.set(size,size,1);
        if(alpha>=.003)this.write(this.waves,alpha,2*width/Math.max(size,.0001),j?0:style.highlight);
      }
    }
    const rays=Math.min(this.fx==='low'?0:this.fx==='mid'?5:8,Math.round(style.sparks[grade]*style.count));
    this.color.lerp(this.white,.08);
    if(age<.16)for(let j=0;j<rays;j++){
      const angle=(j+.20*noise(j+variation))*Math.PI*2/rays+variation;
      const travel=.042+age*(1.5+noise(j*3+variation)*1.4)*strength*streakBoost*drive;
      this.vector.set(Math.cos(angle),Math.sin(angle),-.42).applyQuaternion(this.cameraRotation);
      keepOutward(this.vector,this.away).normalize();
      temp.position.copy(this.origin).addScaledVector(this.away,.035).addScaledVector(this.vector,travel);
      this.spark(style.sparkWidth*style.scale,(style.sparkMin+style.sparkVar[perfect?0:1]*noise(j*9+variation))*style.scale*reach,
        .94*strength*(1-age/.16)**1.15*overlapGain,style.highlight);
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
      if(age<.12){
        const p=age/.12,size=.09+.18*p;
        temp.position.copy(this.origin);temp.quaternion.copy(this.cameraRotation);temp.rotateY(.48);temp.scale.set(size,size,1);
        this.color.set(this.bounceTints[i]??'#a2b4ca');this.write(this.waves,1-p,.082,1);
      }
      if(metal&&age<.065){
        temp.position.copy(this.origin).addScaledVector(this.direction,.02);
        this.color.set(this.bounceTints[i]??'#fff0c5').lerp(this.white,.22);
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
        this.color.set(metal?(j%2?(this.bounceTints[i]??'#ffb95c'):'#d6ebff'):'#ffe198');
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
