import {assemble,birds,motion,optional} from '../kit';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentContext} from '../types';
import {lightsInTheAir} from './air';
import {cloudSeas} from './clouds';
import {moon,settings} from './light';
import {paintedSky} from './sky';
import {fallingWater} from './water';
import {islands} from './world';

export {settings};
export const meta={id:'isles',thumb:'environments/isles/thumb.webp',title:'하늘섬',
  description:'구름바다 위 돌다리를 따라가면 달문 너머로 폭포를 품은 섬들이 떠 있습니다.'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),water=fallingWater(clock),air=lightsInTheAir(clock);
  return assemble(meta,context,settings,clock,[
    paintedSky(clock),cloudSeas(clock),
    islands(clock,scene=>{water.load(scene);air.load(scene);},!!context.xr?.()),
    water,optional(air),
    optional(birds({count:22,distance:58,altitude:15,spread:64,color:'#e9f2fb',seed:7},clock),'high'),
  ],{probe:skyProbe('isles',true),direction:moon.toArray()});
}
