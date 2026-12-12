import { coachNames,selectedCoach,type RigCoachId } from '../coach/rig/selection';

const files=Object.keys(import.meta.glob('/public/assets/coach/*/rig-v2/rig.json',{query:'?url'}));
export const availableCoaches=(Object.keys(coachNames) as RigCoachId[]).filter(id=>files.includes('/public/assets/coach/'+id+'/rig-v2/rig.json'));
export function currentCoach():RigCoachId{
  let id=new URLSearchParams(globalThis.location?.search).get('coach');
  if(!id)try{id=JSON.parse(localStorage.getItem('vrgym.profile')??'{}').coach;}catch{/* fresh profile */}
  const preferred=selectedCoach(id);
  return availableCoaches.includes(preferred)?preferred:availableCoaches[0]??'chatjip';
}
