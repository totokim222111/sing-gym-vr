import * as T from 'three';
import {finish,imageAsset,vertexWorld,type EnvironmentPart} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,zenithProjection} from '../kit/zenith';

/** The far walls and the vault: a painted plate up to the crack, a flat chart overhead. */
export function vault():EnvironmentPart{
  const plate=imageAsset(backgroundPath('environments/geode/panorama.webp')),cap=imageAsset('environments/geode/ceiling.webp');
  plate.texture.wrapS=T.RepeatWrapping;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,uniforms:{plate:{value:plate.texture},ceiling:{value:cap.texture}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate,ceiling;${backgroundGLSL('geode/panorama')}${zenithProjection('geode')}
      vec3 wall(vec3 ray){return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp((degrees(asin(clamp(ray.y,-1.,1.)))+4.)/60.,.003,.997)),0.).rgb;}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','wall(ray)','texture2D(ceiling,capUV(ray)).rgb')};
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  // Drawn after the rock, so covered wall costs nothing.
  object.name='painted-vault';object.renderOrder=6;
  return {object,ready:Promise.all([plate.ready,cap.ready]).then(()=>{})};
}
