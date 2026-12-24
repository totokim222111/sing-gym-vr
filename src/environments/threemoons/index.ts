import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {driftingDust,lightsAndSeeds} from './life';
import {settings} from './light';
import {duskSky} from './sky';
import {plateau} from './terrain';

export const meta={id:'threemoons',fixedMood:'day' as const,title:'세 개의 달',
  description:'세 달의 그림자가 엇갈리는 황혼의 현무암 고원입니다.',thumb:'environments/threemoons/thumb.webp'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  return assemble(meta,context,settings,clock,[plateau(clock),duskSky(),driftingDust(clock),lightsAndSeeds(clock)]);
}
