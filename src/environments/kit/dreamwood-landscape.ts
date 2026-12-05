import {backgroundGLSL,backgroundPath} from './background';
import * as T from 'three';
import {blendSky,zenithProjection} from './zenith';
import {useZenithCap} from '../zenithAssets';
import {color, finish, imageAsset, vertexWorld} from './index';
import type {EnvironmentPart, Motion} from './core';

// Angular mapping keeps the horizon level in both eyes and puts the seam directly aft.
export function landscape(id:string, top:string, clock:Motion, skyCode='', horizon=.44, verticalSpan=1.38, functions='',upper='') {
  const {texture,ready}=imageAsset(backgroundPath('environments/'+id+'/panorama.webp'));
  const capped=useZenithCap();
  texture.wrapS=T.RepeatWrapping;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,
    uniforms:{painting:{value:texture},zenith:color(top),time:clock.time},
    vertexShader:vertexWorld,fragmentShader:`
    varying vec3 vWorld; uniform sampler2D painting; uniform vec3 zenith; uniform float time;
    ${backgroundGLSL(id+'/panorama')}
    ${functions}
    ${capped&&upper?zenithProjection(id)+upper:''}
    vec3 lowSky(vec3 ray){
      float az=atan(ray.x,-ray.z);
      float elevation=asin(clamp(ray.y,-1.,1.));
      vec2 q=vec2(.5+az/6.2831853,${horizon.toFixed(3)}+elevation/${verticalSpan.toFixed(3)});
      vec3 c=${capped?'q.y>=1.03?zenith:':''}mix(sampleBackground(painting,q,0.).rgb,zenith,smoothstep(.89,1.03,q.y));
      ${skyCode}
      return c;
    }
    void main(){
      vec3 dir=normalize(vWorld-cameraPosition);
      vec3 c=${capped&&upper?blendSky('dir','lowSky(normalize(vWorld))','upperSky(dir)'):'lowSky(normalize(vWorld))'};
      gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(310,80,36),material);
  object.name=id+'-landscape';object.renderOrder=-95;
  return {object,ready,texture};
}

// One repeating RGBA material pack per location. RGB holds local pigment, A holds relief.
export function terrainSurface(id:string,clock:Motion,fragment:string,width=190,length=210,sky?:T.Texture):EnvironmentPart {
  const {texture,ready}=imageAsset('environments/'+id+'/surface.webp');
  texture.colorSpace=T.NoColorSpace;texture.wrapS=texture.wrapT=T.MirroredRepeatWrapping;texture.anisotropy=4;
  const geometry=new T.PlaneGeometry(width,length).rotateX(-Math.PI/2);
  const material=new T.ShaderMaterial({transparent:true,uniforms:{surface:{value:texture},skyMap:{value:sky??texture},time:clock.time},
    vertexShader:vertexWorld,fragmentShader:`
    varying vec3 vWorld; uniform sampler2D surface,skyMap; uniform float time;
    void main(){vec2 p=vWorld.xz;float distanceXZ=length(p);
      vec4 grain=texture2D(surface,p*.27);
      vec4 fine=texture2D(surface,mat2(.78,.62,-.62,.78)*p*.50);
      vec3 c;${fragment}
      gl_FragColor=vec4(c,1.-smoothstep(66.,97.,distanceXZ));${finish}}`});
  const object=new T.Mesh(geometry,material);object.position.set(0,-.22,-12);
  object.name=id+'-ground';object.renderOrder=-5;return {object,ready};
}
