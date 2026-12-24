import * as T from 'three';
import {assemble,imageAsset,motion} from '../kit';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentContext} from '../types';
import {carvedSet} from './chunks';
import {fires,soaringBirds} from './life';
import {moon,settings} from './light';
import {sandAndRoad} from './sand';
import {desertSky} from './sky';
import {sandstone} from './stone';

export const meta={id:'ruins',title:'사막 유적의 황혼',
  description:'모래에 묻힌 행렬길을 사자 석상이 지키고, 붉은 절벽 아래 성문이 기다립니다.',
  thumb:'environments/ruins/thumb.webp'};

/** Numbers, not colours: slopes, tones and baked light stay as they were written. */
function data(name:string,anisotropy:number,repeat=true){
  const asset=imageAsset('environments/ruins/'+name+'.webp');
  asset.texture.colorSpace=T.NoColorSpace;asset.texture.anisotropy=anisotropy;
  if(repeat)asset.texture.wrapS=asset.texture.wrapT=T.RepeatWrapping;
  return asset;
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),stone=data('stone',4),sand=data('sand',4),relief=data('relief',2),light=data('light',2,false);
  const set=carvedSet(sandstone(stone,relief,clock),sandAndRoad(light,sand,stone,clock));
  return assemble(meta,context,settings,clock,[desertSky(clock),
    {...set,ready:Promise.all([set.ready,stone.ready,sand.ready,relief.ready,light.ready]).then(()=>{})},
    fires(clock),soaringBirds(clock)],{probe:skyProbe('ruins',true),direction:moon});
}
