/** Measurements in metres, shared by the venue and art/env/neogym/build.mjs. -Z is ahead. */
export const FLOOR=-.17;
/** Glass wall, foot of the gallery, back wall of the bays, entrance wall, end window. */
export const HALL={left:-11,column:7.5,right:13,back:17,end:-89,eave:8.95,ridge:10.25};
export const BAY=6,FIRST=15,FRAMES=18;
/** Edge of the running track and where it stops in front of the tribune. */
export const TRACK={half:2.62,end:-76.2,rise:.022};
export const PLATFORM={z:1.5,radius:5.1};
export const GALLERY={soffit:3.42,floor:3.92,edge:7.25,end:-62};
/** Glass openings of the sea side: low panes, band under the canopy, clerestory. */
export const PANES=[[.34,2.72],[2.80,5.62],[6.10,8.62]] as const;
export const CANOPY={y:5.72,out:4.5};
export const TERRACE={y:-.22,edge:-16.4};
/** Bearings: degrees right of straight ahead, then elevation. */
export const SUN={azimuth:-62,elevation:22},MOON={azimuth:-74,elevation:27};
export const bearing=(azimuth:number,elevation:number):[number,number,number]=>{
  const a=azimuth*Math.PI/180,e=elevation*Math.PI/180;
  return [Math.sin(a)*Math.cos(e),Math.sin(e),-Math.cos(a)*Math.cos(e)];
};
/** Slim pendants: x, y, half length. One pair hangs in every bay. */
export const PENDANT={x:4.75,y:5.55,half:1.75};
/** Rubber laid on the concrete: x0, x1, z0, z1. */
export const MATS=[[-8.35,-4.85,-23.6,-5.6],[-9.9,-6.2,2.2,8.4],[4.55,7.05,-13.4,-8.4],[-8.2,-5.0,-49.5,-32.5]] as const;
/** Baked floor maps: x0, z0, width, depth. */
export const GROUND=[-11.2,-90,20.6,107.2] as const;
/** Heavy bags: x, z, swing. */
export const BAGS=[[-6.6,-7.6,1],[-6.6,-10.2,.7],[-6.6,-12.8,1.1],[-6.6,-15.4,.8],[-6.6,-18.0,.9],[-6.6,-20.6,.7]] as const;
export const BAG_PIVOT=2.92;
