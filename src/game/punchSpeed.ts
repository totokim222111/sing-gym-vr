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
/** Dual sword: the denser the chart, the faster its targets, so the gap between two cuts stays readable. */
export function swordSpeedAt(hpm:number|undefined){
  const perSecond=typeof hpm==='number'&&Number.isFinite(hpm)&&hpm>0?hpm/60:2;
  return Math.min(15,Math.max(9.5,8.6+1.25*perSecond));
}
export const resolveOrbSpeed=(bpm:number,mode?:OrbSpeedMode,manual?:number)=>
  mode==='manual'?readOrbSpeed(manual):orbSpeedAtBpm(bpm);
