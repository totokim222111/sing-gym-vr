import {assemble,imageAsset,motion,pairedRow,seeded,type Placement} from '../kit';
import * as T from 'three';
import {fixtureLight,type LightCard} from '../kit/fixtureLight';
import type {EnvironmentContext} from '../types';
import {skyLanterns,groundMist} from './air';
import {courtyard} from './courtyard';
import {palaceProps} from './finish';
import {court,LAMP,RANK,settings} from './light';
import {moonlitSky} from './sky';

export const meta={id:'palace',fixedMood:'day' as const,title:'달빛 궁궐',
  description:'청사초롱이 밝힌 어도를 따라 품계석이 늘어서고, 보름달 아래 이층 정전의 문살에 불빛이 번집니다.',
  thumb:'environments/palace/thumb.webp'};

const HALF=Math.PI/2,BAY=4.2;
function layout(){
  const random=seeded(51);
  const lamps=pairedRow(-LAMP.z,-LAMP.z+LAMP.step*(LAMP.count-.5),LAMP.step,(d,s)=>[
    {model:'silkLantern',x:s*LAMP.x,y:court,z:-d,yaw:s>0?Math.PI:0,contact:[.42,.42]}]);
  const ranks=pairedRow(-RANK.z,-RANK.z+RANK.step*(RANK.count-.5),RANK.step,(d,s)=>[
    {model:'rankStone',x:s*RANK.x,y:court,z:-d,yaw:(random()-.5)*.07,contact:[.50,.42]}]);
  const fires=pairedRow(-6,52,14.6,(d,s,i)=>[
    {model:'stoneLantern',x:s*9.5,y:court,z:-d,yaw:(i+s)*.02,contact:[.98,.98]}]);
  const buildings:Placement[]=[
    {model:'hall',x:0,y:court,z:-114,scale:1.35},{model:'gate',x:0,y:court,z:43,yaw:Math.PI},
    // Council halls step up behind the corridors and close the painted joins.
    {model:'annex',x:-46,y:1.4,z:-40,yaw:HALF},{model:'annex',x:-45,y:1.2,z:9,yaw:HALF},
    {model:'annex',x:46,y:1.6,z:-9,yaw:-HALF},{model:'annex',x:49,y:1.4,z:-55,yaw:-HALF},
  ];
  for(let i=0;i<24;i++)for(const s of [-1,1])buildings.push({model:'bay',x:s*20,y:court,z:35.2-i*BAY,yaw:-s*HALF});
  for(let i=0;i<4;i++)for(const s of [-1,1])buildings.push({model:'bay',x:s*(14.7+i*BAY),y:court,z:40.6,yaw:Math.PI});
  for(let i=0;i<8;i++)for(const s of [-1,1])buildings.push({model:'bay',x:s*(40+i*BAY),y:court,z:-101,yaw:0});
  return {lamps,fires,places:[...lamps,...ranks,...fires,...buildings]};
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),granite=imageAsset('environments/palace/granite.webp'),{lamps,fires,places}=layout();
  granite.texture.colorSpace=T.NoColorSpace;granite.texture.wrapS=granite.texture.wrapT=T.RepeatWrapping;granite.texture.anisotropy=4;
  // A close halo only: the silk itself is the light, and nothing floods the lane.
  const cards:LightCard[]=[...lamps.map(({x,z})=>({x:x-Math.sign(x)*LAMP.reach,y:court+2.40,z,size:.52,power:.95})),
    ...fires.map(({x,z})=>({x,y:court+1.97,z,size:.72,power:.80}))].flatMap(({x,y,z,size,power})=>{
    const range=Math.hypot(x,z)||1,fade=power*(1-T.MathUtils.smoothstep(range,34,70));
    return [{center:[x,y,z] as const,across:[size*z/range,0,-size*x/range] as const,up:[0,size*1.15,0] as const,
      color:[1.0*fade,.50*fade,.17*fade] as const,shape:2}];
  });
  const halo=fixtureLight(cards,settings,clock),glow=halo.object.material;
  glow.uniforms.beat=clock.beat;
  glow.fragmentShader='uniform float beat;'+glow.fragmentShader.replace('gl_FragColor=vec4(c,alpha);','gl_FragColor=vec4(c*(1.+3.*(beat-1.)),alpha);');
  return assemble(meta,context,settings,clock,[moonlitSky(clock),courtyard(granite,clock),
    palaceProps(places,granite,clock),skyLanterns(clock),groundMist(clock),halo]);
}
