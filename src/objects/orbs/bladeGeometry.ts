import * as T from 'three';
import {STEP_WALL_HEIGHT,WEAVE_SLOPE} from '../../game/bodyJudge';
import type {BodyKind} from '../../game/types';

// Keep the emitter feet within the sightline between the two HUD wings.
export const GATE_HALF=.80;
export const WALL_WIDTH=.86;

/** A ruled wedge with a raised spine. UV.y measures across the glowing section. */
export function bladeGeometry(kind:BodyKind){
  if(kind==='guard')return new T.PlaneGeometry(.86,.52);
  if(kind==='step')return new T.PlaneGeometry(WALL_WIDTH,STEP_WALL_HEIGHT)
    .translate(WALL_WIDTH/2,STEP_WALL_HEIGHT/2,0);
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let i=0;i<=8;i++){
    const u=i/8,x=(2*u-1)*GATE_HALF;
    const edge=kind==='weave'?WEAVE_SLOPE*x:0;
    const width=kind==='weave'?.12+.13*u:.20;
    for(const [v,depth] of [[0,0],[.23,.045],[.48,.058],[1,-.018]]){
      positions.push(x,edge+(v-.23)*width,depth);
      uv.push(u,v);
    }
    if(i)for(let j=0;j<3;j++){
      const a=4*(i-1)+j;indices.push(a,a+4,a+1,a+1,a+4,a+5);
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();return g;
}

/** One flanged, bevelled extrusion serves as a mast, socket, cross rail or plinth. */
export function emitterGeometry(){
  const pts:number[]=[],indices:number[]=[],roles:number[]=[];
  const section=[[-.34,-.5],[.34,-.5],[.5,-.32],[.5,.32],[.34,.5],[-.34,.5],[-.5,.32],[-.5,-.32]];
  const profile=[[0,.87,1],[.025,1,1],[.11,1,0],[.12,.79,1],[.17,.79,0],[.18,.88,1],
    [.82,.88,0],[.83,.79,1],[.88,.79,0],[.89,1,1],[.975,1,0],[1,.87,1]];
  for(const [y,r,role] of profile)for(const [x,z] of section){pts.push(x*r,y-.5,z*r);roles.push(role);}
  for(let i=0;i<profile.length-1;i++)for(let j=0;j<8;j++){
    const a=i*8+j,b=i*8+(j+1)%8;indices.push(a,a+8,b,b,a+8,b+8);
  }
  const last=(profile.length-1)*8;
  for(let j=1;j<7;j++)indices.push(0,j,j+1,last,last+j+1,last+j);
  const g=new T.BufferGeometry();g.setIndex(indices);g.setAttribute('position',new T.Float32BufferAttribute(pts,3));
  g.setAttribute('finish',new T.Float32BufferAttribute(roles,1));const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
}

