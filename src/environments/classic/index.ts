import {skyProbe} from '../zenithAssets';
import type { EnvironmentContext, EnvironmentSettings } from '../types';
import { assemble,birds,clouds,motion,skyDome } from '../kit';
import { nightSky } from './nightSky';
import {stratus,moonDirection,sunDirection} from './stratus';
import {aerostats} from './aerostats';

export const meta={id:'classic',thumb:'environments/classic/thumb.webp',title:'클래식 하늘',description:'물결치는 구름바다 위로 열기구들이 떠오릅니다.'};
export const settings:EnvironmentSettings={lights:{direction:[-.45,.9,.6],ambient:'#ccc0e6'},fog:{color:'#dff3ff',near:90,far:400},probe:'environments/classic/probe.png'};
export function classicParts(clock=motion()){
  return [skyDome({top:'#2f7fe6',horizon:'#dff3ff',sunDirection:[-.6,.7,-.5],sunRadius:3},clock),clouds({clusters:[[-35,17,-65,4],[42,22,-85,6],[-70,9,-35,6],[65,10,25,5],[8,23,75,6]]},clock)];
}
export function createEnvironment(context:EnvironmentContext){
  const clock=motion();
  const day=skyDome({top:'#216cc5',horizon:'#c9e9ff',sunDirection,sunRadius:3,lateAfternoon:true,gradientHeight:.625},clock);
  return assemble(meta,context,settings,clock,[
    {...day,mood(night){day.object.visible=!night;}},
    nightSky(moonDirection,1.7,false,true),
    stratus(clock),aerostats(clock),birds({count:10,distance:83,altitude:28,spread:46,color:'#7089a9',seed:703},clock),
  ],{probe:skyProbe('classic',true),direction:moonDirection});
}
