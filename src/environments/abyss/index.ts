import * as T from 'three';
import {getSceneLook} from '../../render/sceneLook';
import {assemble,imageAsset,motion} from '../kit';
import type {EnvironmentContext} from '../types';
import {setFile} from './blocks';
import {deck} from './floor';
import {glazing} from './glass';
import {animals,drift} from './life';
import {settings,swimClock,type Mirror} from './light';
import {reef} from './reef';
import {openWater} from './sky';
import {structure} from './station';

export const meta={id:'abyss',title:'심해 관측 돔',description:'산호초 끝에 선 유리 돔 위로 고래가 천천히 지나갑니다.',thumb:'environments/abyss/thumb.webp'};
const VENT=[44.2,2.6,-18] as const;

export function createEnvironment(context:EnvironmentContext){
  const clock=motion(),swim=swimClock(),set=setFile();
  const grain={surface:imageAsset('environments/abyss/surface.webp'),light:imageAsset('environments/abyss/caustic.webp')};
  for(const {texture} of [grain.surface,grain.light]){texture.colorSpace=T.NoColorSpace;texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;}
  const mirror:Mirror={map:{value:null},on:{value:0}};
  const parts=[openWater(clock,grain),deck(clock,grain,mirror),structure(clock,grain,mirror,set),reef(clock,grain,set),
    animals(clock,grain,swim,set),drift(clock,grain,VENT),glazing(clock,grain,mirror)];
  const environment=assemble(meta,context,settings,clock,[...parts,{object:new T.Group(),ready:Promise.all([set.ready(),grain.surface.ready,grain.light.ready]).then(()=>{})}]);
  // The reflection picture belongs to the scene's look; its slots are shared objects, so the materials follow them.
  const {lookProbe,useProbe}=getSceneLook(context.scene).lighting;
  for(const part of parts)part.object.traverse(o=>{
    const m=(o as T.Mesh).material;if(m instanceof T.ShaderMaterial&&m.uniforms.mirror){m.uniforms.mirror=lookProbe;m.uniforms.hasMirror=useProbe;}
  });
  return environment;
}
