export interface Track {id:string;title:string;bpm:number;duration:number;offset?:number;audio?:string;stats?:{hard?:{hpm:number}}}
/** A song with what was heard in its first part: when it gets going, and how much louder or softer it must be played. */
export interface Song extends Track {kick:number;gain:number}
/** `from` is the first round this song plays in. */
export interface Slot {song:Song;from:number}
interface Block {lead:number;work:number}

const drive=(s:Track)=>(s.bpm>=118&&s.bpm<=178?1:0)+Math.min(1,(s.stats?.hard?.hpm??150)/260);
/** A song may not run into its own ending while the player is still working. */
const TAIL=6,KICK=9,MOST=4;
/** How many rounds from `at` on a song can carry. It changes in the breaks only. */
export function holds(song:Track,blocks:readonly Block[],at:number){
  let t=(at===0?blocks[0].lead:KICK)+blocks[at].work,n=0;
  while(t<=song.duration-TAIL&&n<MOST){n++;const next=blocks[at+n];if(!next)break;t+=next.lead+next.work;}
  return n;
}
/** Puts songs together for the whole workout, like a DJ set: fast and busy ones, quicker towards the end, none twice. */
export function arrange(blocks:readonly Block[],songs:readonly Track[],heard:readonly string[]=[],random=Math.random):Slot[]{
  if(!blocks.length||!songs.length)return [];
  const lively=[...songs].filter(s=>s.duration>=60).sort((a,b)=>drive(b)-drive(a)).slice(0,Math.max(14,Math.ceil(songs.length*.4))),pool=lively.length?lively:[...songs];
  const out:Slot[]=[],used=new Set<string>();let at=0;
  while(at<blocks.length){
    const goal=122+38*at/blocks.length,left=blocks.length-at;
    const cost=(s:Track)=>{
      const n=holds(s,blocks,at),used=n?blocks.slice(at,at+n).reduce((t,b)=>t+b.lead+b.work,0):0;
      return (n===0?6:n===1&&left>1?1.6:0)+Math.abs(s.bpm-goal)/28+(n?Math.max(0,s.duration-TAIL-used)/s.duration:0)+(heard.includes(s.id)?3:0)+random()*.9;
    };
    let from=pool.filter(s=>!used.has(s.id));if(!from.length){used.clear();const last=out.at(-1)?.song.id;from=pool.length>1?pool.filter(s=>s.id!==last):pool;}
    const song=from.map(s=>({s,c:cost(s)})).reduce((a,b)=>b.c<a.c?b:a).s;
    used.add(song.id);out.push({song:{...song,kick:0,gain:1},from:at});at+=Math.max(1,holds(song,blocks,at));
  }
  return out;
}

const STEP=.25,LOUD=.215;
/** `levels` holds the loudness of each quarter second from the start of the song. */
export function listen(levels:readonly number[],song:Pick<Track,'bpm'|'offset'>){
  if(levels.length<24)return {kick:0,gain:1};
  const loud=[...levels].sort((a,b)=>a-b)[Math.floor(levels.length*.75)];if(!(loud>.004))return {kick:0,gain:1};
  const mean=(i:number)=>{let s=0;for(let k=0;k<8;k++)s+=levels[Math.min(levels.length-1,i+k)];return s/8;};
  let kick=0;for(let i=0;i*STEP<=20&&i<levels.length;i++)if(mean(i)>=loud*.72){kick=i*STEP;break;}
  const bar=240/song.bpm,first=song.offset??0;if(kick>.6&&bar>.5&&bar<4)kick=Math.max(0,first+Math.round((kick-first)/bar)*bar);
  return {kick,gain:Math.max(.55,Math.min(1.25,LOUD/loud))};
}
/** Hears the first megabyte of a song only. The song itself is streamed. */
export async function probe(ctx:BaseAudioContext,url:string,song:Track,signal?:AbortSignal){
  const r=await fetch(url,{headers:{Range:'bytes=0-1048575'},signal});if(!r.ok)throw Error('노래를 받지 못했어요. ('+r.status+')');
  const all=await r.arrayBuffer(),pcm=await ctx.decodeAudioData(all.byteLength>1048576?all.slice(0,1048576):all),size=Math.round(STEP*pcm.sampleRate),levels:number[]=[];
  const sides=Array.from({length:Math.min(2,pcm.numberOfChannels)},(_,i)=>pcm.getChannelData(i));
  for(let i=0;i+size<=pcm.length;i+=size){let s=0;for(const c of sides)for(let k=i;k<i+size;k+=2)s+=c[k]*c[k];levels.push(Math.sqrt(s/(size/2*sides.length)));}
  return listen(levels,song);
}

interface Deck {element:HTMLAudioElement;gain:GainNode;song?:Song;stop?:number}
/** Two decks, so one song runs into the next. Songs are streamed; nothing is decoded in one piece. */
export class Music {
  private decks:[Deck,Deck];private master:GainNode;private on=0;private level=.5;private running=false;
  constructor(private ctx:AudioContext,private base:string){
    this.master=ctx.createGain();this.master.gain.value=0;this.master.connect(ctx.destination);
    const deck=():Deck=>{
      const element=new Audio(),gain=ctx.createGain(),d:Deck={element,gain};element.preload='auto';element.crossOrigin='anonymous';gain.gain.value=0;
      ctx.createMediaElementSource(element).connect(gain).connect(this.master);
      // Only a song that ran out early ends here. It goes on from where it gets going.
      element.addEventListener('ended',()=>{if(this.running&&d===this.decks[this.on]){element.currentTime=d.song?.kick??0;void element.play().catch(()=>{});}});
      return d;
    };
    this.decks=[deck(),deck()];
  }
  url(song:Track){return this.base+'songs/'+(song.audio??song.id+'/audio.mp3');}
  get title(){return this.running?this.decks[this.on].song?.title??'':'';}
  /** Loads a song on the free deck ahead of its turn. */
  cue(song:Song){const d=this.decks[1-this.on];if(d.song?.id===song.id)return;window.clearTimeout(d.stop);d.stop=undefined;d.element.pause();d.song=song;d.element.src=this.url(song);d.element.load();}
  /** Fades over to `song`, which starts `from` seconds in. */
  play(song:Song,from=0,fade=2.6){
    const old=this.decks[this.on],now=this.ctx.currentTime;this.cue(song);this.on=1-this.on;const d=this.decks[this.on];d.song=song;
    window.clearTimeout(d.stop);d.stop=undefined;
    const seek=()=>{if(Math.abs(d.element.currentTime-from)>.05)d.element.currentTime=from;};if(d.element.readyState>=1)seek();else d.element.addEventListener('loadedmetadata',seek,{once:true});
    void d.element.play().catch(()=>{});
    const up=d.gain.gain,down=old.gain.gain;up.cancelScheduledValues(now);up.setValueAtTime(0,now);up.linearRampToValueAtTime(song.gain,now+(this.running?fade*.5:.3));
    down.cancelScheduledValues(now);down.setValueAtTime(down.value,now);down.linearRampToValueAtTime(0,now+fade);
    old.stop=window.setTimeout(()=>{old.element.pause();old.stop=undefined;},fade*1000+150);this.running=true;
  }
  set volume(v:number){this.level=v;}
  /** `share` of the full level: 1 while working, lower under speech. */
  duck(share:number,seconds=.35){this.master.gain.setTargetAtTime(this.level*share,this.ctx.currentTime,seconds/3);}
  pause(){for(const d of this.decks)d.element.pause();}
  resume(){if(this.running)void this.decks[this.on].element.play().catch(()=>{});}
  dispose(){this.running=false;this.master.disconnect();for(const d of this.decks){window.clearTimeout(d.stop);d.element.pause();d.element.removeAttribute('src');d.element.load();}}
  stop(){this.running=false;this.master.gain.setTargetAtTime(0,this.ctx.currentTime,.25);setTimeout(()=>{if(!this.running)this.pause();},900);}
}
