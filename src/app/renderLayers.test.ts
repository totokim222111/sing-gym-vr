import { expect,it,vi } from 'vitest';
import { PerspectiveCamera,Scene } from 'three';
import type { WebGLRenderer } from 'three';
import { LayerRenderer } from './renderLayers';
it('submits background, UI and objects with a shared depth buffer and restores XR-safe masks',()=>{
  const camera=new PerspectiveCamera(),scene=new Scene(),masks:number[]=[],clear=vi.fn(),reset=vi.fn();
  const renderer={autoClear:true,info:{autoReset:true,reset},clear,render:()=>masks.push(camera.layers.mask)} as unknown as WebGLRenderer;
  const layers=new LayerRenderer(renderer,scene,camera),mask=camera.layers.mask;layers.render();
  expect(masks).toEqual([1,8,16]);expect(clear).toHaveBeenCalledOnce();expect(reset).toHaveBeenCalledOnce();expect(camera.layers.mask).toBe(mask);expect(renderer.autoClear).toBe(false);expect(renderer.info.autoReset).toBe(false);
});
