import type { LobbyChoices } from './songConditions';
import type { SongEntry, Difficulty } from '../songs/library';
import { sceneryAssets } from '../environments/prefetchAssets';

const rigFiles=Object.keys(import.meta.glob('/public/assets/coach/*/rig-v2/*',{query:'?url'}));

/** Quiet traffic uses the HTTP cache. No decoded media, Three.js objects or GPU uploads. */
export class LobbyPrefetch {
  private timer?:number;
  private request?:AbortController;
  private key='';
  private fetched=new Set<string>();

  /** NAS edits keep the old chart path. Validate once per page load before
   * relying on the browser cache, including when a prefetch was cancelled. */
  chartCache(url:string):RequestCache{
    return this.fetched.has(url)||url.startsWith('blob:')?'force-cache':'no-cache';
  }

  select(song:SongEntry|undefined,difficulty:Difficulty|undefined,choices:LobbyChoices){
    const key=song?JSON.stringify([song.id,difficulty,song.mode,choices.venue,choices.mood,choices.coach]):'';
    if(key===this.key)return;
    this.cancel();
    if(!song||!difficulty)return;
    this.key=key;
    const path=song.chartUrl[difficulty];
    const chart=path?new URL(path,document.baseURI).href:undefined;
    const files=[chart,song.audioUrl,
      ...(choices.venue==='random'?[]:sceneryAssets[choices.venue]??[]),
      ...(choices.coach==='random'?[]:rigFiles.filter(path=>path.startsWith('/public/assets/coach/'+choices.coach+'/rig-v2/'))
        .map(path=>path.slice('/public/'.length))),
    ].flatMap(path=>{
      if(!path)return [];
      const url=new URL(path,document.baseURI);
      return url.origin===location.origin&&/^https?:$/.test(url.protocol)?[url.href]:[];
    });
    this.timer=window.setTimeout(()=>{
      const request=this.request=new AbortController();
      void this.download(files,request.signal,chart);
    },1000);
  }

  private async download(files:string[],signal:AbortSignal,chart?:string){
    // A single network slot limits contention with visible assets and XR input.
    for(const url of files){
      if(signal.aborted)return;
      if(this.fetched.has(url))continue;
      try{
        const response=await fetch(url,{signal,priority:'low',cache:url===chart?this.chartCache(url):'force-cache'});
        if(!response.ok)continue;
        const reader=response.body?.getReader();
        if(reader)try{while(!(await reader.read()).done){if(signal.aborted)return;}}
        finally{reader.releaseLock();}
        this.fetched.add(url);
      }catch{if(signal.aborted)return;}
    }
  }

  cancel(){
    this.key='';
    window.clearTimeout(this.timer);this.timer=undefined;
    this.request?.abort();this.request=undefined;
  }
}
