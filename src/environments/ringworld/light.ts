import * as T from 'three';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';
import layout from './layout.json';

const toward=(azimuth:number,elevation:number)=>{
  const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;
  return new T.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e));
};
/** The low sun and the middle of the planet's disc, as traced by art/env/ringworld/build.mjs. */
export const sun=toward(layout.sun.azimuth,layout.sun.elevation),planet=toward(layout.planet.azimuth,layout.planet.elevation);
export const nightKey=toward(layout.planet.azimuth,layout.planet.elevation+6);
export const {walk,ground,dish,sectors}=layout;
const {taper}=walk;

export const settings:EnvironmentSettings={
  lights:{direction:[sun.x,sun.y+.22,sun.z],ambient:'#a9c0d8',tint:'#f3e8d8'},
  lighting:{direction:[sun.x,sun.y+.22,sun.z],key:'#e4d9cb',sky:'#9dbde0',ground:'#7a94b4',rim:'#f4e2c6',fog:'#a9c6cb',
    deck:{material:'hull',pigment:'#26364a',ring:'#8fa3ae'}},
  fog:{color:'#a9c6cb',near:40,far:260},laneContrast:.8,probe:skyProbe('ringworld'),
  floor:(x,z)=>{
    if(z<walk.front||z>walk.back)return undefined;
    const t=z<taper[1]?(z-taper[0])/(taper[1]-taper[0]):(taper[3]-z)/(taper[3]-taper[2]);
    return Math.abs(x)<walk.narrow+(walk.wide-walk.narrow)*Math.min(1,Math.max(0,t))?walk.y:-.92;
  },
};

export const f=(n:number)=>n.toFixed(5);
export const v3=(v:T.Vector3)=>`vec3(${f(v.x)},${f(v.y)},${f(v.z)})`;

/** One air, one sun, one planet for every surface. Night is `landscapeAmount`, set by the mood. */
export const lightGLSL=`
  const vec3 SUN=${v3(sun)},PLANET=${v3(nightKey)};
  const vec3 SUNLIGHT=vec3(1.42,1.02,.62),PLANETLIGHT=vec3(.205,.205,.355),EMBER=vec3(1.,.53,.20);
  bool dark(){return landscapeAmount>.5;}
  // Dawn: strongest under the sun at the left, thinning towards the front and gone at the right.
  const vec3 GLOW=normalize(vec3(SUN.x,.16,SUN.z));
  float dawn(vec3 d){return smoothstep(-.30,.95,dot(normalize(d.xz+vec2(1e-5)),normalize(SUN.xz)));}
  vec3 skyTone(vec3 d){
    float h=max(0.,d.y);
    if(dark()){
      vec3 c=mix(vec3(.0030,.0046,.0125),vec3(.0125,.0165,.0370),exp(-h*5.5));
      float p=max(0.,dot(d,PLANET));return c+vec3(.0125,.0120,.0220)*p*p*p*exp(-h*1.6);
    }
    vec3 c=mix(vec3(.0060,.0230,.0720),vec3(.105,.315,.500),exp(-h*2.4));
    c=mix(c,vec3(.560,.750,.790),exp(-h*6.6));
    float s=max(0.,dot(d,SUN)),low=exp(-h*3.2),east=dawn(d);
    vec3 blush=mix(vec3(.60,.335,.400),vec3(.98,.610,.375),exp(-h*9.));
    c=mix(c,blush,east*(.30+.70*east)*.92*exp(-h*h*22.)+.20*east*(1.-east)*exp(-h*h*16.));
    return c+vec3(.300,.175,.050)*s*s*s*s*low+vec3(.50,.33,.15)*pow(s,40.)*.55;
  }
  // Thin air: it lies low, thickens with distance and brightens towards the sun.
  vec3 air(vec3 c,vec3 world){
    vec3 to=world-cameraPosition;float range=length(to),a=1.-exp(-max(0.,range-14.)*.0046*exp(-max(0.,world.y)*.030));
    vec3 d=to/range;d.y=.035+max(0.,d.y)*.6;
    vec3 veil=skyTone(normalize(d))*(dark()?1.15:.86);
    return mix(c,veil,min(.86,a));
  }
  // Highlights bend over early, so a field of snow stays easy on the eye inside a headset.
  vec3 shoulder(vec3 c){vec3 over=max(vec3(0.),c-.46);return min(c,vec3(.46))+over/(1.+over/.36);}
  float sunFall(float nl){nl=max(0.,nl);return nl*2.5/(1.+1.5*nl);}
  vec3 dome(vec3 n){
    float up=.5+.5*n.y;
    return dark()?mix(vec3(.0085,.0105,.0225),vec3(.0175,.0230,.0500),up):mix(vec3(.105,.150,.205),vec3(.165,.265,.430),up)+vec3(.340,.125,.045)*pow(max(0.,dot(n,GLOW)),1.5);
  }
  // sunlit, planetlit: traced visibility. warm: traced lamplight.
  vec3 daylight(vec3 n,float sunlit,float planetlit,float open,float warm){
    vec3 c=dome(n)*open;
    if(dark())return c+PLANETLIGHT*max(0.,dot(n,PLANET)*.90+.10)*planetlit+EMBER*warm*.62;
    return c+SUNLIGHT*sunFall(dot(n,SUN))*sunlit+EMBER*warm*.085;
  }
  float warmOf(float v){return v*v*2.2;}
  float hash12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
`;
