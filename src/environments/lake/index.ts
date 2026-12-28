import {sailing} from '../kit/sailing';
import {backgroundCapPath} from '../kit/background';
import * as T from 'three';
import type { EnvironmentContext, EnvironmentSettings } from '../types';
import { assemble, birds, motion, optional, panorama, reflection, skyDome, water } from '../kit';
import {jetty,jettyFloor} from './jetty';
import {island} from './island';
import { paintedCard, paintedClouds } from './painted';
import {goldenPath, lakeMist, softSun, waterfallSpray} from './atmosphere';
import {lakeMoon,moonlitSky,moonlitWater} from './moonlight';
import {imageAsset} from '../kit/assets';
import {useZenithCap,skyProbe} from '../zenithAssets';
import {zenithProjection} from '../kit/zenith';

const sun=[-.42,.44,-.71] as const;

export const meta={id:'lake',thumb:'environments/lake/thumb.webp',title:'산정 호수',description:'설산과 붉은 돛이 비치는 호수, 산장이 있는 섬까지 이어지는 나무 부두'};
export const settings={
  laneContrast:1,exposure:.96,probe:'environments/probes/lake.png',
  lighting:{direction:sun,key:'#fff0cc',sky:'#b9ddff',ground:'#8c9cbc',rim:'#ffd9a4',fog:'#c1e0eb',deck:{material:'timber',pigment:'#a5805d',ring:'#9d845f'}},
  lights:{direction:sun,ambient:'#b8cdea',tint:'#fffefa'},
  fog:{color:'#c1e0eb',near:62,far:360},
  floor:jettyFloor,
} satisfies EnvironmentSettings;
export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),url=(name:string)=>new URL(`environments/lake/${name}.webp`,document.baseURI).href;
  const workshop=imageAsset('environments/lake/workshop.webp');workshop.texture.colorSpace=T.NoColorSpace;
  const painting=panorama({url:url('daylight'),radius:300,height:230,centerY:55,top:'#62b5f5',bottom:'#73bfd7',horizon:settings.lighting.fog},clock);
  const horizon=(painting.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material;
  horizon.fragmentShader=horizon.fragmentShader.replace('gl_FragColor=vec4(c,alpha);',`
    float ripples=.0024*sin(q.x*97.)+.0012*sin(q.x*218.);
    float shore=1.-smoothstep(.001,.025,abs(q.y-horizonV-ripples));
    c=mix(c,vec3(.185,.400,.516),shore*.59);
    gl_FragColor=vec4(c,alpha);`);
  moonlitSky(horizon,lakeMoon,1.46);
  const dome=skyDome({top:'#62b5f5',horizon:settings.lighting.fog,sunDirection:sun,raySize:270,sunColor:'#ffeec4'},clock);
  softSun(dome);
  const sky=(dome.object.children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material;
  moonlitSky(sky,lakeMoon,1.46);
  if(useZenithCap()){
    const cloud=imageAsset(backgroundCapPath('environments/lake/zenith.webp'));
    dome.ready=cloud.ready;
    sky.uniforms.cloudCap={value:cloud.texture};
    sky.fragmentShader=zenithProjection('lake')+'uniform sampler2D cloudCap;\n'+sky.fragmentShader.replace(
      'gl_FragColor=vec4(c,1.);',`
      if(ray.y>capStart){
        vec3 paint=texture2D(cloudCap,capUV(ray)).rgb;
        float coverage=smoothstep(.13,.72,paint.r);
        vec3 cap=landscapeAmount>.5?mix(c,vec3(.042,.059,.092),coverage*.76):paint;
        c=mix(c,cap,capWeight(ray.y));
      }
      gl_FragColor=vec4(c,1.);`);
  }
  const stereo=!!context.xr?.();
  const surface=water({y:-.5,sunDirection:sun,deep:'#398eaa',reflectedSky:'#8bc9e8',waveHeight:.012,compact:stereo},settings,clock);
  goldenPath(surface,sun,stereo);
  const waterMaterial=((surface.object as T.Group).children[0] as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material;
  waterMaterial.fragmentShader=waterMaterial.fragmentShader.replace('gl_FragColor=vec4(aerial(c),1.);',`
    vec3 lakeColor=aerial(c);
    // Carry the same blue haze down from the painted shore over the far water.
    lakeColor=mix(lakeColor,vec3(.185,.400,.516),smoothstep(130.,320.,length(q))*.91);
    gl_FragColor=vec4(lakeColor,1.);`);
  moonlitWater(waterMaterial,lakeMoon,1.02);
  const mountainReflection=reflection(painting.object as T.Mesh,-.5,clock,'#529db6',.80);
  const mirror=(mountainReflection.object as T.Mesh).material as T.ShaderMaterial;
  // Intersect the viewing ray with the lake so reflected brushwork breaks into metre-scale wavelets.
  mirror.fragmentShader=mirror.fragmentShader.replace('vec3 c=tint;',`
    vec3 ray=vWorld-cameraPosition;
    vec2 lake=cameraPosition.xz+ray.xz*((waterLevel-cameraPosition.y)/min(-.001,ray.y));
    float shore=(1.-smoothstep(12.,140.,length(lake)))*(1.-smoothstep(.08,.58,length(fwidth(lake))));
    float chop=sin(lake.y*4.2+lake.x*.67+time*.83+1.7*sin(lake.x*.83+time*.41));
    float wave=sin(lake.y*9.3-lake.x*1.82-time*.95);
    q+=shore*vec2(.0031*chop,.0042*chop+.0027*wave);
    vec3 c=tint;`).replace('c*bands,alpha','c*bands,alpha*(1.-shore*.36)*smoothstep(.12,4.8,waterLevel-vWorld.y)');

  return assemble(meta,context,{...settings,probe:skyProbe('lake')},clock,[
    dome,painting,surface,mountainReflection,
    paintedCard({name:'forest-cliff',url:url('cliff'),yaw:-43,radius:108,width:67,height:48,waterfall:true},settings,clock),
    paintedCard({name:'left-pine-islet',url:url('islet'),yaw:-56,radius:49,width:17,height:13,haze:.02},settings,clock),
    lakeMist({x:0,y:1.5,z:-92,width:200,height:5,opacity:.37,color:settings.lighting.fog},clock),
    optional(waterfallSpray(clock)),paintedClouds(url('cloud'),clock),
    birds({count:18,distance:115,altitude:37,spread:125,color:'#315d80',seed:31},clock),
    island(settings,clock,workshop),...jetty(settings,workshop,stereo),sailing('lake',clock),
  ],{probe:skyProbe('lake',true)});
}
