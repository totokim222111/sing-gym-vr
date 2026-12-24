import * as T from 'three';
import {skyProbe} from '../zenithAssets';
import type {Motion} from '../kit';
import type {EnvironmentSettings} from '../types';

/** Unit vector for a bearing (0 is straight ahead, right is positive) and a height, in degrees. */
const arc=(azimuth:number,elevation:number)=>{
  const a=T.MathUtils.degToRad(azimuth),e=T.MathUtils.degToRad(elevation);
  return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)] as const;
};
/** Shaping light. The shadows in the set were traced from these, so keep them in step with
 * art/env/ruins/scene.mjs. The visible sun is painted at -48 degrees; the moon is drawn at `disk`. */
export const sun=arc(-68,15.5),moon=arc(-56,36),disk=arc(-34,25);
export const BASE=-.19;
/** Frame of light.webp in metres (art/env/ruins/build.mjs). */
export const MAP={x:-32,z:-66,width:64,depth:92};
/** Bowls along the road, one pair a station: z, x and size. Also in scene.mjs. */
export const STATIONS=[[10.4,5.5,1],[-8.6,5.75,1],[-17.6,5,1],[-33.4,5.2,1],[-51.6,5.2,1],[-84.5,7.8,2.1]] as const;
export const LANTERNS=[[9.35,1.72,-.75],[17.6,3.2,1.9],[13.9,3.15,-6.7]] as const;

export const haze='#8a6260',nightHaze='#1d2c49';
export const settings:EnvironmentSettings={
  lights:{direction:sun,ambient:'#8f97b4',tint:'#f0c79c'},
  lighting:{direction:sun,key:'#ffc48a',sky:'#8090b8',ground:'#8a6a58',rim:'#d9995f',fog:haze,
    deck:{material:'stone',pigment:'#6a5140',ring:'#b9854c'}},
  fog:{color:haze,near:40,far:300},laneContrast:.9,probe:skyProbe('ruins'),
  floor:(x,z)=>Math.abs(x)<3.4&&z<30&&z>-88?BASE:undefined,
};

const v3=(v:readonly number[])=>`vec3(${v.map(n=>n.toFixed(5)).join(',')})`;
export const timeUniforms=(clock:Motion)=>({time:clock.time,beat:clock.beat});
/** Low sun, coloured sky and the bowls, shared by stone and sand. `landscapeAmount` is the night switch. */
export const desertLightGLSL=`
  uniform float time,beat;
  const vec3 SUN=${v3(sun)},MOON=${v3(moon)},GLOW=${v3(arc(-52,3))};
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  // A flame's mean stays put. The beat lifts it by a few percent.
  float flame(float seed){return (.95+.040*sin(time*2.3+seed*9.)+.025*sin(time*5.7+seed*21.))*(1.+1.2*(beat-1.));}
  // Dusty air: amber towards the sunset, mauve away from it.
  vec3 hazeAt(vec3 ray){
    if(landscapeAmount>.5)return vec3(.0165,.0310,.0660)+vec3(.012,.018,.030)*pow(max(0.,dot(ray,vec3(-.50,.22,-.83))),6.);
    float toward=max(0.,dot(ray,GLOW));
    return vec3(.196,.146,.205)+vec3(.40,.150,.010)*pow(toward,5.)+vec3(.30,.16,.03)*pow(toward,40.);
  }
  vec3 air(vec3 c,vec3 p){
    vec3 d=p-cameraPosition;float l=length(d),low=exp(-max(0.,p.y)*.085);
    return mix(c,hazeAt(d/l),(.60-.12*landscapeAmount)*(1.-exp(-l*l*(.000022+.000036*low)-l*.0010)));
  }
  // direct: baked visibility of sun and moon. open: baked sky. fire: baked or drawn firelight.
  vec3 desertLight(vec3 pigment,vec3 n,vec3 v,vec2 direct,float open,vec3 fire){
    float up=.5+.5*n.y;
    if(landscapeAmount>.5){
      float lit=max(0.,dot(n,MOON))*direct.y;
      vec3 sky=mix(vec3(.030,.040,.066),vec3(.066,.106,.205),up);
      // Moonlight takes most of the colour out of stone; the bowls give it back.
      vec3 pale=mix(pigment,dot(pigment,vec3(.30,.52,.18))*vec3(.86,1.,1.20),.45);
      return pale*(sky*open*(.35+.65*open)+vec3(.56,.76,1.16)*lit)+pigment*fire*1.35
        +vec3(.020,.032,.058)*pow(1.-max(0.,dot(n,v)),4.)*open;
    }
    float lit=max(0.,dot(n,SUN))*direct.x;
    vec3 sky=mix(vec3(.180,.108,.092),vec3(.120,.172,.390),up);
    sky+=vec3(.44,.19,.065)*max(0.,dot(n,GLOW))+vec3(.012,.026,.075)*max(0.,-dot(n,GLOW));
    vec3 c=pigment*(sky*open*(.40+.60*open)+vec3(2.70,1.30,.52)*lit+fire*.45);
    // Dust on every edge catches the last light.
    return c+vec3(.34,.150,.050)*pow(1.-max(0.,dot(n,v)),4.)*max(0.,dot(v,-GLOW)+.55)*(.15+.85*direct.x)*open*.5;
  }
  const vec3 FIRE=vec3(1.70,.76,.24);`;
