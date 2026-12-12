import {assemble,motion} from '../kit';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {eclipseFiles} from '../eclipseAssets';
import {vault} from './vault';
import {lagoon} from './lagoon';
import {footlights} from './footlights';
import {amphitheatre} from './arches';

export const meta={id:'eclipse',fixedMood:'day' as const,title:'일식 수상 무대',
  description:'수평선 너머로 빛 고리가 떠오르고 물가의 은빛 아치에 박자가 흐릅니다.',
  thumb:'environments/eclipse/thumb.webp'};
const direction=[-.18,.44,-.88] as const;
const settings:EnvironmentSettings={
  lights:{direction,ambient:'#8396df',tint:'#ffe1cc'},
  lighting:{direction,key:'#ffd6ba',sky:'#9899ec',ground:'#4f5687',rim:'#c2deff',fog:'#554e93',
    deck:{material:'hull',pigment:'#424a70',ring:'#b1b6ff'}},
  fog:{color:'#514e83',near:14,far:113},laneContrast:.91,
  floor:(x,z)=>Math.abs(x)<3.38&&z>-88&&z<34?-.154:undefined,
  probe:eclipseFiles.probe,
};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),sky=vault(clock);
  return assemble(meta,context,settings,clock,[sky,lagoon(clock,sky),amphitheatre(clock),footlights(clock)]);
}
