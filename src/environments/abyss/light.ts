import * as T from 'three';
import type {Motion,imageAsset} from '../kit';
import type {EnvironmentSettings} from '../types';
import {skyProbe} from '../zenithAssets';
import plan from './plan.json';

export {plan};
export const sun=new T.Vector3(...plan.sun as [number,number,number]).normalize();
export const FLOOR=plan.floor,DOME=plan.dome.r;
const direction=sun.toArray() as [number,number,number],deep='#0c2a3c';

export const settings:EnvironmentSettings={
  lights:{direction,ambient:'#5f8796',tint:'#d3e6e2'},
  lighting:{direction,key:'#cfe6df',sky:'#5b93a8',ground:'#33464c',rim:'#a9d3da',fog:deep,
    deck:{material:'hull',pigment:'#3d4a50',ring:'#a88850'}},
  fog:{color:deep,near:14,far:110},laneContrast:1,probe:skyProbe('abyss'),
  floor:(x,z)=>Math.hypot(x,z)<9.7||Math.abs(x)<3.4&&z<0&&z>plan.tunnel.to?FLOOR:undefined,
};

/** Whole beats since the venue opened, carried smoothly across every beat. */
export function swimClock(){
  const pulse={value:0};let last=0;
  return {pulse,advance(beat:number){
    const step=((beat-last)%1+1)%1;last=beat;
    if(step<.5)pulse.value=(pulse.value+step)%960; // Every cycle divides 960, so the wrap is invisible.
  }};
}
export type Swim=ReturnType<typeof swimClock>;
export interface Mirror {map:{value:T.Texture|null};on:{value:number}}
type Picture=ReturnType<typeof imageAsset>;
/** Relief of rock and polyps, and the light the waves focus. */
export interface Grain {surface:Picture;light:Picture}
export const seaUniforms=(clock:Motion,grain:Grain)=>({time:clock.time,surface:{value:grain.surface.texture},wavelight:{value:grain.light.texture}});

export const f=(n:number)=>n.toFixed(5),v3=(v:T.Vector3|readonly number[])=>`vec3(${(v instanceof T.Vector3?v.toArray():v).map(f).join(',')})`;
/** Colour of the open water by direction, and what distance does to everything seen through it. */
export const waterGLSL=`
  const vec3 SUN=${v3(sun)};
  uniform float time;
  vec3 water(vec3 d){
    vec3 c=mix(vec3(.0024,.0120,.0310),vec3(.0062,.0440,.0960),smoothstep(-.62,.10,d.y));
    c=mix(c,vec3(.0260,.1800,.2550),smoothstep(-.02,.86,d.y));
    float s=max(0.,dot(d,SUN));
    return c*(.90+.30*dot(d.xz,${`vec2(${f(sun.x/Math.hypot(sun.x,sun.z))},${f(sun.z/Math.hypot(sun.x,sun.z))})`}))+vec3(.030,.135,.135)*s*s*s+vec3(.120,.260,.245)*pow(s,14.);
  }
  // Broad curtains of light that hang from the sun and drift slowly.
  float shafts(vec3 d){
    float a=atan(dot(d,${v3(new T.Vector3().crossVectors(sun,new T.Vector3(0,1,0)).normalize())}),dot(d,${v3(new T.Vector3().crossVectors(sun,new T.Vector3().crossVectors(sun,new T.Vector3(0,1,0))).normalize())}));
    float r=.5+.26*sin(a*11.+time*.050)+.17*sin(a*23.-time*.071+1.3)+.10*sin(a*41.+time*.043+.6);
    return r*r;
  }
  // x: how much of the colour survives (red dies first), the rest is filled with lit water.
  vec3 through(float l){return exp(-l*vec3(.0600,.0205,.0135));}
  float veil(float l){return 1.-exp(-l*.0225);}
`;
/** Light the waves focus. One function of world space, so patches run on from the reef over ribs, floor and whale. */
export const causticGLSL=`
  uniform sampler2D surface,wavelight;
  float caustic(vec3 p,float bias){
    vec2 q=(p.xz-SUN.xz/SUN.y*p.y)*.165;
    float a=texture2D(wavelight,q+time*vec2(.0075,.0042),bias).r,b=texture2D(wavelight,vec2(q.y,-q.x)*.83+time*vec2(-.0051,.0068)+.37,bias).r;
    float m=min(a,b)*2.85;m*=m;
    // Clouds and swell dim whole stretches of the pattern for a while.
    float patch_=.72+.42*sin(p.x*.21+p.z*.13+time*.06)*sin(p.z*.19-p.x*.08-time*.045+1.);
    return m*(.42+.42*m)*patch_; // About .9 on average, 3 to 4 along the bright threads.
  }
`;
/** Reads the venue's reflection picture; levels 0 (sharp) to 3 (soft). */
export const mirrorGLSL=`
  uniform sampler2D mirror;uniform float hasMirror;
  vec3 mirrorRow(vec2 uv,float row){vec4 a=texture2D(mirror,vec2(uv.x,(3.-row+clamp(uv.y,.004,.996))*.25));return a.rgb*a.a*8.;}
  vec2 mirrorUV(vec3 r){return vec2(.5+atan(r.x,-r.z)/6.2831853,.5+asin(clamp(r.y,-1.,1.))/3.1415927);}
  vec3 mirrored(vec3 r,float level){
    if(hasMirror<.5)return water(r);
    vec2 uv=mirrorUV(r);float row=min(floor(level),2.);return mix(mirrorRow(uv,row),mirrorRow(uv,row+1.),clamp(level-row,0.,1.));
  }
  // The picture was taken from the middle; bend the ray so it meets the shell at the right place.
  vec3 insideDome(vec3 p,vec3 r){
    float b=dot(p,r),c=dot(p,p)-${f(DOME*DOME)};
    return normalize(p+r*(-b+sqrt(max(0.,b*b-c)))-vec3(0.,1.6,0.));
  }
`;
