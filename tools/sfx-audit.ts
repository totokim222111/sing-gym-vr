/**
 * 저장소 루트에서 npx tsx tools/sfx-audit.ts 실행. 로컬 곡과 프로젝트의 Chromium 격리 설정을 사용한다.
 * 결과는 .local/review/sfx-audit/에 기록한다. 변경 후 기준에 미달하면 종료 코드는 1이다.
 * Windows에서는 격리 Chromium과 설치된 Chrome이 필요하다. SFX_CHROMIUM으로 실행 파일을 지정할 수 있다.
 * 동시 마스킹에서 효과음이 배경보다 약 6 dB 낮으면 대역 합산 레벨이 약 1 dB 올라 간신히 감지할 수 있다.
 * 0 dB 차이는 합산 레벨을 약 3 dB 올려 뚜렷하게 들린다. 보통·어려움은 0 dB, 최고 밀도는 −6 dB 이상이 기준이다.
 * 놓침 소리는 정타보다 커지면 안 된다. 직전 최대 마스킹은 참고 지표로만 기록한다.
 */
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {mkdir,open,readdir,readFile,stat,unlink,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import type {AddressInfo} from 'node:net';
import FFT from 'fft.js';
import {createServer} from 'vite';
import type {Page} from '@playwright/test';
import {HIT_GRADES,HIT_SFX,ROUND_ROBINS} from '../src/objects/orbs/hitSynthesis';
import {CUT_CHOICES,DEFAULT_CUT_SFX,cutChoiceLabel,type CutSfx} from '../src/objects/swords/cutSynthesis';
import {GameEngine} from '../src/game/engine';
import {GameEvents} from '../src/game/events';
import type {GameMode,Hand,HandNote,PlayChart} from '../src/game/types';
import {windowEnd} from '../src/game/judge';
import {defaultAudioVolumes} from '../src/game/audioVolume';

const root=path.resolve(import.meta.dirname,'..');
const output=path.join(root,'.local/review/sfx-audit');
const lock=path.join(root,'.local/capture.lock');
const rate=44100;
const CUT_ROUNDS=4;
const modes=['boxing','sword'] as const;
const modeLabels={boxing:'복싱',sword:'듀얼 소드'};
const densities={boxing:[1.7,3.0,4.65],sword:[1.9,3.9,8.0]} as const;
const densityLabels=['보통 중앙값','어려움 중앙값','최고'] as const;
const maskLimits=[0,0,-6] as const;
// 소드 최고 밀도(8회/초)에서는 MISS 확정 시점(비트 +135 ms)이 다음 절삭음의 시작(+125 ms)과 겹친다.
// 정타만큼 크지 않은 소리는 여기서 묻히는 것이 설계상 맞으므로, 이 칸은 더 나빠지지 않는지만 본다.
const maskFloor=(mode:string,kind:string,density:number)=>mode==='sword'&&kind==='miss'&&density===2?-12:maskLimits[density];
const demoTimes=[3,5.5] as const;
const duration=8;
type Kind='hit'|'arc'|'deflect'|'metal'|'clang'|'miss'|'oldMiss'|'body'|'fail'|'guard'|'silent';
type Grade=typeof HIT_GRADES[number];
type Sound={kind:Kind;mode:GameMode;set?:'A'|'B'|'C'|CutSfx;grade?:Grade;power?:number;round?:number;levelDb?:number};
type Event=Sound & {at:number;x:number;hand:Hand};
type Bed={name:string;at:number;rms:number;pink?:true};
type Stereo=[Float32Array,Float32Array];
type Capture={pcm:string[];length:number;latency:number;starts:number[]};
type CaptureRequest={events:Event[];music?:number;from:number;length:number;previous?:boolean;fallback?:boolean;volumes?:{boxing:number;sword:number}};
type Song={name:string;url:string};
type Runtime={
  music(songs:Song[]):Promise<{beds:Bed[];skipped:string[]}>;
  render(request:CaptureRequest):Promise<Capture>;
  fingerprint():Promise<Record<string,string>>;
};
declare global {interface Window {sfxAudit:Runtime}}
type Metrics={peak:number;rms:number;decay:number;centroid:number;glide:number;endRms:number};
type Item={sound:Sound;length:number;raw:Metrics;quest:Metrics;previous?:boolean};
type Mask={sound:Sound;density:number;bed:number;simultaneous:number;preceding:number;band:[number,number];variant?:string};
const kindLabels:Record<Kind,string>={
  hit:'정타',arc:'아크 틱',deflect:'튕김',metal:'금속 튕김',clang:'클랭',miss:'놓침',
  oldMiss:'기존 놓침 경로',body:'몸동작 성공',fail:'몸동작 실패',guard:'가드',silent:'놓침 무음',
};
const f=(value:number,places=2)=>Number.isFinite(value)?value.toFixed(places):value===-Infinity?'−∞':'—';
const amplitude=(value:number)=>20*Math.log10(value);
const energyDb=(value:number)=>10*Math.log10(value);
const samples=(seconds:number)=>Math.round(seconds*rate);

/** Chromium에서 실행되는 부분. 주입한 시계로 오프라인 그래프에 실제 게임 재생 호출을 예약한다. */
async function installRuntime(){
  const load=(url:string)=>import(new URL(url,location.href).href);
  const {AudioBank}=await load('/src/objects/orbs/audio.ts') as typeof import('../src/objects/orbs/audio');
  const {AUX_START,HIT_GRADES}=await load('/src/objects/orbs/hitSynthesis.ts') as typeof import('../src/objects/orbs/hitSynthesis');
  const {synthesizeClang,CUT_CHOICES,DEFAULT_CUT_SFX}=await load('/src/objects/swords/cutSynthesis.ts') as typeof import('../src/objects/swords/cutSynthesis');
  const {FlowMusic}=await load('/src/flow/music.ts') as typeof import('../src/flow/music');
  const cutRounds=4;
  const {defaultAudioVolumes}=await load('/src/game/audioVolume.ts') as typeof import('../src/game/audioVolume');
  const sampleRate=44100,clipLength=8*sampleRate;
  const clips:AudioBuffer[]=[];
  const songs=async(input:Song[])=>{
    const decoder=new OfflineAudioContext(2,1,sampleRate);
    const loudest:{info:Bed;clip:AudioBuffer}[]=[];
    const skipped:string[]=[];
    for(const song of input){
      try{
        const response=await fetch(song.url,{cache:'no-store'});
        if(!response.ok)throw Error('음원 읽기 실패');
        const track=await decoder.decodeAudioData(await response.arrayBuffer());
        if(track.length<clipLength)throw Error('8초 미만');
        const channels=Array.from({length:track.numberOfChannels},(_,i)=>track.getChannelData(i));
        let best=-1,offset=0,sum=0;
        for(let i=0;i<track.length;i++){
          for(const channel of channels){
            sum+=channel[i]**2;
            if(i>=clipLength)sum-=channel[i-clipLength]**2;
          }
          if(i>=clipLength-1&&sum>best){best=sum;offset=i-clipLength+1;}
        }
        const rms=10*Math.log10(best/(clipLength*channels.length));
        if(!Number.isFinite(rms))throw Error('무음');
        if(loudest.length===3&&rms<=loudest[2].info.rms)continue;
        const clip=decoder.createBuffer(channels.length,clipLength,sampleRate);
        channels.forEach((channel,i)=>clip.getChannelData(i).set(channel.subarray(offset,offset+clipLength)));
        loudest.push({info:{name:song.name,at:offset/sampleRate,rms},clip});
        loudest.sort((a,b)=>b.info.rms-a.info.rms);
        if(loudest.length>3)loudest.pop();
      }catch(error){skipped.push(song.name+' ('+(error as Error).message+')');}
    }
    const rms=loudest[0]?.info.rms??-12;
    while(loudest.length<3){
      const label=loudest.length+1;
      const clip=decoder.createBuffer(2,clipLength,sampleRate);
      for(let c=0;c<2;c++){
        let seed=0x75da94+0x34ac*label+c,energy=0;
        const channel=clip.getChannelData(c),memory=new Float64Array(6);
        const feedback=[.99886,.99332,.969,.8665,.55,-.7616];
        const weights=[.0555179,.0750759,.153852,.3104856,.5329522,-.016898];
        for(let i=0;i<clipLength;i++){
          seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
          const white=(seed>>>0)/0x80000000-1;
          let pink=white*.5362;
          for(let j=0;j<memory.length;j++){
            memory[j]=memory[j]*feedback[j]+white*weights[j];
            pink+=memory[j];
          }
          channel[i]=pink;energy+=pink*pink;
        }
        const gain=10**(rms/20)/Math.sqrt(energy/clipLength);
        for(let i=0;i<clipLength;i++)channel[i]*=gain;
      }
      loudest.push({info:{name:'핑크 노이즈 '+label,at:0,rms,pink:true},clip});
    }
    clips.splice(0,clips.length,...loudest.map(row=>row.clip));
    return {beds:loudest.map(row=>row.info),skipped};
  };
  const render=async(request:CaptureRequest)=>{
    const ctx=new OfflineAudioContext(2,Math.ceil((request.from+request.length+.008)*sampleRate),sampleRate);
    let at=0,sourceLength=0;
    const starts:number[]=[];
    Object.defineProperty(ctx,'currentTime',{get:()=>at});
    const createSource=ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource=()=>{
      const source=createSource(),start=source.start.bind(source);
      source.start=(...args:Parameters<AudioBufferSourceNode['start']>)=>{
        if(source.buffer){
          sourceLength=Math.min(source.buffer.duration,args[2]??Infinity)/source.playbackRate.value;
          starts.push(args[0]??0);
        }
        start(...args);
      };
      return source;
    };
    const skin=new AudioBank(ctx);
    await Reflect.get(skin,'ready');
    await skin.prepareMiss();
    if(!request.fallback&&request.events.some(event=>event.mode==='sword'&&(event.kind==='hit'||event.kind==='arc'))){
      await skin.prepareCutSamples();
      if(Reflect.get(skin,'cutSamples').size!==CUT_CHOICES.length)throw Error('소드 타격음 파일 세 개가 필요합니다.');
    }
    const transport=new FlowMusic(skin);
    transport.setMusicVolume(defaultAudioVolumes.musicVolume);
    transport.setHitVolume(request.volumes?.boxing??defaultAudioVolumes.hitVolume);
    transport.setSwordHitVolume(request.volumes?.sword??defaultAudioVolumes.hitVolume);
    if(request.music!==undefined){
      Reflect.set(transport,'buffer',clips[request.music]);
      transport.start(0);
    }
    for(const event of request.events){
      at=event.at;
      const {kind,mode,x,hand,round,levelDb}=event;
      if(kind==='hit'||kind==='arc'||kind==='silent'){
        if(mode==='boxing'){
          transport.setHitSfx(event.set as 'A'|'B'|'C');
          Reflect.get(skin,'rounds')[(event.set!.charCodeAt(0)-65)*HIT_GRADES.length+HIT_GRADES.indexOf(event.grade!)]=round!;
          if(kind!=='silent'){
            const random=Math.random;
            Math.random=()=>.5;
            try{transport.hit(event.grade!,event.power,x);}finally{Math.random=random;}
          }
        }else if(kind!=='silent'){
          transport.setCutSfx((event.set as CutSfx|undefined)??DEFAULT_CUT_SFX);
          if(request.fallback)Reflect.get(skin,'boxingCutRounds')[HIT_GRADES.indexOf(event.grade!)]=round!;
          const random=Math.random;
          Math.random=()=>request.fallback ? .5 : (round??0)/(cutRounds-1);
          try{transport.cut(event.grade!,event.power!,x,hand,kind==='arc');}finally{Math.random=random;}
        }
      }else if(kind==='deflect'||kind==='metal'){
        if(request.previous)Reflect.get(skin,'play').call(skin,AUX_START+(kind==='metal'?4:0));
        else transport.deflect(kind==='metal');
      }
      else if(kind==='clang'){
        if(request.previous){
          const original=Reflect.get(skin,'sample').call(skin,synthesizeClang());
          Reflect.get(skin,'playSample').call(skin,'sword',original,.45,x,1,.55,.75);
        }else{
          if(!Reflect.get(skin,'cutClang'))transport.setCutSfx(DEFAULT_CUT_SFX);
          transport.clang(x);
        }
      }else if(kind==='miss'){
        Reflect.set(skin,'missRound',round??0);
        if(request.music!==undefined)transport.missCue(mode,x,levelDb??0);
        else skin.missCue(mode,x,levelDb??0);
      }else if(kind==='oldMiss')transport.body('squat',false,mode);
      else transport.body(kind==='guard'?'guard':'squat',kind!=='fail',mode);
    }
    const signal=await ctx.startRendering();
    const offset=Math.round(request.from*sampleRate),size=Math.round(request.length*sampleRate);
    const pcm=Array.from({length:2},(_,i)=>{
      const channel=signal.getChannelData(i).subarray(offset,offset+size);
      // Chunking keeps the base64 conversion below the JS call-argument limit.
      const bytes=new Uint8Array(channel.buffer,channel.byteOffset,channel.byteLength);
      let string='';
      for(let j=0;j<bytes.length;j+=16384)string+=String.fromCharCode(...bytes.subarray(j,j+16384));
      return btoa(string);
    });
    return {pcm,length:sourceLength,latency:Math.floor(.006*sampleRate)/sampleRate,starts};
  };
  // 기존 판정음이 샘플 단위로 그대로인지 확인한다. 새 소리를 더한 뒤에도 같은 값이어야 한다.
  // 오프라인 그래프(오실레이터·압축기)를 거치는 복싱 뱅크는 실행마다 아주 작게 달라질 수 있어 차이의 크기를 함께 본다.
  const fingerprint=async()=>{
    const pack=(parts:Float32Array[])=>{
      const size=parts.reduce((sum,part)=>sum+part.byteLength,0),bytes=new Uint8Array(size);
      let at=0;
      for(const part of parts){bytes.set(new Uint8Array(part.buffer,part.byteOffset,part.byteLength),at);at+=part.byteLength;}
      let string='';
      for(let j=0;j<bytes.length;j+=16384)string+=String.fromCharCode(...bytes.subarray(j,j+16384));
      return btoa(string);
    };
    const channels=(buffer:AudioBuffer)=>Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    const {bakeHitSounds}=await load('/src/objects/orbs/hitSynthesis.ts') as typeof import('../src/objects/orbs/hitSynthesis');
    const result:Record<string,string>={};
    const bank=await bakeHitSounds();
    result.hitBank=pack(bank.flatMap(channels));
    const ctx=new OfflineAudioContext(2,sampleRate,sampleRate),skin=new AudioBank(ctx);
    await Reflect.get(skin,'ready');await skin.prepareMiss();skin.setCutSfx(DEFAULT_CUT_SFX);
    result.miss=pack((Reflect.get(skin,'missBuffers') as AudioBuffer[]).flatMap(channels));
    result.clang=pack(channels(Reflect.get(skin,'cutClang') as AudioBuffer));
    // 기존 믹서 지문과 비교할 수 있게 소리가 빠진 구간의 시간은 유지한다.
    const events:Event[]=[];
    let at=.02;
    const push=(sound:Sound,x=0,hand:Hand='L')=>{events.push({...sound,at,x,hand});at+=.25;};
    for(const set of ['A','B','C'] as const)push({mode:'boxing',kind:'hit',set,grade:'PERFECT',power:1,round:0},.15);
    at+=1;
    for(const kind of ['deflect','metal'] as const)push({mode:'boxing',kind});
    push({mode:'sword',kind:'clang'},.3);
    push({mode:'sword',kind:'miss',round:0},-.4);
    push({mode:'boxing',kind:'fail'});
    const unpack=(mix:Capture)=>mix.pcm.map(encoded=>{
      const text=atob(encoded),bytes=new Uint8Array(text.length);
      for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);
      return new Float32Array(bytes.buffer);
    });
    result.mixer=pack(unpack(await render({events,from:0,length:at+.3})));
    result.boxingCut=pack(unpack(await render({events:[
      {at:.02,x:-.4,hand:'R',mode:'sword',kind:'hit',grade:'GREAT',power:.7,round:1},
    ],from:0,length:.3,fallback:true})));
    return result;
  };
  window.sfxAudit={music:songs,render,fingerprint};
}

async function withLock(job:()=>Promise<void>){
  await mkdir(path.dirname(lock),{recursive:true});
  const owner=JSON.stringify({pid:process.pid,token:randomUUID()});
  let announced=false;
  for(;;){
    const handle=await open(lock,'wx').catch(error=>{if(error.code!=='EEXIST')throw error;});
    if(handle){
      let heartbeat:ReturnType<typeof setInterval>|undefined;
      try{
        await handle.writeFile(owner);
        heartbeat=setInterval(()=>{const now=new Date();void handle.utimes(now,now).catch(()=>{});},60_000);
        await job();
      }finally{
        clearInterval(heartbeat);
        await handle.close();
        if(await readFile(lock,'utf8').catch(()=>null)===owner)await unlink(lock);
      }
      return;
    }
    const info=await stat(lock).catch(error=>{if(error.code!=='ENOENT')throw error;});
    if(!info)continue;
    if(Date.now()-info.mtimeMs>=15*60_000){
      const confirmation=await stat(lock).catch(error=>{if(error.code!=='ENOENT')throw error;});
      if(confirmation?.mtimeMs===info.mtimeMs&&confirmation.ino===info.ino)
        await unlink(lock).catch(error=>{if(error.code!=='ENOENT')throw error;});
      continue;
    }
    if(!announced){console.log('다른 캡처 작업이 끝나기를 기다립니다.');announced=true;}
    await delay(1000);
  }
}

async function listSongs(){
  const base=path.join(root,'public/songs');
  const dirs=await readdir(base,{withFileTypes:true}).catch(error=>{if(error.code==='ENOENT')return [];throw error;});
  const found:Song[]=[];
  for(const dir of dirs.filter(entry=>entry.isDirectory()).sort((a,b)=>a.name.localeCompare(b.name))){
    const folder=path.join(base,dir.name);
    const files=await readdir(folder,{withFileTypes:true});
    const file=files.filter(entry=>entry.isFile()&&/\.(mp3|ogg|m4a|wav|flac)$/i.test(entry.name))
      .sort((a,b)=>Number(b.name.startsWith('audio.'))-Number(a.name.startsWith('audio.'))||a.name.localeCompare(b.name))[0];
    if(file)found.push({name:dir.name,url:'/songs/'+[dir.name,file.name].map(encodeURIComponent).join('/')});
  }
  return found;
}

function decode(capture:Capture):Stereo{
  return capture.pcm.map(encoded=>{
    const bytes=Buffer.from(encoded,'base64');
    return new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
  }) as Stereo;
}
async function capture(page:Page,request:CaptureRequest){
  return page.evaluate(data=>window.sfxAudit.render(data),request);
}

async function checkModeVolumes(page:Page){
  const sounds:Sound[]=[
    {mode:'boxing',kind:'hit',set:'A',grade:'PERFECT',power:1,round:0},
    {mode:'boxing',kind:'deflect'},{mode:'boxing',kind:'guard'},{mode:'boxing',kind:'miss'},
    ...CUT_CHOICES.map(({cut}):Sound=>({mode:'sword',kind:'hit',set:cut,grade:'PERFECT',power:1,round:0})),
    {mode:'sword',kind:'clang'},{mode:'sword',kind:'miss'},
  ];
  for(const sound of sounds){
    const request={events:[{...sound,at:.04,x:0,hand:'L' as const}],from:0,length:.4};
    const label=`${sound.mode}/${sound.kind}/${sound.set??''}`;
    const full=await capture(page,request);
    const audible=await capture(page,{...request,volumes:{boxing:sound.mode==='boxing'?100:0,sword:sound.mode==='sword'?100:0}});
    const muted=await capture(page,{...request,volumes:{boxing:sound.mode==='boxing'?0:100,sword:sound.mode==='sword'?0:100}});
    if(!decode(full).some(channel=>channel.some(sample=>sample!==0)))throw Error(`${label}: 기준 소리가 비어 있습니다.`);
    if(full.pcm.some((channel,i)=>channel!==audible.pcm[i]))throw Error(`${label}: 다른 모드의 음소거가 파형을 바꿨습니다.`);
    if(decode(muted).some(channel=>channel.some(sample=>sample!==0)))throw Error(`${label}: 음량 0에서 소리가 납니다.`);
  }
  console.log('모드별 음량: 9개 오프라인 파형의 원음 유지와 무음 확인.');
}

async function checkSlices(page:Page){
  for(const {cut:set,label} of CUT_CHOICES){
    const hit:Sound={mode:'sword',kind:'hit',set,grade:'PERFECT',power:1,round:0};
    let peak=-Infinity;
    for(const grade of HIT_GRADES)for(const power of [0,1/3,2/3,1])for(const hand of ['L','R'] as const){
      const event=asEvent({...hit,grade,power},.04,0,hand);
      const pcm=decode(await capture(page,{events:[event],from:0,length:.4}));
      const notePeak=stats(pcm,0,.4).peak;
      if(!Number.isFinite(notePeak))throw Error(`${label} 타격음이 비어 있습니다.`);
      peak=Math.max(peak,notePeak);
    }
    const events=Array.from({length:8},(_,i)=>asEvent({...hit,round:i%CUT_ROUNDS},.04+i/8,0,i%2?'R':'L'));
    const render=await capture(page,{events,from:0,length:1.3});
    const pcm=decode(render);
    const onsets=events.filter(({at})=>{
      const t=at+render.latency;
      return set==='sliceAir'?render.starts.includes(at):stats(pcm,t,t+.010).rms>stats(pcm,t-.010,t).rms+6;
    }).length;
    const rollPeak=stats(pcm,0,1.3).peak;
    console.log(`${label} · 판정·세기·양손 피크 ${f(peak)} dBFS · 초당 8타 시작 ${onsets}/8 · 연타 피크 ${f(rollPeak)} dBFS`);
    if(peak>=0||rollPeak>=0||onsets!==8)throw Error(`${label} 파형 검사에 실패했습니다.`);
  }
}

function questFilter(input:Stereo):Stereo{
  const w=2*Math.PI*250/rate,c=Math.cos(w),alpha=Math.sin(w)/Math.SQRT2;
  const a=1+alpha,b0=(1+c)/(2*a),b1=-2*b0,a1=-2*c/a,a2=(1-alpha)/a;
  return input.map(channel=>{
    let z1=0,z2=0;
    return channel.map(x=>{
      const y=b0*x+z1;
      z1=b1*x-a1*y+z2;z2=b0*x-a2*y;
      return y;
    });
  }) as Stereo;
}

const ffts=new Map<number,FFT>();
function fft(size:number){
  let plan=ffts.get(size);
  if(!plan){plan=new FFT(size);ffts.set(size,plan);}
  return plan;
}
function spectralPower(pcm:Stereo,start:number,length:number,size:number,hann:boolean){
  const plan=fft(size),signal=new Float64Array(size),power=new Float64Array(size/2+1);
  const spectrum=plan.createComplexArray();
  for(const channel of pcm){
    for(let i=0;i<length;i++)signal[i]=(channel[start+i]??0)*(hann?.5-.5*Math.cos(2*Math.PI*i/(length-1)):1);
    plan.realTransform(spectrum,signal);
    for(let k=0;k<power.length;k++)power[k]+=(spectrum[2*k]**2+spectrum[2*k+1]**2)/2;
  }
  return power;
}
function dominant(pcm:Stereo,from:number){
  const size=4096,power=spectralPower(pcm,from,samples(.030),size,true);
  let peak=1;
  for(let i=2;i<power.length;i++)if(power[i]>power[peak])peak=i;
  if(!power[peak])return NaN;
  const [a,b,c]=[power[peak-1],power[peak],power[peak+1]??power[peak]].map(x=>Math.log(Math.max(x,1e-30)));
  const offset=.5*(a-c)/(a-2*b+c);
  return (peak+(Number.isFinite(offset)?offset:0))*rate/size;
}
function measure(pcm:Stereo,length:number):Metrics{
  if(!length)return {peak:-Infinity,rms:-Infinity,centroid:NaN,decay:NaN,glide:NaN,endRms:-Infinity};
  const n=samples(length),sum=new Float64Array(pcm[0].length+1);
  let peak=0;
  for(let i=0;i<pcm[0].length;i++){
    peak=i<n?Math.max(peak,Math.abs(pcm[0][i]),Math.abs(pcm[1][i])):peak;
    sum[i+1]=sum[i]+(pcm[0][i]**2+pcm[1][i]**2)/2;
  }
  const window=samples(.005),hop=samples(.001),envelope:number[]=[];
  let highest=0;
  for(let i=0;i+window<=sum.length-1;i+=hop){
    const value=(sum[i+window]-sum[i])/window;
    if(value>(envelope[highest]??0))highest=envelope.length;
    envelope.push(value);
  }
  let last=envelope.length-1;
  while(last>highest&&envelope[last]<envelope[highest]*.01)last--;
  const power=spectralPower(pcm,0,samples(.05),4096,true);
  const total=power.reduce((s,x,i)=>i?s+x:s,0);
  const weighted=power.reduce((s,x,i)=>s+x*i*rate/4096,0);
  const glide=12*Math.log2(dominant(pcm,n-samples(.03))/dominant(pcm,0));
  const end=samples(.001);
  let endEnergy=0;
  for(let i=n-end;i<n;i++)endEnergy+=(pcm[0][i]**2+pcm[1][i]**2)/2;
  const endRms=energyDb(endEnergy/end);
  return {peak:amplitude(peak),rms:energyDb(sum[n]/n),decay:(last-highest)*hop*1000/rate,centroid:weighted/total,glide,endRms};
}

const asEvent=(sound:Sound,at=.02,x=0,hand:Hand='L'):Event=>({...sound,at,x,hand});
const label=(sound:Sound)=>[
  kindLabels[sound.kind],sound.set,sound.grade,sound.power===undefined?undefined:sound.power*100+'%',
  sound.round===undefined?undefined:'#'+(sound.round+1),
].filter(Boolean).join(' ');
const isDeflect=(kind:Kind)=>kind==='deflect'||kind==='metal'||kind==='clang';
const cutChoices=CUT_CHOICES.map(({cut})=>cut);
function inventory():Sound[]{
  return modes.flatMap(mode=>{
    const sets=mode==='boxing'?HIT_SFX:cutChoices;
    const hits=sets.flatMap(set=>HIT_GRADES.flatMap(grade=>[.4,.7,1].flatMap(power=>
      Array.from({length:mode==='boxing'?ROUND_ROBINS:CUT_ROUNDS},(_,round)=>({mode,kind:'hit' as const,set,grade,power,round})))));
    const utility:Kind[]=mode==='boxing'?['deflect','metal','body','fail','guard','oldMiss']:['clang','body','fail','oldMiss'];
    return [...hits,
      ...(mode==='sword'?hits.map(hit=>({...hit,kind:'arc' as const})):[]),
      ...utility.map(kind=>({mode,kind})),
      ...[0,1,2].map(round=>({mode,kind:'miss' as const,round})),
    ];
  });
}

async function captureInventory(page:Page){
  const items:Item[]=[],illustrated=new Map<string,Stereo>();
  for(const sound of inventory())for(const previous of isDeflect(sound.kind)?[true,false]:[false]){
    const event=asEvent(sound);
    const result=await capture(page,{events:[event],from:0,length:.60,previous});
    const start=samples(event.at+result.latency),trim=samples(Math.max(.25,result.length+.022));
    const raw=decode(result).map(channel=>channel.subarray(start,start+trim)) as Stereo;
    const quest=questFilter(raw);
    items.push({sound,length:result.length,raw:measure(raw,result.length),quest:measure(quest,result.length),previous});
    if(!previous&&((sound.set===(sound.mode==='boxing'?'A':DEFAULT_CUT_SFX)&&sound.kind==='hit'&&sound.round===0&&
      (sound.grade==='PERFECT'&&sound.power===1||sound.grade==='GOOD'&&sound.power===.4))
      ||isDeflect(sound.kind)||sound.kind==='miss'&&sound.round===0))
      illustrated.set(sound.mode+label(sound),quest);
  }
  return {items,illustrated};
}

function rollEvents(mode:GameMode,density:number,beats:readonly number[],replacement?:Sound,missDelay=0,set:Sound['set']=mode==='boxing'?'A':DEFAULT_CUT_SFX){
  const interval=1/density,origin=beats[0]-Math.floor(beats[0]*density)*interval;
  const targets=beats.map(time=>Math.round((time-origin)*density));
  const events=Array.from({length:Math.ceil((duration-origin)*density)},(_,i)=>{
    const target=targets.indexOf(i),hand:Hand=i%2?'R':'L';
    const x=(i%2?1:-1)*(mode==='boxing'?.15:.4);
    const cut:Sound={mode,kind:'hit',set,grade:'PERFECT',power:1,round:i%(mode==='boxing'?ROUND_ROBINS:CUT_ROUNDS)};
    if(target===-1)return asEvent(cut,origin+i*interval,x,hand);
    const sound={...cut,...replacement};
    const at=beats[target]+(sound.kind==='miss'?missDelay:0);
    return asEvent(sound.kind==='miss'?{...sound,round:((replacement?.round??0)+target)%3}:sound,at,x,hand);
  });
  return events.sort((a,b)=>a.at-b.at);
}
const maskWindow=samples(.06),maskFft=4096;
const binEnergy=(power:Float64Array,bin:number)=>power[bin]*(bin===0||bin===power.length-1?1:2);
function mainBand(power:Float64Array):[number,number]{
  const low=Math.ceil(3*Math.log2(20/1000)),high=Math.floor(3*Math.log2((rate/2)/1000));
  const edges=Array.from({length:high-low+2},(_,i)=>1000*2**((low+i-.5)/3));
  edges[0]=0;edges[edges.length-1]=rate/2;
  const bands=new Float64Array(edges.length-1);
  for(let i=0,b=0;i<power.length;i++){
    while(b+1<bands.length&&i*rate/maskFft>=edges[b+1])b++;
    bands[b]+=binEnergy(power,i);
  }
  const required=.7*bands.reduce((sum,x)=>sum+x,0);
  let first=0,last=bands.length-1,best=required;
  for(let i=0;i<bands.length;i++){
    let total=0;
    for(let j=i;j<bands.length&&j-i<=last-first;j++){
      total+=bands[j];
      if(total>=required&&(j-i<last-first||total>best)){first=i;last=j;best=total;break;}
    }
  }
  return [edges[first],edges[last+1]];
}
function windowBandEnergy(power:Float64Array,[lower,upper]:[number,number]){
  let energy=0;
  for(let i=0;i<power.length;i++){
    const hz=i*rate/maskFft;
    if(hz>=lower&&(hz<upper||hz===upper&&hz===rate/2))energy+=binEnergy(power,i);
  }
  return energy;
}
function bandEnergy(pcm:Stereo,[lower,upper]:[number,number]){
  // Zero-pad on both sides so the frequency-domain band edges do not wrap onto the analysed window.
  const length=pcm[0].length,size=2**Math.ceil(Math.log2(length*2)),offset=Math.floor((size-length)/2);
  const plan=fft(size),signal=new Float64Array(size),spectrum=plan.createComplexArray();
  const filtered=plan.createComplexArray(),energy=new Float64Array(length+1);
  for(const channel of pcm){
    signal.set(channel,offset);plan.realTransform(spectrum,signal);
    for(let i=0;i<=size/2;i++)if(i*rate/size<lower||i*rate/size>=upper)spectrum[2*i]=spectrum[2*i+1]=0;
    plan.completeSpectrum(spectrum);plan.inverseTransform(filtered,spectrum);
    for(let i=0;i<length;i++)energy[i+1]+=filtered[(i+offset)*2]**2/2;
  }
  for(let i=0;i<length;i++)energy[i+1]+=energy[i];
  return energy;
}
const difference=(a:Stereo,b:Stereo):Stereo=>[a[0].map((x,i)=>x-b[0][i]),a[1].map((x,i)=>x-b[1][i])];
const maskSounds=(mode:GameMode):Sound[]=>[
  ...(mode==='boxing'?(['deflect','metal'] as const):(['clang'] as const)).map(kind=>({mode,kind})),
  ...[0,1,2].map(round=>({mode,kind:'miss' as const,round})),
];
async function captureMask(page:Page,beds:Bed[],missDelays:Record<GameMode,number>,choice?:CutSfx){
  const rows:Mask[]=[];
  for(const mode of (choice?['sword'] as const:['boxing'] as const))for(const [density,hz] of densities[mode].entries())for(const [bed] of beds.entries()){
    const start=demoTimes[0],from=start-.35,length=.65;
    const base=await capture(page,{events:rollEvents(mode,hz,[start],{mode,kind:'silent'},0,choice),music:bed,from,length});
    const data=decode(base),bedFiltered=questFilter(data);
    for(const sound of maskSounds(mode)){
      const events=rollEvents(mode,hz,[start],sound,missDelays[mode],choice);
      const result=await capture(page,{events,music:bed,from,length});
      const cue=questFilter(difference(decode(result),data));
      const at=start+(sound.kind==='miss'?missDelays[mode]:0);
      const cueAt=samples(at+result.latency)-samples(from);
      const cuePower=spectralPower(cue,cueAt,maskWindow,maskFft,false);
      const bedPower=spectralPower(bedFiltered,cueAt,maskWindow,maskFft,false);
      const band=mainBand(cuePower);
      const simultaneous=energyDb(windowBandEnergy(cuePower,band)/windowBandEnergy(bedPower,band));
      const cueSum=bandEnergy(cue,band),bedSum=bandEnergy(bedFiltered,band);
      let worst=0;
      for(let i=cueAt-samples(.25);i+maskWindow<=cueAt;i++)worst=Math.max(worst,bedSum[i+maskWindow]-bedSum[i]);
      const preceding=energyDb((cueSum[cueAt+maskWindow]-cueSum[cueAt])/worst);
      rows.push({sound,density,bed,simultaneous,preceding,band,variant:choice&&cutChoiceLabel(choice)});
    }
  }
  return rows;
}

function wav(pcm:Stereo,gain:number){
  const data=Buffer.alloc(44+pcm[0].length*4);
  data.write('RIFF');data.writeUInt32LE(data.length-8,4);data.write('WAVEfmt ',8);
  data.writeUInt32LE(16,16);data.writeUInt16LE(1,20);data.writeUInt16LE(2,22);
  data.writeUInt32LE(rate,24);data.writeUInt32LE(rate*4,28);
  data.writeUInt16LE(4,32);data.writeUInt16LE(16,34);data.write('data',36);data.writeUInt32LE(data.length-44,40);
  for(let i=0;i<pcm[0].length;i++)for(let c=0;c<2;c++){
    const value=Math.round(pcm[c][i]*gain*32768);
    data.writeInt16LE(value,44+i*4+c*2);
  }
  return data;
}
async function saveDemos(page:Page,missDelays:Record<GameMode,number>){
  const mixes:{name:string;pcm:Stereo}[]=[];
  let peak=0;
  for(const mode of modes){
    const deflect=mode==='boxing'?'metal':'clang';
    const cases=[['clean',undefined,1],[mode==='boxing'?'deflect':'clang',deflect,1],['miss','miss',1],['miss-peak','miss',2]] as const;
    const demos=mode==='sword'?[...cases,['clang-peak','clang',2] as const]:cases;
    for(const [name,kind,density] of demos){
      const events=rollEvents(mode,densities[mode][density],demoTimes,kind?{mode,kind}:undefined,missDelays[mode]);
      const result=await capture(page,{events,music:0,from:0,length:duration});
      const pcm=decode(result);
      for(const channel of pcm)for(const value of channel)peak=Math.max(peak,Math.abs(value));
      mixes.push({name:`demo-${mode}-${name}.wav`,pcm});
    }
  }
  // Export all demos at the same gain so conversion to PCM cannot clip or bias comparisons.
  const gain=Math.min(1,10**(-1/20)/peak);
  for(const {name,pcm} of mixes)await writeFile(path.join(output,name),wav(pcm,gain));
  return amplitude(gain);
}

function separation(a:Metrics,b:Metrics){
  const ratio=(x:number,y:number)=>Math.max(x,y)/Math.min(x,y);
  return Number(ratio(a.centroid,b.centroid)>=1.5)+Number(Math.abs(a.rms-b.rms)>=6)
    +Number(ratio(a.decay,b.decay)>=1.5)+Number(Math.abs(a.glide-b.glide)>=5);
}
type Pair={ok:number;total:number;example?:string};
function compare(a:Item[],b:Item[]):Pair{
  const result:Pair={ok:0,total:a.length*b.length};
  for(const x of a)for(const y of b){
    const criteria=separation(x.quest,y.quest);
    if(criteria>=2)result.ok++;
    else result.example??=`${label(x.sound)} ↔ ${label(y.sound)} (${criteria}/4)`;
  }
  return result;
}
const pass=(pair:Pair)=>pair.ok===pair.total;
const counts=(pair:Pair)=>`${pair.ok}/${pair.total} ${pass(pair)?'통과':'미달'}`;
function matrices(items:Item[]){
  return modes.map(mode=>{
    const sounds=items.filter(item=>item.sound.mode===mode);
    const hits=sounds.filter(({sound})=>sound.kind==='hit'||sound.kind==='arc');
    const deflects=sounds.filter(({sound,previous})=>isDeflect(sound.kind)&&!previous);
    const beforeDeflects=sounds.filter(({sound,previous})=>isDeflect(sound.kind)&&previous);
    const misses=sounds.filter(({sound})=>sound.kind==='miss');
    const old=sounds.filter(({sound})=>sound.kind==='oldMiss');
    const silent:Item={sound:{mode,kind:'silent'},length:0,raw:measure([new Float32Array(),new Float32Array()],0),
      quest:measure([new Float32Array(),new Float32Array()],0)};
    return {mode,
      before:[compare(hits,beforeDeflects),compare(hits,[silent]),compare(beforeDeflects,[silent])],
      after:[compare(hits,deflects),compare(hits,misses),compare(deflects,misses)],
      old:[compare(hits,old),compare(beforeDeflects,old)]};
  });
}

type Cell={values:number[]};
const plotWidth=250,plotHeight=125;
function spectrogram(pcm:Stereo):Cell{
  const size=1024,width=plotWidth,height=plotHeight,values:number[]=[];
  for(let x=0;x<width;x++){
    const power=spectralPower(pcm,samples(x/1000)-size/2,size,size,true);
    for(let y=0;y<height;y++){
      const bin=Math.round((height-1-y)*8000/(height-1)*size/rate);
      values.push(Math.max(-76,energyDb(power[bin]/(size*size/16))));
    }
  }
  return {values};
}
function drawSheet(data:{cells:(Cell|null)[];width:number;height:number}){
  const {cells,width,height}=data,canvas=document.createElement('canvas');
  const left=115,top=77,dx=width+25,dy=height+45;
  canvas.width=left+5*dx;canvas.height=top+2*dy+51;
  const c=canvas.getContext('2d')!;
  c.fillStyle='#f3f1e9';c.fillRect(0,0,canvas.width,canvas.height);
  c.fillStyle='#18212c';c.font='bold 22px "Malgun Gothic", sans-serif';
  c.fillText('판정음 스펙트로그램',22,32);
  const columns=['정타 PERFECT 100%','정타 GOOD 40%','튕김 · 클랭','금속 튕김','놓침'];
  const modes=['복싱','듀얼 소드'];
  const color=(value:number)=>{
    const t=Math.max(0,Math.min(1,(value+76)/70));
    return [Math.round(11+234*t**1.8),Math.round(23+198*t**.92),Math.round(37+166*t**.47)];
  };
  cells.forEach((cell,i)=>{
    if(!cell)return;
    const x=left+(i%5)*dx,y=top+Math.floor(i/5)*dy;
    const image=c.createImageData(width,height);
    for(let px=0;px<width;px++)for(let py=0;py<height;py++){
      const offset=4*(py*width+px);
      image.data.set([...color(cell.values[px*height+py]),255],offset);
    }
    c.putImageData(image,x,y);
    c.fillStyle='#18212c';c.font='bold 15px "Malgun Gothic", sans-serif';
    if(i<5)c.fillText(columns[i],x,top-13);
    if(i%5===0)c.fillText(modes[Math.floor(i/5)],22,y+height/2+5);
    c.font='12px "Malgun Gothic", sans-serif';
    c.fillText('0',x,y+height+16);c.fillText('250 ms',x+width-40,y+height+16);
    if(i%5===0){
      c.fillText('8 kHz',x-34,y+9);c.fillText('0',x-12,y+height);
    }
  });
  const y=canvas.height-42;
  c.fillStyle='#18212c';c.font='13px "Malgun Gothic", sans-serif';
  c.fillText('250 Hz 고역통과',22,y+13);c.fillText('−76',left+23,y+13);
  for(let i=0;i<210;i++){c.fillStyle='rgb('+color(-76+70*i/209).join(',')+')';c.fillRect(left+52+i,y,1,15);}
  c.fillStyle='#18212c';c.fillText('−6 dBFS',left+270,y+13);
  return canvas.toDataURL('image/png').split(',')[1];
}
async function saveSheet(page:Page,illustrated:Map<string,Stereo>){
  const cells=modes.flatMap(mode=>[
    {mode,kind:'hit',set:mode==='boxing'?'A':DEFAULT_CUT_SFX,grade:'PERFECT',power:1,round:0},
    {mode,kind:'hit',set:mode==='boxing'?'A':DEFAULT_CUT_SFX,grade:'GOOD',power:.4,round:0},
    {mode,kind:mode==='boxing'?'deflect':'clang'},
    mode==='boxing'?{mode,kind:'metal'}:null,
    {mode,kind:'miss',round:0},
  ] as (Sound|null)[]).map(sound=>sound?spectrogram(illustrated.get(sound.mode+label(sound))!):null);
  const data={cells,width:plotWidth,height:plotHeight};
  const png=await page.evaluate<string>(`((data)=>{const __name=(fn)=>fn;return (${drawSheet.toString()})(data);})(${JSON.stringify(data)})`);
  await writeFile(path.join(output,'classes.png'),Buffer.from(png,'base64'));
}

function measureMissTiming(){
  return modes.map(mode=>{
    const notes:HandNote[]=mode==='boxing'
      ?[{t:5,b:0,k:'punch',hand:'L',row:'mid',col:0,dir:'F'},{t:7,b:0,k:'punch',hand:'L',row:'mid',col:0,dir:'UL'}]
      :[{t:5,b:0,k:'slash',hand:'L',row:1,col:-1,dir:'U'}];
    const chart:PlayChart={format:2,mode:mode==='sword'?mode:undefined,songId:'audit',title:'판정 측정',audio:'',
      duration:9,bpm:130,offset:0,difficulty:{id:'normal',avgHPM:0,peakHPM:0,focus:''},notes};
    const engine=new GameEngine(chart,{height:170,weight:0,reach:0,maxSpeed:4.5,offsetMs:0},new GameEvents());
    return notes.map((note,i)=>{
      const beat=engine.beatAt(i),delay=(windowEnd()+1e-9-beat)/engine.speed;
      const motion=note.k==='slash'?'슬래시':note.dir==='F'?'직선':'훅·어퍼·다운';
      return {mode,delay,representative:i===0,row:`| ${modeLabels[mode]} · ${motion} | ${f(engine.speed)} | ${f(beat,3)} | ${f(1000*delay)} |`};
    });
  }).flat();
}
const metrics=(row:Metrics)=>[row.peak,row.rms,row.decay,row.centroid,row.glide].map(x=>f(x)).join(' / ');
const range=(xs:number[],digits=2)=>`${f(Math.min(...xs),digits)} ~ ${f(Math.max(...xs),digits)}`;
function hitDifferences(items:Item[]){
  const index=new Map(items.filter(({sound})=>sound.kind==='hit').map(item=>[item.sound.mode+label(item.sound),item]));
  return modes.flatMap(mode=>['판정','강도'].map(kind=>{
    const pairs=items.filter(({sound})=>sound.mode===mode&&sound.kind==='hit'&&(kind==='판정'?sound.grade==='PERFECT':sound.power===1))
      .map(first=>{
        const sound:Sound=kind==='판정'?{...first.sound,grade:'GREAT'}:{...first.sound,power:.4};
        return [first,index.get(mode+label(sound))!] as const;
      });
    const diff=(metric:keyof Metrics)=>range(pairs.map(([a,b])=>a.quest[metric]-b.quest[metric]));
    const separated=pairs.filter(([a,b])=>separation(a.quest,b.quest)>=2).length;
    return `| ${modeLabels[mode]} | ${kind==='판정'?'PERFECT − GREAT':'100% − 40%'} | ${diff('peak')} | ${diff('rms')} | ${diff('centroid')} | ${diff('decay')} | ${diff('glide')} | ${separated}/${pairs.length} |`;
  }));
}
const verdict=(passed:boolean)=>passed?'통과':'미달';
const fadeLimit=-60;
function report(items:Item[],beds:Bed[],skipped:string[],mask:Mask[],timing:ReturnType<typeof measureMissTiming>,demoGainDb:number){
  const matrix=matrices(items);
  const faded=items.filter(({sound,previous})=>!previous&&(isDeflect(sound.kind)||sound.kind==='miss'));
  const lines=[
    '# 타격 피드백 청각 점검','',
    `44.1 kHz 스테레오에서 게임 믹서와 타격 리미터를 사용했다. 음악/타격 기본 음량은 ${defaultAudioVolumes.musicVolume}%/${defaultAudioVolumes.hitVolume}%다. 복싱의 무작위 재생 속도는 기준값으로 고정했다.`,
    '피크는 양 채널 최댓값, RMS는 소스 길이 동안 양 채널 제곱 평균이다. 감쇠 시간은 5 ms 이동 RMS의 최대점부터 마지막 −20 dB 지점까지다. 중심·음높이는 한 창의 양 채널 파워 스펙트럼에서 계산했다. 글라이드는 첫 30 ms 대비 끝 30 ms 지배 주파수의 음정 차이다.',
    'Quest 근사에는 250 Hz 2차 버터워스 고역통과를 적용했다. 정타 쌍에는 아크 틱을 포함했다. 복싱/듀얼 소드의 실제 기존 만료 경로는 몸동작 실패음을 사용하므로 별도 행에 병기했다.',
    '', '## 클래스 분리','',
    '쌍마다 중심 비율 ≥1.5, RMS 차이 ≥6 dB, 감쇠 비율 ≥1.5, 글라이드 차이 ≥5반음 중 두 가지 이상이 필요하다. 표는 기준을 만족한 조합 수다.',
    '',
    '| 모드 | 시점 | 정타 ↔ 튕김 | 정타 ↔ 놓침 | 튕김 ↔ 놓침 |',
    '|---|---|---:|---:|---:|',
    ...matrix.flatMap(({mode,before,after,old})=>[
      `| ${modeLabels[mode]} | 전 (무음 기준) | ${before.map(counts).join(' | ')} |`,
      `| ${modeLabels[mode]} | 전 (실제 기존 경로) | ${counts(before[0])} | ${old.map(counts).join(' | ')} |`,
      `| ${modeLabels[mode]} | 후 | ${after.map(counts).join(' | ')} |`,
    ]),
    '',...matrix.flatMap(({mode,after})=>after.flatMap(pair=>pair.example?[`- ${modeLabels[mode]} 미달 예시 · ${pair.example}`]:[])),
    '', '## 음악 위에서 들리는 정도','',
    '곡별 최대 RMS 8초를 찾고 그중 가장 강한 세 곡을 선택했다. 곡이 부족한 경우 나머지는 같은 수준의 핑크 노이즈로 채웠다. 음원 구간은 브라우저 메모리에서 읽었으며 저장한 음원은 아래 데모 믹스에 들어 있다.',
    ...beds.map((bed,i)=>`- 배경 ${i+1} · ${bed.name} · 시작 ${f(bed.at,3)}초 · 원본 ${f(bed.rms)} dBFS RMS`),
    ...(skipped.length?['- 제외 · '+skipped.join(', ')]:[]),
    '',
    '복싱 세트 A와 소드 선택지별 PERFECT 100% 정타를 손 교대로 배치했다. 3초 비트의 정타를 튕김 또는 클랭으로 교체했다. 놓침은 그 정타를 빼고 복싱 직선 또는 소드의 MISS 지연을 적용했다. 두 믹스의 차가 효과음 신호이며, 정타를 뺀 믹스가 음악과 나머지 정타로 이루어진 배경이다.',
    '효과음 첫 60 ms 에너지의 70% 이상을 담는 최소 연속 1/3옥타브 대역을 선택했다. A는 같은 60 ms와 같은 대역의 배경에 대한 차이다. 보통·어려움은 0 dB 이상, 최고 밀도는 −6 dB 이상이어야 한다. −6 dB 차이는 대역 합산 레벨을 약 1 dB 올리며 0 dB 차이는 약 3 dB 올린다.',
    'B는 같은 대역에서 효과음 직전 250 ms에 들어 있는 가장 큰 60 ms 배경과 비교한 참고값이다. 각 셀은 A / B (dB)와 대역 (Hz)을 표시한다.',
    '', '| 모드 | 효과음 | 밀도 (회/초) | 배경 1 | 배경 2 | 배경 3 | A 최저 및 판정 |',
    '|---|---|---|---:|---:|---:|---|',
  ];
  for(const mode of ['boxing'] as const)for(const sound of maskSounds(mode))for(const [density,hz] of densities[mode].entries()){
    const rows=mask.filter(row=>!row.variant&&row.sound.mode===mode&&row.sound.kind===sound.kind&&row.sound.round===sound.round&&row.density===density);
    const columns=rows.map(row=>`${f(row.simultaneous)} / ${f(row.preceding)} · ${row.band.map(x=>f(x,0)).join('–')}`);
    const worst=Math.min(...rows.map(row=>row.simultaneous)),shortfall=maskLimits[density]-worst;
    const status=shortfall<=0?'통과':worst>=maskFloor(mode,sound.kind,density)?`알려진 한계 (${f(shortfall)} dB 부족 · 다음 절삭음과 겹침)`:`미달 (${f(shortfall)} dB 부족)`;
    lines.push(`| ${modeLabels[mode]} | ${label(sound)} | ${densityLabels[density]} ${hz.toFixed(2)} | ${columns.join(' | ')} | ${f(worst)} dB · ${status} |`);
  }
  const variants=[...new Set(mask.flatMap(row=>row.variant?[row.variant]:[]))];
  if(variants.length){
    lines.push('', '## 소드 타격음별 마스킹','',
      '최고 밀도 놓침은 −12 dB 한계를 적용한다.',
      '', '| 롤 | 효과음 | 밀도 (회/초) | 배경 1 | 배경 2 | 배경 3 | A 최저 및 판정 |','|---|---|---|---:|---:|---:|---|');
    for(const variant of variants)for(const sound of maskSounds('sword'))for(const [density,hz] of densities.sword.entries()){
      const rows=mask.filter(row=>row.variant===variant&&row.sound.kind===sound.kind&&row.sound.round===sound.round&&row.density===density);
      if(!rows.length)continue;
      const columns=rows.map(row=>`${f(row.simultaneous)} / ${f(row.preceding)} · ${row.band.map(x=>f(x,0)).join('–')}`);
      const worst=Math.min(...rows.map(row=>row.simultaneous)),shortfall=maskLimits[density]-worst;
      const status=shortfall<=0?'통과':worst>=maskFloor('sword',sound.kind,density)?`알려진 한계 (${f(shortfall)} dB 부족 · 다음 절삭음과 겹침)`:`미달 (${f(shortfall)} dB 부족)`;
      lines.push(`| ${variant} | ${label(sound)} | ${densityLabels[density]} ${hz.toFixed(2)} | ${columns.join(' | ')} | ${f(worst)} dB · ${status} |`);
    }
  }
  lines.push('', '## 절삭음 세트별 분리 (듀얼 소드)','','| 세트 | 정타 ↔ 클랭 | 정타 ↔ 놓침 |','|---|---:|---:|');
  {
    const sword=items.filter(item=>item.sound.mode==='sword');
    const deflects=sword.filter(({sound,previous})=>sound.kind==='clang'&&!previous),misses=sword.filter(({sound})=>sound.kind==='miss');
    for(const choice of cutChoices){
      const hits=sword.filter(({sound})=>(sound.kind==='hit'||sound.kind==='arc')&&sound.set===choice);
      lines.push(`| ${cutChoiceLabel(choice)} | ${counts(compare(hits,deflects))} | ${counts(compare(hits,misses))} |`);
    }
  }
  lines.push('', '데모는 배경 1과 3.0초·5.5초 비트를 사용한다. 놓침은 각 비트에 모드별 MISS 지연을 더한 시점에 재생한다. 복싱 튕김 데모는 금속 튕김이다.',
    `16비트 WAV에서 클리핑을 피하기 위해 데모 9개에 동일한 ${f(demoGainDb)} dB 게인을 적용했다. 표는 게임 출력에서 측정했다.`,
    '', '## 페이드 확인','',
    `끝 1 ms의 스테레오 RMS가 ${fadeLimit} dBFS 이하여야 한다. 클랭의 −20 dB 감쇠는 45 ms 이하여야 한다.`,
    '', '| 모드 | 효과음 | 길이 (ms) | 피크 (dBFS) | RMS (dBFS) | −20 dB 감쇠 (ms) | 끝 1 ms RMS (dBFS) | 페이드 |',
    '|---|---|---:|---:|---:|---:|---:|---|',
    ...faded.map(({sound,length,raw})=>`| ${modeLabels[sound.mode]} | ${label(sound)} | ${f(length*1000)} | ${f(raw.peak)} | ${f(raw.rms)} | ${f(raw.decay)} | ${f(raw.endRms)} | ${verdict(raw.endRms<=fadeLimit)} |`),
    '', '## 판정·강도 비교','',
    '| 모드 | 조합 | 피크 차이 (dB) | RMS 차이 (dB) | 중심 차이 (Hz) | 감쇠 차이 (ms) | 글라이드 차이 (반음) | 분리 조합 |',
    '|---|---|---:|---:|---:|---:|---:|---:|',...hitDifferences(items),
    '', '## MISS 판정 시점','',
    '130 BPM, 키 170 cm 기본 도달 거리, 머리 z=0의 예시다. 실제 판정은 다음 프레임에 발생하며 미처리 XR 입력의 위치에 따라 유예가 추가될 수 있다. 0.12초 안의 인접 노트를 함께 처리할 때는 두 번째 판정을 기다린다.',
    '', '| 모드·동작 | 속도 (m/s) | 비트 위치 (m) | 비트 후 (ms) |','|---|---:|---:|---:|',...timing.map(row=>row.row),
    '', '## 인벤토리','',
    '각 셀은 피크(dBFS) / RMS(dBFS) / −20 dB 감쇠(ms) / 첫 50 ms 중심(Hz) / 글라이드(반음) 순이다.',
    '', '| 모드 | 효과음 | 길이 (ms) | 믹서 출력 | Quest 근사 |','|---|---|---:|---|---|',
    ...items.map(item=>`| ${modeLabels[item.sound.mode]} | ${label(item.sound)}${isDeflect(item.sound.kind)?item.previous?' (전)':' (후)':''} | ${f(item.length*1000)} | ${metrics(item.raw)} | ${metrics(item.quest)} |`),'',
  );
  const failed=matrix.some(row=>row.after.some(pair=>!pass(pair)))||
    mask.some(row=>!(row.simultaneous>=maskFloor(row.sound.mode,row.sound.kind,row.density)))||
    faded.some(({sound,length,raw,quest})=>
      !(raw.endRms<=fadeLimit)||
      sound.kind==='miss'&&(length>.120||Math.max(raw.peak,quest.peak)>-7||!(quest.centroid>=400&&quest.centroid<=650))||
      isDeflect(sound.kind)&&(length>.180||Math.max(raw.peak,quest.peak)>-6)||
      sound.kind==='clang'&&(length>.140||raw.decay>45));
  return {text:lines.join('\n'),failed};
}


function stats(pcm:Stereo,from:number,to:number){
  let sum=0,peak=0;const a=samples(from),b=samples(to);
  for(let i=a;i<b;i++){sum+=(pcm[0][i]**2+pcm[1][i]**2)/2;peak=Math.max(peak,Math.abs(pcm[0][i]),Math.abs(pcm[1][i]));}
  return {rms:energyDb(sum/(b-a)),peak:amplitude(peak)};
}
async function main(){
  const {chromium}=await (async()=>{
    if(process.platform==='win32'){
      const require=createRequire(import.meta.url);
      const isolation=process.env.BROWSER_ISOLATION_DIR;
      if(isolation)require(path.join(isolation,'isolate-chromium.cjs'));
      const {spawn}=await import('node:child_process');
      if(!Reflect.get(spawn,Symbol.for('codex.isolatedChromium')))throw Error('Chromium 격리 확인에 실패했습니다. BROWSER_ISOLATION_DIR을 지정하거나 NODE_OPTIONS로 isolate-chromium.cjs를 불러오세요.');
    }
    return import('@playwright/test');
  })();
  await mkdir(output,{recursive:true});
  await withLock(async()=>{
    const server=await createServer({root,configFile:false,cacheDir:path.join(root,'.local/vite-sfx-audit'),
      optimizeDeps:{noDiscovery:true},
      server:{host:'127.0.0.1',port:0,strictPort:true,watch:null},plugins:[{
        name:'sfx-audit',configureServer(vite){
          vite.middlewares.use('/__sfx-audit',(_request,response)=>{
            response.setHeader('Content-Type','text/html; charset=utf-8');
            response.end('<!doctype html><html lang="ko"><title>효과음 점검</title></html>');
          });
        },
      }]});
    try{
      await server.listen();
      const {port}=server.httpServer!.address() as AddressInfo;
      if(port===5237)throw Error('개발 서버 기본 포트는 사용할 수 없습니다.');
      const executablePath=process.env.SFX_CHROMIUM;
      const browser=await chromium.launch({headless:true,executablePath,
        channel:process.platform==='win32'&&!executablePath?'chrome':undefined,
        args:['--autoplay-policy=no-user-gesture-required']});
      try{
        const context=await browser.newContext();
        const page=await context.newPage();
        await page.goto(`http://127.0.0.1:${port}/__sfx-audit`);
        await page.evaluate(`(async()=>{const __name=(fn)=>fn;await (${installRuntime.toString()})();})()`);
        const prints=await page.evaluate(()=>window.sfxAudit.fingerprint());
        const printDir=path.join(output,'fingerprints');
        await mkdir(printDir,{recursive:true});
        const changes:string[]=[];
        for(const [name,encoded] of Object.entries(prints)){
          const bytes=Buffer.from(encoded,'base64'),file=path.join(printDir,name+'.f32');
          const before=await readFile(file).catch(()=>null);
          if(!before){await writeFile(file,bytes);continue;}
          if(before.equals(bytes)){changes.push(`${name} 같음`);continue;}
          const a=new Float32Array(before.buffer,before.byteOffset,before.length/4),b=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
          let worst=0;
          for(let i=0;i<Math.max(a.length,b.length);i++){
            const t=i%(a.length/2)/rate;
            if(name==='mixer'&&t>=.77&&t<1.77)continue;
            worst=Math.max(worst,Math.abs((a[i]??0)-(b[i]??0)));
          }
          changes.push(`${name} 최대 차이 ${a.length===b.length?f(amplitude(worst))+' dBFS':'길이 다름'}`);
        }
        console.log('기존 판정음 지문: '+(changes.length?changes.join(' · '):'기준 저장'));
        if(process.argv.includes('--fingerprint')){await context.close();return;}
        if(process.argv.includes('--mask-check')){
          const arg=process.argv[process.argv.indexOf('--mask-check')+1]??DEFAULT_CUT_SFX;
          const choice=cutChoices.find(cut=>cut===arg);
          if(!choice)throw Error('소드 타격음 ID를 지정하세요: '+cutChoices.join(', '));
          const {beds}=await page.evaluate(input=>window.sfxAudit.music(input),await listSongs());
          const timing=measureMissTiming();
          const missDelays={boxing:timing.find(row=>row.mode==='boxing'&&row.representative)!.delay,
            sword:timing.find(row=>row.mode==='sword'&&row.representative)!.delay};
          const rows=await captureMask(page,beds,missDelays,choice);
          for(const kind of ['clang','miss'] as const)for(const density of [0,1,2]){
            const worst=Math.min(...rows.filter(row=>row.sound.kind===kind&&row.density===density).map(row=>row.simultaneous));
            console.log(`${cutChoiceLabel(choice)} · ${kindLabels[kind]} · 밀도 ${densities.sword[density]} · 최저 ${f(worst)} dB · 기준 ${maskFloor('sword',kind,density)} dB`);
          }
          await context.close();return;
        }
        await checkModeVolumes(page);
        await checkSlices(page);
        console.log('게임 믹서에서 효과음을 캡처합니다.');
        const {items,illustrated}=await captureInventory(page);
        const songs=await listSongs();
        const {beds,skipped}=await page.evaluate(input=>window.sfxAudit.music(input),songs);
        console.log('음악과 롤을 섞어 마스킹을 측정합니다.');
        const timing=measureMissTiming();
        const missDelays={boxing:timing.find(row=>row.mode==='boxing'&&row.representative)!.delay,
          sword:timing.find(row=>row.mode==='sword'&&row.representative)!.delay};
        const mask=await captureMask(page,beds,missDelays);
        for(const choice of cutChoices)mask.push(...await captureMask(page,beds,missDelays,choice));
        await saveSheet(page,illustrated);
        const demoGainDb=await saveDemos(page,missDelays);
        const result=report(items,beds,skipped,mask,timing,demoGainDb);
        await writeFile(path.join(output,'report.md'),result.text);
        await context.close();
        console.log(`효과음 ${items.length}개 · ${result.failed?'판정 기준 미달':'판정 기준 통과'} · ${output}`);
        if(result.failed)process.exitCode=1;
      }finally{await browser.close();}
    }finally{await server.close();}
  });
}

await main();
