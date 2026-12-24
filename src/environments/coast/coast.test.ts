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
  expect(env.stats.textureBytes).toBeCloseTo(5*64*32*4*4/3+64*32*4); // Plate, ground, sea, surface, water; the probe has no mips.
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
it('safely cancels while its plates are loading',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});env.dispose();await env.ready;expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('culls by box, for one camera and for a headset',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.root.updateMatrixWorld(true);
  const eyes=[-.032,.032].map(x=>{const c=new T.PerspectiveCamera(96,.95,.05,900);c.position.set(x,1.6,0);c.rotation.order='YXZ';return c;}),head=new T.ArrayCamera(eyes);
  const seen=(camera:T.Camera,pitch:number,yaw:number)=>{for(const c of eyes){c.rotation.set(pitch*Math.PI/180,yaw*Math.PI/180,0);c.updateMatrixWorld(true);}env.update(1,.3,camera);
    return ['town','head','mirror-front'].map(name=>env.root.getObjectByName(name)!.visible);};
  for(const camera of [eyes[0],head]){
    expect(seen(camera,0,0)).toEqual([false,true,true]);expect(seen(camera,0,180)[0]).toBe(true);
    for(const yaw of [0,135,180])expect(seen(camera,-75,yaw).slice(0,2)).toEqual([false,false]);expect(seen(camera,-40,180)[0]).toBe(true);expect(seen(camera,85,0)).toEqual([false,false,false]);
  }
  env.dispose();
});
it('keeps every flag of the walk below the platform and off the open lane',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.root.updateMatrixWorld(true);
  const p=new T.Vector3();let flags=0;
  for(const name of ['mole-paving','rear-mole-paving']){
    const mesh=env.root.getObjectByName(name) as T.Mesh,at=mesh.geometry.getAttribute('position');
    for(let i=0;i<at.count;i++){p.fromBufferAttribute(at,i).applyMatrix4(mesh.matrixWorld);flags++;expect(p.y).toBeLessThan(-.02);}
  }
  expect(flags).toBeGreaterThan(1000);env.dispose();
});
