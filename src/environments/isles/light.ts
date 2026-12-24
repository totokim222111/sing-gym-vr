import * as T from 'three';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';

/** Morning sun over the left shoulder; the big moon stands ahead on the left. art/env/isles/build.mjs bakes both. */
export const sun=new T.Vector3(-.56,.62,.55).normalize();
export const moon=new T.Vector3(-.5226,.4540,-.7216).normalize();
export const floorY=-.18;
/** Half width of the paving along the bridge; the same outline stands in art/env/isles/paving.mjs. */
export function bridgeHalf(z:number){
  return z>11.43?3.74:z>6.82?3.74+4.61*(11.43-z)/4.61:z>-5.78?8.35:z>-10.4?3.74+4.61*(z+10.4)/4.62:3.74;
}

export const settings:EnvironmentSettings={
  laneContrast:.55,exposure:1,probe:skyProbe('isles'),
  lighting:{direction:[-.56,.62,.55],key:'#fff0cf',sky:'#a9cdf6',ground:'#a9b7c4',rim:'#e9f1ff',fog:'#a5cdec',
    deck:{material:'stone',pigment:'#b3a68b',ring:'#c49a4c'}},
  lights:{direction:[-.56,.62,.55],ambient:'#b9d4f2',tint:'#fff8ea'},
  fog:{color:'#a5cdec',near:60,far:420},
  floor:(x,z)=>z>15||z<-78||Math.abs(x)>bridgeHalf(z)?undefined:floorY,
};

const v3=(v:T.Vector3)=>`vec3(${v.toArray().map(n=>n.toFixed(5)).join(',')})`;
/** Sun or moon, sky and cloud bounce, lamp pools and the air between. baked: sun, moon, open sky, lamps. */
export const islesLightGLSL=`
  const vec3 SUN=${v3(sun)},MOON=${v3(moon)};
  uniform float time;
  bool night(){return landscapeAmount>.5;}
  vec3 islesLight(vec3 pigment,vec3 n,vec3 v,vec4 baked,float wrap,float through,float gloss){
    vec3 key=night()?MOON:SUN;
    float seen=night()?baked.y:baked.x,d=dot(n,key),lit=max(0.,(d+wrap)/(1.+wrap))*seen,up=.5+.5*n.y,open=baked.z;
    float back=max(0.,-d)*seen*through,edge=pow(1.-max(0.,dot(n,v)),3.);
    float spark=gloss>0.?pow(max(0.,dot(n,normalize(v+key))),mix(10.,60.,gloss))*lit*gloss:0.;
    vec3 warm=vec3(1.,.50,.17)*baked.w*baked.w;
    if(night()){
      vec3 paint=pigment;pigment=mix(vec3(dot(pigment,vec3(.25,.60,.15))),pigment,.62); // Moonlight carries little colour.
      vec3 fill=mix(vec3(.040,.058,.104),vec3(.052,.082,.170),up)*open;
      vec3 c=pigment*(fill+vec3(.30,.40,.62)*(lit+back*.5))+paint*warm*3.4;
      return c+vec3(.30,.40,.60)*spark*.5+vec3(.05,.08,.15)*edge*up*open*pigment;
    }
    // Clouds below throw a pale light back up; closed corners fall towards blue violet.
    vec3 fill=mix(vec3(.30,.34,.42),vec3(.215,.345,.575),smoothstep(.1,.9,up))*mix(vec3(.20,.22,.36),vec3(1.),open*open);
    vec3 c=pigment*(fill+vec3(1.46,1.24,.88)*lit+vec3(.95,1.0,.42)*back+warm*.30);
    return c+vec3(1.,.93,.78)*spark*.45+pigment*vec3(.20,.30,.42)*edge*open;
  }
  vec3 islesAir(vec3 c,vec3 world){
    float d=length(cameraPosition-world),low=1.-smoothstep(-22.,2.,world.y);
    float air=1.-exp(-max(0.,d-14.)*(.0026+.0055*low));
    return night()?mix(c,vec3(.030,.052,.105)+vec3(.030,.040,.060)*low,min(.86,air*1.1)):mix(c,vec3(.42,.665,.90)+vec3(.12,.09,.04)*low,min(.80,air));
  }`;
