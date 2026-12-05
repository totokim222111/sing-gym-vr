import {backgroundGLSL,backgroundPath} from './background';
import * as T from 'three';
import {finish, fogGLSL, fogUniforms, vertexWorld} from './core';
import {imageAsset} from './assets';
import type {EnvironmentSettings} from '../types';
import type {Motion} from './core';

import {useZenithCap} from '../zenithAssets';

export function distanceView(id:string,top:string,bottom:string,rise:number,span:number) {
  const asset=imageAsset(backgroundPath('environments/'+id+'/distance.webp'));
  asset.texture.wrapS=T.RepeatWrapping;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
    uniforms:{land:{value:asset.texture},zenith:{value:new T.Color(top)},soil:{value:new T.Color(bottom)},rise:{value:rise},span:{value:span}},
    vertexShader:vertexWorld,fragmentShader:`varying vec3 vWorld; uniform sampler2D land; uniform vec3 zenith,soil; uniform float rise,span;
      ${backgroundGLSL(id+'/distance')}
      void main(){ vec3 r=normalize(vWorld-cameraPosition);
        float v=atan(r.y,length(r.xz))/span+rise;
        vec2 uv=vec2(atan(r.x,-r.z)/6.2831853+.5,clamp(v,.002,.998));
        vec3 c=${useZenithCap()?'v>=1.07?zenith:':''}sampleBackground(land,uv,0.).rgb;
        c=mix(c,zenith,smoothstep(.88,1.07,v));c=mix(soil,c,smoothstep(-.06,.07,v));
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(340,64,32),material);
  object.renderOrder=-100;
  return {object,ready:asset.ready,texture:asset.texture};
}

export const pavingGLSL=`
  float hash21(vec2 v){vec3 p=fract(v.xyx*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
  float softNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x),mix(hash21(i+vec2(0,1)),hash21(i+1.),f.x),f.y);}
  float stripe(float x,float halfWidth){float aa=max(fwidth(x),.001);return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(x));}
  vec2 joint(vec2 p){return abs(fract(p+.5)-.5);}
`;

export function pavement(settings:EnvironmentSettings,clock:Motion,width:number,length:number,centerZ:number,
  source:string,uniforms:Record<string,T.IUniform>={},y=-.17){
  const material=new T.ShaderMaterial({uniforms:{...fogUniforms(settings),time:clock.time,...uniforms},vertexShader:vertexWorld,
    fragmentShader:fogGLSL+pavingGLSL+'uniform float time;\n'+source+'\nvoid main(){gl_FragColor=vec4(aerial(surface(vWorld.xz)),1.);'+finish+'}'});
  const mesh=new T.Mesh(new T.PlaneGeometry(width,length).rotateX(-Math.PI/2),material);
  mesh.position.set(0,y,centerZ);return {object:mesh};
}
