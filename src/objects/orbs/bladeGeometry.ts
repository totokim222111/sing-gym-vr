import * as T from 'three';
import {DUCK_BAR_HALF_WIDTH,SQUAT_TUNNEL_SKIRT,STEP_WALL_HEIGHT,STEP_WALL_WIDTH,WEAVE_SLOPE} from '../../game/bodyJudge';

type Kind='squat'|'weave'|'step'|'guard';

/** A flat membrane with raster support on the open side of the cutting edge. */
function stepWall(){
  const geo=new T.PlaneGeometry(1,1,2);
  const position=geo.getAttribute('position');
  for(let i=0;i<position.count;i++){
    const x=position.getX(i);
    position.setXY(i,x<0?-.12:x*2*STEP_WALL_WIDTH,(position.getY(i)+.5)*STEP_WALL_HEIGHT);
  }
  return geo;
}

/** Cross sections run from the honed edge to a raised bevel and a tapered spine.
 * The y attribute is signed physical distance from the edge, independent of blade width. */
export function bladeGeometry(kind:Kind,night=true){
  if(kind==='step')return stepWall();
  if(night&&kind==='guard')return new T.PlaneGeometry(1.08,.72);
  const position:number[]=[],coord:number[]=[],spine:number[]=[],bladeKind:number[]=[],indices:number[]=[];
  const stations=kind==='weave'?24:32,rowCount=night?6:5;
  for(let i=0;i<=stations;i++){
    const t=i/stations,u=t*2-1,s=Math.sin(t*Math.PI);
    let x=0,y=0,width=0,nx=0,ny=1;
    if(kind==='guard'){
      x=.22*u;y=-.215+.22*Math.pow(Math.abs(u),1.3);
      width=(.37+.04*Math.cos(u*5.))*Math.pow(s,.65);
    }else{
      x=DUCK_BAR_HALF_WIDTH*u;
      if(kind==='weave'){
        y=WEAVE_SLOPE*x;
        nx=-WEAVE_SLOPE/Math.hypot(1,WEAVE_SLOPE);ny=1/Math.hypot(1,WEAVE_SLOPE);
        width=.22*Math.pow(s,.85)*(1.24-.64*t);
      }else{
        width=(night?.18:.15)*Math.min(1,3.1*(1-Math.abs(u)))*(.88+.12*s);
      }
    }
    // Give the shader transparent raster support on both sides of the tip.
    // A physically tapered mesh alone would clip the distance-based pixel floor.
    const skirt=kind==='squat'?SQUAT_TUNNEL_SKIRT*Math.pow(s,.35):night?.14+.08*u**4:.019*Math.pow(s,.4);
    const skirtUV=night?-skirt/(kind==='squat'?SQUAT_TUNNEL_SKIRT:.035):-1;
    const rows=[[-skirt,skirtUV,-.001],[0,0,0],[.15*width,.15,.011*s],[.72*width,.72,.025*s],[width,1,-.003*s]];
    if(night)rows.push([Math.max(.18+.10*u**4,width+.012),1.1,-.003*s]);
    for(const [d,v,z] of rows){
      position.push(x+nx*d,y+ny*d,z);coord.push(u,d,v);spine.push(width-d);
      bladeKind.push(kind==='squat'?1:0);
    }
    if(i>0)for(let j=0;j<rowCount-1;j++){
      const a=(i-1)*rowCount+j,b=a+rowCount;indices.push(a,b,a+1,a+1,b,b+1);
    }
  }
  const geo=new T.BufferGeometry();geo.setIndex(indices);geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
  geo.setAttribute('bladeCoord',new T.Float32BufferAttribute(coord,3));geo.setAttribute('spineDistance',new T.Float32BufferAttribute(spine,1));
  geo.setAttribute('bladeKind',new T.Float32BufferAttribute(bladeKind,1));geo.computeVertexNormals();return geo;
}

