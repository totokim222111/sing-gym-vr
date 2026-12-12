import * as T from 'three';
import {expect,it} from 'vitest';
import {motion} from './core';
import {sailing} from './sailing';

for(const id of ['lake','coast'] as const){
  it(`keeps the ${id} mooring outside the note lane in both eyes through a full swing`,()=>{
    const part=sailing(id,motion()),camera=new T.PerspectiveCamera();
    const vessel=part.object.getObjectByName('wind-filled-sloop') as T.Mesh;
    const reflection=part.object.getObjectByName('sloop-reflection') as T.Mesh;
    expect(reflection.geometry.attributes.position).toBe(vessel.geometry.attributes.position);
    expect(reflection.geometry.index!.count).toBeLessThan(vessel.geometry.index!.count);
    const box=new T.Box3();
    let closest=90;
    for(let i=0;i<180;i++){
      part.update!(i,0,camera);
      part.object.updateMatrixWorld();
      box.setFromObject(vessel,true);
      for(const eye of [-.035,.035]){
        const dx=id==='lake'?eye-box.max.x:box.min.x-eye;
        closest=Math.min(closest,T.MathUtils.radToDeg(Math.atan2(dx,-box.min.z)));
      }
    }
    expect(closest).toBeGreaterThan(33);
    let triangles=0,calls=0;
    part.object.traverse(o=>{
      if(o instanceof T.Mesh){
        triangles+=o.geometry.index.count/3;
        calls++;
        o.geometry.dispose();o.material.dispose();
      }
    });
    expect(calls).toBeLessThanOrEqual(3);
    expect(triangles).toBeLessThan(3000);
  });
}
