import * as T from 'three';
import {skyProbe} from '../zenithAssets';
import type {Motion} from '../kit';
import type {EnvironmentSettings} from '../types';

/** Metres. The runway top meets the player's deck; the arena floor lies a podium lower. */
export const STAGE=-.18,FLOOR=-1.30;
export const RUNWAY={half:3.7,end:-74.6};
export const RING={x:0,y:1.755,z:-88,scale:1.3},RIG_Y=16.2;
export const haze='#0f1a2c';
export const key=[.46,.70,-.55] as const;

export const settings:EnvironmentSettings={
  lights:{direction:key,ambient:'#8fa0c0',tint:'#e8e2d8'},
  lighting:{direction:key,key:'#e6dccb',sky:'#6f83a8',ground:'#4b4a52',rim:'#e0b67c',fog:haze,
    deck:{material:'hull',pigment:'#272e3a',ring:'#b98d52'}},
  fog:{color:haze,near:40,far:260},laneContrast:.9,probe:skyProbe('arena'),
  floor:(x,z)=>z<RUNWAY.end||z>15?undefined:Math.abs(x)<3.6||z>-4&&Math.abs(x)<8.2?STAGE:FLOOR,
};

/** Whole beats since the venue opened, carried smoothly across every beat. Sweeps and
 * crowd waves use it, so nothing in the hall runs faster than the music. */
export function showClock(){
  const pulse={value:0};let last=0;
  return {pulse,advance(_time:number,beat:number){
    const step=((beat-last)%1+1)%1;last=beat;
    if(step<.5)pulse.value=(pulse.value+step)%960; // Every cycle divides 960, so the wrap is invisible.
  }};
}
export type Show=ReturnType<typeof showClock>;

/** Beams that land on the stands. The crowd shader brushes the same spots with light. */
export const POOLS=[
  {x:20.2,y:3.6,z:-27,swing:15,phase:.8,source:[10.4,12.2,-30]},
  {x:31.5,y:15.6,z:-50,swing:19,phase:3.1,source:[10.4,12.2,-54]},
] as const;
export const SWEEP=16; // Beats in a full swing, there and back.

export const lightUniforms=(clock:Motion,show:Show)=>({time:clock.time,beat:clock.beat,pulse:show.pulse});
const f=(n:number)=>n.toFixed(4),v3=(v:readonly number[])=>`vec3(${v.map(f).join(',')})`;
/** House light shared by every surface: the warm rig over the ring, a cool shaping light and haze. */
export const houseLightGLSL=`
  const vec3 KEY=${v3(new T.Vector3(...key).normalize().toArray())},RIG=${v3([0,9,RING.z])};
  const float TURN=6.2831853;
  uniform float time,beat,pulse;
  // One soft-edged stroke, with the same filtered width as the repeating lines.
  float stroke(float x,float w,float centre,float r){w=max(w,.0001);return clamp((min(x+w*.5,centre+r)-max(x-w*.5,centre-r))/w,0.,1.);}
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  // Warm air stands around the ring; everything else sinks into navy.
  vec3 hazeAt(vec3 ray){
    vec3 to=normalize(RIG-cameraPosition);float near=max(0.,dot(ray,to));
    float up=smoothstep(-.12,.38,ray.y);
    return mix(vec3(.0100,.0160,.0310),vec3(.0052,.0086,.0185),up)+vec3(.056,.035,.0155)*pow(near,60.)+vec3(.100,.068,.034)*pow(near,420.)+vec3(.0062,.0052,.0048)*pow(near,8.);
  }
  vec3 air(vec3 c,vec3 p){
    vec3 d=p-cameraPosition;float l=length(d);
    return mix(c,hazeAt(d/l),.80*(1.-exp(-l*l*.000078)));
  }
  vec3 rigLight(vec3 p,vec3 n,float wrap){
    vec3 to=RIG-p;float q=dot(to,to);
    return vec3(1.,.80,.56)*max(0.,(dot(n,to)/sqrt(q)+wrap)/(1.+wrap))/(1.+q*.0011);
  }
  // Two soft pools a side, driven by the same sines as the beams above them.
  float pools(vec3 p){
    float s=p.x<0.?-1.:1.;
    ${POOLS.map(({z,y,swing,phase},i)=>`vec2 q${i}=(p.zy-vec2(${f(z)}+${f(swing)}*sin(TURN*pulse/${SWEEP}.+${f(phase)}*s+s),${f(y)}))/vec2(5.6,3.9);`).join('')}
    return (exp(-dot(q0,q0))+.8*exp(-dot(q1,q1)))*smoothstep(10.,14.,abs(p.x));
  }
  vec3 houseLight(vec3 pigment,vec3 n,vec3 v,float gloss,vec3 p){
    float cool=max(0.,(dot(n,KEY)+.22)/1.22),up=.5+.5*n.y;
    vec3 c=pigment*(mix(vec3(.030,.040,.066),vec3(.066,.088,.138),up)+vec3(.235,.285,.375)*cool+rigLight(p,n,.35)*1.35);
    float s=pow(max(0.,dot(n,normalize(v+KEY))),mix(10.,60.,gloss));
    c+=vec3(.36,.42,.52)*s*gloss*.42;
    vec3 w=normalize(RIG-p);
    c+=vec3(.55,.40,.23)*pow(max(0.,dot(n,normalize(v+w))),mix(8.,40.,gloss))*gloss*.34/(1.+dot(RIG-p,RIG-p)*.0004);
    return c+vec3(.026,.036,.056)*pow(clamp(1.-dot(n,v),0.,1.),4.)*(.4+gloss);
  }`;
