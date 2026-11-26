import type { SkinAudio } from '../objects/types';
import { audioTuning, timing } from './tuning';
import { timingSpan } from './timingTrace';
import { volumeGain } from '../game/audioVolume';

const AUDITION_LENGTH=2;
const AUDITION_FADE=.12;

/** The selected skin owns percussion. This transport owns one decoded song and its pause tail. */
export class FlowMusic implements SkinAudio {
  readonly ctx:AudioContext;
  private voiceGain:GainNode;
  private gain:GainNode;
  private volume:GainNode;
  private filter:BiquadFilterNode;
  private buffer?:AudioBuffer;
  private url='';
  private source?:AudioBufferSourceNode;
  private startAt=0;
  private offset?:number;
  private audition?:{source:AudioBufferSourceNode;envelope:GainNode;end:number;fading:boolean};
  constructor(private skin:SkinAudio,private cinematic=true){
    this.ctx=skin.ctx;this.gain=this.ctx.createGain();this.filter=this.ctx.createBiquadFilter();
    this.voiceGain=this.ctx.createGain();this.volume=this.ctx.createGain();
    this.filter.type='lowpass';this.filter.frequency.value=this.ctx.sampleRate/2;this.gain.gain.value=audioTuning.music;
    this.filter.connect(this.gain).connect(this.volume).connect(this.voiceGain).connect(this.ctx.destination);
  }
  get voiceDuck(){return this.voiceGain.gain;}
  get songStart(){return this.startAt;}
  cached(url:string){return !!this.buffer&&this.url===url;}
  async load(url:string,signal?:AbortSignal,progress?:(n:number)=>void){
    const download=performance.now();
    if(this.cached(url)){progress?.(1);return;}
    const res=await fetch(url,{signal,cache:'force-cache'});if(!res.ok)throw Error('음악 파일을 읽지 못했어요.');
    const total=Number(res.headers.get('content-length'));
    let data:ArrayBuffer;
    if(res.body&&total>0&&progress){
      const reader=res.body.getReader(),parts:Uint8Array[]=[];
      let bytes=0;
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        parts.push(value);bytes+=value.byteLength;progress(.43*Math.min(1,bytes/total));
      }
      const joined=new Uint8Array(bytes);let offset=0;
      for(const part of parts){joined.set(part,offset);offset+=part.byteLength;}
      data=joined.buffer;
    }else data=await res.arrayBuffer();
    timingSpan('song/audio-fetch',download);
    progress?.(.43);
    const decode=performance.now();
    const decoded=await this.ctx.decodeAudioData(data);signal?.throwIfAborted();
    timingSpan('song/audio-decode',decode);
    this.buffer=decoded;this.url=url;progress?.(1);
  }
  private from(offset:number){
    if(!this.buffer)throw Error('음악 준비가 끝나지 않았습니다.');
    const t=this.ctx.currentTime;
    this.startAt=t-offset;
    this.filter.frequency.cancelScheduledValues(t);this.filter.frequency.setValueAtTime(this.ctx.sampleRate/2,t);
    this.gain.gain.cancelScheduledValues(t);this.gain.gain.setValueAtTime(audioTuning.music,t);
    const s=this.ctx.createBufferSource();s.buffer=this.buffer;s.connect(this.filter);
    s.onended=()=>s.disconnect();this.source=s;
    s.start(Math.max(t,this.startAt),Math.max(0,offset));
  }
  start(delay:number){this.stop();this.from(-delay);}
  time(offsetMs:number){return (this.offset??this.ctx.currentTime-this.startAt)-(this.ctx.outputLatency||0)-offsetMs/1000;}
  fade(seconds:number){
    const t=this.ctx.currentTime;this.gain.gain.cancelAndHoldAtTime(t);
    this.gain.gain.linearRampToValueAtTime(0,t+seconds);
    this.source?.stop(t+seconds);
  }
  pause(){
    if(this.offset!==undefined)return;
    this.offset=this.ctx.currentTime-this.startAt;
    if(!this.cinematic){this.source?.stop();this.source?.disconnect();this.source=undefined;return;}
    const t=this.ctx.currentTime;this.filter.frequency.cancelAndHoldAtTime(t);
    this.filter.frequency.exponentialRampToValueAtTime(audioTuning.cutoff,t+timing.pause);
    this.fade(timing.pause);
  }
  resume(){if(this.offset!==undefined){const offset=this.offset;this.stop();this.from(offset);}}
  previewPaused(){
    if(this.offset===undefined||!this.buffer||this.volume.gain.value===0)return;
    const t=this.ctx.currentTime;
    if(this.audition&&!this.audition.fading&&t<this.audition.end)return;
    this.stopPausedPreview(true);
    const offset=Math.max(0,this.offset),duration=Math.min(AUDITION_LENGTH,this.buffer.duration-offset);
    if(duration<=0)return;
    const source=this.ctx.createBufferSource(),envelope=this.ctx.createGain(),end=t+duration;
    const fade=Math.min(AUDITION_FADE,duration/2),gain=envelope.gain;
    source.buffer=this.buffer;source.connect(envelope).connect(this.volume);
    gain.setValueAtTime(0,t);gain.linearRampToValueAtTime(audioTuning.music,t+fade);
    gain.setValueAtTime(audioTuning.music,end-fade);gain.linearRampToValueAtTime(0,end);
    this.audition={source,envelope,end,fading:false};
    source.onended=()=>{
      source.disconnect();envelope.disconnect();
      if(this.audition?.source===source)this.audition=undefined;
    };
    source.start(t,offset,duration);
  }
  stopPausedPreview(immediate=false){
    const audition=this.audition;
    if(!audition)return;
    const t=this.ctx.currentTime;
    if(immediate){
      audition.source.stop();audition.source.disconnect();audition.envelope.disconnect();
      this.audition=undefined;
    }else if(!audition.fading&&audition.end>t){
      audition.fading=true;
      const end=Math.min(t+AUDITION_FADE,audition.end),gain=audition.envelope.gain;
      gain.cancelAndHoldAtTime(t);gain.linearRampToValueAtTime(0,end);audition.source.stop(end);
    }
  }
  stop(){this.stopPausedPreview(true);if(this.source){this.source.stop();this.source.disconnect();this.source=undefined;}this.offset=undefined;}
  setMusicVolume(value:number){this.volume.gain.value=volumeGain(value);}
  setHitVolume(value:number){this.skin.setHitVolume(value);}
  previewHit(){this.skin.previewHit();}
  setHitSfx(...a:Parameters<SkinAudio['setHitSfx']>){this.skin.setHitSfx(...a);}
  hit(...a:Parameters<SkinAudio['hit']>){
    this.skin.hit(...a);
    if(a[0]==='MISS'||!this.source||this.offset!==undefined)return;
    const t=this.ctx.currentTime,g=this.gain.gain;g.cancelAndHoldAtTime(t);
    g.linearRampToValueAtTime(audioTuning.music*.631,t+.004);g.setValueAtTime(audioTuning.music*.631,t+.08);g.linearRampToValueAtTime(audioTuning.music,t+.12);
  }
  body(...a:Parameters<SkinAudio['body']>){this.skin.body(...a);}
  deflect(...a:Parameters<SkinAudio['deflect']>){this.skin.deflect(...a);}
  dispose(){this.stop();this.filter.disconnect();this.gain.disconnect();this.volume.disconnect();this.voiceGain.disconnect();this.skin.dispose();}
}

