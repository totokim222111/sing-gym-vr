import * as T from 'three';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';

/** The visible disk. Its reflection sheen on the granite uses the same bearing. */
export const moon=new T.Vector3(-.3149,.4772,-.8204).normalize();
/** Shaping light: the moon's side, opened a little so the court's faces are not all backlit. */
export const key=[-.46,.62,-.63] as const;
export const haze='#263a5f';
export const court=-.42;

export const settings:EnvironmentSettings={
  lights:{direction:key,ambient:'#93a6ca',tint:'#dfe5f0'},
  lighting:{direction:key,key:'#ccd8ea',sky:'#8094bb',ground:'#5c5a62',rim:'#cdb68e',fog:haze,
    deck:{material:'stone',pigment:'#5b6273',ring:'#a2855a'}},
  fog:{color:haze,near:42,far:270},laneContrast:.9,probe:skyProbe('palace'),
  floor:(x,z)=>z<-72||z>34?undefined:Math.abs(x)<2.82?-.18:Math.abs(x)<4.62?-.28:court,
};

export const LAMP={x:5.35,reach:.5,z:12.4,step:8.8,count:8};
export const RANK={x:6.35,z:10.2,step:4.4,count:18};

const v3=(v:readonly number[])=>`vec3(${v.map(n=>n.toFixed(5)).join(',')})`;
/** Moonlight, cool sky fill and the lanterns' warm pools, shared by paving and buildings. */
export const courtLightGLSL=`
  const vec3 MOON=${v3(moon.toArray())},KEY=${v3(new T.Vector3(...key).normalize().toArray())};
  uniform float time,beat;
  float cellHash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // The mean stays put; only the flame breathes. The beat lifts it by a fifth at most.
  float flame(float seed){return (.95+.035*sin(time*2.1+seed*9.)+.022*sin(time*5.3+seed*21.))*(1.+2.4*(beat-1.));}
  vec3 moonlight(vec3 pigment,vec3 n,vec3 v,float gloss){
    float lit=max(0.,(dot(n,KEY)+.16)/1.16),up=.5+.5*n.y;
    vec3 c=pigment*(mix(vec3(.034,.043,.070),vec3(.118,.160,.262),up)+vec3(.50,.60,.79)*lit);
    float s=pow(max(0.,dot(n,normalize(v+KEY))),mix(9.,52.,gloss));
    return c+vec3(.40,.51,.70)*s*lit*gloss*.34+vec3(.030,.044,.075)*pow(1.-max(0.,dot(n,v)),4.)*up;
  }
  // Lanterns stand in pairs, so only the nearest station on this side can reach a surface.
  vec3 lanternPool(vec3 p,vec3 n){
    float station=clamp(floor((${LAMP.z.toFixed(2)}-p.z)/${LAMP.step.toFixed(2)}+.5),0.,${LAMP.count-1}.);
    vec3 lamp=vec3(p.x<0.?-${(LAMP.x-LAMP.reach).toFixed(2)}:${(LAMP.x-LAMP.reach).toFixed(2)},${(court+2.38).toFixed(2)},${LAMP.z.toFixed(2)}-station*${LAMP.step.toFixed(2)});
    vec3 to=lamp-p;float q=dot(to,to);
    float wrap=max(0.,(dot(n,to)/sqrt(q+.02)+.25)/1.25);
    return vec3(1.,.57,.23)*wrap/(1.+.62*q*(.55+.12*q))*flame(station);
  }`;
