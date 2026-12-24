import * as T from 'three';
import {imageAsset,type Motion} from '../kit';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';
import plan from './plan.json';

export {plan};
export const WATER=plan.water;
const r=Math.PI/180,c=Math.cos(plan.sun.elevation*r);
/** Daylight falls through the crack along this line. The build traces the same one from plan.json. */
export const sun=[Math.sin(plan.sun.azimuth*r)*c,Math.sin(plan.sun.elevation*r),-Math.cos(plan.sun.azimuth*r)*c] as const;
export const haze='#4a434e';

export const settings:EnvironmentSettings={
  lights:{direction:sun,ambient:'#8d8799',tint:'#f0dcc4'},
  lighting:{direction:sun,key:'#ffe2b8',sky:'#8f879f',ground:'#4c4450',rim:'#e8c79a',fog:haze,
    deck:{material:'stone',pigment:'#4b454d',ring:'#a58b6c'}},
  fog:{color:haze,near:30,far:190},laneContrast:.7,probe:skyProbe('geode'),
  floor:(x,z)=>z<-80||z>16?undefined:Math.abs(x)<3.3?plan.lane:WATER,
};

/** Whole beats since the venue opened, carried smoothly across every beat. Every cycle here divides 960. */
export function showClock(){
  const pulse={value:0};let last=0;
  return {pulse,advance(beat:number){const step=((beat-last)%1+1)%1;last=beat;if(step<.5)pulse.value=(pulse.value+step)%960;}};
}
export type Show=ReturnType<typeof showClock>;

/** Pictures shared by rock, quartz and water. `lake` is the hall seen from the eye's mirror image under the water. */
export function surfaces(){
  const load=(name:string,linear=true)=>{
    const image=imageAsset('environments/geode/'+name+'.webp');if(linear)image.texture.colorSpace=T.NoColorSpace;
    image.texture.wrapS=image.texture.wrapT=T.RepeatWrapping;image.texture.anisotropy=4;return image;
  };
  const stone=load('stone'),druse=load('druse'),ground=load('ground-light'),lake=load('lake',false);
  ground.texture.wrapS=ground.texture.wrapT=lake.texture.wrapT=T.ClampToEdgeWrapping;
  return {stone,druse,ground,lake,ready:Promise.all([stone,druse,ground,lake].map(i=>i.ready)).then(()=>{})};
}
export type Surfaces=ReturnType<typeof surfaces>;
export const lightUniforms=(maps:Surfaces,clock:Motion,show:Show)=>({time:clock.time,pulse:show.pulse,stoneMap:{value:maps.stone.texture},lake:{value:maps.lake.texture}});

export const f=(n:number)=>n.toFixed(4);
export const vec=(v:readonly number[])=>`vec${v.length}(${v.map(f).join(',')})`;
const m=plan.map;
/** One daylight, one violet dusk under it, a few flames, and the air of a very large room. */
export const hallGLSL=`
  const vec3 SUN=${vec(sun)},CRACK=${vec(new T.Vector3(.50,.62,-.60).normalize().toArray())};
  const float WATER=${f(WATER)},TURN=6.2831853;
  uniform float time,pulse;uniform sampler2D stoneMap,lake;
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  // Warm under the opening, grey violet ahead, cool on the dark side.
  vec3 airAt(vec3 ray){
    vec2 h=normalize(ray.xz+vec2(1e-5,0.));float w=max(0.,dot(h,vec2(.74,-.67)));
    return mix(vec3(.034,.029,.052),vec3(.066,.056,.072),smoothstep(-.6,.7,dot(h,vec2(.35,-.94))))+vec3(.105,.074,.042)*w*w*w*(1.-.5*smoothstep(.2,.8,ray.y));
  }
  vec3 air(vec3 c,vec3 p){
    vec3 d=p-cameraPosition;float l=length(d);
    return mix(c,airAt(d/l),1.-exp(-max(0.,l-6.)*.0047));
  }
  // Targets come out of the lane's far end: whatever stands there keeps its voice down.
  float calm(vec3 p){return 1.-.45*exp(-p.x*p.x*.045)*smoothstep(24.,74.,-p.z)*(1.-smoothstep(2.5,9.,p.y));}
  // Flames on the landing are warm; the side cave on the dark shore breathes cold.
  vec3 localHue(vec3 p){return mix(vec3(1.,.50,.18),vec3(.34,.56,.95),smoothstep(-9.,-13.,p.x)*smoothstep(4.,-3.,p.z));}
  // light = beam, openness, lamps, soft daylight, as traced by build.mjs.
  vec3 daylight(vec3 n,vec4 l,vec3 p){
    vec3 c=vec3(1.,.80,.54)*6.2*l.x*max(0.,dot(n,SUN));
    float s=l.w*l.w*1.6;
    // Sun that has bounced off the lake dances slowly on whatever faces it.
    float wet=smoothstep(.10,.55,s)*(1.-smoothstep(.0,.6,n.y))*smoothstep(26.,4.,p.y)*(1.-l.x);
    if(wet>.01){
      vec2 q=vec2(p.x+p.z,p.y*1.5-abs(p.x-p.z)*.2)*.105;float t=pulse*TURN/64.;
      float a=texture2D(stoneMap,q+vec2(.03*sin(t),.05*cos(t))+vec2(0.,pulse/320.),3.6).r,b=texture2D(stoneMap,q*1.13+vec2(.4-.04*cos(t),.2-pulse/240.),3.6).r;
      s*=1.+wet*(2.6*pow(1.-min(1.,abs(a-b)*13.),4.)-.35);
    }
    c+=vec3(1.,.835,.665)*s*.60*(.62+.38*max(0.,dot(n,CRACK)));
    c+=mix(vec3(.050,.040,.062),vec3(.110,.096,.146),.5+.5*n.y)*l.y*l.y*3.1;
    return c+localHue(p)*l.z*l.z*4.;
  }
  // The hall by direction: azimuth across, elevation as a square root so the shore gets most rows.
  vec3 hallAt(vec3 r,float lod){
    vec2 q=vec2(atan(r.x,-r.z)*.15915494+.5,sqrt(asin(clamp(abs(r.y),.0005,1.))*.63661977));
    return textureLod(lake,vec2(q.x,clamp(q.y,.004,.996)),lod).rgb*mix(.45,1.,smoothstep(-.25,.02,r.y));
  }`;
export const groundGLSL=`
  uniform sampler2D groundMap;
  vec4 bakedGround(vec2 p,vec4 coarse){
    vec2 q=(p-${vec([m.x0,m.z0])})/${vec([m.width,m.depth])},e=smoothstep(vec2(0.),vec2(.04),q)*(1.-smoothstep(vec2(.96),vec2(1.),q));
    return mix(coarse,texture2D(groundMap,vec2(q.x,1.-q.y)),e.x*e.y);
  }`;
