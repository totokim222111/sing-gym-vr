import {sailing} from '../kit/sailing';
import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import type { EnvironmentContext, EnvironmentSettings } from '../types';
import { assemble, birds, motion, optional, skyDome } from '../kit';
import {breakwater,coastMoon,quayFloor} from './breakwater';
import {moonlitSky} from '../lake/moonlight';
import { paintedSky, painting } from './painting';
import { sunsetSea, mooringBuoys } from './sea';
import { gulls } from './life';
import { lighthouseBeam } from './lighthouseBeam';

export const meta={id:'coast',thumb:'environments/coast/thumb.webp',title:'노을 해안',description:'등대와 범선 사이로 노을이 내리는 돌 방파제'};
const sun=[-.81,.19,-.59] as const;
export const settings={
  laneContrast:1,exposure:.96,probe:skyProbe('coast'),
  lighting:{direction:sun,key:'#ffdaa3',sky:'#bdcfd8',ground:'#8d8981',rim:'#f6d29f',fog:'#c3b6a5',
    deck:{material:'hull',pigment:'#908b7d',ring:'#b09b71'}},
  lights:{direction:sun,ambient:'#d7d9d3',tint:'#ffe2ba'},
  fog:{color:'#c3b6a5',near:42,far:250},
  floor:quayFloor,
} satisfies EnvironmentSettings;

export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  const sky=skyDome({top:'#7797a8',horizon:settings.lighting.fog,sunDirection:sun,sunColor:'#fff1bb',sunRadius:8,raySize:156,rayStrength:.16},clock);
  const group=sky.object as T.Group;
  group.children[0].visible=false;
  group.children[1].renderOrder=-90;group.children[2].renderOrder=-91;
  const backdrop=paintedSky(settings,clock);
  const material=(backdrop.object as T.Mesh<T.BufferGeometry,T.ShaderMaterial>).material;
  moonlitSky(material,coastMoon,1.58,0,[.58,.80]);
  const parts=[sky,backdrop,sunsetSea(settings,clock),
    painting('left-coast.webp',130,-63,100,-19,44,settings),
    painting('right-cape.webp',66,62,96,-22,40,settings),
    painting('rear-hills.webp',195,180,210,-35,72,settings),
    painting('rear-hamlet.webp',155,180,112,-3,38,settings),
    ...breakwater(settings),
    birds({count:17,distance:160,altitude:23,spread:135,color:'#6c617f',seed:19},clock),
    optional(gulls(clock)),sailing('coast',clock),mooringBuoys(),lighthouseBeam(clock),
  ];
  const environment=assemble(meta,context,settings,clock,parts,{probe:'environments/coast/probe-night.png',direction:coastMoon});
  environment.root.traverse(o=>{if(o instanceof T.DirectionalLight){o.color.set('#ffc998');o.intensity=Math.PI*.24;}});
  return environment;
}
