import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {skyProbe} from '../zenithAssets';
import {nightKey,settings} from './light';
import {geysers,scenery} from './scenery';
import {openSky} from './sky';

export const meta={id:'ringworld',title:'고리 행성의 아침',
  description:'푸른 얼음 골짜기를 지나는 관측로 위로 거대한 고리 행성이 떠 있습니다.',
  thumb:'environments/ringworld/thumb.webp'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  return assemble(meta,context,settings,clock,[openSky(),geysers(clock),scenery(clock)],
    {probe:skyProbe('ringworld',true),direction:[nightKey.x,nightKey.y,nightKey.z]});
}
