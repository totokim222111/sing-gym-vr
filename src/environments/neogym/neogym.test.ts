import {localScenery} from '../kit/testSceneryLoader';
import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environments} from '../registry';
import {createEnvironment} from './index';
import {BAGS,HALL,MATS,PLATFORM,TRACK} from './plan';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function open(){
  localScenery('neogym');
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const texture=new T.Texture({width:64,height:32} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(texture));return texture;
  });
  const scene=new T.Scene();return {scene,env:createEnvironment({scene})};
}
it('registers the hall and completes its texture-ready contract',async()=>{
  expect(environments.find(e=>e.id==='neogym')?.title).toBe('미래 체육관');
  const {scene,env}=open();await env.ready;
  expect(env.stats.textureBytes).toBeCloseTo(3*64*32*4*4/3+64*32*4); // Bay, floor, surface; the probe has no mips.
  env.update(60,.5,new T.PerspectiveCamera());env.dispose();expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('culls whole directions, for one camera and for a headset',async()=>{
  const {env}=open();await env.ready;env.root.updateMatrixWorld(true);
  const eyes=[-.032,.032].map(x=>{const c=new T.PerspectiveCamera(96,.95,.05,900);c.position.set(x,1.6,0);c.rotation.order='YXZ';return c;}),head=new T.ArrayCamera(eyes);
  const seen=(camera:T.Camera,yaw:number)=>{for(const c of eyes){c.rotation.set(0,yaw*Math.PI/180,0);c.updateMatrixWorld(true);}env.update(1,.3,camera);
    return ['ahead','rear','bags'].map(name=>env.root.getObjectByName(name)!.visible);};
  for(const camera of [eyes[0],head]){expect(seen(camera,0)).toEqual([true,false,true]);expect(seen(camera,180)).toEqual([false,true,false]);}
  env.dispose();
});
it('keeps equipment off the platform and the lane, and the bags inside their rig',()=>{
  for(const [x0,x1,z0,z1] of MATS){
    const x=Math.max(x0,Math.min(0,x1)),z=Math.max(z0,Math.min(PLATFORM.z,z1));
    expect(Math.hypot(x,z-PLATFORM.z)).toBeGreaterThan(PLATFORM.radius);expect(Math.min(Math.abs(x0),Math.abs(x1))).toBeGreaterThan(TRACK.half);
  }
  for(const [x] of BAGS){expect(x).toBeLessThan(-TRACK.half-1);expect(x).toBeGreaterThan(HALL.left+1);}
});
