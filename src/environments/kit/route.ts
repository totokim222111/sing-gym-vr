import {viewBatch} from './viewBatches';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {imageAsset} from './assets';
import {finish,fogGLSL,fogUniforms} from './core';
import type {EnvironmentPart} from './core';
import type {EnvironmentSettings} from '../types';
import {lightingUniforms,lookNormalGLSL,paintedLightingGLSL} from '../../render/sceneLook';
import {alloyGLSL,canopyGLSL} from './surfaces';
import type {canopyLight} from './surfaces';

export interface Placement {
  model:string; x:number; y:number; z:number; yaw?:number; scale?:number;
  /** Footprint radii in metres, aligned with the prototype. */
  contact?:readonly [number,number];
  /** Share the distant prototype for repeated fine details in a headset. */
  compact?:boolean;
}
/** One station on each side; all distances are positive metres forward. */
export function pairedRow(first:number,last:number,step:number,place:(distance:number,side:number,index:number)=>Placement[]):Placement[]{
  if(step<=0)throw new Error('station spacing must be positive');
  const row:Placement[]=[];
  for(let d=first,i=0;d<=last;d+=step,i++)for(const side of [-1,1])row.push(...place(d,side,i));
  return row;
}

export function contactShadows(places:Pick<Placement,'x'|'y'|'z'|'yaw'|'contact'|'scale'>[]){
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:`varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 q;void main(){float s=max(0.,1.-dot(q,q));gl_FragColor=vec4(.024,.027,.032,s*s*.39);${finish}}`});
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),material,places.length);
  const pose=new T.Object3D();places.forEach((p,i)=>{
    pose.position.set(p.x,p.y+.012,p.z);pose.rotation.y=p.yaw??0;
    pose.scale.set(p.contact![0],1,p.contact![1]).multiplyScalar(p.scale??1);
    pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
  });
  mesh.name='baked-contact-footprints';return mesh;
}
export function surfaceAtlas(){
  const surface=imageAsset('environments/kit/surface-atlas.webp');surface.texture.colorSpace=T.NoColorSpace;
  return surface;
}
type RouteFinish = {metal:true} | {canopy:ReturnType<typeof canopyLight>}
  | {nightFinish:string; nightHaze:string};
export function routeProps(id:string,settings:EnvironmentSettings,places:Placement[],detailDistance=27,surface=surfaceAtlas(),style?:RouteFinish):EnvironmentPart{
  const object=new T.Group(),pose=new T.Object3D(),groups=new Map<string,Placement[]>();
  for(const p of places){
    const key=p.model+(p.compact||Math.hypot(p.x,p.z)>detailDistance?'_far':'');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(p);
  }
  const canopy=style&&'canopy' in style?style.canopy:undefined;
  const metal=style&&'metal' in style;
  const night=style&&'nightFinish' in style?style:undefined;
  const alloy=style&&'metal' in style?alloyGLSL:'';
  const mat=new T.ShaderMaterial({vertexColors:true,uniforms:{surfaceAtlas:{value:surface.texture},...lightingUniforms(settings.lighting),...fogUniforms(settings),...canopy?.uniforms},
    vertexShader:`${lookNormalGLSL}
    varying vec3 vWorld,vNormal,base,local;varying vec2 response;
    void main(){vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);vWorld=w.xyz;
      vNormal=lookNormal(mat3(modelMatrix*instanceMatrix),normal);base=color;response=uv;local=position;
      gl_Position=projectionMatrix*viewMatrix*w;}`,
    fragmentShader:`${fogGLSL}${paintedLightingGLSL}${alloy}${canopy?canopyGLSL:''}
    varying vec3 base,local;varying vec2 response;uniform sampler2D surfaceAtlas;
    void main(){vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
      float rough=response.x;
      vec2 coords=vec2(local.x+local.z,local.y+.73*local.z);
      vec2 tile=vec2(rough>.74&&rough<.87?1.:0.,rough>.70?1.:0.);
      vec2 tiled=fract(coords*.91)*.49+tile*.5+.005;
      vec3 grain=textureGrad(surfaceAtlas,tiled,dFdx(coords)*.45,dFdy(coords)*.45).rgb*2.;
      vec3 normalDetail=normalize(n+(.09*(grain.r-1.))*vec3(.3,.7,.4));
      vec3 pigment=base*mix(vec3(1.),grain,${metal?'.36':'.78'});
      vec3 lit=${metal?'alloyLight(pigment,normalDetail,v,rough)':`paintedLight(pigment,normalDetail,v,1.,(1.-rough)*.58)
        +lookSky*(1.-rough)*(.014+.075*pow(1.-max(0.,dot(n,v)),3.))`};
      ${canopy?'lit*=canopyLightAt(vWorld);':''}
      ${night?`if(landscapeAmount>.5){${night.nightFinish}}`:''}
      gl_FragColor=vec4(aerial(mix(lit,base*1.25,response.y)),1.);${finish}}`});
  if(night)mat.defines.AUTHORED_NIGHT=1;
  const batches=new Map<string,T.InstancedMesh>();
  for(const [name,items] of groups){
    const mesh=new T.InstancedMesh(new T.BufferGeometry(),mat,items.length);
    items.forEach((p,i)=>{
      pose.position.set(p.x,p.y,p.z);pose.rotation.y=p.yaw??0;pose.scale.setScalar(p.scale??1);
      pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix);
    });
    viewBatch(mesh);
    mesh.name=name;mesh.visible=false;batches.set(name,mesh);object.add(mesh);
  }
  const footprints=places.filter(p=>p.contact);if(footprints.length)object.add(contactShadows(footprints));
  const ready=new GLTFLoader().loadAsync(new URL('models/env/'+id+'/scenery.glb',document.baseURI).href).then(asset=>{
    const materials=new Set<T.Material>();
    try{
      for(const [name,batch] of batches){
        const source=asset.scene.getObjectByName(name);
        if(!(source instanceof T.Mesh))throw Error(id+': missing prototype '+name);
        batch.geometry.copy(source.geometry);batch.computeBoundingSphere();batch.visible=true;
      }
    }finally{
      asset.scene.traverse(node=>{if(node instanceof T.Mesh){node.geometry.dispose();
        for(const m of Array.isArray(node.material)?node.material:[node.material])materials.add(m);}});
      for(const m of materials)m.dispose();
    }
  });
  const mood=night?(dark:boolean)=>{mat.uniforms.haze.value.set(dark?night.nightHaze:settings.fog.color);}:undefined;
  return {object,ready:Promise.all([surface.ready,canopy?.ready,ready]).then(()=>{}),mood};
}
