import {expect,it} from 'vitest';
import * as T from 'three';
import {Architecture} from './rooftop-architecture';
import {daylight} from '../../render/sceneLook';

function finish(arch:Architecture){
  const {object}=arch.build({lighting:daylight,fog:{color:'#888888',near:30,far:140},
    lights:{direction:[0,1,0],tint:'#ffffff',ambient:'#999999'}});
  object.geometry.computeBoundingBox();
  const box=object.geometry.boundingBox!.clone();
  const tris=object.geometry.attributes.position.count/3;
  object.geometry.dispose();object.material.dispose();
  return {box,tris};
}

it('simplifies only distant trim, without shifting the limits of the panel',()=>{
  const detailed=new Architecture(),simple=new Architecture(true);
  for(const arch of [detailed,simple])arch.panel(12,5,-43,.15,.33,5.4,'#eecdaa',.024,1);
  const a=finish(detailed),b=finish(simple);
  expect(a.box.equals(b.box)).toBe(true);
  expect(b.tris).toBe(12);
  expect(a.tris).toBeGreaterThan(b.tris);
  expect(b.box.getSize(new T.Vector3()).z).toBeCloseTo(5.4);
});

it('keeps the full cross section on a long rail that reaches the player',()=>{
  const arch=new Architecture(true),detailed=new Architecture();
  for(const a of [arch,detailed])a.panel(8.8,1.23,-20,.055,.05,69,'#80929c',.014,1);
  expect(finish(arch).tris).toEqual(finish(detailed).tris);
});
