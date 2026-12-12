import {imageAsset} from './assets';
import {backgroundGLSL,backgroundPath} from './background';
import * as T from 'three';
import { color, finish, vertexWorld } from './core';
import type { EnvironmentPart, Motion } from './core';

export interface SkyOptions { top:string; horizon:string; bottom?:string; sunDirection:readonly [number,number,number]; sunColor?:string; sunRadius?:number; raySize?:number; rayStrength?:number; lateAfternoon?:boolean; gradientHeight?:number; laneHorizon?:string }
export function skyDome(o:SkyOptions,clock:Motion):EnvironmentPart {
  const object=new T.Group(),sun=new T.Vector3(...o.sunDirection).normalize();
  const tint=color(o.sunColor??'#ffe7a0');
  const material=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    uniforms:{top:color(o.top),horizon:color(o.horizon),bottom:color(o.bottom??o.horizon),sun:{value:sun},solar:tint,pulse:clock.beat,
      ...(o.laneHorizon?{laneHorizon:color(o.laneHorizon)}:{})},
    vertexShader:vertexWorld,fragmentShader:`
      uniform vec3 top,horizon,bottom,sun,solar;
      ${o.laneHorizon?'uniform vec3 laneHorizon;':''}
      uniform float pulse;
      varying vec3 vWorld;
      ${o.lateAfternoon?`
      float skyHash(vec2 p){return fract(dot(fract(p*.1031),fract(p.yx*.11369)+33.33)*17.17);}
      float skyNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(skyHash(i),skyHash(i+vec2(1,0)),f.x),mix(skyHash(i+vec2(0,1)),skyHash(i+1.),f.x),f.y);}
      `:''}
      void main(){
        vec3 ray=normalize(vWorld-cameraPosition);
        float h=ray.y;
        vec3 c=mix(horizon,top,smoothstep(0.,${o.gradientHeight?.toFixed(3)??(o.lateAfternoon?'.85':'.39')},h));
        c=mix(c,bottom,smoothstep(0.,.5,-h));
        float surround=smoothstep(.64,.999,dot(ray,sun))*(1.-smoothstep(.17,.40,h));
        float skyline=1.-smoothstep(0.,.21,abs(h));
        c=mix(c,solar,(surround*.22+skyline*.10)*pulse);
        ${o.laneHorizon?`
        float azimuth=abs(atan(ray.x,-ray.z));
        vec2 lane=vec2(azimuth/.32,(h+.021)/.14);
        c=mix(c,laneHorizon,exp(-dot(lane,lane)));
        `:''}
        ${o.lateAfternoon?`
        float solarAngle=1.-max(0.,dot(ray,sun));
        c=mix(c,solar,(exp(-solarAngle*6.)*.34+exp(-solarAngle*54.)*.27)*smoothstep(-.1,.25,h));
        vec2 cloud=ray.xz*vec2(8.,16.)/(.24+max(.05,h));
        float silk=skyNoise(cloud+skyNoise(cloud*.32)*3.)*.73+.27*skyNoise(cloud*2.2);
        float wisps=smoothstep(.56,.82,silk)*smoothstep(.16,.35,h)*(1.-smoothstep(.56,.96,h));
        c=mix(c,mix(vec3(.64,.50,.42),solar,.35+.45*surround),wisps*.24);
        `:''}
        gl_FragColor=vec4(c,1.);${finish}
      }`,
  });
  const dome=new T.Mesh(new T.SphereGeometry(600,32,16),material);dome.renderOrder=-100;object.add(dome);
  const disk=new T.Mesh(new T.CircleGeometry(o.sunRadius??5,40),new T.MeshBasicMaterial({color:o.sunColor??'#fff3b6',fog:false,depthWrite:false}));disk.position.copy(sun).multiplyScalar(450);disk.lookAt(0,0,0);disk.renderOrder=-98;object.add(disk);
  const rays={value:1};
  const haloMat=new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{tint,pulse:clock.beat,rayAmount:rays,strength:{value:o.rayStrength??.09}},
    vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float pulse,rayAmount,strength;
      varying vec2 vUv;
      void main(){
        vec2 p=vUv*2.-1.;
        float r=length(p), soft=max(0.,1.-r);
        float glare=soft*soft*soft;
        float angle=atan(p.y,p.x+.0001);
        float fan=smoothstep(.70,1.,cos(angle*9.+.62*sin(angle*4.))) *
          smoothstep(.10,.26,r)*(1.-smoothstep(.37,1.,r));
        gl_FragColor=vec4(tint,(glare+fan*.30*rayAmount)*strength*pulse);
        ${finish}
      }`,
  });
  const size=o.raySize??130;
  const halo=new T.Mesh(new T.PlaneGeometry(size,size),haloMat);halo.position.copy(sun).multiplyScalar(449);halo.lookAt(0,0,0);halo.renderOrder=-97;halo.name='solar-glow-and-rays';halo.userData.largeAdditiveSurface=true;object.add(halo);
  return {object,daylightObjects:[disk,halo],additiveMeshes:[halo],quality(q){halo.visible=q!=='low';rays.value=q==='high'?1:.48;}};
}

export interface PanoramaOptions { url:string; radius?:number; height?:number; centerY?:number; top:string; bottom:string; horizon?:string; opacity?:number; drift?:number }
/** Front is the image centre (u=.5); rear +Z holds the wrap seam. The shader
 * overlaps the first/last 2% on BOTH sides, in addition to offline seam blending. */
export function panorama(o:PanoramaOptions,clock:Motion):EnvironmentPart {
  const source=new URL(o.url,'http://localhost/');
  const key=source.pathname.match(/environments\/(.+?)(?:-hires)?\.webp$/)?.[1]??'';
  const {texture:map,ready}=imageAsset(backgroundPath(o.url));
  map.wrapS=T.RepeatWrapping;map.anisotropy=1;
  const material=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,transparent:(o.opacity??1)<1,uniforms:{map:{value:map},top:color(o.top),bottom:color(o.bottom),horizon:color(o.horizon??o.bottom),horizonV:{value:.5-(o.centerY??65)/(o.height??240)},horizonAmount:{value:o.horizon ? .16 : 0},pulse:clock.beat,alpha:{value:o.opacity??1},time:clock.time,drift:{value:o.drift??0}},vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`uniform sampler2D map;uniform vec3 top,bottom,horizon;uniform float alpha,time,drift,horizonV,horizonAmount,pulse;varying vec2 vUv;
${backgroundGLSL(key)}
void main(){vec2 q=vec2(fract(vUv.x+time*drift),vUv.y);vec3 c=sampleBackground(map,q,0.).rgb;
float edge=min(q.x,1.-q.x);vec3 other=sampleBackground(map,vec2(fract(1.-q.x),q.y),0.).rgb;c=mix(mix(c,other,.5),c,smoothstep(0.,.022,edge));
c=mix(top,c,1.-smoothstep(.85,.99,q.y));c=mix(bottom,c,smoothstep(0.,.12,q.y));
c=mix(c,horizon,(1.-smoothstep(.008,.14,abs(q.y-horizonV)))*horizonAmount*pulse);
gl_FragColor=vec4(c,alpha);${finish}}`});
  const object=new T.Mesh(new T.CylinderGeometry(o.radius??300,o.radius??300,o.height??240,128,1,true),material);
  // Cylinder's u=0 initially faces +Z; no rotation is needed.
  object.userData.backgroundKey=key;object.position.y=o.centerY??65;object.renderOrder=-99;
  return {object,ready};
}
