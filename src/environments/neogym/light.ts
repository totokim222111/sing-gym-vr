import * as T from 'three';
import {imageAsset,type Motion} from '../kit';
import {exposurePair} from '../kit/assets';
import type {EnvironmentSettings} from '../types';
import {bearing,FLOOR,GROUND,HALL,MOON,PANES,PENDANT,SUN} from './plan';

export const sun=bearing(SUN.azimuth,SUN.elevation),moon=bearing(MOON.azimuth,MOON.elevation);
/** Gloves and glass props take their shape from the same side, a little higher. */
const key=bearing(SUN.azimuth,32);

export const settings:EnvironmentSettings={
  laneContrast:.72,exposure:1,probe:'environments/neogym/probe.png',
  lighting:{direction:key,key:'#ffe6c4',sky:'#b9c8d4',ground:'#8a7a66',rim:'#ffdfb4',fog:'#8f8c84',
    deck:{material:'timber',pigment:'#8a6c4c',ring:'#2c4a4e'}},
  lights:{direction:key,ambient:'#c6cbd0',tint:'#fff0da'},
  fog:{color:'#8f8c84',near:50,far:190},
  floor:()=>FLOOR,
};

/** Two authored lights. Moods only swap these numbers, so nothing compiles while playing. */
const moods={
  day:{key:[3.35,2.62,1.78],low:[.80,.80,.78],high:[.34,.50,.78],haze:[.300,.292,.272],lamp:.80,panes:1},
  night:{key:[.10,.14,.24],low:[.030,.040,.066],high:[.010,.020,.052],haze:[.030,.030,.038],lamp:1.55,panes:0},
};

export function daylight(clock:Motion){
  const bay=exposurePair('environments/neogym/bay.webp','environments/neogym/bay-night.webp',true);
  const floor=exposurePair('environments/neogym/floor.webp','environments/neogym/floor-night.webp',true);
  const surface=imageAsset('environments/neogym/surface.webp');
  floor.day.colorSpace=surface.texture.colorSpace=T.NoColorSpace;
  surface.texture.wrapS=surface.texture.wrapT=T.RepeatWrapping;surface.texture.anisotropy=4;floor.day.anisotropy=4;
  const vector=()=>({value:new T.Vector3()});
  const uniforms={time:clock.time,beat:clock.beat,night:{value:0},keyDir:vector(),keyLight:vector(),low:vector(),high:vector(),haze:vector(),lamp:{value:1}};
  const mood=(night:boolean)=>{
    const m=night?moods.night:moods.day;uniforms.night.value=Number(night);uniforms.keyDir.value.set(...(night?moon:sun));
    for(const [slot,value] of [[uniforms.keyLight,m.key],[uniforms.low,m.low],[uniforms.high,m.high],[uniforms.haze,m.haze]] as const)slot.value.set(value[0],value[1],value[2]);
    uniforms.lamp.value=m.lamp;bay.mood?.(night);floor.mood?.(night);
  };
  mood(false);
  return {uniforms,mood,bay:bay.day,floor:floor.day,surface:surface.texture,ready:Promise.all([bay.ready,floor.ready,surface.ready]).then(()=>{})};
}
export type Daylight=ReturnType<typeof daylight>;

const f=(n:number)=>n.toFixed(4);
/** Baked maps are written with the far end first, so v is flipped against z. */
export const floorUV=(p:string)=>`((${p}-vec2(${f(GROUND[0])},${f(GROUND[1])}))/vec2(${f(GROUND[2])},${f(GROUND[3])})*vec2(1.,-1.)+vec2(0.,1.))`;

export const lightGLSL=`
  uniform float time,beat,night,lamp;
  uniform vec3 keyDir,keyLight,low,high,haze;
  const vec3 LAMPLIGHT=vec3(1.,.715,.42);
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // Air in the hall: palest towards the glass on the left, warm and thin under the gallery.
  vec3 aerial(vec3 c,vec3 p){
    vec3 ray=p-cameraPosition;float d=length(ray);
    float air=1.-exp(-max(0.,d-6.)*mix(.0043,.0036,night));
    return mix(c,haze*(1.-.34*ray.x/max(d,.01)),air);
  }
  vec3 roll(vec3 c){c*=mix(1.28,1.45,night);return c*(1.+.06*c)/(1.+.34*c);}
  // Straight bands seen through a soft kernel of width w.
  float band(float x,float a,float b,float w){return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.);}
  // The room by direction from a point inside it: glass wall, end window, rooflight, pendants and warm timber.
  vec3 room(vec3 p,vec3 r,float blur){
    vec3 c=mix(vec3(.060,.052,.044),vec3(.150,.118,.084),clamp(r.x*.5+.5,0.,1.))*mix(1.,.30,night);
    if(r.x<-.001){
      float t=(${f(HALL.left+.1)}-p.x)/r.x,y=p.y+r.y*t,z=p.z+r.z*t,w=.05+blur*t;
      float open=band(y,${f(PANES[0][0])},${f(PANES[0][1])},w)+band(y,${f(PANES[1][0])},${f(PANES[1][1])},w)+band(y,${f(PANES[2][0])},${f(PANES[2][1])},w);
      float u=(z-3.)/6.+.5,post=1.-boxLine(u,w/6.,.5,.021);
      float bars=1.-boxLine(u*4.,w/1.5,.5,.017);
      open*=post*bars*band(z,${f(HALL.end)},${f(HALL.back)},1.+w);
      vec3 sky=mix(low,high,smoothstep(.02,.55,r.y));
      if(r.y<.02)sky=mix(sky,low*vec3(.42,.52,.58),smoothstep(.02,-.04,r.y));
      c=mix(c,sky,min(1.,open));
    }
    if(r.z<-.05){
      float t=(${f(HALL.end)}-p.z)/r.z,w=.1+blur*t;vec2 q=p.xy+r.xy*t;
      c=mix(c,low*.55,band(q.x,-7.,7.,w)*band(q.y,3.7,9.35,w)*step(p.x+r.x*t,12.));
    }
    if(r.y>.02){float rise=smoothstep(.02,.14,r.y);
      float t=(${f(PENDANT.y)}-p.y)/r.y,w=.09+blur*t;vec2 q=p.xz+r.xz*t;
      float station=q.y/6.,on=band(abs(fract(station+.5)-.5)*6.,-1.,${f(PENDANT.half)},w+.05);
      float mid=floor(station+.5)*6.,lit=1.-step(.5,fract(mid/12.+.25));
      float line=band(abs(q.x),${f(PENDANT.x-.05)},${f(PENDANT.x+.05)},w)*min(1.,.1/w*1.6);
      c+=LAMPLIGHT*lamp*(.9+1.5*night)*line*on*rise*mix(.35,1.,clamp(lit,0.,1.))*smoothstep(-92.,-60.,q.y);
      float s=(10.6-p.y)/r.y;q=p.xz+r.xz*s;w=.2+blur*s;
      c=mix(c,high*1.15+low*.18,band(q.x,-1.7,1.7,w)*.8*rise*band(q.y,-88.,16.,2.+3.*w));
    }
    return c;
  }`;
