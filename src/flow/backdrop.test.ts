import {Vector3} from 'three';
import {expect,it} from 'vitest';
import {Backdrop} from './backdrop';

it('occludes the floor meter behind players and restores the transition overlay',()=>{
  const backdrop=new Backdrop(),head=new Vector3(0,1.58,0),u=backdrop.uniforms;
  try{
    for(const [opacity,line,fill,lobby,depth] of [
      [1,1,1,true,false],
      [0,0,.5,false,true],
      [0,.9,1,false,false],
      [1,0,1,false,false],
      [0,0,.1,false,true],
    ] as const){
      u.opacity.value=opacity;u.line.value=line;u.fill.value=fill;
      backdrop.update(head,lobby);
      expect(backdrop.mesh.visible).toBe(true);
      expect(backdrop.mesh.material.depthTest).toBe(depth);
      expect(backdrop.mesh.material.depthWrite).toBe(false);
    }
    u.fill.value=-1;
    backdrop.update(head,false);
    expect(backdrop.mesh.visible).toBe(false);
  }finally{backdrop.dispose();}
});
