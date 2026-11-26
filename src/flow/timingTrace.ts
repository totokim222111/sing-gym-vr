const enabled=typeof location!=='undefined'&&new URLSearchParams(location.search).has('lobby2Trace');

export function timingMark(name:string,detail?:unknown){
  if(enabled)performance.mark('lobby2/'+name,{detail});
}

export function timingSpan(name:string,start:number,detail?:unknown){
  if(enabled)performance.measure('lobby2/'+name,{start,end:performance.now(),detail});
}
