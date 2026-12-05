import {environmentTextureLimit} from '../textureBudget';
import {localScenery} from '../kit/testSceneryLoader';
import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {createEnvironment,meta} from './index';
import {environmentId,environments} from '../registry';
import {capeBoundary} from './meadow';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function mockPaintings() {
  localScenery('isles');
  return vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((url,onLoad)=>{
    const sizes:Record<string,number[]>={'daylight-hires':[5504,432],'cloud-bank-v2-hires':[2048,648],'tufts-v2-quest':[768,768],
      'cloud-floor':[768,768],'meadow-v2':[768,768],'left':[1122,1402],'right':[1312,1199],'far':[1536,1024],'workshop':[512,512],'day-shadows':[224,896]};
    const dims=sizes[new URL(url).pathname.split('/').pop()!.replace('.webp','')]??[256,512];
    const map=new T.Texture<HTMLImageElement>({width:dims[0],height:dims[1]} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(map));return map;
  });
}
it('discovers 하늘섬 and resolves every painting before ready',async()=>{
  mockPaintings();expect(environmentId('isles')).toBe('isles');expect(environments).toContainEqual(meta);
  const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  expect(env.root.parent).toBe(scene);expect(env.stats.textureBytes).toBeLessThanOrEqual(environmentTextureLimit(meta.id));
  let lights=0;env.root.traverse(o=>{if(o instanceof T.Light)lights++;});expect(lights).toBe(2);
  expect(env.root.getObjectByName('left-twin-waterfall-island')).toBeTruthy();env.dispose();
});
it('keeps the cape short ahead and beside the deck, with a rolled edge and no old props',async()=>{
  mockPaintings();expect(-capeBoundary(Math.PI)[1]).toBeCloseTo(4.7);expect(capeBoundary(Math.PI/2)[0]).toBeLessThan(6);expect(capeBoundary(0)[1]).toBeGreaterThan(14);
  for(let i=0;i<100;i++){const p=capeBoundary(i/100*Math.PI*2);expect(Math.hypot(...p)).toBeGreaterThan(4.3);}
  const env=createEnvironment({scene:new T.Scene()});await env.ready;
  const edge=env.root.getObjectByName('cape-rounded-edge') as T.Mesh;expect(edge).toBeTruthy();
  const p=edge.geometry.getAttribute('position');let min=Infinity,max=-Infinity;for(let i=0;i<p.count;i++){min=Math.min(min,p.getY(i));max=Math.max(max,p.getY(i));}
  expect(min).toBeLessThan(-2.5);expect(max).toBeLessThan(-.6);expect(env.root.getObjectByName('near-wind-tree')).toBeUndefined();expect(env.root.getObjectByName('opaque-dimensional-cumulus')).toBeUndefined();env.dispose();
});
it('floats every island independently inside a 1.2m vertical envelope',async()=>{
  mockPaintings();const env=createEnvironment({scene:new T.Scene()}),camera=new T.PerspectiveCamera();await env.ready;
  const names=['left-twin-waterfall-island','right-mountain-waterfall-island','distant-five-island-archipelago','rear-west-floating-island','rear-east-floating-island'];
  const objects=names.map(n=>env.root.getObjectByName(n)!),base=objects.map(o=>o.position.y),extents=objects.map(()=>[Infinity,-Infinity]);
  for(let time=0;time<40;time+=.2){env.update(time,.25,camera);objects.forEach((o,i)=>{const d=o.position.y-base[i];expect(Math.abs(d)).toBeLessThanOrEqual(.600001);extents[i][0]=Math.min(extents[i][0],d);extents[i][1]=Math.max(extents[i][1],d);});}
  extents.forEach(([lo,hi],i)=>expect(hi-lo).toBeGreaterThan(i===2?.39:1.19));
  expect(new Set(objects.map(o=>o.position.y))).toHaveProperty('size',5);env.dispose();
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
