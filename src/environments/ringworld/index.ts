import {backgroundPath} from '../kit/background';
import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import { assemble, finish, imageAsset, motion, seeded, type Motion, type Placement } from '../kit';
import { nightProps, paintedVault } from '../kit/paintedVault';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {iceField,vents,walkway} from './ice';
import {ringPlanetGLSL} from './planet';

export const meta={id:'ringworld',title:'고리 행성의 아침',description:'얼음 위 관측로를 따라가면 간헐천 너머로 거대한 행성의 고리가 떠오릅니다.',thumb:'environments/ringworld/thumb.webp'};
const direction=[-.82,.43,-.36] as const;
const settings:EnvironmentSettings={lights:{direction,ambient:'#aec1d3',tint:'#f4ead9'},
  lighting:{direction,key:'#ffe2b9',sky:'#bdcfe3',ground:'#849bb3',rim:'#f6e4cd',fog:'#c0d2de',
    deck:{material:'hull',pigment:'#657581',ring:'#a8b5ba'}},
  fog:{color:'#c0d2de',near:31,far:161},laneContrast:1,probe:skyProbe('ringworld'),
  floor:(x,z)=>Math.abs(x)<3.8&&z>=-77&&z<=31?-.27:-1.48};

function stations(){
  const p:Placement[]=[];
  for(const s of [-1,1])for(const z of [26,12,-4,-19,-34,-52,-73]){
    p.push({model:'beacon',x:s*3.56,y:-.27,z:z+s*.41,contact:[.42,.42]});
  }
  for(const [x,z,yaw,scale] of [[-7,-9,.82,.90],[12,-34,-1.18,1.0],[-16,10,2.46,1.16],[6,23,-1.80,.84]]){
    p.push({model:'mast',x,y:-1.48,z,yaw,scale,contact:[1.32,1.32]});
  }
  p.push({model:'lander',x:23,y:-1.53,z:-13,scale:1.62,yaw:-.88,contact:[3.08,2.02]});
  const random=seeded(751);
  for(const [x,z,spread] of [[-15,-24,8],[42,-54,14],[-29,27,12],[17,31,8],[17,-79,9]]){
    for(let j=0;j<9;j++)p.push({model:'pressureIce',x:x+(random()-.5)*spread,y:-1.58,z:z+(random()-.5)*spread,
      yaw:random()*5.7,scale:.44+random()*1.18});
  }
  return p;
}

function iceGlints(clock:Motion){
  // The same ring plane and camera-facing basis as the offline plate.
  const axis=new T.Vector3(-.2588,.515,-.818).normalize();
  const east=new T.Vector3().crossVectors(axis,new T.Vector3(0,1,0)).normalize();
  const up=new T.Vector3().crossVectors(east,axis);
  const pole=new T.Vector3(-.245,.93,.27).normalize();
  const a=new T.Vector3(pole.y,-pole.x,0).normalize(),b=new T.Vector3().crossVectors(pole,a);
  const random=seeded(324),positions:number[]=[],phases:number[]=[];
  for(let i=0;i<130;i++){
    const az=random()*Math.PI*2,r=1.50+random()*.75;
    const p=a.clone().multiplyScalar(r*Math.cos(az)).addScaledVector(b,r*Math.sin(az));
    const ray=axis.clone().multiplyScalar(3.94-p.z).addScaledVector(east,p.x).addScaledVector(up,p.y).normalize();
    if(ray.dot(axis)>.958||ray.y<.14)continue;
    positions.push(...ray.multiplyScalar(292).toArray());phases.push(random()*12);
  }
  const geometry=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(positions,3))
    .setAttribute('phase',new T.Float32BufferAttribute(phases,1));
  const material=new T.ShaderMaterial({uniforms:{time:clock.time,pulse:clock.beat},defines:{AUTHORED_NIGHT:1},
    transparent:true,depthWrite:false,vertexShader:`attribute float phase;uniform float time,pulse;varying float flash;
      void main(){flash=pow(.5+.5*sin(time*.49+phase*3.),14.)*pulse;
        gl_PointSize=1.4+1.5*flash;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float flash;void main(){float d=length(gl_PointCoord-.5)*2.;
      gl_FragColor=vec4(.94,.90,.85,flash*(1.-smoothstep(.04,1.,d))*.63);${finish}}`});
  const object=new T.Points(geometry,material);object.name='ring-ice-glints';return {object};
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  const clouds=imageAsset(backgroundPath('environments/ringworld/planet-clouds.webp'));
  clouds.texture.wrapS=T.RepeatWrapping;
  const vault=paintedVault(meta.id,settings,clock,{horizon:.416,verticalSpan:2.9,
    fragmentLibrary:ringPlanetGLSL,upperPlate:`
    vec4 upperPlate(vec3 d,bool night){
      vec2 p=capUV(d)-.5;
      if(!night){
        // Continue the ice-blue atmosphere into the darker upper sky.
        return vec4(mix(vec3(.106,.284,.351),vec3(.129,.31,.373),.5+.55*p.x-.28*p.y),1.);
      }
      // The lower plate has both diffuse starlight and point sources. Rebuild
      // them separately so bright source stars cannot turn into blurry disks.
      float crossBand=p.y+.19+.31*p.x+.047*sin(7.*p.x);
      float haze=exp(-crossBand*crossBand*35.)*(.66+.17*sin(9.*p.x)+.16*cos(11.*p.y+5.*p.x));
      vec3 dust=vec3(.0012,.0020,.0046)+vec3(.0023,.0027,.0048)*haze;
      vec2 grid=225.*d.xz/(1.+d.y),cell=floor(grid);
      vec3 j=fract(vec3(cell.xyx)*vec3(.1031,.1030,.0973));
      j+=dot(j,j.yxz+33.33);
      vec3 seed=fract((j.xxy+j.yzz)*j.zyx);
      vec2 offset=fract(grid)-(.25+.5*seed.xy);
      float radius=.109+.047*seed.x,variance=radius*radius;
      vec2 footprint=fwidth(grid);
      float filtered=variance+dot(footprint,footprint)/24.;
      float star=exp(-.5*dot(offset,offset)/filtered)*variance/filtered*step(.79,seed.z);
      vec3 light=mix(vec3(.094,.11,.16),vec3(.15,.108,.085),seed.y);
      return vec4(dust+light*star*(.16+.84*seed.x*seed.x*seed.x),1.);
    }`,plateColor:`
    float skyline=smoothstep(.51,.98,plate.a);
    bool dark=landscapeAmount>.5;
    if(!dark){
      float centre=smoothstep(.92,.981,dot(normalize(ray.xz),vec2(0.,-1.)));
      float horizon=1.-smoothstep(.31,.58,abs(ray.y));
      float tint=centre*horizon*(.46+.54*skyline);
      c=mix(c,c*vec3(.80,.82,1.02)+vec3(.017,.019,.026),tint*.73);
    }
    c=drawPlanet(c,ray,skyline,dark);
    for(int i=0;i<2;i++){
      vec3 moon=i==0?vec3(.900,.309,-.310):vec3(-.843,.454,.290);
      float r=length(ray-moon),size=i==0?.0103:.0068;
      float moonCoverage=(1.-smoothstep(size-fwidth(r),size+fwidth(r),r))*skyline;
      vec3 light=vec3(.65,.69,.72)*(.66+.34*sqrt(max(0.,1.-pow(r/size,2.))));
      c=mix(c,light,moonCoverage*(dark?.50:.77));
    }`});
  vault.object.material.uniforms.planetClouds={value:clouds.texture};
  const ready=Promise.all([vault.ready,clouds.ready]).then(()=>{});
  const {dayPlate,nightPlate}=vault.object.material.uniforms;
  const props=nightProps(meta.id,settings,stations(),`
    vec3 reflected=reflect(-v,n);
    float edge=pow(1.-abs(dot(n,v)),2.);
    lit+=vec3(.13,.17,.20)*(1.-rough)*(.24+edge)*smoothstep(-.11,.27,reflected.y);
    if(rough>.17&&rough<.19&&abs(local.x)>1.7){
      vec2 cell=fract(vec2(local.x*6.,local.z*13.));
      float wires=smoothstep(.39,.5,max(abs(cell.x-.5),abs(cell.y-.5)));
      lit=mix(vec3(.027,.056,.108)+vec3(.06,.065,.08)*max(n.y,0.),vec3(.22,.25,.26),wires*.73);
    }
    if(rough>.42&&rough<.46){
      vec3 foilWave=vec3(local.x*91.+local.y*27.,local.y*87.+local.z*20.,local.z*98.-local.x*23.);
      lit*=.82+.29*abs(sin(foilWave.x+sin(foilWave.y)))*smoothstep(-.1,.63,n.y);
    }
    lit*=1.-response.y*.75*smoothstep(28.,85.,length(vWorld-cameraPosition));
  `,`c*=1.-response.y*.91*smoothstep(25.,79.,length(vWorld-cameraPosition));`);
  return assemble(meta,context,settings,clock,[{...vault,ready},iceField(dayPlate.value,nightPlate.value),
    walkway(),props,vents(clock),iceGlints(clock)],{probe:skyProbe('ringworld',true)});
}
