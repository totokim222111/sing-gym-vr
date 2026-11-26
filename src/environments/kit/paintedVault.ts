import * as T from 'three';
import { finish, imageAsset, routeProps, vertexWorld } from './index';
import type { EnvironmentSettings } from '../types';
import type { Motion, Placement } from './index';

interface VaultOptions {
  horizon: number; // texture v at zero elevation
  verticalSpan: number; // radians covered by the plate
  registration?: number;
  waterY?: number;
  fragmentLibrary?: string;
  plateColor?: string;
}

/** One inward-facing surface for a painted hemisphere and its authored night exposure.
 * The salt flat solves the water intersection analytically before sampling the same sky. */
export function paintedVault(id:string, settings:EnvironmentSettings, clock:Motion, options:VaultOptions) {
  const day=imageAsset('environments/'+id+'/panorama.webp');
  const night=imageAsset('environments/'+id+'/night.webp');
  for(const asset of [day,night])asset.texture.wrapS=T.RepeatWrapping;
  const lake=options.waterY!==undefined;
  const material=new T.ShaderMaterial({
    side:T.BackSide, depthWrite:false, defines:{AUTHORED_NIGHT:1},
    uniforms:{dayPlate:{value:day.texture},nightPlate:{value:night.texture},time:clock.time,
      sun:{value:new T.Vector3(...settings.lights.direction).normalize()}},
    vertexShader:vertexWorld, fragmentShader:`
      varying vec3 vWorld;
      uniform sampler2D dayPlate,nightPlate;
      uniform vec3 sun; uniform float time;
      ${options.fragmentLibrary??''}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        float water=0.;
        ${lake?`if(ray.y<0.){
          vec2 p=cameraPosition.xz+ray.xz*((${options.waterY}-cameraPosition.y)/ray.y);
          float micro=sin(p.x*3.2+p.y*1.1+time*.43)*sin(p.y*2.3-time*.24);
          ray.y=-ray.y+micro*.0011*(1.-smoothstep(15.,85.,length(p)));
          water=1.;
        }`:''}
        float u=atan(ray.x,-ray.z)*.15915494+.5+${(options.registration??0).toFixed(4)};
        ${lake?'u+=landscapeAmount*.324;':''}
        float v=${options.horizon.toFixed(4)}+asin(clamp(ray.y,-1.,1.))/${options.verticalSpan.toFixed(4)};
        ${id==='inverted'?'u+=sin(time*.021)*.002*(1.-smoothstep(.0,.22,ray.y));':''}
        vec2 uv=vec2(u,clamp(v,.002,.998));
        vec4 plate=landscapeAmount>.5?texture2D(nightPlate,uv):texture2D(dayPlate,uv);
        vec3 c=plate.rgb;
        float alignment=max(0.,dot(ray,sun));
        if(landscapeAmount<.5){
          float radius=length(ray-sun);
          c+=vec3(.90,.68,.38)*(1.-smoothstep(.008,.012,radius));
          c+=vec3(.17,.101,.043)*exp(-radius*19.);
          ${lake?`c+=water*vec3(.16,.086,.034)*pow(alignment,210.)*
            pow(max(0.,dot(normalize(ray.xz),normalize(sun.xz))),700.) *
            (.55+.45*cos(ray.y*2400.+time*.55));`:''}
        }
        c*=mix(vec3(1.),vec3(.85,.87,.94),water);
        ${options.plateColor??''}
        gl_FragColor=vec4(c,1.);${finish}
      }`});
  const object=new T.Mesh(new T.SphereGeometry(330,48,24),material);
  object.name=id+'-panoramic-vault';object.renderOrder=-100;
  return {object,ready:Promise.all([day.ready,night.ready]).then(()=>{})};
}

/** The route library reserves its second response channel for emitters.
 * Preserve their authored colour under moonlight and let silhouette detail survive in cool fill. */
export function nightProps(id:string, settings:EnvironmentSettings, places:Placement[], daylightDetail='',nightDetail='') {
  const part=routeProps(id,settings,places);
  const material=(part.object.children[0] as T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>).material;
  material.defines.AUTHORED_NIGHT=1;
  material.fragmentShader=material.fragmentShader.replace('gl_FragColor=vec4(aerial(mix(lit,base*1.25,response.y)),1.);',`
    ${daylightDetail}
    vec3 c=aerial(mix(lit,base*1.25,response.y*.30));
    if(landscapeAmount>.5){
      vec3 moon=normalize(vec3(-.57,.64,-.44));
      float lunar=max(0.,dot(n,moon));
      float edge=pow(1.-max(0.,dot(n,v)),3.);
      c=base*vec3(.13,.22,.39)*(.52+1.35*lunar)+vec3(.07,.12,.19)*edge*(1.-rough);
      c+=base*response.y*1.8;
      ${nightDetail}
      c=mix(c,vec3(.044,.058,.098),smoothstep(hazeNear,hazeFar,length(vWorld-cameraPosition))*.60);
    }
    gl_FragColor=vec4(c,1.);`);
  return part;
}
