export const coaches=[
  {id:'chatjip',name:'지피짱',color:'#8fd8ff'},{id:'gemhwang',name:'젬짱',color:'#a9b6ff'},{id:'claude',name:'클로드짱',color:'#ffb48a'},
  {id:'deepseek',name:'딥시크짱',color:'#7fb2ff'},{id:'grok',name:'그록짱',color:'#e8e2da'},
  {id:'qwen',name:'큐웬짱',color:'#dfb8ff'},
] as const;
export type CoachId=typeof coaches[number]['id'];
export const outfits=[{id:'gym',name:'운동복'},{id:'casual',name:'평상복'}] as const;
export type Outfit=typeof outfits[number]['id'];
/** Both sets in the December sheet have a matching portrait and song companion. */
export const changes=(id:CoachId)=>coaches.some(coach=>coach.id===id);
/** The name of the model and of the picture. */
export const lookOf=(id:CoachId,outfit:Outfit)=>outfit==='gym'&&changes(id)?id+'-gym':id;
/** Asset revisions change independently when just one outfit or portrait changes. */
export function coachAsset(file:string){
  const hash=typeof __COACH_REVISIONS__==='undefined'?undefined:__COACH_REVISIONS__[file];
  return 'models/hiit/'+file+(hash?'?v='+hash:'');
}
