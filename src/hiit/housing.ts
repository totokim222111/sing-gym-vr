import * as T from 'three';
import {HousingBuilder} from '../objects/orbs/housingGeometry';
import {BLOCK} from './session';
import type {ExerciseId} from './routine';

// From the lens out to the back cap. Coordinates are millimetres, with the contact plane at +40.
// Surface roles share one shader: glass, gasket, guide, metal, chamfer, rubber, paint, screws.
type Profile=readonly [radius:number,z:number,material:number][];
const profiles:Record<ExerciseId,Profile>={
  squat:[[62,34,0],[65,37,1],[67,39,4],[74,39,2],[76,38,1],[83,36,3],[88,31,4],[88,16,6],[84,12,5],[84,2,1],[88,-2,4],[88,-22,5],[77,-34,3]],
  side:[[59,36,0],[62,33,1],[65,39,4],[71,39,2],[77,31,3],[85,29,6],[88,25,4],[83,9,3],[76,6,1],[76,-5,2],[85,-9,5],[85,-24,3],[71,-36,4]],
  punch:[[58,35,0],[62,32,1],[63,37,4],[66,38,3],[69,39,4],[77,39,2],[84,35,6],[88,26,5],[88,9,5],[85,6,1],[85,0,4],[86,-17,5],[80,-30,3],[69,-38,5]],
  twist:[[60,35,0],[64,38,4],[67,37,1],[72,35,2],[78,37,4],[83,36,3],[88,27,6],[82,14,3],[76,11,1],[76,2,4],[86,-1,6],[88,-9,4],[86,-23,3],[65,-37,5]],
  react:[[57,34,0],[60,37,4],[65,38,2],[67,34,1],[71,32,3],[73,34,4],[82,32,6],[88,20,3],[88,7,4],[80,2,1],[80,-7,2],[84,-12,5],[76,-31,3],[64,-38,5]],
};
export function housing(id:ExerciseId){
  const b=new HousingBuilder(),tau=2*Math.PI,n=id==='punch'||id==='twist'?32:24;
  const profile=profiles[id],edge=BLOCK.half/88;
  function ring(r:number,z:number){
    return Array.from({length:n},(_,i)=>{
      const a=i*tau/n,x=Math.cos(a),y=Math.sin(a);
      // Cushion at the centre stays round even when an outer flange is faceted.
      let m=1;
      if(id==='squat')m=(x**6+y**6)**(-1/6);
      if(id==='side')m=Math.cos(Math.PI/6)/Math.cos((a+tau/6)%(tau/6)-Math.PI/6);
      if(id==='twist')m=Math.cos(Math.PI/8)/Math.cos((a+Math.PI/8)%(tau/8)-Math.PI/8);
      if(id==='react')m=i%3===1?.875:1;
      const k=r*edge*(1+(m-1)*T.MathUtils.smoothstep(r,48,76));
      return new T.Vector3(k*x,k*y,z*.001);
    });
  }
  let prev=ring(41,39);
  const pole=new T.Vector3(0,0,BLOCK.depth),up=new T.Vector3(0,0,1);
  const normal=(p:T.Vector3)=>new T.Vector3(p.x*3,p.y*3,1).normalize();
  for(let i=0;i<n;i++){
    const a=prev[i],c=prev[(i+1)%n];
    b.triangle(pole,a,c,0,up,normal(a),normal(c));
  }
  for(const [r,z,role] of profile){
    const next=ring(r,z);
    for(let i=0;i<n;i++){
      const j=(i+1)%n,a=prev[i],c=prev[j],d=next[i],e=next[j];
      if(role===0){
        b.triangle(a,d,e,role,normal(a),normal(d),normal(e));b.triangle(a,e,c,role,normal(a),normal(e),normal(c));
      }else{
        const material=role===6&&id==='react'&&i%3===2?2:role;
        b.triangle(a,d,e,material);b.triangle(a,e,c,material);
      }
    }
    prev=next;
  }
  b.face(prev.reverse(),5);
  // Recessed hex fasteners on the outer rim, outside the strike symbol.
  const bolts:Record<ExerciseId,[number,number,number,number]>={
    squat:[4,102,37,Math.PI/4],side:[6,79,32,0],punch:[0,0,0,0],twist:[8,78,37,Math.PI/8],react:[0,0,0,0],
  };
  const [count,r,z,angle]=bolts[id];
  for(let i=0;i<count;i++){
    const t=i*tau/count+angle;
    const pts=(s:number,h:number)=>Array.from({length:6},(_,k)=>new T.Vector3((Math.cos(t)*r+Math.cos(k*tau/6)*s)*.001,(Math.sin(t)*r+Math.sin(k*tau/6)*s)*.001,(z+h)*.001));
    const a=pts(3.9,-2),c=pts(3.1,1),d=pts(1.6,1);
    for(let k=0;k<6;k++){const j=(k+1)%6;b.face([a[k],a[j],c[j],c[k]],1);b.face([c[k],c[j],d[j],d[k]],4);}
    b.face(d,1);
  }
  const geometry=b.geometry();geometry.name='hiit-'+id;
  const type={squat:0,side:1,punch:2,twist:3,react:4}[id];
  // Store the position across each light pipe. Using a radial distance would cut
  // across the corners of the square, hexagon and notched reaction housings.
  const shape=new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count*2),2);
  const surface=geometry.getAttribute('surface');
  for(let i=0;i<shape.count;i++)shape.setX(i,type);
  for(let i=n*3;i<n*3+profile.length*n*6;i+=6){
    if(surface.getX(i)!==2)continue;
    // Each bridge has two triangles, (a,d,e) and (a,e,c). d and e are on the outer edge.
    shape.setY(i+1,1);shape.setY(i+2,1);shape.setY(i+4,1);
  }
  geometry.setAttribute('shell',shape);
  return geometry;
}
