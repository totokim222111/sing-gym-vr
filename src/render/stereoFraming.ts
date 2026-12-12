import type {Camera} from 'three';

/** Common visible tangent from the two off-axis projection matrices. Do not
 * read head translation or yaw: the stage must stay in the room as the player moves. */
export function eyeLimit(views:readonly Camera[]|undefined,side:-1|1){
  let limit=Infinity;
  if(views)for(let i=0;i<views.length;i++){
    const m=views[i].projectionMatrix.elements;
    const slope=(.94+side*m[8])/m[0];
    if(Number.isFinite(slope)&&slope>.3)limit=Math.min(limit,slope);
  }
  return limit;
}

/** Swing the outer edge into view about the player's standing point. Keep
 * viewing distance (hence text angle), the vertical anchor and the panel's facing. */
export function boardPose(x:number,depth:number,extent:number,limit:number){
  const r=Math.hypot(x,depth),angle=Math.atan2(Math.abs(x),depth);
  const safe=Math.max(0,Math.atan(limit)-Math.atan2(extent+.038,r-.14));
  if(angle<=safe)return {x,z:-depth,yaw:-Math.atan2(x,depth)};
  const yaw=-Math.sign(x)*safe;
  return {x:-Math.sin(yaw)*r,z:-Math.cos(yaw)*r,yaw};
}
