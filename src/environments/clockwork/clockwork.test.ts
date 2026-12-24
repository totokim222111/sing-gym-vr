import {localScenery} from '../kit/testSceneryLoader';
import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environments,loadEnvironment} from '../registry';
import {createEnvironment} from './index';
import {FLOOR,WHEELS,type Wheel} from './plan';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function mockTextures(){
  localScenery('clockwork');
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const texture=new T.Texture({width:64,height:32} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(texture));return texture;
  });
}
const camera=(yaw=0)=>{const c=new T.PerspectiveCamera(96,1,.05,900);c.position.set(0,1.6,0);c.rotation.set(0,yaw*Math.PI/180,0);c.updateMatrixWorld(true);return c;};

it('registers the garden and completes its texture-ready contract',async()=>{
  mockTextures();expect(environments.find(e=>e.id==='clockwork')?.title).toBe('멈춘 시간의 정원');
  const scene=new T.Scene(),env=loadEnvironment('clockwork',{scene});await env.ready;
  expect(env.stats.textureBytes).toBeCloseTo(4*64*32*4*4/3+64*32*4); // Plate, ground, surface, plants; the probe has no mips.
  env.update(60,.5,camera());env.dispose();expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('releases every owned geometry, shader texture, and material exactly once',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),textures=new Set<T.Texture>();
  env.root.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){geometries.add(o.geometry);const m=o.material as T.Material;materials.add(m);if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)textures.add(u.value);}});
  const release=[...geometries,...materials,...textures].map(r=>vi.spyOn(r,'dispose'));
  env.dispose();env.dispose();for(const spy of release)expect(spy).toHaveBeenCalledOnce();expect(scene.children).toHaveLength(0);
});
it('safely cancels while its plates are loading',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});env.dispose();await env.ready;expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('keeps wheels in mesh: neighbours turn against each other at the same speed along the teeth, tooth facing gap',()=>{
  const wheel=(id:string)=>WHEELS.find(w=>w.id===id)!;
  for(const [a,b] of [['main','pinion'],['second','third'],['main','sunk'],['great','upper'],['great','lower']].map(p=>p.map(wheel)) as [Wheel,Wheel][]){
    const ra=a.teeth*a.module/2,rb=b.teeth*b.module/2,d=b.at.map((v,i)=>v-a.at[i]) as [number,number,number];
    expect(Math.hypot(...d)).toBeCloseTo(ra+rb,6);expect(a.turn*ra).toBeCloseTo(-b.turn*rb,9);
    // Bearing of the contact in the plane of the wheels.
    const angle=Math.atan2(d[1],d[0]*Math.cos(a.yaw)-d[2]*Math.sin(a.yaw)),part=(w:Wheel,at:number)=>{const t=(at-w.phase)/(2*Math.PI/w.teeth);return t-Math.floor(t);};
    const u=part(a,angle),v=part(b,angle+Math.PI),gap=(u+v)%1;expect(Math.abs(gap-.5)).toBeLessThan(1e-6);
  }
});
it('counts whole beats, so the train never runs backwards at the bar line',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  const works=env.root.getObjectByName('machine-wheels') as T.Mesh,spin=(works.material as T.ShaderMaterial).uniforms.spin.value as Float32Array;
  let last=spin[1];for(let i=1;i<=64;i++){env.update(i*.125,(i*.25)%1,camera());expect(spin[1]).toBeGreaterThan(last);last=spin[1];}
  // Sixteen beats are two teeth of the main wheel.
  expect(last).toBeCloseTo(2*2*Math.PI/WHEELS[0].teeth,5);env.dispose();
});
it('leaves what is behind the player out of the picture',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.root.updateMatrixWorld(true);
  const seen=(yaw:number)=>{env.update(1,.3,camera(yaw));return ['house','machine','rear-left','right','parterre'].map(n=>env.root.getObjectByName(n)!.visible);};
  expect(seen(0)).toEqual([true,true,false,false,true]);expect(seen(180)[0]).toBe(false);expect(seen(180)[2]).toBe(true);env.dispose();
});
it('keeps paving and lawn below the platform',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.root.updateMatrixWorld(true);
  const p=new T.Vector3();
  for(const name of ['front-paving','rear-paving','front-lawn','rear-lawn']){
    const mesh=env.root.getObjectByName(name) as T.Mesh,at=mesh.geometry.getAttribute('position');expect(at.count).toBeGreaterThan(3);
    for(let i=0;i<at.count;i++)expect(p.fromBufferAttribute(at,i).applyMatrix4(mesh.matrixWorld).y).toBeLessThan(FLOOR+.02);
  }
  env.dispose();
});
