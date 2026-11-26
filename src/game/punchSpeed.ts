export const ORB_SPEED_MIN=8,ORB_SPEED_MAX=15,ORB_SPEED_STEP=1;
export type OrbSpeedMode='auto'|'manual';
export const readOrbSpeedMode=(value:unknown):OrbSpeedMode=>value==='manual'?'manual':'auto';
export function readOrbSpeed(value:unknown){
  return typeof value==='number'&&Number.isFinite(value)
    ? Math.min(ORB_SPEED_MAX,Math.max(ORB_SPEED_MIN,Math.round(value/ORB_SPEED_STEP)*ORB_SPEED_STEP))
    : ORB_SPEED_MIN;
}
export function orbSpeedAtBpm(bpm:number){
  const tempo=typeof bpm==='number'&&!Number.isNaN(bpm)?bpm:130;
  return 8.5+3*Math.min(1,Math.max(0,(tempo-90)/80));
}
export const resolveOrbSpeed=(bpm:number,mode?:OrbSpeedMode,manual?:number)=>
  mode==='manual'?readOrbSpeed(manual):orbSpeedAtBpm(bpm);
