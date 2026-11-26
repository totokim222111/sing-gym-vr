import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {Placement} from '../kit';

/** Taper onto the snowfield and use its shader on both sides of the edge. */
export function snowField(plane:T.BufferGeometry,formations:Placement[],originZ:number){
  const patches:T.BufferGeometry[]=[plane];
  const windX=.44,windZ=.898;
  for(const [i,formation] of formations.entries()){
    const {x,z}=formation,scale=formation.scale??1;
    if(Math.hypot(x,z)>54)continue;
    const shape=new T.BufferGeometry();
    const riseAt=(px:number)=>.53*scale*T.MathUtils.smoothstep(Math.abs(px),3.65,4.65);
    const crestX=x+windX*.49*scale,crestZ=z+windZ*.49*scale;
    const position=[crestX,riseAt(crestX),crestZ-originZ],uv=[0,0],triangles:number[]=[];
    const rings=6,sides=18;
    for(let ring=1;ring<=rings;ring++)for(let side=0;side<sides;side++){
      const angle=side*2*Math.PI/sides,t=ring/rings,along=Math.cos(angle),across=Math.sin(angle);
      const edge=1+.13*Math.sin(3*angle+i)+.08*Math.cos(5*angle-i*.37);
      const length=along>0?2.55:1.28;
      const d=(.49+along*length*t*edge)*scale;
      const crosswind=(across*1.22*t*edge+.13*t*t*Math.sin(angle*2+i))*scale;
      const px=x+windX*d+windZ*crosswind,pz=z+windZ*d-windX*crosswind;
      const rise=riseAt(px)*(1-t*t)**(along>0?2.55:1.75);
      position.push(px,rise,pz-originZ);
      uv.push(0,0);
      const a=1+(ring-1)*sides+side,b=1+(ring-1)*sides+(side+1)%sides;
      if(ring===1)triangles.push(0,a,b);
      else triangles.push(a-sides,b,b-sides,a-sides,a,b);
    }
    shape.setAttribute('position',new T.Float32BufferAttribute(position,3));
    shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    shape.setIndex(triangles);shape.computeVertexNormals();
    patches.push(shape);
  }
  const geometry=mergeGeometries(patches);
  for(const patch of patches)patch.dispose();
  return geometry;
}
