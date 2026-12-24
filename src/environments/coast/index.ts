import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {beam,gulls,halos,spray} from './air';
import {scenery} from './finish';
import {daylight,moon,settings} from './light';
import {paving} from './paving';
import {sea} from './sea';
import {sky} from './sky';

export {settings};
export const meta={id:'coast',thumb:'environments/coast/thumb.webp',title:'노을 해안',
  description:'노을이 바다로 내려앉는 화강암 방파제 끝에 하얀 등대가 서 있습니다.'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),light=daylight(clock);
  return assemble(meta,context,settings,clock,[scenery(light),paving(light),sea(light),sky(light),
    gulls(light),spray(light),halos(clock),beam(clock)],{probe:'environments/coast/probe-night.png',direction:moon});
}
