import * as T from 'three';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';
import plan from './plan.json';

/** Low morning sun behind the right shoulder. The city hangs above it and takes the same light almost level. */
const direction=(v:number[])=>new T.Vector3().fromArray(v).normalize();
export const sun=direction(plan.sun),citySun=direction(plan.citySun),moon=direction(plan.moon);
export const floorY=plan.deck;
/** Half width of the deck; the same outline stands in art/env/inverted/bridge.mjs. */
export function deckHalf(z:number){
  const a=plan.half,b=plan.balcony;
  return z>5.2?a:z>3.2?a+(b-a)*(5.2-z)/2:z>-5.2?b:z>-7.2?a+(b-a)*(z+7.2)/2:a;
}

export const settings:EnvironmentSettings={
  laneContrast:.75,exposure:1,probe:skyProbe('inverted'),
  lighting:{direction:sun.toArray(),key:'#ffd9a6',sky:'#a8bcd6',ground:'#b9bfc6',rim:'#ffe3bd',fog:'#a9bdd6',
    deck:{material:'hull',pigment:'#6d7072',ring:'#b0764a'}},
  lights:{direction:sun.toArray(),ambient:'#b6c6dc',tint:'#fff1dc'},
  fog:{color:'#a9bdd6',near:70,far:420},
  floor:(x,z)=>z>58||z<-76||Math.abs(x)>deckHalf(z)?undefined:floorY,
};

const v3=(v:T.Vector3)=>`vec3(${v.toArray().map(n=>n.toFixed(5)).join(',')})`;
/** Light on the bridge and on the city, the air between, and what glass and metal mirror. The city follows the same
 *  numbers as the ray tracer (tools/gen/env/inverted/city.py, prepare.py). baked: sun, moon, open sky, lamps. */
export const invertedLightGLSL=`
  const vec3 SUN=${v3(sun)},CITY_SUN=${v3(citySun)},MOON=${v3(moon)};
  uniform float time;
  bool night(){return landscapeAmount>.5;}
  float sunward(vec3 d){return dot(d.xz,SUN.xz)/(length(d.xz)+1e-4)*${(1/Math.hypot(sun.x,sun.z)).toFixed(5)};}
  vec3 airTone(vec3 d){
    float high=smoothstep(.02,.62,d.y);
    if(night())return mix(vec3(.022,.036,.078),vec3(.018,.025,.050),high);
    float w=max(0.,.5+.5*sunward(d));w=w*w*w*w*w;
    return mix(mix(vec3(.300,.500,.765),vec3(.985,.770,.500),w),mix(vec3(.120,.245,.480),vec3(.330,.360,.440),w),high);
  }
  vec3 around(vec3 d){                           // Cloud below, city above, bright air between.
    float t=smoothstep(0.,.45,abs(d.y));
    if(night())return mix(vec3(.030,.042,.075),d.y<0.?vec3(.035,.046,.078):vec3(.160,.115,.075),t);
    float w=max(0.,sunward(d));w=w*w*w;
    return mix(vec3(.50+.42*w,.62+.16*w,.80-.20*w),d.y<0.?vec3(1.12+.14*w,1.10+.06*w,1.10-.10*w):vec3(.27,.31,.36),t);
  }
  vec3 shoulder(vec3 c){
    float knee=night()?.55:.66;vec3 over=max(vec3(0.),c-knee);
    return min(c,vec3(knee))+over/(1.+over/(1.-knee));
  }
  vec3 cityAir(vec3 c,vec3 world){
    vec3 d=world-cameraPosition;float far=length(d),clear=exp(-max(0.,far-70.)/(night()?760.:430.));
    return shoulder(c*clear+airTone(d/far)*(1.-clear));
  }
  vec3 bridgeAir(vec3 c,vec3 world){
    vec3 d=world-cameraPosition;float far=length(d),clear=exp(-max(0.,far-26.)/(night()?620.:330.));
    return shoulder(c*clear+airTone(d/far)*(1.-clear));
  }
  vec3 bridgeLight(vec3 pigment,vec3 n,vec3 v,vec4 baked,float wrap,float through,float gloss,float metal){
    vec3 key=night()?MOON:SUN;
    float seen=night()?baked.y:baked.x,d=dot(n,key),lit=max(0.,(d+wrap)/(1.+wrap))*seen,open=baked.z,facing=max(0.,dot(n,v));
    float back=max(0.,-d)*seen*through,edge=pow(1.-facing,4.);
    vec3 warm=vec3(1.,.56,.22)*baked.w*baked.w,mirror=gloss>0.?around(reflect(-v,n))*mix(.30,1.,open):vec3(0.);
    vec3 shine=mirror*mix(vec3(.04+.55*edge),pigment*1.35+.35*edge,metal)*gloss;
    float spark=gloss>0.?pow(max(0.,dot(n,normalize(v+key))),mix(14.,90.,gloss))*seen*gloss:0.;
    if(night()){ // The city overhead is the lamp: soft warm light from above, a cold rim from the moon.
      vec3 fill=(mix(vec3(.026,.036,.064),vec3(.150,.112,.080),smoothstep(-.4,1.,n.y)))*mix(.25,1.,open*open);
      return pigment*(fill+vec3(.20,.27,.42)*(lit+.5*back)+warm*3.1)*(1.-.6*metal*gloss)+shine+vec3(.30,.38,.55)*spark*.5;
    }
    vec3 fill=(n.y<0.?mix(vec3(.47,.54,.66),vec3(.66,.69,.74),-n.y):mix(vec3(.47,.54,.66),vec3(.41,.47,.58),n.y))*mix(vec3(.20,.21,.27),vec3(1.),open);
    fill+=vec3(.20,.12,.04)*max(0.,sunward(n))*(1.-abs(n.y))*open;
    return pigment*(fill+vec3(2.15,1.48,.82)*lit+vec3(1.3,1.05,.40)*back+warm*.35)*(1.-.6*metal*gloss)+shine+vec3(1.,.84,.60)*spark*1.3;
  }`;
