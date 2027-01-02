import type {CoachId} from './names';
import {Variants,recorded} from './variants';

export type Situation=keyof typeof import('./lines.json')['deepseek']|'count_3'|'count_2'|'count_1'|'count_go';
interface Entry {path:string;duration:number;lufs?:number}
/** Per-line integrated loudness from the private voice index. Old HIIT packs averaged -20.38 LUFS.
 * The ordinary recordings already target -16 LUFS. Leave the shared countdown bit-for-bit alone. */
export function matchGuide(pcm:Float32Array,lufs=-20.38){
  const gain=10**(Math.max(-8,Math.min(8,-16-(Number.isFinite(lufs)?lufs:-20.38)))/20);
  for(let i=0;i<pcm.length;i++){
    const x=pcm[i]*gain,a=Math.abs(x);
    pcm[i]=a<=.76?x:Math.sign(x)*(.76+.13*Math.tanh((a-.76)/.13));
  }
}
type Index=Record<string,Partial<Record<string,Entry>>>;
const STEP=1/60;

/** HIIT has its own lines, several for each situation. Instructions play to the end; short cues only use the gaps between them. */
export class CoachVoice {
  /** Seconds until the next line that must be said. A remark that would still be running then is not started. */
  room=Infinity;
  readonly output:GainNode;private index:Index={};private counts:Record<string,Entry>={};private buffers=new Map<string,{buffer:AudioBuffer;level:Float32Array}>();
  private playing?:{source:AudioBufferSourceNode;coach:CoachId;level:Float32Array;at:number;end:number;firm:boolean};private waiting:{coach:CoachId;id:string}[]=[];private lastCue=-99;private variants=new Variants();private loads=0;
  constructor(readonly ctx:AudioContext,private base:string){this.output=ctx.createGain();this.output.connect(ctx.destination);}
  async open(signal?:AbortSignal){
    const read=async(path:string)=>{const r=await fetch(this.base+path,{signal});if(!r.ok)throw Error('코치 음성 목록을 받지 못했어요. ('+r.status+')');return r.json();};
    const [own,shared]=await Promise.all([read('voice-hiit/index.json'),read('voice/index.json')]);
    this.index=own;this.counts=shared.ko??{};
  }
  duration(coach:CoachId,id:string){return this.entry(coach,id)?.duration??0;}
  private entry(coach:CoachId,id:string):Entry|undefined{
    if(id.startsWith('count_')&&!this.index[coach]?.[id]){const e=this.counts[`${coach}-${id}-1`];return e&&{path:'voice/'+e.path,duration:e.duration};}
    const e=this.index[coach]?.[id];return e&&{...e,path:'voice-hiit/'+e.path};
  }
  ids(coach:CoachId,situation:Situation){return situation.startsWith('count_')?[situation as string]:recorded(Object.keys(this.index[coach]??{}),situation);}
  private longest(coach:CoachId,situation:Situation){return Math.max(0,...this.ids(coach,situation).map(id=>this.duration(coach,id)));}
  /** Chooses which line will be said, so that its length is known beforehand. It need not be loaded yet. */
  draw(coach:CoachId,situation:Situation){return this.variants.draw(coach+'/'+situation,this.ids(coach,situation))??situation;}
  private pick(coach:CoachId,situation:Situation){return this.variants.draw('now/'+coach+'/'+situation,this.ids(coach,situation).filter(id=>this.buffers.has(coach+'/'+id)))??situation;}
  /** Decodes exactly these lines (`coach/id`) and lets go of all others: a long workout with multiple coaches would fill the headset's memory. */
  async load(keys:Iterable<string>,signal?:AbortSignal){
    const wanted=new Set(keys),mine=++this.loads;
    await Promise.all([...wanted].map(async key=>{
      const [coach,id]=key.split('/') as [CoachId,string],e=this.entry(coach,id);if(!e||this.buffers.has(key))return;
      const r=await fetch(this.base+e.path,{signal});if(!r.ok)return;
      const buffer=await this.ctx.decodeAudioData(await r.arrayBuffer()),pcm=buffer.getChannelData(0),size=Math.round(STEP*buffer.sampleRate),level=new Float32Array(Math.ceil(pcm.length/size));
      for(let i=0;i<level.length;i++){let s=0;const end=Math.min(pcm.length,(i+1)*size);for(let k=i*size;k<end;k++)s+=pcm[k]*pcm[k];level[i]=Math.sqrt(s/size);}
      if(!id.startsWith('count_')||e.lufs!==undefined)for(let ch=0;ch<buffer.numberOfChannels;ch++)matchGuide(buffer.getChannelData(ch),e.lufs);
      this.buffers.set(key,{buffer,level});
    }));
    if(mine===this.loads)for(const key of this.buffers.keys())if(!wanted.has(key))this.buffers.delete(key);
  }
  get busy(){return !!this.playing&&this.ctx.currentTime<this.playing.end||this.waiting.length>0;}
  /** Loudness of the coach's own voice right now, for her mouth. */
  level(coach:CoachId){const p=this.playing;if(!p||p.coach!==coach)return 0;const i=Math.floor((this.ctx.currentTime-p.at)/STEP);return i>=0&&i<p.level.length?p.level[i]:0;}
  private start(coach:CoachId,id:string,firm:boolean){
    const item=this.buffers.get(coach+'/'+id);if(!item)return false;
    const source=this.ctx.createBufferSource();source.buffer=item.buffer;source.connect(this.output);source.start();
    this.playing={source,coach,level:item.level,at:this.ctx.currentTime,end:this.ctx.currentTime+item.buffer.duration,firm};return true;
  }
  /** Lines from `pick`, said one after another. They replace whatever is playing. */
  say(coach:CoachId,...ids:string[]){this.stop();this.lastCue=this.ctx.currentTime;this.waiting=ids.map(id=>({coach,id}));this.update();}
  /** A short remark during the work phase. Dropped when something is being said or the last one was just now. */
  cue(coach:CoachId,situation:Situation,gap=5){
    const now=this.ctx.currentTime;if(this.busy||now-this.lastCue<gap||this.longest(coach,situation)>this.room)return false;
    if(!this.start(coach,this.pick(coach,situation),false))return false;this.lastCue=now;return true;
  }
  update(){
    if(this.playing&&this.ctx.currentTime<this.playing.end+.14)return;this.playing=undefined;
    for(let next=this.waiting.shift();next;next=this.waiting.shift())if(this.start(next.coach,next.id,true))return;
  }
  stop(){this.waiting=[];try{this.playing?.source.stop();}catch{/* already ended */}this.playing=undefined;}
}
