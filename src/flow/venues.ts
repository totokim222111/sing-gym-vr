/** Draw uniformly from the registered venues, excluding the last played venue when possible. */
export function chooseVenue<T extends {id:string}>(venues:readonly T[],previous?:string,random=Math.random){
  const candidates=venues.length>1?venues.filter(venue=>venue.id!==previous):venues;
  return candidates[Math.floor(random()*candidates.length)];
}
