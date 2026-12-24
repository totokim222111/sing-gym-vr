import * as T from 'three';
import {getSceneLook} from '../../render/sceneLook';
import {assemble,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {halos} from './air';
import {lawn,paving} from './ground';
import {daylight,moon,settings} from './light';
import {scenery} from './scenery';
import {sky} from './sky';

export {settings};
export const meta={id:'clockwork',thumb:'environments/clockwork/thumb.webp',title:'멈춘 시간의 정원',
  description:'구름 위의 멈춘 정원에서 황동 톱니바퀴만 음악에 맞춰 한 칸씩 돕니다.'};

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),light=daylight(clock);
  const environment=assemble(meta,context,settings,clock,[scenery(light),paving(light),lawn(light),sky(light),halos(clock)],
    {probe:'environments/clockwork/probe-night.png',direction:moon});
  // Brass mirrors the venue's own probe, which assemble loads and swaps with the mood.
  const {lookProbe,useProbe}=getSceneLook(context.scene).lighting;
  environment.root.traverse(node=>{
    if(node instanceof T.Mesh&&node.material instanceof T.ShaderMaterial&&node.material.uniforms.lookProbe)Object.assign(node.material.uniforms,{lookProbe,useProbe});
  });
  return environment;
}
