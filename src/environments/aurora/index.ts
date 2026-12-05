import * as T from 'three';
import {assemble,motion,pairedRow,seeded} from '../kit';
import {lightPatches,revisedGround,revisedRoute,revisedSky} from '../kit/env4a-surfaces';
import {pavingGLSL} from '../kit/neogym-scenery';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {blendSky,zenithProjection} from '../kit/zenith';
import {skyProbe,useZenithCap} from '../zenithAssets';
import {snowField} from './drifts';

export const meta={id:'aurora',title:'오로라 빙원',description:'관측 기지 앞 얼어붙은 강에 오로라의 푸른 주름이 비칩니다.',thumb:'environments/aurora/thumb.webp'};
const direction=[-.67,.54,-.37] as const;
const settings:EnvironmentSettings={
  lighting:{direction,key:'#e1ecf7',sky:'#99b7d3',ground:'#73869b',rim:'#add4ea',fog:'#516e8c',
    deck:{material:'hull',pigment:'#43545e',ring:'#7b929e'}},
  lights:{direction,ambient:'#7b91a9',tint:'#d4e1eb'},fog:{color:'#516e8c',near:28,far:102},
  floor:()=>-.22,exposure:.94,laneContrast:1,probe:skyProbe('aurora')
};

// Folded lower hem, translucent vertical rays and a second, more distant curtain.
// Wrapped harmonics keep the sheet continuous at the rear meridian.
const auroralLight=`
  float t=time*.046;
  float fold=sin(3.*az+t+.83*sin(5.*az-t*.44));
  float hem=.45+.095*fold+.037*sin(7.*az-t*.32);
  float lift=elevation-hem;
  float veil=smoothstep(-.012,.024,lift)*exp(-max(0.,lift)*(6.5+2.*sin(az*3.)));
  float rays=.70+.13*sin(59.*az+6.*fold+t+lift*3.)+.07*sin(137.*az+4.*fold-.48*t)+.05*sin(239.*az+12.*fold);
  float knots=.58+.25*sin(3.*az+fold)+.17*sin(11.*az+3.*fold-t);
  float arc=veil*rays*(.52+.48*cos(az-.5))*(.36+.88*knots);
  float back=elevation-(.71+.14*sin(az*2.+.5*sin(az*4.)-t*.42));
  float silk=smoothstep(-.02,.022,back)*exp(-max(0.,back)*8.)*(.48+.39*sin(4.*az+fold)+.13*cos(64.*az+fold));
  c+=smoothstep(.29,.39,elevation)*(vec3(.033,.166,.214)*arc+
    vec3(.045,.079,.145)*silk+vec3(.014,.039,.069)*exp(-abs(lift)*54.));`;
const upperCurtain=`
  vec3 curtain(vec3 d){
    vec2 p=2.*d.xz/(1.+d.y);
    float t=time*.046;
    float x=.89*p.x+.46*p.y, z=-.46*p.x+.89*p.y;
    float bend=z-.25-.16*sin(3.6*x+t*.45)-.042*sin(8.*x-t*.7);
    float fringe=.66+.22*sin(56.*x+7.*bend+t)+.12*sin(115.*x-.49*t);
    float hem=exp(-abs(bend)*24.)+smoothstep(-.01,.12,bend)*exp(-max(0.,bend)*6.);
    float veil=exp(-abs(bend+.36+.095*sin(x*5.-t*.3))*12.);
    return vec3(.018,.090,.116)*hem*fringe+vec3(.016,.029,.064)*veil;
  }
  vec3 upperSky(vec3 d){return vec3(.005605,.013702,.038204)+curtain(d);}`;
export function createEnvironment(context:EnvironmentContext){
  const iceModels=['pressure','serac','shelf','fracture'];
  const clock=motion(),rng=seeded(162),places=pairedRow(4.1,93,6.2,(d,s,i)=>{
    const model=iceModels[(i+(s>0?1:0))%4],scale=.73+rng()*.75;
    return [{model,x:s*((i===0?7.0:5.90)+rng()*1.62),y:-.22,z:-d+(rng()-.4)*3.0,yaw:rng()*6.28,scale,contact:[1.54,1.20]}];
  });
  const guides=pairedRow(5.8,75,11.3,(d,s,i)=>[{model:'flag',x:s*((i===0?6.47:4.32)+rng()*.28),
    y:-.22,z:-d+s*.54+(rng()-.5)*1.5,yaw:s*.34+rng()*.54,scale:.82+rng()*.26,contact:[.35,.39]}]);
  const station={model:'observatory',x:12.2,y:-.22,z:-12.6,scale:1.47,yaw:-.90,contact:[2.4,2.9] as const};
  for(const [x,z,scale,yaw] of [[-4.5,9.6,1.14,-1.5],[-5.6,13.6,1.04,-1.4],[-6.4,17.7,1.12,-1.28],
    [-7.2,22.9,1.07,-1.2],[-8.6,28.8,1.05,-.96],[-10.7,35.4,1.15,-.72],[-12.4,43.8,.99,-.87],[-14.8,52.8,.91,-.80]]){
    guides.push({model:'flag',x,z,y:-.22,yaw,scale,contact:[.35,.39]});
  }
  places.push(...guides,station,
    {model:'serac',x:-4.95,y:-.22,z:7.8,yaw:-.44,scale:1.31,contact:[1.55,1.47]},
    {model:'pressure',x:7.2,y:-.22,z:9.3,yaw:1.23,scale:.9,contact:[1.4,1.12]},
    {model:'supplies',x:-5.6,y:-.22,z:18.2,yaw:.46,scale:1.35,contact:[1.37,.90]},
    {model:'shelf',x:6.2,y:-.22,z:19.5,yaw:-.91,scale:1.8,contact:[1.6,1.4]},
    {model:'fracture',x:10.6,y:-.22,z:23.1,yaw:.53,scale:1.8,contact:[1.6,1.4]});
  const doorAxis=new T.Vector2(Math.sin(station.yaw),Math.cos(station.yaw));
  const doorCenter=new T.Vector2(station.x,station.z).addScaledVector(doorAxis,2.21*station.scale);
  const sky=revisedSky(meta.id,'#111f37',clock,`${auroralLight}
    float quiet=exp(-az*az*29.)*exp(-elevation*elevation*154.);
    c*=1.-.39*quiet;`,.27,1.42,'',upperCurtain);
  const ground=revisedGround(meta.id,clock,settings,sky,`
    // Offset layers make broad snow hummocks with a lit side and a soft lee.
    vec2 windAxis=rotateTile(p,-.39);
    float scallops=softNoise(p*.25+vec2(2.2,6.8));
    vec2 driftUV=windAxis*vec2(.31,.38)+vec2(.4,-.62)*scallops;
    float drift=smoothstep(.20,.82,softNoise(driftUV));
    float slopeX=smoothstep(.20,.82,softNoise(driftUV+vec2(.16,0.)))-drift;
    float slopeZ=smoothstep(.20,.82,softNoise(driftUV+vec2(0.,.18)))-drift;
    float bank=smoothstep(2.75,5.55,abs(p.x+.40*(scallops-.5))+.78*scallops);
    vec3 n=normalize(vec3(.023*sin(p.y*.77)+.019*fine.r,1.,.018*cos(p.x*1.9)));
    vec3 reflected=reflect(normalize(vWorld-cameraPosition),n);
    float az=atan(reflected.x,-reflected.z),elevation=asin(reflected.y)+.065*fine.r;
    c=vec3(0.);
    ${useZenithCap()?`if(reflected.y<capEnd){${auroralLight}}
    if(reflected.y>capStart)c=mix(c,curtain(reflected),capWeight(reflected.y));`:auroralLight}
    vec3 ice=grain.rgb*grain.rgb*vec3(.30,.43,.59)+vec3(.014,.026,.040)+vec3(.013,.025,.042)*grain.a;
    float relief=(drift-.5)*.27+slopeX*.54+slopeZ*.16;
    float frost=mix(fine.b,softNoise(p*4.4),.70);
    vec3 snow=vec3(.209,.294,.401)*(1.+relief+.081*(frost-.5)+.125*(scallops-.5));
    float sculpt=max(0.,dot(normalize(vNormal),normalize(vec3(-.67,.54,-.37))));
    float slope=1.-smoothstep(.91,1.,vNormal.y);
    vec3 lee=mix(vec3(.53,.63,.82),vec3(1.08,1.09,1.14),smoothstep(.27,.75,sculpt));
    snow*=mix(vec3(1.),lee,slope);
    snow+=vec3(.012,.035,.053)*(.33+.67*cos(az-.44)*cos(az-.44))*(.39+.61*drift);
    vec3 reflection=${useZenithCap()?blendSky('reflected','sampleBackground(skyMap,vec2(.5+az/6.283,.27+elevation/1.42+grain.r*.012),0.).rgb','vec3(.005605,.013702,.038204)'):'sampleBackground(skyMap,vec2(.5+az/6.283,.27+elevation/1.42+grain.r*.012),0.).rgb'};
    float reflectance=pow(1.-max(0.,dot(n,normalize(cameraPosition-vWorld))),4.);
    float broadSky=(.44+.56*scallops)*(.62+.38*cos(az-.45));
    vec3 diffuseCurtain=vec3(.007,.024,.039)*broadSky;
    c=mix(ice+diffuseCurtain+(c*.32+reflection*.24)*reflectance,snow,bank);
    vec2 door=p-doorCenter;
    float ahead=dot(door,doorAxis);
    float width=.44+.39*max(0.,ahead);
    float across=dot(door,vec2(doorAxis.y,-doorAxis.x))/width;
    float spill=smoothstep(-.15,.32,ahead)*exp(-max(0.,ahead)*.71-across*across*1.7);
    c=mix(c,c*.58+vec3(.38,.22,.105),spill*.82);
    c*=1.-.55*exp(-p.x*p.x*.05)*smoothstep(21.,63.,-p.y);`,{},
    pavingGLSL+(useZenithCap()?zenithProjection('aurora')+upperCurtain:'')+'varying vec3 vNormal; uniform vec2 doorAxis,doorCenter;');
  for(let i=0;i<20;i++){
    const s=i%2?1:-1;
    places.push({model:iceModels[i%4],x:s*(18+rng()*14),y:-.32,z:18-rng()*81,
      scale:.81+rng()*1.95,yaw:rng()*6.28,contact:[1.4,1.3]});
  }
  const terrain=ground.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>;
  Object.assign(terrain.material.uniforms,{doorAxis:{value:doorAxis},doorCenter:{value:doorCenter}});
  const ice=places.filter(place=>iceModels.includes(place.model));
  terrain.geometry=snowField(terrain.geometry,ice,terrain.position.z);
  const formations=revisedRoute(meta.id,settings,places,27,`
    if(abs(rough-.24)<.005 && response.y<.01){
      float facing=max(0.,dot(v,n)),rim=pow(1.-facing,2.3);
      vec2 under=rotateTile(xy,.29)+vec2(dot(v,n),v.y)*.19*(.25+luminance);
      float inside=texture2D(detailMap,under).b;
      float fault=smoothstep(.26,.68,inside)*smoothstep(.13,.53,detail.b);
      float fractureAxis=local.y*(2.+3.9*tileSeed.x)+local.x*(3.+7.*tileSeed.y)-local.z*(2.+6.*tileSeed.z);
      float layers=sin(fractureAxis+inside*1.7);
      float band=smoothstep(.83,.97,layers)*(1.-smoothstep(.25,1.5,fwidth(layers)))*(.29+.71*fault);
      float height=smoothstep(.01,.76,local.y);
      float key=smoothstep(-.26,.68,dot(n,lookKeyDirection));
      vec3 deep=mix(vec3(.008,.019,.058),vec3(.027,.073,.155),height);
      c=(deep+fault*vec3(.052,.090,.153)+band*vec3(.044,.082,.132))*(.44+.56*height);
      c+=key*vec3(.032,.054,.090)*height+rim*vec3(.195,.248,.326)*(.41+.59*height);
      alpha=1.-rim*.32*height;
    }else if(abs(rough-.95)<.003){
      float lee=smoothstep(-.16,.79,dot(n,lookKeyDirection));
      c=base*mix(vec3(.31,.40,.59),vec3(.85,.95,1.),lee)*(.88+.22*detail.b);
    }else if(rough<.61){c=alloyLight(base,n,v,rough);}
    else if(rough>.65){c*=.83+.28*sqrt(detail.b);}
    if(abs(response.y-.72)<.005)emissionScale=.12+.88*pow(max(0.,cos(time*2.4)),12.);
    `,'uniform float time;',{time:clock.time},{alphaToCoverage:true});
  const position=(x:number,y:number,z:number)=>{
    const a=station.yaw,s=station.scale;
    return {x:station.x+s*(x*Math.cos(a)+z*Math.sin(a)),y:station.y+y*s,
      z:station.z+s*(z*Math.cos(a)-x*Math.sin(a)),yaw:a};
  };
  return assemble(meta,context,settings,clock,[sky,ground,formations,
    lightPatches('marker-light-on-ice',guides.map(p=>({...p,y:p.y+.018,width:.49,length:.66,strength:.38})),'#668db7',true),
    lightPatches('marker-light-cards',guides.map(p=>({...p,x:p.x+.1,y:p.y+.65*(p.scale??1),z:p.z+.045,width:.20,length:.16,strength:.20})),'#789cc6',false),
    lightPatches('observatory-window-glow',[{...position(0,.83,2.24),width:.39,length:.30,strength:.26}], '#c4a074',false)]);
}
