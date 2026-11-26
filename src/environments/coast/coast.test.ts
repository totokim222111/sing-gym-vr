import {localScenery} from '../kit/testSceneryLoader';
import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environments,loadEnvironment} from '../registry';
import {createEnvironment} from './index';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function mockTextures(){
  localScenery('coast');
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const texture=new T.Texture({width:64,height:32} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(texture));return texture;
  });
}
it('registers the coast and completes its texture-ready contract',async()=>{
  mockTextures();expect(environments.find(e=>e.id==='coast')?.title).toBe('노을 해안');
  const scene=new T.Scene(),env=loadEnvironment('coast',{scene});await env.ready;
  expect(env.stats.textureBytes).toBeCloseTo(7*64*32*4*4/3+64*32*4);
  const lights:T.Light[]=[];env.root.traverse(o=>{if(o instanceof T.Light)lights.push(o);});expect(lights).toHaveLength(2);
  env.update(60,.5,new T.PerspectiveCamera());env.dispose();expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('releases every owned geometry, shader texture, and material exactly once',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
  env.root.traverse(o=>{if(o instanceof T.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)textures.add(u.value);}}});
  const release=[...geometries,...materials,...textures].map(r=>vi.spyOn(r,'dispose'));
  env.root.traverse(o=>{if(o instanceof T.InstancedMesh)release.push(vi.spyOn(o,'dispose'));});
  env.dispose();env.dispose();for(const spy of release)expect(spy).toHaveBeenCalledOnce();expect(scene.children).toHaveLength(0);
});
it('safely cancels while its paintings are loading',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});env.dispose();await env.ready;expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
