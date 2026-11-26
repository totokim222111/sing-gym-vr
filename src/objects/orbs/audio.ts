import type { Grade } from '../../game/judge';
import type { HitSfx } from '../../game/types';
import type { SkinAudio } from '../types';
import { volumeGain } from '../../game/audioVolume';
import { AUX_START,bakeHitSounds,hitBufferIndex,HIT_GRADES,HIT_SFX,ROUND_ROBINS } from './hitSynthesis';

export const MUSIC_LEVEL=.57;
export const DUCK_GAIN=10**(-4/20);

export class AudioBank implements SkinAudio {
  readonly ctx=new AudioContext({latencyHint:'interactive'});
  private song?:AudioBuffer;
  private source?:AudioBufferSourceNode;
  private startAt=0;
  private pausedOffset?:number;
  private music=this.ctx.createGain();
  private musicVolume=this.ctx.createGain();
  private hitVolume=this.ctx.createGain();
  private limiter=this.ctx.createDynamicsCompressor();
  private strength=[.74,.82,.91,1].map(value=>{const gain=this.ctx.createGain();gain.gain.value=value;gain.connect(this.hitVolume);return gain;});
  readonly buffers:AudioBuffer[]=[];
  private ready=bakeHitSounds().then(buffers=>{this.buffers.push(...buffers);});
  private variant=0;
  private rounds=new Uint8Array(HIT_SFX.length*HIT_GRADES.length);

  constructor(){
    this.music.gain.value=MUSIC_LEVEL;
    this.limiter.threshold.value=-3;this.limiter.knee.value=0;this.limiter.ratio.value=12;
    this.limiter.attack.value=.001;this.limiter.release.value=.075;
    this.music.connect(this.musicVolume).connect(this.limiter);
    this.hitVolume.connect(this.limiter);this.limiter.connect(this.ctx.destination);
  }

  private play(id:number,power=.75,x=0,punch=false){
    const buffer=this.buffers[id];if(!buffer||this.hitVolume.gain.value===0)return;
    const source=this.ctx.createBufferSource();source.buffer=buffer;
    const strength=Math.max(0,Math.min(1,power));
    source.playbackRate.value=punch?1+(Math.random()*2-1)*.03:1;
    const gain=this.strength[Math.round(strength*3)];
    if(Math.abs(x)>.001){const pan=this.ctx.createStereoPanner();pan.pan.value=Math.max(-.28,Math.min(.28,x*.80));source.connect(pan).connect(gain);source.onended=()=>pan.disconnect();}
    else source.connect(gain);
    source.start();
  }

  setHitSfx(value:HitSfx){this.variant=HIT_SFX.indexOf(value);}
  setMusicVolume(value:number){this.musicVolume.gain.value=volumeGain(value);}
  setHitVolume(value:number){this.hitVolume.gain.value=volumeGain(value);}
  previewHit(){
    if(this.hitVolume.gain.value===0)return;
    if(this.buffers.length)this.punch('PERFECT',1,0);
    else void this.ready.then(()=>{
      if(this.ctx.state!=='closed')this.punch('PERFECT',1,0);
    }).catch(()=>{ /* Sound could not be prepared. */ });
  }
  async load(url:string,signal?:AbortSignal){
    const response=await fetch(url,{signal});if(!response.ok)throw new Error('음악을 읽지 못했습니다.');
    const data=await response.arrayBuffer();await this.ready;signal?.throwIfAborted();
    const song=await this.ctx.decodeAudioData(data);signal?.throwIfAborted();this.song=song;
  }
  private playFrom(offset:number){
    const time=this.ctx.currentTime;this.startAt=time-offset;
    this.source=this.ctx.createBufferSource();this.source.buffer=this.song!;this.source.connect(this.music);
    this.source.start(Math.max(time,this.startAt),Math.max(0,offset));
  }
  private stopSource(){if(this.source){this.source.stop();this.source.disconnect();this.source=undefined;}}
  start(delay:number){this.stop();this.playFrom(-delay);}
  time(offsetMs:number){return (this.pausedOffset??(this.ctx.currentTime-this.startAt))-(this.ctx.outputLatency||0)-offsetMs/1000;}
  pause(){if(this.source){this.pausedOffset=this.ctx.currentTime-this.startAt;this.stopSource();}}
  resume(){if(this.pausedOffset!==undefined){const offset=this.pausedOffset;this.pausedOffset=undefined;this.playFrom(offset);}}
  stop(){this.stopSource();this.pausedOffset=undefined;}
  hit(grade:Grade,power=.75,x=0){
    if(grade==='MISS'){this.play(AUX_START+3);return;}
    this.punch(grade,power,x);
    const t=this.ctx.currentTime,g=this.music.gain;
    g.cancelAndHoldAtTime(t);g.linearRampToValueAtTime(MUSIC_LEVEL*DUCK_GAIN,t+.004);
    g.setValueAtTime(MUSIC_LEVEL*DUCK_GAIN,t+.080);g.linearRampToValueAtTime(MUSIC_LEVEL,t+.120);
  }
  private punch(grade:Exclude<Grade,'MISS'>,power:number,x:number){
    const rank=HIT_GRADES.indexOf(grade),slot=this.variant*HIT_GRADES.length+rank;
    this.play(hitBufferIndex(this.variant,rank,this.rounds[slot]),power,x,true);
    this.rounds[slot]=(this.rounds[slot]+1)%ROUND_ROBINS;
  }
  body(kind:string,success:boolean){this.play(AUX_START+(!success?3:kind==='guard'?1:2));}
  deflect(metal=false){this.play(AUX_START+(metal?4:0));}
  dispose(){this.stop();void this.ctx.close();}
}
