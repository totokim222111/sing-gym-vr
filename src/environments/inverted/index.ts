import {assemble,motion} from '../kit';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentContext} from '../types';
import {cloudSeas} from './clouds';
import {bridgeDeck,railingGlass} from './deck';
import {halos,traffic} from './life';
import {moon,settings} from './light';
import {paintedSky} from './sky';
import {risingWater} from './water';
import {bridgeAndCity} from './world';

export {settings};
export const meta={id:'inverted',title:'거꾸로 선 도시',description:'구름바다 위 다리 끝에 거꾸로 매달린 도시의 큰 탑이 내려와 닿습니다.',thumb:'environments/inverted/thumb.webp'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),cars=traffic(clock),glow=halos(),sky=paintedSky(clock),sea=cloudSeas(clock);
  const world=bridgeAndCity(clock,scene=>{cars.load(scene);glow.load(scene);});
  return assemble(meta,context,settings,clock,[
    sky,sea,world,bridgeDeck(clock,{detail:world.detail,cap:sky.cap,tile:sea.tile}),
    risingWater(clock),cars,railingGlass(clock),glow,
  ],{probe:skyProbe('inverted',true),direction:moon.toArray()});
}
