import { afterEach, expect, it, vi } from 'vitest';
import { AudioBank } from '../objects/orbs/audio';
import { AUX_START, hitBufferIndex } from '../objects/orbs/hitSynthesis';
import { CUT_CHOICES } from '../objects/swords/cutSynthesis';
import { FlowMusic } from './music';
import { voiceDuckGain } from '../coach/voice/settings';

const buffers = vi.hoisted(() => Array.from({length:41},(_,i)=>({i,duration:120})));
vi.mock('../objects/orbs/hitSynthesis',async importOriginal=>({
  ...await importOriginal<typeof import('../objects/orbs/hitSynthesis')>(),
  bakeHitSounds:async()=>buffers,
}));

class Parameter {
  value=1;
  setValueAtTime=vi.fn();
  setValueCurveAtTime=vi.fn();
  linearRampToValueAtTime=vi.fn();
  exponentialRampToValueAtTime=vi.fn();
  cancelScheduledValues=vi.fn();
  cancelAndHoldAtTime=vi.fn();
  setTargetAtTime=vi.fn();
}

class Node {
  gain=new Parameter();
  frequency=new Parameter();
  playbackRate=new Parameter();
  threshold=new Parameter();
  knee=new Parameter();
  ratio=new Parameter();
  attack=new Parameter();
  release=new Parameter();
  pan=new Parameter();
  Q=new Parameter();
  buffer?:{i:number;duration:number};
  outputs:Node[]=[];
  connect(target:Node){this.outputs.push(target);return target;}
  disconnect=vi.fn();
  start=vi.fn();
  stop=vi.fn();
}

class Context {
  currentTime=0;
  sampleRate=48000;
  state='running';
  destination=new Node();
  sources:Node[]=[];
  createGain(){return new Node();}
  createDynamicsCompressor(){return new Node();}
  createBiquadFilter(){return new Node();}
  createBufferSource(){const node=new Node();this.sources.push(node);return node;}
  createStereoPanner(){return new Node();}
  createBuffer(){return {getChannelData:()=>new Float32Array(7000)};}
  decodeAudioData=vi.fn(async(data:ArrayBuffer)=>buffers[new Uint8Array(data)[0]||0]);
}

afterEach(()=>vi.unstubAllGlobals());

it('샘플을 한 번씩 준비하고 선택 미리듣기와 실패 시 복싱 A를 재생한다',async()=>{
  vi.stubGlobal('AudioContext',Context);
  const fetchSample=vi.fn(async(url:string)=>{
    const index=CUT_CHOICES.findIndex(choice=>choice.url===url);
    return index===2?new Response(null,{status:404}):new Response(Uint8Array.of(index+1));
  });
  vi.stubGlobal('fetch',fetchSample);
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try{
    const bank=new AudioBank(),ctx=bank.ctx as unknown as Context,other=new AudioBank();
    await Promise.all([bank.prepareCutSamples(),other.prepareCutSamples(),bank.prepareCutSamples()]);
    expect(fetchSample.mock.calls.map(([url])=>url)).toEqual(CUT_CHOICES.map(({url})=>url));
    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2);
    expect((other.ctx as unknown as Context).decodeAudioData).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('복싱 타격음 A');
    bank.setHitVolume(0);
    bank.setHitSfx('C');
    bank.previewCut();
    bank.setCutSfx('sliceQuick');
    bank.previewCut();
    bank.setCutSfx('sliceMetal');
    bank.previewCut();
    await bank.prepareCutSamples();
    expect(ctx.sources.map(source=>source.buffer)).toEqual([buffers[1],buffers[2],buffers[hitBufferIndex(0,0,0)]]);
    bank.setSwordHitVolume(0);
    bank.previewCut();
    await bank.prepareCutSamples();
    expect(ctx.sources).toHaveLength(3);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(fetchSample).toHaveBeenCalledTimes(3);
  }finally{warn.mockRestore();}
});

it('auditions the current PERFECT sound once at full strength and uses one strike gain before the limiter',async()=>{
  vi.stubGlobal('AudioContext',Context);
  const bank=new AudioBank(),ctx=bank.ctx as unknown as Context;
  await bank['ready'];
  bank.setHitSfx('C');
  bank.setHitVolume(90);
  bank.previewHit();
  expect(ctx.sources).toHaveLength(1);
  const [sample]=ctx.sources;
  expect(sample.buffer).toBe(buffers[hitBufferIndex(2,0,0)]);
  expect(sample.start).toHaveBeenCalledTimes(1);
  const [strength]=sample.outputs;
  expect(strength.gain.value).toBe(1);
  const [hitBus]=strength.outputs;
  expect(hitBus.gain.value).toBeCloseTo(.81);
  expect(hitBus.outputs[0]).toBe(bank['limiter']);
  expect(bank['musicVolume'].gain.value).toBe(1);
  bank.hit('GREAT',.2);
  bank.hit('MISS');
  bank.deflect(true);
  bank.body('guard',true);
  expect(ctx.sources.slice(2).map(source=>source.buffer?.i)).toEqual([AUX_START+3,AUX_START+4,AUX_START+1]);
  expect(ctx.sources.every(source=>source.outputs[0].outputs[0]===hitBus)).toBe(true);
  bank.setHitVolume(0);
  bank.previewHit();
  expect(ctx.sources).toHaveLength(5);
  expect(hitBus.gain.value).toBe(0);
});

it('uses a separate two-second pause source and resumes from the original song position',async()=>{
  vi.stubGlobal('AudioContext',Context);
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ArrayBuffer(16))));
  const audio=new FlowMusic(new AudioBank()),ctx=audio.ctx as unknown as Context;
  await audio.load('/song.mp3');
  audio.start(0);
  ctx.currentTime=12;
  audio.pause();
  const position=audio.time(0);
  ctx.currentTime=15;
  audio.setMusicVolume(0);
  audio.previewPaused();
  expect(ctx.sources).toHaveLength(1);
  audio.setMusicVolume(50);
  audio.previewPaused();
  const sample=ctx.sources[1];
  expect(sample.start).toHaveBeenCalledWith(15,12,2);
  expect(sample.outputs[0].outputs[0].gain.value).toBe(.25);
  audio.previewPaused();
  expect(ctx.sources).toHaveLength(2);
  expect(audio.time(0)).toBe(position);
  audio.stopPausedPreview();
  expect(sample.stop).toHaveBeenCalledWith(15.12);
  ctx.currentTime=16;
  audio.resume();
  expect(ctx.sources[2].start).toHaveBeenCalledWith(16,12);
  expect(audio.time(0)).toBe(position);
});

it('routes background tracks and songs through the same music volume and coach duck',async()=>{
  vi.stubGlobal('AudioContext',Context);
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(new ArrayBuffer(16))));
  vi.useFakeTimers();
  try{
    const audio=new FlowMusic(new AudioBank()),ctx=audio.ctx as unknown as Context;
    await audio.load('/song.mp3');
    audio.start(0);
    audio.lobbyMusic.activate(true);
    audio.lobbyMusic.setPhase('opening');
    await vi.runAllTimersAsync();
    const [song,opening]=ctx.sources;
    const [songLevel]=song.outputs[0].outputs;
    const [lobbyLevel]=opening.outputs[0].outputs;
    expect(20*Math.log10(lobbyLevel.gain.value/songLevel.gain.value)).toBeCloseTo(-8);
    const [volume]=songLevel.outputs;
    expect(lobbyLevel.outputs[0]).toBe(volume);
    audio.setMusicVolume(50);
    expect(volume.gain.value).toBe(.25);
    expect(volume.outputs[0].gain).toBe(audio.voiceDuck);
    for(const depth of ['light','normal','deep'] as const){
      const duck=voiceDuckGain(depth);
      audio.voiceDuck.setValueAtTime(duck,ctx.currentTime);
      expect(volume.outputs[0].gain.setValueAtTime).toHaveBeenLastCalledWith(duck,0);
    }
    audio.lobbyMusic.end();
    expect(opening.stop).toHaveBeenCalledOnce();
  }finally{vi.useRealTimers();}
});
