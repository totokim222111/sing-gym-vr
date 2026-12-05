import probeMoods from './zenithProbes.json';

export function useZenithCap(){
  return typeof location==='undefined'||new URLSearchParams(location.search).get('sky')!=='old';
}

export function skyProbe(id:string,night=false){
  const moods:Readonly<Record<string,readonly string[]>>=probeMoods;
  const capped=useZenithCap()&&moods[id]?.includes(night?'night':'day');
  if(!capped&&id==='lake'&&!night)return 'environments/probes/lake.png';
  return 'environments/'+id+'/probe'+(capped?'-zenith':'')+(night?'-night':'')+'.png';
}

export function capFiles(id:string,night:boolean){
  if(!useZenithCap())return [];
  const prefix='environments/'+id+'/zenith';
  return night?[prefix+'-hires.webp',prefix+'-night-hires.webp']:[prefix+'-hires.webp'];
}
