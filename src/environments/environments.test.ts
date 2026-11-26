import * as T from 'three';
import { expect,it,vi } from 'vitest';
import { environments,environmentId,loadEnvironment } from './registry';
import {getSceneLook} from '../render/sceneLook';
import {readEnvironmentMood} from '../render/mood';
import { assemble,motion } from './kit/core';

it('discovers environment folders, excludes kit, and validates unknown ids',()=>{
  expect(environments.map(m=>m.id)).toEqual(expect.arrayContaining(['classic','lake']));
  expect(environments.some(m=>m.id==='kit')).toBe(false);expect(environmentId('missing')).toBe('classic');
  expect(()=>loadEnvironment('missing',{scene:new T.Scene()})).toThrow('없는 배경');
});
it('keeps the luminous foreground when switching between native scenery and the night override',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),env=loadEnvironment('classic',{scene});
  try{
    await env.ready;
    const look=getSceneLook(scene).lighting;
    for(const mood of [undefined,'night','day']){
      scene.userData.mood=readEnvironmentMood(mood);
      env.update(0,0,camera);
      expect(look.landscapeAmount.value).toBe(Number(mood==='night'));
      expect(look.nightAmount.value).toBe(1);
    }
  }finally{env.dispose();}
});
it('classic teardown removes its two lights and fog and is idempotent',async()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(),env=loadEnvironment('classic',{scene});await env.ready;
  const lights:T.Light[]=[];scene.traverse(o=>{if(o instanceof T.Light)lights.push(o);});expect(lights).toHaveLength(2);
  const disposed=vi.fn();env.root.traverse(o=>{if(o instanceof T.Mesh)o.geometry.addEventListener('dispose',disposed);});
  env.update(10,.5,camera);env.dispose();const calls=disposed.mock.calls.length;expect(calls).toBeGreaterThan(0);
  env.dispose();expect(disposed).toHaveBeenCalledTimes(calls);expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('releases shared shader sampler and geometry once; an old owner cannot clear new fog',async()=>{
  const scene=new T.Scene(),geo=new T.PlaneGeometry(),map=new T.DataTexture(new Uint8Array(16),2,2),mat=new T.ShaderMaterial({uniforms:{map:{value:map}}}),object=new T.Group();object.add(new T.Mesh(geo,mat),new T.Mesh(geo,mat));
  const settings={lights:{direction:[0,1,0] as const,ambient:'#ccddee'},fog:{color:'#abcdef',near:10,far:100}};
  const env=assemble({id:'test',title:'시험',description:''},{scene},settings,motion(),[{object}]);await env.ready;
  const g=vi.spyOn(geo,'dispose'),t=vi.spyOn(map,'dispose'),m=vi.spyOn(mat,'dispose');const newFog=new T.Fog('#fff',1,10);scene.fog=newFog;
  expect(env.stats.textureBytes).toBe(16);env.dispose();env.dispose();expect(g).toHaveBeenCalledOnce();expect(t).toHaveBeenCalledOnce();expect(m).toHaveBeenCalledOnce();expect(scene.fog).toBe(newFog);
});
