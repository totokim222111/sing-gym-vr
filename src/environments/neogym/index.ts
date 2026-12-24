import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {shafts} from './air';
import {bay} from './bay';
import {floor} from './floor';
import {glass} from './glass';
import {hall} from './hall';
import {daylight,moon,settings} from './light';

export {settings};
export const meta={id:'neogym',title:'미래 체육관',description:'항구의 아침 해가 높은 유리벽으로 길게 드는 목조 훈련장입니다.',thumb:'environments/neogym/thumb.webp'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),light=daylight(clock);
  return assemble(meta,context,settings,clock,[hall(light),floor(light),bay(light),glass(light),shafts(light)],
    {probe:'environments/neogym/probe-night.png',direction:moon});
}
