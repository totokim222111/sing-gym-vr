import * as T from 'three';
import type {EnvironmentSettings} from '../types';
import {alloyGLSL,finish,fogGLSL,imageAsset,routeProps} from './index';
import type {Placement} from './route';
import {paintedLightingGLSL} from '../../render/sceneLook';

// Use the existing GLB batches, instance transforms, baked AO, contact patches and lifetime.
export function texturedRoute(id:string,settings:EnvironmentSettings,places:Placement[],lod:number,response:string){
  const {texture,ready}=imageAsset('environments/'+id+'/material.webp');
  texture.wrapS=texture.wrapT=T.MirroredRepeatWrapping;texture.anisotropy=4;
  const part=routeProps(id,settings,places,lod,{texture,ready});
  const mesh=part.object.children.find(x=>x instanceof T.InstancedMesh) as T.InstancedMesh;
  const mat=mesh.material as T.ShaderMaterial;
  mat.uniforms.detailMap={value:texture};
  mat.fragmentShader=`${fogGLSL}${paintedLightingGLSL}${alloyGLSL}
    varying vec3 base,local; varying vec2 response; uniform sampler2D detailMap;
    void main(){
      vec3 n=normalize(vNormal),v=normalize(cameraPosition-vWorld);
      vec3 weights=pow(abs(n),vec3(3.));weights/=max(.001,weights.x+weights.y+weights.z);
      vec3 p=vWorld*.65;
      vec3 detail=texture2D(detailMap,p.zy).rgb*weights.x+texture2D(detailMap,p.xz).rgb*weights.y+texture2D(detailMap,p.xy).rgb*weights.z;
      float luminance=dot(detail,vec3(.25,.6,.15)),rough=response.x;
      vec3 c=paintedLight(base,n,v,1.,(1.-rough)*.45);
      ${response}
      c=mix(c,base*1.05,response.y);
      gl_FragColor=vec4(aerial(c),1.);${finish}}`;
  return part;
}
