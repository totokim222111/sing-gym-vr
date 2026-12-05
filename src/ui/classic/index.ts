import type { UiContext,GameUI } from '../types';
import { releaseMeshes } from '../../render/dispose';
import { Hud } from './hud';
export const meta={id:'classic',title:'클래식 HUD',description:'가벼운 기존 HUD'};
export function createUI({root,events,mode}:UiContext):GameUI {
  const hud=new Hud(root),off=[events.on('state',s=>hud.state(s)),events.on('reset',()=>hud.reset())];
  let eye=1.6,sword=mode==='sword';
  hud.place(eye,sword);
  off.push(events.on('mode',v=>{sword=v.value==='sword';hud.place(eye,sword);}),
    events.on('layout',v=>{eye=v.eye;hud.place(eye,sword);}),events.on('panel',v=>hud.panel(v.text,v.visible)),events.on('phase',v=>hud.playing(v.value==='playing'||v.value==='countdown')),events.on('hit',v=>{if(v.grade!=='MISS')hud.power(v.power,v.time);}));
  return {id:meta.id,root,ready:hud.ready,showVoice:(caption,time)=>hud.coach(caption,time),update:time=>hud.update(time),dispose(){for(const fn of off)fn();releaseMeshes(root,true);root.clear();}};
}
