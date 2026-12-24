import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {motes,shafts} from './air';
import {vault} from './hall';
import {lake} from './lake';
import {settings,showClock,surfaces} from './light';
import {quartzMaterial} from './quartz';
import {stoneMaterial} from './stone';
import {world} from './world';

export const meta={id:'geode',fixedMood:'day' as const,title:'수정 대공동',description:'검은 지하 호수를 가로지르는 돌길에서 천장 틈의 햇살과 공중에 뜬 수정을 만납니다.',thumb:'environments/geode/thumb.webp'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),show=showClock(),maps=surfaces();
  const hall=world(stoneMaterial(maps,clock,show),quartzMaterial(maps,clock,show),show.pulse),water=lake(maps,clock,show);
  return assemble(meta,context,settings,clock,[
    {object:hall.object,ready:Promise.all([hall.ready,maps.ready]).then(()=>{}),update(time,beat,camera){show.advance(beat);hall.update!(time,beat,camera);}},
    water,vault(),shafts(show),motes(clock,show),
  ]);
}
