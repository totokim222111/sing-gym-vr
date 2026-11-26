import {readFile} from 'node:fs/promises';
import * as T from 'three';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {MeshoptDecoder} from 'meshoptimizer';
import {expect,it} from 'vitest';
import {sculptGlove,bakedGlove} from '../../render/gloveAppearance';
import {commonFace,HousingBuilder} from './housingGeometry';
const padOpening={radius:.120,z:.079,sides:32,rim:.010,lip:.113};

async function readModel(name:string) {
  await MeshoptDecoder.ready;
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
  return io.readBinary(await readFile(new URL(`../../../public/models/${name}.glb`,import.meta.url)));
}

function measure(positions:T.BufferAttribute){
  const bounds=new T.Box3().setFromBufferAttribute(positions),centre=new T.Vector3();
  const point=new T.Vector3();
  let count=0;
  for(let i=0;i<positions.count;i++){
    point.fromBufferAttribute(positions,i);
    if(point.z>bounds.min.z+.018)continue;
    centre.add(point);count++;
  }
  centre.divideScalar(count);
  return {bounds,centre};
}

it('keeps glove bounds and knuckle centre within 1 cm at the 175 cm hand scale',async()=>{
  const doc=await readModel('glove'),node=doc.getRoot().listNodes().find(node=>node.getMesh())!;
  const primitive=node.getMesh()!.listPrimitives()[0],p=primitive.getAttribute('POSITION')!;
  const paint=primitive.getAttribute('COLOR_0')!;
  expect(paint.getElementSize()).toBe(4);
  const roles=new Set<string>(),sample:number[]=[];
  let occluded=false;
  for(let i=0;i<paint.getCount();i++){
    paint.getElement(i,sample);
    roles.add(sample.slice(0,3).map(Math.round).join(','));
    if(sample[3]<.9)occluded=true;
  }
  expect([...roles]).toEqual(expect.arrayContaining(['1,0,0','0,1,0','0,0,1','0,1,1']));
  expect(occluded).toBe(true);
  expect(doc.getRoot().listTextures()).toHaveLength(0);
  const out=new T.Float32BufferAttribute(p.getCount()*3,3),m=new T.Matrix4().fromArray(node.getWorldMatrix());
  const raw=[0,0,0],point=new T.Vector3();
  for(let i=0;i<p.getCount();i++){
    p.getElement(i,raw);point.fromArray(raw).applyMatrix4(m);out.setXYZ(i,point.x,point.y,point.z);
  }
  const legacy=sculptGlove(0,'#3fd6b0');
  const geometry=new T.BufferGeometry().setAttribute('position',out).setIndex([0,1,2]);
  const baked=bakedGlove(0,'#3fd6b0',geometry);
  const previous=measure(legacy.geometry.getAttribute('position') as T.BufferAttribute);
  const next=measure(baked.geometry.getAttribute('position') as T.BufferAttribute);
  for(const boundary of ['min','max'] as const)for(const axis of ['x','y','z'] as const)
    expect(Math.abs(previous.bounds[boundary][axis]-next.bounds[boundary][axis]),
      `${boundary} ${axis} (m) ${previous.bounds[boundary][axis]} → ${next.bounds[boundary][axis]}`).toBeLessThanOrEqual(.01);
  expect(next.centre.distanceTo(previous.centre),
    `knuckle centres (m) ${previous.centre.toArray().join(', ')} → ${next.centre.toArray().join(', ')}`).toBeLessThanOrEqual(.01);
  expect(primitive.getIndices()!.getCount()/3*2).toBeGreaterThanOrEqual(2500);
  expect(primitive.getIndices()!.getCount()/3).toBeLessThanOrEqual(6000);
  const size=next.bounds.getSize(new T.Vector3());
  for(const [i,dim] of [.10,.085,.115].entries())expect(size.getComponent(i)).toBeCloseTo(dim,3);
  expect(next.bounds.min.z).toBeCloseTo(-.05,4);
  legacy.geometry.dispose();baked.geometry.dispose();geometry.dispose();
});

it('fits a pad instance including its ink, aperture and face lights in 1600 triangles',async()=>{
  const doc=await readModel('pad'),pad=doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const opening=commonFace(new HousingBuilder(),padOpening).geometry();
  expect((pad.getIndices()!.getCount()*2+opening.getAttribute('position').count)/3+10).toBeLessThanOrEqual(1600);
  opening.dispose();
});
