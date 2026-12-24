import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environmentId,environments} from '../registry';
import {environmentTextureLimit} from '../textureBudget';
import {localScenery} from '../kit/testSceneryLoader';
import {createEnvironment,meta} from './index';
import {deckHalf,floorY,settings} from './light';
import {cableCar,travel} from './world';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const SIZES:Record<string,number[]>={panorama:[4096,768],night:[4096,768],zenith:[1920,1920],'zenith-night':[1920,1920],clouds:[768,768],detail:[512,512],'deck-light':[384,1024],'cloud-shadow':[192,192]};
function mockPictures(){
  localScenery('inverted');
  return vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((url,onLoad)=>{
    const [width,height]=SIZES[new URL(url).pathname.split('/').pop()!.replace('.webp','')]??[256,512];
    const map=new T.Texture<HTMLImageElement>({width,height} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(map));return map;
  });
}
const meshes=(root:T.Object3D)=>{const out:T.Mesh[]=[];root.traverse(o=>{if(o instanceof T.Mesh)out.push(o);});return out;};
const open=async()=>{mockPictures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;return {scene,env};};

it('discovers 거꾸로 선 도시 and stays inside its texture budget',async()=>{
  const {scene,env}=await open();expect(environmentId('inverted')).toBe('inverted');expect(environments).toContainEqual(meta);
  expect(env.root.parent).toBe(scene);expect(env.stats.textureBytes).toBeLessThanOrEqual(environmentTextureLimit(meta.id));
  for(const m of meshes(env.root.getObjectByName('bridge-and-city')!)){expect(m.geometry.index!.count,m.name).toBeGreaterThan(0);expect(m.geometry.getAttribute('baked').count).toBe(m.geometry.getAttribute('position').count);}
  env.dispose();
});
it('keeps the lane clear and hangs nothing low over the player',async()=>{
  const {env}=await open();
  for(const m of meshes(env.root.getObjectByName('bridge-and-city')!)){
    if(m.name==='movers')continue;
    const p=m.geometry.getAttribute('position');
    for(let i=0;i<p.count;i++){
      const [x,y,z]=[p.getX(i),p.getY(i),p.getZ(i)];
      if(Math.abs(x)<2.4&&z>-27&&z<8&&y>floorY+.02)expect(y,m.name).toBeGreaterThan(3.2);
      if(m.name.startsWith('city')&&Math.hypot(x,z)<30)expect(y,m.name).toBeGreaterThan(25);
    }
  }
  for(let z=40;z>-70;z--){expect(deckHalf(z)).toBeGreaterThan(6);expect(settings.floor!(0,z)).toBe(floorY);}
  env.dispose();
});
it('moves cabins, airships and lift cars slowly and never over the bridge',()=>{
  const at=Array.from({length:13},()=>new T.Vector4()),last=at.map(()=>new T.Vector4());travel(0,at);
  for(let time=.1;time<600;time+=.1){
    at.forEach((v,i)=>last[i].copy(v));travel(time,at);
    at.forEach((v,i)=>{expect(Math.hypot(v.x-last[i].x,v.y-last[i].y,v.z-last[i].z),`mover ${i} at ${time}`).toBeLessThan(.6);if(v.z>-70&&v.z<70)expect(Math.abs(v.x)).toBeGreaterThan(20);});
  }
  const a=cableCar(0,new T.Vector4()),b=cableCar(1e-3,new T.Vector4());expect(a.sub(b).length()).toBeLessThan(.01);
});
it('draws only the sectors in view and keeps every view inside the triangle budget',async()=>{
  const {env}=await open(),camera=new T.PerspectiveCamera(72,1.6,.05,900);camera.position.set(0,1.6,0);
  const seen=(yaw:number)=>{camera.rotation.y=yaw;camera.updateMatrixWorld(true);env.update(0,0,camera);return meshes(env.root.getObjectByName('bridge-and-city')!).filter(m=>m.visible).map(m=>m.name);};
  const front=seen(0),back=seen(Math.PI);
  expect(front).toContain('station');expect(front).not.toContain('landing');expect(back).toContain('landing');expect(back).not.toContain('station');
  const all=meshes(env.root).filter(m=>m.geometry.index);
  for(const pitch of [-.5,0,.56,1.2])for(let yaw=0;yaw<360;yaw+=15){
    camera.rotation.set(pitch,yaw*Math.PI/180,0,'YXZ');camera.updateMatrixWorld(true);env.update(0,0,camera);
    expect(all.filter(m=>m.visible).reduce((n,m)=>n+m.geometry.index!.count/3,0),`yaw ${yaw} pitch ${pitch}`).toBeLessThan(60_000);
  }
  env.dispose();
});
it('releases every owned geometry, sampler and material once, including cancelled loads',async()=>{
  mockPictures();
  for(const cancel of [false,true]){
    const scene=new T.Scene(),env=createEnvironment({scene}),gs=new Set<T.BufferGeometry>(),ms=new Set<T.Material>();
    env.root.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){gs.add(o.geometry);ms.add(o.material as T.Material);}});
    const g=[...gs].map(v=>vi.spyOn(v,'dispose')),m=[...ms].map(v=>vi.spyOn(v,'dispose'));
    if(cancel)env.dispose();await env.ready;env.dispose();env.dispose();
    g.forEach(s=>expect(s).toHaveBeenCalledOnce());m.forEach(s=>expect(s).toHaveBeenCalledOnce());
    expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
  }
});
