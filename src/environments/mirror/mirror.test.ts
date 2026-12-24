import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environmentId,environments} from '../registry';
import {environmentTextureLimit} from '../textureBudget';
import {localScenery} from '../kit/testSceneryLoader';
import {createEnvironment,meta} from './index';
import {settings,starlight,sun,WATER} from './light';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const SIZES:Record<string,number[]>={'panorama-hires':[3840,768],'zenith-hires':[768,768],'salt':[1024,1024],'stone':[768,768],'light':[512,736],'relief':[512,128],'bank':[512,256]};
function mockPaintings(){
  localScenery('mirror');
  return vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((url,onLoad)=>{
    const [width,height]=SIZES[new URL(url).pathname.split('/').pop()!.replace('.webp','')]??[256,512];
    const map=new T.Texture<HTMLImageElement>({width,height} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(map));return map;
  });
}
async function open(){mockPaintings();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.update(0,0,new T.PerspectiveCamera());env.root.updateMatrixWorld(true);return {scene,env};}
const meshes=(root:T.Object3D,start:string)=>{const out:T.Mesh[]=[];root.traverse(o=>{if(o instanceof T.Mesh&&o.name.startsWith(start))out.push(o);});return out;};

it('discovers 하늘 거울 and stays inside its texture budget',async()=>{
  const {scene,env}=await open();expect(environmentId('mirror')).toBe('mirror');expect(environments).toContainEqual(meta);
  expect(env.root.parent).toBe(scene);expect(env.stats.textureBytes).toBeLessThanOrEqual(environmentTextureLimit(meta.id));
  expect(sun[1]).toBeGreaterThan(0);expect(starlight[1]).toBeGreaterThan(0);expect(settings.floor!(0,-20)).toBe(WATER);env.dispose();
});
it('keeps stones out of the lane and overhead',async()=>{
  const {env}=await open(),at=new T.Vector3();
  for(const m of meshes(env.root,'set-')){
    const p=m.geometry.getAttribute('position');
    for(let i=0;i<p.count;i++){at.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);
      if(Math.abs(at.x)<2.4&&at.z>-27&&at.z<6.4&&at.y>WATER+.05)expect(at.y,m.name).toBeGreaterThan(3.2);}
  }
  env.dispose();
});
it('mirrors only what stands above the still water, and culls by the mirrored place',async()=>{
  const {env}=await open(),images=meshes(env.root,'image-'),at=new T.Vector3();expect(images.length).toBeGreaterThan(4);
  for(const m of images){
    const p=m.geometry.getAttribute('position'),sphere=m.geometry.boundingSphere!.clone().applyMatrix4(m.matrixWorld);
    for(let i=0;i<p.count;i+=7){at.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld);expect(at.y).toBeGreaterThan(WATER-.02);
      at.y=2*WATER-at.y;expect(sphere.containsPoint(at),m.name).toBe(true);}
  }
  env.dispose();
});
it('keeps every view inside the triangle and draw budget',async()=>{
  const {env}=await open(),camera=new T.PerspectiveCamera(100,1.1,.05,1000),frustum=new T.Frustum(),view=new T.Matrix4();camera.position.set(0,1.6,0);camera.rotation.order='YXZ';
  const all:T.Mesh[]=[];env.root.traverse(o=>{if(o instanceof T.Mesh)all.push(o);});
  for(const pitch of [-.5,0,.5])for(let yaw=0;yaw<360;yaw+=15){
    camera.rotation.set(pitch,yaw*Math.PI/180,0);camera.updateMatrixWorld(true);frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    let triangles=0,calls=1;for(const m of all)if(!m.frustumCulled||frustum.intersectsObject(m)){calls++;triangles+=m.geometry.index!.count/3;}
    expect(triangles,`yaw ${yaw}`).toBeLessThan(64000);expect(calls).toBeLessThan(30);
  }
  env.dispose();
});
