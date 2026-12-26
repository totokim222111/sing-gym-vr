import {afterEach,expect,it,vi} from 'vitest';
import {savedProfile} from './hands';
import {CoachVoice,matchGuide} from './voice';
import {voiceDuckGain} from '../coach/voice/settings';

vi.mock('../objects/orbs/gloves',()=>({Gloves:class {}}));
afterEach(()=>vi.unstubAllGlobals());
it('코치 설정을 처음 값부터 음소거까지 HIIT도 같은 비율로 따른다',()=>{
  for(const [value,gain] of [[{},.8],[{voiceVolume:50},.5],[{voiceVolume:100},1],[{voiceVolume:0},0],[{voiceEnabled:false},0]] as const){
    vi.stubGlobal('localStorage',{getItem:()=>JSON.stringify({...value,voiceDuck:'deep'})});
    expect(savedProfile().voice).toBe(gain);expect(savedProfile().duck).toBe(voiceDuckGain('deep'));
  }
});
it('HIIT만 기준 음량으로 올리고 큰 피크와 무음을 보존한다',()=>{
  const pcm=Float32Array.of(.1,-.1,0,1,-1);matchGuide(pcm,-22);
  expect(pcm[0]).toBeCloseTo(.1*10**(.3));expect(pcm[1]).toBeCloseTo(-pcm[0]);expect(pcm[2]).toBe(0);
  expect(pcm[3]).toBeCloseTo(.89);expect(pcm[4]).toBeCloseTo(-.89);
});
it('공용 초읽기를 키우거나 같은 버퍼를 두 번 보정하지 않는다',async()=>{
  const entry={duration:1,path:'guide.opus',lufs:-20};
  const buffers:Float32Array[]=[];
  const voice=new CoachVoice({createGain:()=>({connect(){}}),decodeAudioData:async()=>{
    const pcm=Float32Array.of(.1);buffers.push(pcm);
    return {getChannelData:()=>pcm,sampleRate:48000,numberOfChannels:1};
  }} as unknown as AudioContext,'/');
  vi.stubGlobal('fetch',async(url:string)=>({ok:true,json:async()=>url.includes('voice-hiit')?{claude:{'push-1':entry}}:{ko:{'claude-count_go-1':entry}},arrayBuffer:async()=>new ArrayBuffer(0)}));
  await voice.open();await voice.load(['claude/push-1']);await voice.load(['claude/push-1','claude/count_go']);
  expect(buffers).toHaveLength(2);expect(buffers[0][0]).toBeCloseTo(.1*10**(.2));expect(buffers[1][0]).toBeCloseTo(.1);
});