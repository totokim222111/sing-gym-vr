import {skyProbe} from '../zenithAssets';
import * as T from 'three';
import type {EnvironmentContext,EnvironmentSettings} from '../types';
import {assemble,imageAsset,motion} from '../kit';
import {accretionDisc} from './disc';
import {deckHeight,deckPlating} from './plating';
import {ship} from './ship';
import {lensSky,starPoints} from './sky';

export const meta={id:'horizon',title:'사건의 지평선',description:'휘어진 빛이 감싼 블랙홀을 향해 뻗은 탐사선의 갑판',thumb:'environments/horizon/thumb.webp'};
const direction=[-.16,.30,-1] as const;
export const settings:EnvironmentSettings={
  lighting:{direction,key:'#ffd2a0',sky:'#6f86ad',ground:'#2b2f3d',rim:'#e6a565',fog:'#090c14',
    deck:{material:'hull',pigment:'#39424d',ring:'#b98d52'}},
  lights:{direction,ambient:'#394a66',tint:'#ffdcb4'},fog:{color:'#090c14',near:110,far:420},
  exposure:1,laneContrast:.9,probe:skyProbe('horizon'),floor:deckHeight,
};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),grain=imageAsset('assets/deck/hull.webp');
  grain.texture.colorSpace=T.NoColorSpace;grain.texture.wrapS=grain.texture.wrapT=T.RepeatWrapping;grain.texture.anisotropy=4;
  return assemble(meta,context,settings,clock,[lensSky(),starPoints(),accretionDisc(clock),deckPlating(grain),ship(clock,grain)]);
}
