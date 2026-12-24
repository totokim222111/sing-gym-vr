import * as T from 'three';
import {finish,imageAsset,vertexWorld,type EnvironmentPart,type Motion} from '../kit';
import {backgroundGLSL,backgroundPath} from '../kit/background';
import {zenithProjection} from '../kit/zenith';
import {seaUniforms,waterGLSL,type Grain} from './light';

/** Open water by direction: far reef shapes round the horizon, curtains of light, and the surface far above. */
export function openWater(clock:Motion,grain:Grain):EnvironmentPart{
  const far=imageAsset(backgroundPath('environments/abyss/panorama.webp'));
  far.texture.colorSpace=T.NoColorSpace;far.texture.wrapS=T.RepeatWrapping;far.texture.anisotropy=2;
  const object=new T.Mesh(new T.SphereGeometry(320,24,16),new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:vertexWorld,
    uniforms:{...seaUniforms(clock,grain),far:{value:far.texture}},
    fragmentShader:`varying vec3 vWorld;uniform sampler2D far,wavelight;
      ${waterGLSL}${backgroundGLSL('abyss/panorama')}${zenithProjection('abyss')}
      void main(){
        vec3 d=normalize(vWorld-cameraPosition);
        float toSun=max(0.,dot(d,SUN)),rays=shafts(d);
        vec3 c=water(d);
        // Fades towards the sun's own axis, where the fan would come to a point, and below the reef line.
        float reach=smoothstep(-.10,.42,d.y)*smoothstep(-.15,.55,dot(d,SUN))*(1.-smoothstep(.93,.995,toSun));
        c*=1.+reach*(1.45*rays-.42);
        c+=vec3(.012,.040,.040)*rays*reach;
        if(d.y<capEnd){
          float elevation=asin(d.y)*57.29578,shape=sampleBackground(far,vec2(.5+atan(d.x,-d.z)/6.2831853,(elevation+12.)/60.),0.).r;
          c*=mix(exp((shape-.5)*3.1),1.,smoothstep(.62,capEnd,d.y));
        }
        if(d.y>.30){
          // The underside of the waves. Within the bright window the sky comes through, outside it mirrors the deep.
          vec2 q=d.xz/d.y;
          float a=texture2D(wavelight,q*.46+time*vec2(.0036,.0021)).r,b=texture2D(wavelight,vec2(-q.y,q.x)*.71+time*vec2(-.0029,.0034)).r;
          float swell=a*b*2.8,edge=smoothstep(.36,.86,d.y+(a-.4)*.16);
          vec3 light=mix(vec3(.030,.165,.215),vec3(.245,.640,.660),edge)*(.42+swell*1.25);
          vec2 s=q-SUN.xz/SUN.y;float glow=exp(-dot(s,s)*2.6);
          light+=vec3(.50,.66,.58)*glow*(.35+swell*1.5);
          c=mix(c,light,smoothstep(.30,.80,d.y)*.86);
        }
        gl_FragColor=vec4(c,1.);${finish}
      }`}));
  object.name='open-water';object.renderOrder=2;object.frustumCulled=false;
  return {object,ready:far.ready};
}
