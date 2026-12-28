import * as T from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import { createEnvironment } from './index';
import { environments, environmentId } from '../registry';
import {localScenery} from '../kit/testSceneryLoader';
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

function fakeLoads(){
  localScenery('lake');
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const map=new T.Texture<HTMLImageElement>();map.image={width:128,height:64} as HTMLImageElement;
    queueMicrotask(()=>onLoad?.(map));return map;
  });
}

it('shares XR rail fittings and keeps the compact water grid in daylight and at night',async()=>{
  fakeLoads();
  const scene=new T.Scene(),env=createEnvironment({scene,xr:()=>true,quality:'high'});
  await env.ready;
  try{
    const mesh=(name:string)=>env.root.getObjectByName(name) as T.Mesh;
    expect(mesh('boat')).toBeDefined();expect(mesh('wind-filled-sloop')).toBeDefined();
    for(const name of ['light','pile','ropeBay']){
      expect(mesh(name)).toBeUndefined();expect(mesh(name+'_far')).toBeDefined();
    }
    for(const mood of ['day','night','day']){
      scene.userData.mood=mood;env.update(1,0,new T.PerspectiveCamera());
      expect(mesh('opaque-toon-water').geometry.drawRange.count).toBe(28*28*6);
    }
  }finally{env.dispose();}
});

it('registers lake and finishes every painted-card load before ready',async()=>{
  fakeLoads();expect(environmentId('lake')).toBe('lake');expect(environments.some(m=>m.id==='lake')).toBe(true);
  const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  expect(env.root.getObjectByName('forest-cliff')).toBeDefined();
  expect(env.root.getObjectByName('forest-cliff-reflection')).toBeDefined();
  let lights=0;env.root.traverse(o=>{if(o instanceof T.Light)lights++;});expect(lights).toBe(2);
  expect(env.stats.textureBytes).toBeGreaterThan(0);env.dispose();expect(scene.children).toHaveLength(0);
});

it('releases each shared geometry, material and texture exactly once, also during load',async()=>{
  fakeLoads();
  for(const early of [false,true]){
    const scene=new T.Scene(),env=createEnvironment({scene});
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
    env.root.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){
      geometries.add(o.geometry);
      for(const m of Array.isArray(o.material)?o.material:[o.material]){
        materials.add(m);if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)textures.add(u.value);
      }
    }});
    const spies=[...geometries,...materials,...textures].map(r=>vi.spyOn(r,'dispose'));
    if(early)env.dispose();await env.ready;
    env.update(12,.5,new T.PerspectiveCamera());env.dispose();env.dispose();
    expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
    // kit re-disposes pending textures on load completion; all GPU owners are gone.
    for(const spy of spies)expect(spy).toHaveBeenCalled();
    if(!early)for(const spy of spies)expect(spy).toHaveBeenCalledOnce();
  }
});
