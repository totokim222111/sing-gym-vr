import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environmentId,environments} from '../registry';
import {environmentTextureLimit} from '../textureBudget';
import {localScenery} from '../kit/testSceneryLoader';
import {createEnvironment,meta} from './index';
import {bridgeHalf,floorY,moon,settings,sun} from './light';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const SIZES:Record<string,number[]>={'panorama-hires':[4096,864],'clouds':[1024,1024],'detail':[1024,1024],'bridge-light':[320,1280],'cloud-shadow':[256,256]};
function mockPaintings(){
  localScenery('isles');
  return vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((url,onLoad)=>{
    const [width,height]=SIZES[new URL(url).pathname.split('/').pop()!.replace('.webp','')]??[256,512];
    const map=new T.Texture<HTMLImageElement>({width,height} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(map));return map;
  });
}
const meshes=(root:T.Object3D)=>{const out:T.Mesh[]=[];root.traverse(o=>{if(o instanceof T.Mesh)out.push(o);});return out;};

it('discovers 하늘섬 and stays inside its texture budget',async()=>{
  mockPaintings();expect(environmentId('isles')).toBe('isles');expect(environments).toContainEqual(meta);
  const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  expect(env.root.parent).toBe(scene);expect(env.stats.textureBytes).toBeLessThanOrEqual(environmentTextureLimit(meta.id));
  let lights=0;env.root.traverse(o=>{if(o instanceof T.Light)lights++;});expect(lights).toBe(2);
  for(const m of meshes(env.root.getObjectByName('sky-islands')!)){expect(m.geometry.index!.count,m.name).toBeGreaterThan(0);expect(m.geometry.getAttribute('baked').count).toBe(m.geometry.getAttribute('position').count);}
  env.dispose();
});
it('keeps solid scenery out of the lane and off the floor the player stands on',async()=>{
  mockPaintings();const env=createEnvironment({scene:new T.Scene()});await env.ready;env.update(0,0,new T.PerspectiveCamera());env.root.updateMatrixWorld(true);
  for(const m of meshes(env.root.getObjectByName('sky-islands')!)){
    if(m.name==='bridge-paving')continue;
    const p=m.geometry.getAttribute('position'),at=new T.Vector3();
    for(let i=0;i<p.count;i++){
      at.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
      if(Math.abs(at.x)<2.4&&at.z>-27&&at.z<4&&at.y>floorY+.02)expect(at.y,m.name).toBeGreaterThan(3.2);
    }
  }
  for(let z=15;z>-78;z--){expect(bridgeHalf(z)).toBeGreaterThan(2.4);expect(settings.floor!(0,z)).toBe(floorY);}
  expect(sun.y).toBeGreaterThan(0);expect(moon.y).toBeGreaterThan(0);env.dispose();
});
it('batches the same sectors for both eyes without submitting the hidden half of a pair',async()=>{
  mockPaintings();let quality:'high'|'low'='high';
  const reference=createEnvironment({scene:new T.Scene()});
  const xr=createEnvironment({scene:new T.Scene(),xr:()=>true,quality:()=>quality});
  await Promise.all([xr.ready,reference.ready]);
  const eyes=[-.032,.032].map(x=>{const c=new T.PerspectiveCamera(100,1.05,.03,1000);c.position.set(x,1.6,0);return c;});
  const camera=new T.ArrayCamera(eyes);
  const counts=(env:typeof xr)=>{
    env.update(0,0,camera);
    const seen=meshes(env.root.getObjectByName('sky-islands')!).filter(m=>m.visible);
    return [seen.length,seen.reduce((n,m)=>n+Math.min(m.geometry.index!.count,m.geometry.drawRange.count),0)];
  };
  let saving=0;
  for(let i=0;i<36;i++){
    for(const eye of eyes){eye.rotation.y=i*Math.PI/18;eye.updateMatrixWorld();}
    const [calls,indices]=counts(reference),[batched,submitted]=counts(xr);
    expect(submitted).toBe(indices);
    expect(batched).toBeLessThanOrEqual(calls);
    saving=Math.max(saving,calls-batched);
  }
  expect(saving).toBeGreaterThanOrEqual(4);
  quality='low';counts(xr);
  expect(xr.root.getObjectByName('low-cloud-sea')!.visible).toBe(false);
  expect(xr.root.getObjectByName('lamp-halos-and-fireflies')!.visible).toBe(false);
  expect(xr.root.getObjectByName('high-cloud-sea')!.visible).toBe(true);
  reference.dispose();xr.dispose();
});
it('rocks the moored boat gently and leaves every other sector still',async()=>{
  mockPaintings();const env=createEnvironment({scene:new T.Scene()}),camera=new T.PerspectiveCamera();await env.ready;
  const islands=meshes(env.root.getObjectByName('sky-islands')!),boat=islands.find(m=>m.name==='boat')!;
  env.update(0,0,camera);const from=boat.position.clone();let travel=0,last=boat.position.clone();
  for(let time=0;time<60;time+=.1){
    env.update(time,.25,camera);travel=Math.max(travel,boat.position.distanceTo(from));
    expect(boat.position.distanceTo(last)).toBeLessThan(.02);last=boat.position.clone();expect(Math.abs(boat.rotation.z)).toBeLessThan(.04);
    for(const m of islands)if(m!==boat)expect(m.position.lengthSq()).toBe(0);
  }
  expect(travel).toBeGreaterThan(.1);expect(travel).toBeLessThan(.6);env.dispose();
});
it('draws only the sectors in view and keeps every view inside the triangle budget',async()=>{
  mockPaintings();const env=createEnvironment({scene:new T.Scene()}),camera=new T.PerspectiveCamera(72,1.6,.05,900);await env.ready;
  camera.position.set(0,1.6,0);const seen=(yaw:number)=>{camera.rotation.y=yaw;camera.updateMatrixWorld(true);env.update(0,0,camera);return meshes(env.root.getObjectByName('sky-islands')!).filter(m=>m.visible).map(m=>m.name);};
  const front=seen(0),back=seen(Math.PI);
  expect(front).toContain('crown');expect(front).not.toContain('gate');expect(back).toContain('gate');expect(back).not.toContain('crown');
  // The budget is 68k with the platform (560). Kept well below it, so a new prop shows up here first.
  const all=meshes(env.root).filter(m=>m.geometry.index);
  for(const pitch of [-.5,0,.56])for(let yaw=0;yaw<360;yaw+=15){
    camera.rotation.set(pitch,yaw*Math.PI/180,0,'YXZ');camera.updateMatrixWorld(true);env.update(0,0,camera);
    expect(all.filter(m=>m.visible).reduce((n,m)=>n+m.geometry.index!.count/3,0),`yaw ${yaw} pitch ${pitch}`).toBeLessThan(60_000);
  }
  env.dispose();
});
it('releases every owned geometry, sampler and material once, including cancelled loads',async()=>{
  mockPaintings();
  for(const cancel of [false,true]){
    const scene=new T.Scene(),env=createEnvironment({scene}),gs=new Set<T.BufferGeometry>(),ms=new Set<T.Material>(),ts=new Set<T.Texture>();
    env.root.traverse(o=>{if(!(o instanceof T.Mesh||o instanceof T.Points))return;gs.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){ms.add(m);if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)ts.add(u.value);}});
    const g=[...gs].map(v=>vi.spyOn(v,'dispose')),m=[...ms].map(v=>vi.spyOn(v,'dispose')),t=[...ts].map(v=>vi.spyOn(v,'dispose'));
    if(cancel)env.dispose();await env.ready;env.dispose();env.dispose();
    g.forEach(s=>expect(s).toHaveBeenCalledOnce());m.forEach(s=>expect(s).toHaveBeenCalledOnce());
    // kit intentionally disposes a cancelled pending sampler again after load.
    t.forEach(s=>expect(s).toHaveBeenCalledTimes(cancel?2:1));
    expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
  }
});
