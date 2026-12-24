import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';
import plan from './plan.json';

export {plan};
type V3=[number,number,number];
/** Degrees clockwise from straight ahead, degrees above the horizon. The build script reads the same plan. */
export const toward=({azimuth,elevation}:{azimuth:number;elevation:number}):V3=>{
  const r=Math.PI/180,c=Math.cos(elevation*r);return [Math.sin(azimuth*r)*c,Math.sin(elevation*r),-Math.cos(azimuth*r)*c];};
export const sun=toward(plan.sun),moons=plan.moons.map(toward);

export const settings:EnvironmentSettings={
  lights:{direction:sun,ambient:'#8a92a4',tint:'#f3cda8'},
  lighting:{direction:[sun[0],.42,sun[2]],key:'#ffc08c',sky:'#7f9fae',ground:'#5d4b56',rim:'#f0a874',fog:'#6d5058',
    deck:{material:'hull',pigment:'#4f4b4a',ring:'#b08a5c'}},
  fog:{color:'#6d5058',near:30,far:260},laneContrast:1,exposure:1,probe:skyProbe('threemoons'),
  floor:(x,z)=>z<-80||z>9?undefined:Math.abs(x)<2.8?plan.causeway:-.5,
};

const f=(n:number)=>n.toFixed(5);
export const vec=(v:readonly number[])=>`vec3(${v.map(f).join(',')})`;
const flat=Math.hypot(sun[0],sun[2]);
/** Dusk shared by rock, ground, water, dust and sky: a low copper sun, two moons, teal overhead, warm haze. */
export const duskGLSL=`
  const vec3 SUN=${vec(sun)},AFTERGLOW=${vec([sun[0]/flat,0,sun[2]/flat])};
  // Air over the basin: copper under the sunset, dusty rose ahead, slate mauve behind.
  vec3 hazeAt(vec3 ray){
    float s=dot(normalize(ray.xz+vec2(.0001,0.)),AFTERGLOW.xz)*.5+.5,s2=s*s;
    vec3 c=mix(vec3(.082,.078,.135),vec3(.215,.112,.108),smoothstep(.10,.86,s));
    c+=vec3(.52,.115,.002)*s2*s2*s2*s2*s2*s2;
    return mix(c,mix(vec3(.030,.088,.130),vec3(.150,.120,.115),s2),smoothstep(.05,.42,ray.y));
  }
  // The clean upper sky. prepare.py paints the same ramp into the top of the plate.
  vec3 upperSky(vec3 ray){
    float s=dot(ray.xz,AFTERGLOW.xz);
    vec3 c=mix(vec3(.0165,.0880,.1290),vec3(.0062,.0290,.0560),smoothstep(.50,.98,ray.y));
    return c*(1.+.42*s)+vec3(.020,.012,.002)*max(0.,s);
  }
  vec3 air(vec3 c,vec3 p){
    vec3 d=p-cameraPosition;float l=length(d);vec3 ray=d/l;
    float low=exp(-max(0.,p.y+2.)*.055);
    float a=1.-exp(-l*(.0017+.0036*low)*smoothstep(4.,60.,l));
    return mix(c,hazeAt(ray),a);
  }
  // sun visibility, moonlight already weighted by its angles, lamps, openness
  vec3 daylight(vec3 pigment,vec3 n,vec4 l,float gain,float fill,float warm){
    float s=max(0.,dot(n,SUN)),o=l.w*l.w;
    vec3 c=vec3(1.,.405,.135)*3.7*gain*l.x*s/(.35+.65*s);
    c+=vec3(.36,.54,.84)*l.y*.62;
    c+=(mix(vec3(.070,.060,.082),vec3(.150,.235,.300),.5+.5*n.y)+vec3(.250,.092,.050)*warm*max(0.,.35+.65*dot(n,AFTERGLOW)))*o*1.25*fill;
    c+=vec3(1.,.56,.235)*l.z*l.z*5.2;
    return pigment*c;
  }`;
