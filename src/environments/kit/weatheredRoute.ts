import * as T from 'three';
import {lookNormalGLSL,paintedLightingGLSL} from '../../render/sceneLook';
import {finish,fogGLSL} from './core';
import {routeProps} from './route';
import type {EnvironmentSettings} from '../types';
import type {Placement} from './route';

/** Reuse route LOD, batching and ownership with stone sampled in three planes.
 * Instance phases keep neighbouring copies from sharing weathering or bed joints. */
export function weatheredRoute(id:string, settings:EnvironmentSettings, places:Placement[], detailDistance:number,
  stone:ReturnType<typeof import('./assets').imageAsset>, uniforms:Record<string,T.IUniform>, localLight:string){
  const part=routeProps(id,settings,places,detailDistance);
  const batch=part.object.children.find(o=>o instanceof T.InstancedMesh&&o.name!=='baked-contact-footprints') as T.InstancedMesh;
  const material=batch.material as T.ShaderMaterial;
  Object.assign(material.uniforms,uniforms,{stoneSurface:{value:stone.texture}});
  material.vertexShader=`${lookNormalGLSL}
    varying vec3 vWorld,vNormal,base,local,localNormal;
    varying vec2 response;
    varying float phase;
    void main(){
      vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);
      vWorld=w.xyz;vNormal=lookNormal(mat3(modelMatrix*instanceMatrix),normal);
      base=color;response=uv;local=position;localNormal=normal;
      phase=fract(sin(dot(instanceMatrix[3].xz,vec2(13.127,31.671)))*4517.37);
      gl_Position=projectionMatrix*viewMatrix*w;
    }`;
  material.fragmentShader=`${fogGLSL}${paintedLightingGLSL}
    varying vec3 base,local,localNormal;
    varying vec2 response;varying float phase;
    uniform sampler2D surfaceAtlas,stoneSurface;
    ${localLight}
    vec2 shifted(vec2 p,float salt){
      float a=(phase-.5)*.05;
      return mat2(cos(a),sin(a),-sin(a),cos(a))*p+vec2(phase*9.12+salt,phase*7.49);
    }
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
      float rough=response.x,emission=response.y;
      vec3 pigment=base;
      if(rough>.875){
        vec3 normal=abs(normalize(localNormal));
        normal*=normal;normal*=normal;
        normal/=max(.001,normal.x+normal.y+normal.z);
        vec3 p=local*vec3(.61,.78,.61);
        vec3 textureColor=texture2D(stoneSurface,shifted(p.zy,0.)).rgb*normal.x+
          texture2D(stoneSurface,shifted(p.xz,.31)).rgb*normal.y+
          texture2D(stoneSurface,shifted(p.xy,.62)).rgb*normal.z;
        float grain=dot(textureColor,vec3(.2126,.7152,.0722));
        pigment*=mix(vec3(.51),.63+textureColor*1.38,.81)*(.93+.13*phase);
        n=normalize(n+vec3(.10,.17,.09)*(grain-.34));
      }else{
        vec2 p=vec2(local.x+local.z,local.y+.73*local.z)*.91+vec2(phase,phase*.57);
        vec2 tile=vec2(rough>.74?1.:0.,rough>.70?1.:0.);
        vec3 grain=textureGrad(surfaceAtlas,fract(p)*.49+tile*.5+.005,dFdx(p)*.49,dFdy(p)*.49).rgb*2.;
        pigment*=mix(vec3(1.),grain,.64);
      }
      vec3 lit=paintedLight(pigment,n,v,1.,(1.-rough)*.44);
      lit=finishRoute(lit,pigment,n,emission,vWorld,local);
      gl_FragColor=vec4(aerial(lit),1.);${finish}
    }`;
  return {...part,ready:Promise.all([part.ready,stone.ready]).then(()=>{})};
}
