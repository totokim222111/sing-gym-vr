import {objectExposure} from '../../render/pbr';
import type { SkinContext, GameObjects } from '../types';
import { Bodies } from './bodies';
import { Stage } from './stage';
import { Targets } from './targets';
import { Gloves } from './gloves';
import { releaseMeshes } from '../../render/dispose';
import { setImpactStrength } from './effects';
import { AudioBank } from './audio';
export const meta={id:'orbs',title:'펀치 오브',description:'빛나는 코어·기계팔·에너지 블레이드'};
export function createObjects(context:SkinContext):GameObjects {
  const stage=new Stage(context),targets=new Targets(context.stage),gloves=new Gloves(context.stage),bodies=new Bodies(context.stage),events=context.events;
  const off=[objectExposure(context.scene,context.renderer),events.on('hitImpact',v=>setImpactStrength(context.stage,v.value)),events.on('housing',v=>targets.setHousing(v.id)),events.on('reset',v=>{targets.reset(v.count);bodies.reset(v.count);gloves.reset();stage.reset();}),events.on('hit',v=>{if(v.noteKind==='punch'){targets.hit(v.x,v.y,v.z,v.vx,v.vy,v.vz,v.hand,v.grade,v.time,v.streak,false,undefined,v.index);if(v.grade!=='MISS'){gloves.hit(v.hand,v.time);stage.hit(v.x,v.z,v.hand,v.time);}}else{bodies.hit(v);targets.hit(v.x,v.y,v.z,0,0,0,'L',v.grade,v.time,0,true);}}),events.on('deflect',v=>targets.deflect(v.index,v.vx,v.vy,v.vz,v.time,v.x,v.y,v.z,v.metal,v.normal))];
  return {id:meta.id,root:context.stage,stage,targets,bodies,gloves,createAudio:()=>new AudioBank(),additiveMeshes:[...stage.additiveMeshes,...targets.additiveMeshes,...gloves.additiveMeshes],
    setArt(mode,shape){stage.setArt(mode);gloves.setArt(mode,shape);},
    haptics:{PERFECT:{strength:1,duration:55,punch:true},GREAT:{strength:1,duration:45,punch:true},GOOD:{strength:.7,duration:45,punch:true},WEAK:{strength:.65,duration:45,punch:true},MISS:{strength:0,duration:0},deflect:{strength:.5,duration:20,repeat:2,gap:20}},
    dispose(){for(const fn of off)fn();releaseMeshes(context.stage);for(const root of gloves.roots){releaseMeshes(root);root.removeFromParent();}context.stage.clear();},};
}
