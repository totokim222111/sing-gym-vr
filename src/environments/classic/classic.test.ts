import {localScenery} from '../kit/testSceneryLoader';
import * as T from 'three';
import {afterEach,expect,it,vi} from 'vitest';
import {environments,loadEnvironment} from '../registry';
import {createEnvironment} from './index';
import {PLATFORM} from './plan';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
function mockTextures(){
  localScenery('classic');
  vi.spyOn(T.TextureLoader.prototype,'load').mockImplementation((_url,onLoad)=>{
    const texture=new T.Texture({width:64,height:32} as HTMLImageElement);
    queueMicrotask(()=>onLoad?.(texture));return texture;
  });
}
it('registers the station and completes its texture-ready contract',async()=>{
  mockTextures();expect(environments[0]).toMatchObject({id:'classic',title:'클래식 하늘'});
  const scene=new T.Scene(),env=loadEnvironment('classic',{scene});await env.ready;
  expect(env.stats.textureBytes).toBeCloseTo(7*64*32*4*4/3+64*32*4); // Plate, ground, surface, timber, sea, shade, banks; the probe has no mips.
  env.update(60,.5,new T.PerspectiveCamera());env.dispose();expect(scene.children).toHaveLength(0);expect(scene.fog).toBeNull();
});
it('stands in for unknown maps without a document or any file',async()=>{
  const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  scene.userData.mood='night';env.update(3,.2,new T.PerspectiveCamera());env.dispose();env.dispose();expect(scene.children).toHaveLength(0);
});
it('releases every owned geometry, shader texture, and material exactly once',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;
  const owned=new Set<{dispose():void}>();
  env.root.traverse(o=>{
    if(!(o instanceof T.Mesh))return;
    owned.add(o.geometry);if(o instanceof T.InstancedMesh)owned.add(o);
    for(const m of [o.material].flat() as T.Material[]){owned.add(m);if(m instanceof T.ShaderMaterial)for(const u of Object.values(m.uniforms))if(u.value instanceof T.Texture)owned.add(u.value);}
  });
  const release=[...owned].map(r=>vi.spyOn(r,'dispose'));
  env.dispose();env.dispose();for(const spy of release)expect(spy).toHaveBeenCalledOnce();
});
it('keeps the lane open and the platform free of the station',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.root.updateMatrixWorld(true);
  const a=new T.Vector3(),b=new T.Vector3(),p=new T.Vector3();let edges=0;
  for(const mesh of env.root.getObjectByName('classic-scenery')!.children as T.Mesh[]){
    if(mesh instanceof T.InstancedMesh)continue;
    const at=mesh.geometry.getAttribute('position'),index=mesh.geometry.index!,boards=mesh.name==='boards';
    for(let i=0;i<index.count;i++){
      a.fromBufferAttribute(at,index.getX(i)).applyMatrix4(mesh.matrixWorld);b.fromBufferAttribute(at,index.getX(i%3===2?i-2:i+1)).applyMatrix4(mesh.matrixWorld);
      // Along each edge, so a long beam cannot cross unnoticed.
      for(let t=0;t<=4;t++){
        p.lerpVectors(a,b,t/4);edges++;
        if(boards){expect(p.y).toBeLessThan(-.02);continue;}
        const high=p.y>-.02&&p.y<3.2;
        if(high&&p.z>-70&&p.z<2&&Math.abs(p.x)<2.4)expect.fail(`${mesh.name} blocks the lane at ${p.toArray().map(v=>v.toFixed(2))}`);
        if(high&&Math.hypot(p.x,p.z-PLATFORM.z)<PLATFORM.radius)expect.fail(`${mesh.name} stands on the platform at ${p.toArray().map(v=>v.toFixed(2))}`);
      }
    }
  }
  expect(edges).toBeGreaterThan(100000);env.dispose();
});
it('rests whatever lies behind the player, for one camera and for a headset',async()=>{
  mockTextures();const scene=new T.Scene(),env=createEnvironment({scene});await env.ready;env.root.updateMatrixWorld(true);
  const eyes=[-.032,.032].map(x=>{const c=new T.PerspectiveCamera(96,.95,.05,900);c.position.set(x,1.6,0);return c;}),head=new T.ArrayCamera(eyes);
  const seen=(camera:T.Camera,yaw:number)=>{for(const c of eyes){c.rotation.set(0,yaw*Math.PI/180,0);c.updateMatrixWorld(true);}env.update(1,.3,camera);
    return ['house','tower','cloud-sea-0','cloud-sea-2'].map(name=>env.root.getObjectByName(name)!.visible);};
  for(const camera of [eyes[0],head]){expect(seen(camera,0)).toEqual([false,true,true,false]);expect(seen(camera,180)).toEqual([true,false,false,true]);}
  env.dispose();
});
