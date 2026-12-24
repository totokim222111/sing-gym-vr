import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {thinAir} from './air';
import {groundMaterial} from './ground';
import {iceMaterial} from './ice';
import {settings,showClock,surfaces} from './light';
import {scenery} from './scenery';
import {auroraCurtains,mountains,nightVault} from './sky';
import {stationMaterial} from './station';

export const meta={id:'aurora',title:'오로라 빙원',
  description:'관측 기지 앞 얼어붙은 강에 오로라의 푸른 주름이 비칩니다.',
  thumb:'environments/aurora/thumb.webp'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),show=showClock(),maps=surfaces();
  const land=scenery({snow:groundMaterial(maps,clock,show),ice:iceMaterial(maps,clock,show),station:stationMaterial(maps,clock,show)});
  return assemble(meta,context,settings,clock,[
    {...land,ready:Promise.all([land.ready,maps.ready]).then(()=>{}),update:show.advance},
    mountains(clock,show,maps),nightVault(clock,show,maps),auroraCurtains(clock,show,maps),thinAir(clock,show)]);
}
