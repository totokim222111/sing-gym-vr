export const HIT_SFX=['A','B','C'] as const;
export const HIT_GRADES=['PERFECT','GREAT','GOOD','WEAK'] as const;
export const ROUND_ROBINS=3;
export const AUX_START=HIT_SFX.length*HIT_GRADES.length*ROUND_ROBINS;
export const hitBufferIndex=(variant:number,grade:number,round:number)=>(variant*HIT_GRADES.length+grade)*ROUND_ROBINS+round;
const RATE=44100;
const db=(value:number)=>10**(value/20);
const curve=(shape:(x:number)=>number)=>Float32Array.from({length:2049},(_,i)=>shape(i/1024-1));
const softClip=curve(x=>Math.tanh(1.6*x)/Math.tanh(1.6));
const voices=[
  {start:280,fall:.060,tailStart:58,tailEnd:50,tail:.300,drive:8.0,click:1.12,body:1.0,distorted:.87,sub:.12,lowPass:1140},
  {start:306,fall:.047,tailStart:61,tailEnd:53,tail:.150,drive:6.9,click:1.36,body:1.14,distorted:.72,sub:.08,lowPass:1420},
  {start:260,fall:.066,tailStart:55,tailEnd:49,tail:.400,drive:8.8,click:.94,body:1.08,distorted:.85,sub:.30,lowPass:790},
] as const;
const tailCurves=voices.map(({drive})=>curve(x=>Math.tanh(drive*(x+.12))+.13*Math.sin(5.2*x)-.16));

function envelope(ctx:OfflineAudioContext,output:AudioNode,at:number,rise:number,tail:number,level:number,hold=0) {
  const gain=ctx.createGain();
  gain.gain.setValueAtTime(.0001,at);
  gain.gain.linearRampToValueAtTime(level,at+rise);
  if(hold)gain.gain.setValueAtTime(level,at+hold);
  else gain.gain.exponentialRampToValueAtTime(Math.max(.0001,level*.025),at+tail*.57);
  gain.gain.exponentialRampToValueAtTime(.0001,at+tail);
  gain.connect(output);
  return gain;
}

function filter(ctx:OfflineAudioContext,type:BiquadFilterType,hz:number,q=.707) {
  const node=ctx.createBiquadFilter();node.type=type;node.frequency.value=hz;node.Q.value=q;return node;
}

function noise(ctx:OfflineAudioContext,output:AudioNode,seed:number,at:number,rise:number,tail:number,level:number,low:number,high:number,hold=0){
  const source=ctx.createBufferSource();
  source.buffer=ctx.createBuffer(1,Math.ceil((tail+.001)*RATE),RATE);
  const buffer=source.buffer.getChannelData(0);
  for(let i=0;i<buffer.length;i++){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;buffer[i]=(seed>>>0)/0x80000000-1;}
  let node:AudioNode=source;
  if(low){const highPass=filter(ctx,'highpass',low);node.connect(highPass);node=highPass;}
  node.connect(filter(ctx,'lowpass',high)).connect(envelope(ctx,output,at,rise,tail,level,hold));source.start(at);
}

function tailEnvelope(ctx:OfflineAudioContext,output:AudioNode,at:number,duration:number,level:number){
  const gain=ctx.createGain();
  gain.gain.setValueAtTime(.0001,at);
  gain.gain.linearRampToValueAtTime(level,at+.022);
  gain.gain.exponentialRampToValueAtTime(level*.73,at+duration*.40);
  gain.gain.exponentialRampToValueAtTime(level*.18,at+duration*.86);
  gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
  gain.connect(output);
  return gain;
}

async function punch(variant:number,grade:number,round:number){
  const voice=voices[variant],tailAt=voice.fall-.014,end=tailAt+voice.tail;
  const ctx=new OfflineAudioContext(1,Math.ceil((end+.06)*RATE),RATE);
  const mix=ctx.createGain(),dry=ctx.createGain(),clip=ctx.createWaveShaper(),compressor=ctx.createDynamicsCompressor();
  mix.gain.value=.70;
  clip.curve=softClip;clip.oversample='2x';
  compressor.threshold.value=-11;compressor.knee.value=9;compressor.ratio.value=3.5;
  compressor.attack.value=.001;compressor.release.value=.055;
  dry.connect(mix).connect(clip).connect(compressor).connect(ctx.destination);
  const seed=0x21397cc+round*0x134ab7+grade*0x1af432+variant*0xdf510;
  noise(ctx,dry,seed,0,.00028,.0036,voice.click*(grade===0?1.18:1),2000,5000,.0011);

  // Both branches share one oscillator, so the descending attack and distorted tail
  // stay in phase through the crossfade.
  const tone=ctx.createOscillator();
  const pitch=1+(round-1)*.016;
  tone.frequency.setValueAtTime(voice.start*pitch,0);
  tone.frequency.exponentialRampToValueAtTime(voice.tailStart*pitch,voice.fall);
  tone.frequency.exponentialRampToValueAtTime(voice.tailEnd*pitch,end);
  tone.connect(envelope(ctx,dry,0,.0025,voice.fall+.038,voice.body,voice.fall*.58));
  const drive=ctx.createWaveShaper();
  drive.curve=tailCurves[variant];drive.oversample='4x';
  const lowPass=filter(ctx,'lowpass',voice.lowPass);
  lowPass.frequency.setValueAtTime(voice.lowPass,tailAt);
  lowPass.frequency.exponentialRampToValueAtTime(voice.lowPass*.58,end);
  tone.connect(drive).connect(filter(ctx,'highpass',36)).connect(lowPass)
    .connect(tailEnvelope(ctx,dry,tailAt,voice.tail,voice.distorted*[1,.96,.88,.78][grade]));
  tone.connect(tailEnvelope(ctx,dry,tailAt,voice.tail,voice.sub));
  tone.start();tone.stop(end+.002);

  const room=filter(ctx,'bandpass',780,.74);dry.connect(room);
  for(const [seconds,level] of [[.012,.075],[.025,.043],[.041,.023]]){
    const delay=ctx.createDelay(.05),gain=ctx.createGain();delay.delayTime.value=seconds;gain.gain.value=level;
    room.connect(delay).connect(gain).connect(mix);
  }
  const buffer=await ctx.startRendering();
  // Web Audio's compressor has 6 ms look-ahead. Trim it from the baked sample.
  const latency=Math.round(.006*RATE);
  const trimmed=ctx.createBuffer(1,buffer.length-latency,RATE);
  trimmed.copyToChannel(buffer.getChannelData(0).subarray(latency),0);
  return normalize(trimmed,[-1.72,-3.72,-6.5,-9.5][grade]);
}

function normalize(buffer:AudioBuffer,peakDb:number){
  const data=buffer.getChannelData(0);let peak=0;
  for(const sample of data)peak=Math.max(peak,Math.abs(sample));
  if(peak){const gain=db(peakDb)/peak;for(let i=0;i<data.length;i++)data[i]*=gain;}
  return buffer;
}

const responses=[
  [105,630,.088,-13], // deflect
  [160,1550,.080,-8], // guard
  [450,1120,.14,-13], // movement
  [0,270,.10,-17], // miss
] as const;
async function response([low,high,length,peak]:typeof responses[number]){
  const ctx=new OfflineAudioContext(1,Math.ceil((length+.004)*RATE),RATE);
  noise(ctx,ctx.destination,0x653428,0,.002,length,.75,low,high);
  return normalize(await ctx.startRendering(),peak);
}

async function metalStrike(){
  const ctx=new OfflineAudioContext(1,Math.ceil(.056*RATE),RATE);
  // Independent noise bands simulate a damped shell and the much shorter contact crack.
  noise(ctx,ctx.destination,0x193A,0,.0008,.008,1,2900,9200);
  const shell=ctx.createGain();shell.connect(ctx.destination);
  noise(ctx,shell,0xC371,0,.001,.048,.65,1100,4600);
  for(const [delay,level] of [[.0011,.57],[.00193,.34]]){
    const tap=ctx.createDelay(.01),gain=ctx.createGain();
    tap.delayTime.value=delay;gain.gain.value=level;
    shell.connect(tap).connect(gain).connect(ctx.destination);
  }
  return normalize(await ctx.startRendering(),-9);
}

let baking:Promise<AudioBuffer[]>|undefined;
export function bakeHitSounds(){
  return baking??=Promise.all([
    ...HIT_SFX.flatMap((_,variant)=>HIT_GRADES.flatMap((_,grade)=>Array.from({length:ROUND_ROBINS},(_,round)=>punch(variant,grade,round)))),
    ...responses.map(response),metalStrike(),
  ]);
}
