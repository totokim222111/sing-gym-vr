import {skyProbe} from '../zenithAssets';
import type {EnvironmentContext} from '../types';
import {assemble,birds,clouds,motion,skyDome} from '../kit';
import {halos} from './air';
import {cloudBanks,cloudSea} from './clouds';
import {scenery} from './finish';
import {daylight,moon,settings} from './light';
import {sky} from './sky';

export {settings};
export const meta={id:'classic',thumb:'environments/classic/thumb.webp',title:'클래식 하늘',
  description:'구름바다 위로 솟은 열기구 정거장, 바람 좋은 아침의 이륙 갑판입니다.'};

/** Plain sky of the small preview deck in src/world/skyDeck.ts. */
export function classicParts(clock=motion()){
  return [skyDome({top:'#2f7fe6',horizon:'#dff3ff',sunDirection:[-.6,.7,-.5],sunRadius:3},clock),clouds({clusters:[[-35,17,-65,4],[42,22,-85,6],[-70,9,-35,6],[65,10,25,5],[8,23,75,6]]},clock)];
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),light=daylight(clock);
  return assemble(meta,context,settings,clock,[scenery(light),cloudSea(light),sky(light),cloudBanks(light),halos(clock),
    birds({count:9,distance:70,altitude:19,spread:40,color:'#5c6f88',seed:703},clock)],{probe:skyProbe('classic',true),direction:moon});
}
