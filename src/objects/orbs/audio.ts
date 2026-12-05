import type { Grade } from '../../game/judge';
import type { GameMode,Hand,HitSfx } from '../../game/types';
import type { SkinAudio } from '../types';
import { volumeGain } from '../../game/audioVolume';
import { AUX_START,bakeHitSounds,hitBufferIndex,HIT_GRADES,HIT_SFX,ROUND_ROBINS } from './hitSynthesis';
import {CUT_CHOICES,CUT_RATE,DEFAULT_CUT_SFX,sliceShape,synthesizeClang,type CutSfx} from '../swords/cutSynthesis';

export const MUSIC_LEVEL=.57;
export const DUCK_GAIN=10**(-4/20);
export const HIT_LIMITER={threshold:-3,knee:0,ratio:12,attack:.001,release:.075} as const;

const MISS_LENGTH=.098;
const MISS_PEAK_DB=-8.5;
const MISS_VARIATIONS=[0,-1,1] as const;
const CLANG_BODY_LENGTH=.037;
const CLANG_LENGTH=.140;
const DEFLECT_FADE_SECONDS=.012;
const deflectFade=Float32Array.from({length:65},(_,i)=>.5+.5*Math.cos(Math.PI*i/64));
let bakedMiss:Promise<AudioBuffer[]>|undefined;

function fadeEnd(pcm:Float32Array,rate:number,seconds:number){
  const last=pcm.length-1,span=Math.round(seconds*rate);
  for(let i=last-span;i<=last;i++)pcm[i]*=.5-.5*Math.cos(Math.PI*(last-i)/span);
}

function clangWithRing(original:Float32Array){
  const pcm=new Float32Array(Math.round(CLANG_LENGTH*CUT_RATE));
  const bodyEnd=Math.round(CLANG_BODY_LENGTH*CUT_RATE);
  let peak=0;
  for(let i=0;i<bodyEnd;i++){
    const t=i/CUT_RATE;
    // Preserve the existing 37 ms body, including its original 8 ms ramp.
    pcm[i]=original[i]*Math.min(1,(CLANG_BODY_LENGTH-t)/.008);
    peak=Math.max(peak,Math.abs(pcm[i]));
  }
  // The four partials and their relative weights come from the original clang.
  const level=peak*10**(-24/20)/1.04;
  for(let i=bodyEnd;i<pcm.length;i++){
    const t=i/CUT_RATE,elapsed=(i-bodyEnd)/CUT_RATE,phase=2*Math.PI*t;
    const onset=.5-.5*Math.cos(Math.PI*Math.min(1,elapsed/.006));
    const ring=.55*Math.sin(227*phase)+.25*Math.sin(363*phase)+.14*Math.sin(639*phase)+.10*Math.sin(1047*phase);
    pcm[i]=level*onset*Math.exp(-elapsed/.022)*ring;
  }
  fadeEnd(pcm,CUT_RATE,.016);
  return pcm;
}

async function bakeMiss(variation:number){
  const ctx=new OfflineAudioContext(2,Math.round(CUT_RATE*MISS_LENGTH),CUT_RATE);
  const layers=ctx.createChannelMerger(2);
  layers.connect(ctx.destination);
  const noise=ctx.createBufferSource();
  noise.buffer=ctx.createBuffer(1,ctx.length,ctx.sampleRate);
  const samples=noise.buffer.getChannelData(0);
  let seed=0x2cc0e0a;
  for(let i=0;i<samples.length;i++){
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    samples[i]=(seed>>>0)/0x80000000-1;
  }
  const sweep=ctx.createBiquadFilter();
  const speed=1+variation*.04;
  sweep.type='bandpass';sweep.Q.value=2;
  sweep.frequency.setValueAtTime(1100,0);
  sweep.frequency.exponentialRampToValueAtTime(350,.036/speed);
  const tone=ctx.createOscillator();
  tone.frequency.setValueAtTime(440,0);
  tone.frequency.exponentialRampToValueAtTime(220,.070/speed);
  const envelope=(channel:number)=>{
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(0,0);
    gain.gain.linearRampToValueAtTime(1,.004);
    gain.gain.exponentialRampToValueAtTime(.32,.084);
    gain.gain.linearRampToValueAtTime(0,.094);
    gain.connect(layers,0,channel);
    return gain;
  };
  noise.connect(sweep).connect(envelope(0));
  tone.connect(envelope(1));
  noise.start();tone.start();tone.stop(MISS_LENGTH);
  const rendered=await ctx.startRendering();
  const mix=new OfflineAudioContext(1,ctx.length,ctx.sampleRate);
  const source=mix.createBufferSource();
  source.buffer=mix.createBuffer(1,ctx.length,ctx.sampleRate);
  const air=rendered.getChannelData(0),pitch=rendered.getChannelData(1);
  const power=(data:Float32Array)=>data.reduce((sum,x)=>sum+x*x,0);
  const toneGain=10**(-6/20)*Math.sqrt(power(air)/power(pitch));
  source.buffer.getChannelData(0).set(air.map((x,i)=>x+pitch[i]*toneGain));
  const high=mix.createBiquadFilter(),low=mix.createBiquadFilter();
  high.type='highpass';high.frequency.value=200;high.Q.value=-3.0103;
  low.type='lowpass';low.frequency.value=1600;low.Q.value=-3.0103;
  source.connect(high).connect(low).connect(mix.destination);source.start();
  const buffer=await mix.startRendering(),pcm=buffer.getChannelData(0);
  fadeEnd(pcm,CUT_RATE,.012);
  const peak=pcm.reduce((max,x)=>Math.max(max,Math.abs(x)),0);
  const gain=10**((MISS_PEAK_DB+variation)/20)/peak;
  for(let i=0;i<pcm.length;i++)pcm[i]*=gain;
  return buffer;
}

const sliceSamples=new Map<CutSfx,Promise<AudioBuffer|undefined>>();

export class AudioBank implements SkinAudio {
  readonly ctx:AudioContext;
  private song?:AudioBuffer;
  private source?:AudioBufferSourceNode;
  private startAt=0;
  private pausedOffset?:number;
  private music:GainNode;
  private musicVolume:GainNode;
  private hitVolumes:Record<GameMode,GainNode>;
  private limiter:DynamicsCompressorNode;
  private strength:Record<GameMode,GainNode[]>;
  readonly buffers:AudioBuffer[]=[];
  private ready=bakeHitSounds().then(buffers=>{this.buffers.push(...buffers);});
  private missBuffers?:AudioBuffer[];
  private missRound=0;
  private missSource?:AudioBufferSourceNode;
  private variant=0;
  private rounds=new Uint8Array(HIT_SFX.length*HIT_GRADES.length);
  private cutPreview=0;
  private cutSfx:CutSfx=DEFAULT_CUT_SFX;
  private cutSamples=new Map<CutSfx,AudioBuffer>();
  private cutReady?:Promise<void>;
  private boxingCutRounds=new Uint8Array(HIT_GRADES.length);
  private cutClang?:AudioBuffer;

  constructor(context?:OfflineAudioContext){
    this.ctx=context?(context as unknown as AudioContext):new AudioContext({latencyHint:'interactive'});
    this.music=this.ctx.createGain();this.musicVolume=this.ctx.createGain();
    this.limiter=this.ctx.createDynamicsCompressor();
    this.hitVolumes={boxing:this.ctx.createGain(),sword:this.ctx.createGain()};
    const strength=(mode:GameMode)=>[.74,.82,.91,1].map(value=>{
      const gain=this.ctx.createGain();gain.gain.value=value;gain.connect(this.hitVolumes[mode]);return gain;
    });
    this.strength={boxing:strength('boxing'),sword:strength('sword')};
    this.music.gain.value=MUSIC_LEVEL;
    this.limiter.threshold.value=HIT_LIMITER.threshold;this.limiter.knee.value=HIT_LIMITER.knee;this.limiter.ratio.value=HIT_LIMITER.ratio;
    this.limiter.attack.value=HIT_LIMITER.attack;this.limiter.release.value=HIT_LIMITER.release;
    this.music.connect(this.musicVolume).connect(this.limiter);
    for(const volume of Object.values(this.hitVolumes))volume.connect(this.limiter);
    this.limiter.connect(this.ctx.destination);
  }

  private play(id:number,power=.75,x=0,punch=false,mode:GameMode='boxing'){
    if(!this.buffers[id]||this.hitVolumes[mode].gain.value===0)return;
    this.playSample(mode,this.buffers[id],power,x,punch?1+(Math.random()*2-1)*.03:1,.28,.80);
  }

  setHitSfx(value:HitSfx){this.variant=HIT_SFX.indexOf(value);}
  private sample(data:Float32Array){
    const buffer=this.ctx.createBuffer(1,data.length,CUT_RATE);
    buffer.getChannelData(0).set(data);
    return buffer;
  }
  setCutSfx(value:CutSfx){
    this.cutPreview++;this.cutSfx=value;
    this.cutClang??=this.sample(clangWithRing(synthesizeClang()));
  }
  private playSample(mode:GameMode,buffer:AudioBuffer|undefined,power:number,x:number,rate:number,panLimit:number,panScale:number,level=1,length?:number){
    const volume=this.hitVolumes[mode];
    if(!buffer||volume.gain.value===0)return;
    const source=this.ctx.createBufferSource();source.buffer=buffer;source.playbackRate.value=rate;
    let gain=this.strength[mode][Math.round(Math.max(0,Math.min(1,power))*3)];
    let input:AudioNode=source;
    const temporary:AudioNode[]=[];
    const at=this.ctx.currentTime;
    if(level!==1||length!==undefined){
      const trim=this.ctx.createGain(),value=level*gain.gain.value;
      trim.gain.value=value;trim.connect(volume);
      if(length!==undefined)
        trim.gain.setValueCurveAtTime(deflectFade.map(scale=>scale*value),at+length-DEFLECT_FADE_SECONDS,DEFLECT_FADE_SECONDS);
      gain=trim;temporary.push(trim);
    }
    if(Math.abs(x)>.001){
      const pan=this.ctx.createStereoPanner();pan.pan.value=Math.max(-panLimit,Math.min(panLimit,x*panScale));
      input=input.connect(pan);temporary.push(pan);
    }
    input.connect(gain);
    source.onended=()=>{for(const node of temporary)node.disconnect();};
    if(length===undefined)source.start(at);
    else source.start(at,0,length);
    return source;
  }
  async prepareMiss(){
    this.missBuffers=await (bakedMiss??=Promise.all(MISS_VARIATIONS.map(bakeMiss)));
  }
  missCue(mode:GameMode,x:number,levelDb:number){
    const buffer=this.missBuffers?.[this.missRound];
    const source=this.playSample(mode,buffer,1,x,1,mode==='sword'?.55:.28,mode==='sword'?.75:.80,10**(levelDb/20));
    if(!source)return;
    this.missRound=(this.missRound+1)%MISS_VARIATIONS.length;
    this.missSource=source;
    const disconnect=source.onended;
    source.onended=e=>{disconnect?.call(source,e);if(this.missSource===source)this.missSource=undefined;};
  }
  stopMiss(){
    this.missSource?.stop();this.missSource=undefined;
  }
  prepareCutSamples(){
    return this.cutReady??=Promise.all(CUT_CHOICES.map(async ({cut,label,url})=>{
      let pending=sliceSamples.get(cut);
      if(!pending){
        pending=(async()=>{
          try{
            const response=await fetch(url,{cache:'force-cache'});
            if(!response.ok)throw Error(String(response.status));
            return await this.ctx.decodeAudioData(await response.arrayBuffer());
          }catch(error){
            console.warn(`${label} 타격음을 읽지 못해 복싱 타격음 A를 사용합니다.`,error);
            return undefined;
          }
        })();
        sliceSamples.set(cut,pending);
      }
      const buffer=await pending;
      if(buffer)this.cutSamples.set(cut,buffer);
    })).then(async()=>{await this.ready;});
  }
  previewCut(){
    const preview=++this.cutPreview,play=()=>{
      if(preview===this.cutPreview&&this.ctx.state!=='closed')this.cut('PERFECT',1,0,'L',false);
    };
    if(this.cutSamples.has(this.cutSfx))play();
    else void this.prepareCutSamples().then(play).catch(()=>{});
  }
  cut(grade:Grade,power:number,x:number,hand:Hand,arc:boolean){
    if(grade==='MISS'){this.play(AUX_START+3,.75,0,false,'sword');return;}
    if(this.hitVolumes.sword.gain.value===0)return;
    const buffer=this.cutSamples.get(this.cutSfx);
    if(!buffer){this.boxingCut(grade,power,x,arc);return;}
    const {rate,level}=sliceShape(grade,power,hand,arc);
    this.playSample('sword',buffer,power,x,rate,.55,.75,level);
  }
  /** Boxing hit set A on a cut, whatever set boxing mode uses: sword panning, no music duck, arc ticks 12 dB down. */
  private boxingCut(grade:Exclude<Grade,'MISS'>,power:number,x:number,arc:boolean){
    const set=HIT_SFX.indexOf('A'),rank=HIT_GRADES.indexOf(grade),round=this.boxingCutRounds[rank];
    const buffer=this.buffers[hitBufferIndex(set,rank,round)];
    if(!buffer)return;
    this.boxingCutRounds[rank]=(round+1)%ROUND_ROBINS;
    this.playSample('sword',buffer,power,x,(1+(Math.random()*2-1)*.03)*(arc?1.31:1),.55,.75,arc?10**(-12/20):1);
  }
  clang(x:number){this.playSample('sword',this.cutClang,.45,x,1,.55,.75,10**(8.4/20));}
  setMusicVolume(value:number){this.musicVolume.gain.value=volumeGain(value);}
  setHitVolume(value:number){this.hitVolumes.boxing.gain.value=volumeGain(value);}
  setSwordHitVolume(value:number){this.hitVolumes.sword.gain.value=volumeGain(value);}
  previewHit(){
    if(this.hitVolumes.boxing.gain.value===0)return;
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
  pause(){this.stopMiss();if(this.source){this.pausedOffset=this.ctx.currentTime-this.startAt;this.stopSource();}}
  resume(){if(this.pausedOffset!==undefined){const offset=this.pausedOffset;this.pausedOffset=undefined;this.playFrom(offset);}}
  stop(){this.stopMiss();this.stopSource();this.pausedOffset=undefined;}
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
  body(kind:string,success:boolean,mode:GameMode='boxing'){
    this.play(AUX_START+(!success?3:kind==='guard'?1:2),.75,0,false,mode);
  }
  deflect(metal=false){
    const buffer=this.buffers[AUX_START+(metal?4:0)];
    this.playSample('boxing',buffer,.75,0,1,.28,.80,10**((metal?8:12)/20),metal?buffer?.duration:.045);
  }
  dispose(){this.stop();void this.ctx.close();}
}
