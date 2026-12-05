import {backgroundGLSL,backgroundPath} from '../kit/background';
import * as T from 'three';
import {finish,imageAsset,vertexWorld} from '../kit';
import type {Motion} from '../kit';

import {blendSky,zenithProjection} from '../kit/zenith';
import {useZenithCap} from '../zenithAssets';

const shadowRadius=Math.tan(T.MathUtils.degToRad(8.65));

export function lensSky(clock:Motion){
  const {texture,ready}=imageAsset(backgroundPath('environments/horizon/starfield.webp'));texture.wrapS=T.RepeatWrapping;
  const capped=useZenithCap();
  const disk=imageAsset(backgroundPath('environments/horizon/accretion.webp'));
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,uniforms:{diskMap:{value:disk.texture},stars:{value:texture},time:clock.time,shadow:{value:shadowRadius}},vertexShader:vertexWorld,
    fragmentShader:`varying vec3 vWorld;uniform sampler2D stars,diskMap;uniform float time,shadow;
    const float PI=3.14159265;
    float band(float against,float width){float u=against/width;return exp(-u*u);}
    ${capped?zenithProjection('horizon'):''}
    ${backgroundGLSL('horizon/starfield')}
    vec3 starPlate(vec3 d){
      vec2 uv=vec2(.5+atan(d.x,-d.z)/(2.*PI),.5+asin(clamp(d.y,-1.,1.))/PI);
      return sampleBackground(stars,uv,0.).rgb;
    }
    void main(){
      vec3 ray=normalize(vWorld-cameraPosition);
      vec3 axis=normalize(vec3(0.,.176,-1.));
      vec3 up=normalize(cross(vec3(1.,0.,0.),axis));
      float forward=dot(ray,axis);
      vec2 p=vec2(ray.x,dot(ray,up))/max(.06,forward);
      float r=length(p);
      // Thin lens equation beta = theta - theta_E^2/theta in the local tangent plane.
      vec2 beta=p*(1.-.026/max(.0001,r*r));
      vec3 source=normalize(axis+vec3(beta.x,0.,0.)+up*beta.y);
      vec3 lensed=normalize(mix(ray,source,smoothstep(.7,.98,forward)));
      vec3 sky=${capped?blendSky('lensed','starPlate(lensed)',
        'sampleBackground(stars,vec2(.59,.84)+(capUV(lensed)-.5)*vec2(.24,.27),0.).rgb'):'starPlate(lensed)'};
      if(forward>.70){
        vec2 q=p/shadow;
        float rho=length(q),phi=atan(q.y,q.x),aa=clamp(fwidth(rho),.002,.024);
        float lhs=1.-smoothstep(-1.8,2.,q.x),boost=mix(.49,1.25,lhs);
        float phase=phi-time*.048;
        float flow=sin(24.*rho-3.*phase+sin(5.*phase))*sin(11.*rho+phase*5.);
        float equator=q.y-.085*q.x+.071*sin(q.x*1.3);
        vec2 diskUV=vec2(.499,.5)+vec2(q.x,equator+.038*sin(q.x*3.-time*.16))*vec2(.102,.316);
        float plate=dot(texture2D(diskMap,clamp(diskUV,0.,1.)).rgb,vec3(.36,.55,.09));
        float wing=band(equator+.035,.13+.11*band(q.x,2.3));
        float shear=sin(49.*equator+q.x*2.6+sin(q.x*2.-time*.19)*1.7);
        float disk=wing*exp(-abs(q.x)*.43)*(.095+.038*shear)+plate*.38*band(equator,.48);
        float above=smoothstep(.01,.96,q.y),below=smoothstep(.03,.92,-q.y);
        float arc=above*(.038+.018*flow)*band(rho-1.17-.038*q.x,.057)
          +below*(.028+.011*flow)*band(rho-1.106+.028*q.x,.041);
        float halo=band(rho-1.05,.17)*.019;
        float photon=exp(-abs(rho-1.012)/max(.011,aa*.60))*(.22+.15*lhs);
        float outside=smoothstep(1.-aa*.6,1.+aa*.6,rho);
        vec3 champagne=vec3(1.,.75,.50),amber=vec3(1.,.60,.31);
        vec3 emission=(champagne*(photon+arc)+amber*(halo+disk))*boost;
        sky=(sky+emission)*outside;
      }
      gl_FragColor=vec4(sky,1.);${finish}}`});
  const object=new T.Mesh(new T.SphereGeometry(525,48,24),material);
  object.position.y=1.6;object.name='lensed-celestial-sphere';object.renderOrder=-100;return {object,ready:Promise.all([ready,disk.ready]).then(()=>{})};
}
