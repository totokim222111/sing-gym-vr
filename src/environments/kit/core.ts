import {viewBatches} from './viewBatches';
import {gradeScenery,nightPalette} from '../../render/mood';
import {reflectionAtlas} from './assets';
import {loadReflection} from '../../render/pbr';
import * as T from 'three';
import { addToonLights } from '../../render/toon';
import { applyMood, daylight, setSceneLook } from '../../render/sceneLook';
import type { LookQuality } from '../../render/sceneLook';
import type { EnvironmentContext, EnvironmentMeta, EnvironmentSettings, GameEnvironment } from '../types';

export interface Motion { time:{value:number}; beat:{value:number} }
export interface EnvironmentPart { object:T.Object3D; extraTextureBytes?:()=>number; daylightObjects?:T.Object3D[]; mood?:(night:boolean)=>void; update?:(time:number,beat:number,camera:T.Camera)=>void; additiveMeshes?:T.Object3D[]; ready?:Promise<void>; quality?:(quality:LookQuality)=>void }
export function motion():Motion { return {time:{value:0},beat:{value:1}}; }
export function color(value:T.ColorRepresentation){return {value:new T.Color(value)};}
export const vertexWorld=`varying vec3 vWorld; varying vec3 vNormal;
void main(){ vec4 world=modelMatrix*vec4(position,1.); vWorld=world.xyz; vNormal=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*world; }`;
export const finish=`\n#include <tonemapping_fragment>
#include <colorspace_fragment>\n`;
export const fogUniforms=(settings:EnvironmentSettings)=>({haze:color(settings.lighting?.fog??settings.fog.color),hazeNear:{value:settings.fog.near},hazeFar:{value:settings.fog.far}});
export const heightFogGLSL=`uniform vec3 haze; uniform float hazeNear,hazeFar;
vec3 heightFog(vec3 c, vec3 world) {
  float d = length(cameraPosition - world);
  float air = smoothstep(hazeNear, hazeFar, d);
  float valley = (1. - smoothstep(1., 45., world.y)) * smoothstep(hazeNear * .14, hazeFar * .57, d);
  return mix(c, haze, min(.89, air * .66 + valley * .34));
}`;
export const fogGLSL=`${heightFogGLSL}
varying vec3 vWorld; varying vec3 vNormal;
vec3 aerial(vec3 c){return heightFog(c,vWorld);}`;
export function seeded(seed=1){return ()=>{seed=(Math.imul(1664525,seed)+1013904223)|0;return (seed>>>0)/4294967296;};}

export function optional(part:EnvironmentPart, minimum:'mid'|'high'='mid'):EnvironmentPart {
  const apply=part.quality;
  return {...part,quality(quality){part.object.visible=quality==='high'||(quality==='mid'&&minimum==='mid');apply?.(quality);}};
}

function qualitySource(context:EnvironmentContext):()=>LookQuality {
  const setting=context.quality;
  if(typeof setting==='function')return setting;
  if(setting)return ()=>setting;
  const select=typeof document==='undefined'?null:document.getElementById?.('fx') as HTMLSelectElement|null;
  const url=typeof location==='undefined'?null:new URLSearchParams(location.search).get('fx');
  return ()=>{const fx=select?.value||url;return fx==='mid'||fx==='low'?fx:'high';};
}

/** Owns only this root's resources. Shader samplers are included; pending loads are
 * disposed too. No global skin ramps/textures are borrowed by kit materials. */
export function assemble(meta:EnvironmentMeta,context:EnvironmentContext,settings:EnvironmentSettings,clock:Motion,parts:EnvironmentPart[],
  nightLook?:{probe?:string;direction?:readonly [number,number,number]}):GameEnvironment {
  const root=new T.Group();root.name=`environment-${meta.id}`;
  for(const part of parts)root.add(part.object);
  const lamps=addToonLights(root,new T.Vector3(...settings.lights.direction),settings.lights);
  const lighting=settings.lighting??{...daylight,direction:settings.lights.direction,fog:settings.fog.color};
  const readQuality=qualitySource(context),active=setSceneLook(context.scene,lighting,readQuality(),settings.floor);
  for(const part of parts)part.quality?.(active.look.quality);
  context.scene.add(root);const fog=new T.Fog(lighting.fog,settings.fog.near,settings.fog.far);context.scene.fog=fog;
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>(),instances=new Set<T.InstancedMesh>();
  let imageBytes=0;
  const deferredBytes=parts.flatMap(p=>p.extraTextureBytes?[p.extraTextureBytes]:[]);
  const stats={calls:0,triangles:0,get textureBytes(){
    let total=imageBytes;for(let i=0;i<deferredBytes.length;i++)total+=deferredBytes[i]();return total;
  },additiveSurfaces:0};
  root.traverse(object=>{
    if(!(object instanceof T.Mesh||object instanceof T.Points))return;
    if(object instanceof T.InstancedMesh)instances.add(object);
    geometries.add(object.geometry);
    for(const material of Array.isArray(object.material)?object.material:[object.material]){
      material.toneMapped=false;if(!materials.has(material))gradeScenery(material,active.look.lighting,settings.laneContrast);materials.add(material);
      for(const value of Object.values(material))if(value instanceof T.Texture)textures.add(value);
      if(material instanceof T.ShaderMaterial)for(const uniform of Object.values(material.uniforms))if(uniform.value instanceof T.Texture)textures.add(uniform.value);
    }
    let calls=0,triangles=0;
    object.onBeforeRender=renderer=>{calls=renderer.info.render.calls;triangles=renderer.info.render.triangles;};
    object.onAfterRender=renderer=>{stats.calls+=renderer.info.render.calls-calls;stats.triangles+=renderer.info.render.triangles-triangles;};
  });
  const additiveMeshes=parts.flatMap(p=>p.additiveMeshes??[]);stats.additiveSurfaces=additiveMeshes.filter(o=>!(o instanceof T.Points)).length;
  let disposed=false;
  const release=()=>{for(const i of instances)i.dispose();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();};
  active.look.lighting.sceneryExposure.value=settings.exposure??1;
  const atlas=settings.probe&&typeof document!=='undefined'?reflectionAtlas(settings.probe,active.look.lighting.lookProbe,nightLook?.probe):undefined;
  const probe=atlas??loadReflection(context.scene,meta.id,active.look.lighting.lookProbe,root);
  if(probe)textures.add(probe.texture);
  const sunlight=parts.flatMap(part=>part.daylightObjects??[]);
  let previousMood:unknown,previousQuality:LookQuality|undefined;
  let authoredLamps:{key:T.Color,ambient:T.Color,keyIntensity:number,ambientIntensity:number}|undefined;
  const syncAppearance=(quality:LookQuality)=>{
    // The neutral grade preserves the authored time of day, including naturally dark skies.
    const mood=context.scene.userData.mood??'day';
    if(mood===previousMood&&quality===previousQuality)return;
    authoredLamps??={key:lamps.key.color.clone(),ambient:lamps.ambient.color.clone(),
      keyIntensity:lamps.key.intensity,ambientIntensity:lamps.ambient.intensity};
    previousMood=mood;previousQuality=quality;
    const night=mood==='night';
    applyMood(active.look,meta.id,night,true);fog.color.set(night?nightPalette(meta.id).fog:lighting.fog);
    if(nightLook?.direction){
      const key=active.look.lighting.lookKeyDirection.value;
      key.set(...(night?nightLook.direction:lighting.direction)).normalize();
      lamps.key.position.copy(key).multiplyScalar(10);
    }
    if(nightLook?.probe)active.look.lighting.authoredNightProbe.value=Number(atlas?.setNight(night)??false);
    lamps.key.color.copy(night?active.look.lighting.lookKey.value:authoredLamps.key);
    lamps.ambient.color.copy(night?active.look.lighting.lookSky.value:authoredLamps.ambient);
    lamps.key.intensity=authoredLamps.keyIntensity*(night?.46:1);
    lamps.ambient.intensity=authoredLamps.ambientIntensity*(night?.57:1);
    for(const object of sunlight)object.visible=true;
    for(const part of parts){part.quality?.(quality);part.mood?.(night);}
    if(night)for(const object of sunlight)object.visible=false;
  };
  let cull:ReturnType<typeof viewBatches>;
  const ready=Promise.all([...parts.map(p=>p.ready),probe?.ready]).then(()=>{
    if(disposed){for(const texture of textures)texture.dispose();return;}
    cull=viewBatches(instances,meta.id==='lake'||meta.id==='coast');
    // Async geometry builders can reveal parts after the first quality pass.
    // Apply the selected tier again before the first visible draw.
    previousQuality=undefined;
    if(nightLook?.probe)active.look.lighting.authoredNightProbe.value=Number(atlas?.setNight(previousMood==='night')??false);
    active.look.lighting.useProbe.value=probe&&active.look.quality!=='low'?1:0;
    for(const texture of textures){
      if(texture.mipmaps.length){
        for(const level of texture.mipmaps){
          const img=level as {width?:number;height?:number};
          imageBytes+=(img.width??0)*(img.height??0)*4;
        }
      }else{
        const img=texture.image as {width?:number;height?:number}|undefined;
        imageBytes+=(img?.width??0)*(img?.height??0)*4*(texture.generateMipmaps?4/3:1);
      }
    }
  });
  return {...meta,root,settings,ready,stats,additiveMeshes,
    update(time,beat,camera){
      if(disposed)return;
      stats.calls=stats.triangles=0;
      clock.time.value=time;clock.beat.value=1+.08*Math.pow(1-beat,3);
      const quality=readQuality();
      if(quality!==active.look.quality){active.look.quality=quality;active.look.lighting.useProbe.value=probe&&quality!=='low'?1:0;}
      syncAppearance(quality);
      for(const part of parts)if(part.object.visible)part.update?.(time,beat,camera);
      cull?.(camera);
    },
    dispose(){if(disposed)return;disposed=true;probe?.cancel();active.release();root.removeFromParent();if(context.scene.fog===fog)context.scene.fog=null;release();},
  };
}
