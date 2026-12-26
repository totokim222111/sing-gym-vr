import {afterEach,expect,it,vi} from 'vitest';
import * as T from 'three';
import {Blocks,cellOf,labelCode} from './blocks';
import {skins,targetLabel} from './skins';
import {housing} from './housing';

afterEach(()=>vi.unstubAllGlobals());

it('각 스킨은 좌우 손을 구분하고, 비어 있는 표적과 코어를 구분한다',()=>{
  const pairs=skins.map(({id})=>[targetLabel(id,{hand:'L',hits:1}),targetLabel(id,{hand:'R',hits:1})]);
  expect(pairs).toEqual([['L','R'],['왼','오'],['左','右'],['','']]);
  const cells=pairs.flat().filter(Boolean).map(cellOf);
  expect(new Set(cells).size).toBe(6);
  for(const code of cells){expect(code).toBeGreaterThan(9);expect(code).toBeLessThan(32);}
  expect(cellOf('?')).toBe(cellOf(' '));expect(labelCode('')).not.toBe(labelCode());
});

it('손이나 스킨에 상관없이 연타 마지막 한 번까지 남은 수를 표시한다',()=>{
  for(const {id} of skins)for(const hand of ['L','R','B'] as const){
    for(let left=16;left>=1;left--){
      const label=targetLabel(id,{hand,hits:16},left);
      expect(label).toBe(String(left));expect(labelCode(label)).toBe(left<10?left:32+left);
    }
  }
  expect(targetLabel('core',{hand:'B',hits:1})).toBe('1');
});

it('다섯 기물의 광섬유 좌표가 발광띠의 양쪽 면을 잇는다',()=>{
  for(const id of ['squat','side','punch','twist','react'] as const){
    const g=housing(id),role=g.getAttribute('surface'),shell=g.getAttribute('shell');
    let triangles=0;
    for(let i=0;i<role.count;i+=3)if(role.getX(i)===2){
      const sides=new Set([shell.getY(i),shell.getY(i+1),shell.getY(i+2)]);
      expect(sides).toEqual(new Set([0,1]));triangles++;
    }
    expect(triangles).toBeGreaterThan(40);g.dispose();
  }
});

it('여러 표적이 한 번 만든 아틀라스와 광원용 변환을 공유하고 레이저는 한 번만 지나간다',()=>{
  const ctx=new Proxy({measureText:()=>({actualBoundingBoxAscent:10,actualBoundingBoxDescent:5})},{get:(o,k)=>Reflect.get(o,k)??(()=>{})});
  const createElement=vi.fn(()=>({getContext:()=>ctx}));vi.stubGlobal('document',{createElement});
  const group=new T.Group(),blocks=new Blocks(group,4),glow=group.getObjectByName('hiit-block-glow') as T.InstancedMesh;
  expect(group.children).toHaveLength(2);expect(glow.instanceMatrix).toBe(blocks.mesh.instanceMatrix);
  const material=glow.material as T.ShaderMaterial;
  expect(material.depthWrite).toBe(false);expect(material.depthTest).toBe(true);expect(material.blending).toBe(T.AdditiveBlending);
  for(const age of [0,.15,.3,3]){
    blocks.begin();
    for(const {id} of skins)blocks.add(0,0,-1,0,{hand:'R',bright:1,pulse:0,age,skin:id,size:1,glyph:targetLabel(id,{hand:'R',hits:1})});
    blocks.end();
    const state=blocks.mesh.geometry.getAttribute('iState');
    expect(glow.count).toBe(4);expect(glow.geometry.getAttribute('iState')).toBe(state);
    for(const [i,{style}] of skins.entries())expect(state.getW(i)).toBeCloseTo(2*style+Math.min(1,age/.3));
    blocks.use('side');
  }
  expect(createElement).toHaveBeenCalledOnce();blocks.begin();blocks.end();
  expect(glow.visible).toBe(false);expect(blocks.mesh.visible).toBe(false);blocks.dispose();
});
