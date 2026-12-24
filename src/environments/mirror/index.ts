import * as T from 'three';
import {assemble,imageAsset,motion} from '../kit';
import {skyProbe} from '../zenithAssets';
import type {EnvironmentContext} from '../types';
import {fogBanks} from './air';
import {carvedSet} from './chunks';
import {settings,starlight} from './light';
import {lakeSky,stars} from './sky';
import {limestone,waterImage} from './stone';
import {lakeFloor} from './water';

export const meta={id:'mirror',title:'하늘 거울',description:'발밑에 비친 새벽 하늘 위로 석회암 문들이 구름까지 이어집니다.',thumb:'environments/mirror/thumb.webp'};

/** Numbers, not colours: slopes, tones and baked light stay as they were written. */
function data(name:string,anisotropy:number,repeat=true){
  const asset=imageAsset('environments/mirror/'+name+'.webp');
  asset.texture.colorSpace=T.NoColorSpace;asset.texture.anisotropy=anisotropy;
  if(repeat)asset.texture.wrapS=asset.texture.wrapT=T.RepeatWrapping;
  return asset;
}

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),stone=data('stone',4),salt=data('salt',4),relief=data('relief',2),map=data('light',2,false),cloud=data('bank',1,false);
  const sky=lakeSky(),textures={plate:sky.plate,salt,stone,map};
  const set=carvedSet(limestone(stone,relief,clock),waterImage(textures,clock));
  return assemble(meta,context,settings,clock,[
    {...set,ready:Promise.all([set.ready,stone.ready,salt.ready,relief.ready,map.ready]).then(()=>{})},
    lakeFloor(textures,clock),sky.part,fogBanks(cloud,clock),stars(clock)],{probe:skyProbe('mirror',true),direction:starlight});
}
