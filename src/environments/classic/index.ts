import {skyProbe} from '../zenithAssets';
import type { EnvironmentContext, EnvironmentSettings } from '../types';
import { assemble, clouds, motion, skyDome } from '../kit';
import { nightSky } from './nightSky';
import { cloudBanks, cloudSea, moonDirection, sunDirection } from './cloudSea';

export const meta={id:'classic',thumb:'environments/classic/thumb.webp',title:'클래식 하늘',description:'맑은 파랑 하늘과 느긋하게 흐르는 툰 구름'};
export const settings:EnvironmentSettings={lights:{direction:[-.45,.9,.6],ambient:'#ccc0e6'},fog:{color:'#dff3ff',near:90,far:400},probe:'environments/classic/probe.png'};
export function classicParts(clock=motion()){
  return [skyDome({top:'#2f7fe6',horizon:'#dff3ff',sunDirection:[-.6,.7,-.5],sunRadius:3},clock),clouds({clusters:[[-35,17,-65,4],[42,22,-85,6],[-70,9,-35,6],[65,10,25,5],[8,23,75,6]]},clock)];
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  const day=skyDome({top:'#307cdb',horizon:'#dff3ff',sunDirection,sunRadius:3},clock);
  return assemble(meta,context,settings,clock,[
    {...day,mood(night){day.object.visible=!night;}},
    nightSky(moonDirection,1.7,false,true),
    cloudSea(clock),cloudBanks(clock),
  ],{probe:skyProbe('classic',true),direction:moonDirection});
}
