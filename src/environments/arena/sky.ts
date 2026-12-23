import * as T from 'three';
import {finish,imageAsset,vertexWorld,type Motion} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {blendSky,zenithProjection} from '../kit/zenith';
import {houseLightGLSL,lightUniforms,type Show} from './light';

/** Painted gangways and roof haze over the last real rows; roof sheeting by direction above them. */
export function roofVault(clock:Motion,show:Show){
  const plate=imageAsset(backgroundPath('environments/arena/panorama.webp'));plate.texture.wrapS=T.RepeatWrapping;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    uniforms:{...lightUniforms(clock,show),plate:{value:plate.texture}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D plate;
      ${backgroundGLSL('arena/panorama')}${zenithProjection('arena')}${houseLightGLSL}
      vec3 heights(vec3 ray){
        float v=(degrees(asin(clamp(ray.y,-1.,1.)))-3.)/44.;
        return sampleBackground(plate,vec2(atan(ray.x,-ray.z)*.15915494+.5,clamp(v,.004,.996)),0.).rgb;
      }
      // Corrugated deck, 40 m up. The chart is a level plane and is only read high overhead.
      vec3 deck(vec3 ray){
        vec2 p=ray.xz/max(.2,ray.y)*40.;vec2 w=fwidth(p);
        vec3 c=mix(vec3(.0060,.0105,.0200),vec3(.0036,.0066,.0132),smoothstep(.55,1.,ray.y));
        float rib=.5+.5*cos(p.x*TURN/.62);c*=1.+.34*(rib-.5)*(1.-smoothstep(.12,.40,w.x));
        float sheet=abs(fract(p.y/6.5+.5)-.5)*6.5;c*=1.-.40*(1.-smoothstep(.05,.09+w.y,sheet));
        return c*(.82+.36*noise(p*.11));
      }
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        vec3 c=${blendSky('ray','heights(ray)','deck(ray)')};
        gl_FragColor=vec4(c,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(420,48,24),material);
  object.name='arena-roof-vault';object.renderOrder=-100;
  return {object,ready:plate.ready};
}
