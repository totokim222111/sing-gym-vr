import * as T from 'three';
import {imageAsset,type Motion} from '../kit';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentSettings} from '../types';

/** The brightest part of the curtains stands to the right, a little behind the player. bake.py uses the same bearing. */
export const key=[.56,.66,.36] as const;
export const WATER=-.22;
export const haze='#1b3450';
/** Ground map, (x, z) in metres. Repeated in art/env/aurora/bake.py. */
const LOW=[-34,-50],HIGH=[34,52];
/** The ship's masthead: position and heading as placed by bake.py. */
export const SHIP={x:4.5,z:57,yaw:-2.24};

export const settings:EnvironmentSettings={
  lights:{direction:key,ambient:'#7f9dbd',tint:'#d3e6ef'},
  lighting:{direction:key,key:'#bfdbe8',sky:'#6f92ba',ground:'#3d5068',rim:'#8fc4dc',fog:haze,
    deck:{material:'hull',pigment:'#3a4958',ring:'#7ea9bf'}},
  fog:{color:haze,near:45,far:260},laneContrast:.9,probe:skyProbe('aurora'),
  floor:(x,z)=>Math.abs(x)<5&&z>-75?WATER:undefined,
};

/** Whole beats since the venue opened, carried smoothly across every beat. Every cycle of the
 * curtains, the drifting snow and the scanner divides 960, so the wrap is invisible. */
export function showClock(){
  const pulse={value:0};let last=0;
  return {pulse,advance(_time:number,beat:number){
    const step=((beat-last)%1+1)%1;last=beat;
    if(step<.5)pulse.value=(pulse.value+step)%960;
  }};
}
export type Show=ReturnType<typeof showClock>;

/** Pictures shared by ground and ice. `mirror` is the venue seen from the lane, by azimuth and elevation. */
export function surfaces(){
  const load=(name:string,linear=true)=>{
    const image=imageAsset('environments/aurora/'+name+'.webp');
    if(linear)image.texture.colorSpace=T.NoColorSpace;
    image.texture.wrapS=image.texture.wrapT=T.RepeatWrapping;image.texture.anisotropy=4;return image;
  };
  const river=load('river',false),glacier=load('glacier'),snow=load('snow'),ground=load('ground'),mirror=load('mirror',false);
  ground.texture.wrapS=ground.texture.wrapT=mirror.texture.wrapT=T.ClampToEdgeWrapping;
  return {river,glacier,snow,ground,mirror,ready:Promise.all([river,glacier,snow,ground,mirror].map(i=>i.ready)).then(()=>{})};
}
export type Surfaces=ReturnType<typeof surfaces>;

export const lightUniforms=(clock:Motion,show:Show)=>({time:clock.time,beat:clock.beat,pulse:show.pulse});
const f=(n:number)=>n.toFixed(4),v3=(v:readonly number[])=>`vec3(${v.map(f).join(',')})`;

/** Curtain light, sky fill, lamplight and night air for every surface of the venue. */
export const polarLightGLSL=`
  const vec3 KEY=${v3(new T.Vector3(...key).normalize().toArray())},LAMP=vec3(1.,.53,.20);
  const float TURN=6.2831853;
  uniform float time,beat,pulse;
  float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  // The folds overhead pass their colour over the land in broad slow bands, 64 beats a cycle.
  vec3 curtainLight(vec2 p){
    float s=sin(dot(p,vec2(.071,.052))+1.4*sin(p.y*.043+TURN*pulse/96.)-TURN*pulse/64.);
    return mix(vec3(.205,.400,.640),vec3(.190,.520,.660),.5+.5*s)*(.92+.20*s);
  }
  vec3 fillLight(float up){return mix(vec3(.018,.036,.074),vec3(.050,.100,.190),up);}
  // Air thickens towards the horizon and glows a little under the bright curtain.
  vec3 airAt(vec3 ray){
    float toward=max(0.,dot(normalize(ray.xz+1e-5),normalize(KEY.xz)));
    return mix(vec3(.0110,.0290,.0600),vec3(.0065,.0170,.0420),smoothstep(0.,.35,ray.y))+vec3(.004,.020,.030)*pow(toward,3.);
  }
  vec3 air(vec3 c,vec3 p){
    vec3 d=p-cameraPosition;float l=length(d);
    return mix(c,airAt(d/l),.80*(1.-exp(-l*l*.000060)));
  }
  // The lane's end stays calm and a little darker for whatever comes out of it.
  float calm(vec3 p){return 1.-.42*exp(-p.x*p.x*.030)*smoothstep(18.,70.,-p.z)*(1.-smoothstep(3.,9.,p.y));}
  uniform sampler2D mirror;
  vec3 mirrorAt(vec3 r,float lod){
    vec2 q=vec2(atan(r.x,-r.z)*.15915494+.5,asin(clamp(r.y,0.,1.))*.63661977);
    return textureLod(mirror,clamp(q,vec2(0.,.004),vec2(1.,.996)),lod).rgb;
  }`;

/** Signed metres from the river's edge, the same curve as art/env/aurora/field.py. */
export const riverGLSL=`
  float river(vec2 p){
    float s=p.x<0.?-1.:1.;
    float half1=4.8+1.7*smoothstep(-16.,0.,p.y)+4.5*(1.-smoothstep(-98.,-55.,p.y))+40.*pow(smoothstep(8.,64.,p.y),1.5);
    return abs(p.x)-half1-.55*sin(p.y*.21+s*1.3)-.28*sin(p.y*.53+s*2.1);
  }
  uniform sampler2D groundMap;
  // Baked light at a point of the ground: curtain visibility, open sky, lamplight.
  vec3 bakedGround(vec2 p,vec3 coarse){
    vec2 q=(p-vec2(${f(LOW[0])},${f(LOW[1])}))/vec2(${f(HIGH[0]-LOW[0])},${f(HIGH[1]-LOW[1])});
    vec2 e=smoothstep(vec2(0.),vec2(.06),q)*(1.-smoothstep(vec2(.94),vec2(1.),q));
    vec3 g=texture2D(groundMap,vec2(q.x,1.-q.y)).rgb;
    return mix(coarse,g,e.x*e.y);
  }`;

/** Wind-packed snow. \`light\` is curtain visibility, open sky and lamplight. */
export const snowGLSL=`
  uniform sampler2D snowMap;
  vec3 snowShade(vec3 p,vec3 n,vec3 v,vec3 light,float range){
    vec2 q=mat2(.83,.55,-.55,.83)*p.xz;
    vec3 fine=texture2D(snowMap,q*.27).rgb,wide=texture2D(snowMap,mat2(.94,-.34,.34,.94)*p.xz*.061).rgb;
    vec2 slope=(fine.gb-.5)*(1.-smoothstep(10.,46.,range))*1.5+(wide.gb-.5)*1.7;
    vec3 m=normalize(n+vec3(slope.x*.83+slope.y*-.55,0.,slope.x*.55+slope.y*.83)*.85*max(.2,n.y));
    float lit=max(0.,(dot(m,KEY)+.10)/1.10)*light.x,tone=(.80+.24*fine.r)*(.78+.42*wide.r);
    vec3 albedo=vec3(.74,.83,.92)*tone;
    vec3 c=albedo*(fillLight(.5+.5*m.y)*light.y+curtainLight(p.xz)*lit*.90*(.45+.55*light.y)+LAMP*light.z*light.z*4.*.95);
    // Forward glints on the crests, and a few resting crystals within arm's reach of the eye.
    c+=curtainLight(p.xz)*pow(max(0.,dot(m,normalize(v+KEY))),18.)*.10*light.x;
    float close=1.-smoothstep(3.5,8.,range);
    if(close>0.){vec2 g=p.xz*24.,i=floor(g);float h=hash(i);
      vec2 o=fract(g)-.5-.5*(vec2(hash(i+3.7),hash(i-9.1))-.5);
      c+=vec3(.42,.62,.76)*step(.955,h)*(1.-smoothstep(.05,.30,length(o)))*close*(.25+.75*light.x)*.45;}
    return c;
  }`;
