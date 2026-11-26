import * as T from 'three';
import {CORE_GLOW_DIAMETER,coreFaceDepth} from '../../game/judge';
import {PAD_RADIUS as R} from '../../game/punchLayout';
import type {Housing} from './housing';
import {HousingBuilder,ringPoints} from './housingGeometry';

const radius=R*CORE_GLOW_DIAMETER, depth=coreFaceDepth(R), fullSides=40;
const sphereZ=(r:number)=>Math.sqrt(R*R-r*r);
const lip=sphereZ(radius);
const opening={radius,z:depth,sides:fullSides,rim:.007,lip};
// A shallow pressed crown with a tangent transition back into the spherical shoulder.
export type Shell = (b:HousingBuilder, start:number, shoulder:T.Vector3[])=>void;
export function pressedHousing(shell?:Shell,farShell?:Shell):Housing{
  return {
    geometry:pressedGeometry(shell,fullSides,false),
    farGeometry:pressedGeometry(farShell,12,true),
    opening,round:true,
  };
}

function pressedGeometry(shell:Shell|undefined,sides:number,far:boolean){
  const b=new HousingBuilder(),pole=new T.Vector3(0,0,depth),up=new T.Vector3(0,0,1);
  let ring=ringPoints(radius*(far?.53:.28),depth,sides,0),normals=ring.map(()=>up);
  for(let i=0;i<sides;i++)b.triangle(pole,ring[i],ring[(i+1)%sides],5,up,up,up);
  function turn(r:number,z:number,slope:number,role:number,crease=false){
    const next=ringPoints(r,z,sides,0),nextN=ringPoints(Math.sin(slope),Math.cos(slope),sides,0);
    for(let i=0;i<sides;i++){
      const j=(i+1)%sides,left=crease?nextN:normals;
      b.triangle(ring[i],next[i],next[j],role,left[i],nextN[i],nextN[j]);
      b.triangle(ring[i],next[j],ring[j],role,left[i],nextN[j],left[j]);
    }
    ring=next;normals=nextN;
  }
  if(!far){
    turn(radius*.53,depth-.011*R,.15,5);
    turn(radius*.78,sphereZ(radius*.78)-.002*R,.56,5);
  }
  turn(radius,lip,.82,5);
  if(!far)turn(radius+.0014,lip-.0006,.88,3,true);
  turn(radius+.0038,lip+.0004,.31,1,true);
  const start=Math.asin((radius+.007)/R);
  turn(R*Math.sin(start),R*Math.cos(start),start,1);
  if(shell) shell(b,start,ring);
  else {
    const rows=far?3:10;
    for(let i=1;i<=rows;i++){
      const a=start+(Math.PI-start)*i/(rows+1);turn(R*Math.sin(a),R*Math.cos(a),a,0);
    }
    const rear=new T.Vector3(0,0,-R),back=new T.Vector3(0,0,-1);
    for(let i=0;i<sides;i++){const j=(i+1)%sides;b.triangle(ring[i],rear,ring[j],0,normals[i],back,normals[j]);}
  }
  return b.geometry();
}

