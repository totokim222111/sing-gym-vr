import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import FFT from 'fft.js';
import {CUT_RATE,CUT_CHOICES,synthesizeClang} from '../src/objects/swords/cutSynthesis';
import {HIT_GRADES} from '../src/objects/orbs/hitSynthesis';

const output=path.resolve(process.argv[2]??'.local/review/sword-sfx');
const lines=['# 듀얼 소드 효과음','',
  '게임에서 쓰는 44.1 kHz 16비트 PCM 소스. 소드 타격음은 스테레오이며 표는 음량, 팬, 재생 속도, 리미터 적용 전 소스를 측정했다.',
  'dBFS의 RMS는 파일에 포함된 전체 샘플 기준이다. 스펙트럼 중심은 단측 파워 스펙트럼의 가중 평균이다.','',
  '| 파일 | 피크 (dBFS) | RMS (dBFS) | 스펙트럼 중심 (Hz) | 길이 (ms) |',
  '|---|---:|---:|---:|---:|'];
const boxLevels:number[][][]=[];
let rolls:{voice:string;peak:number;rms:number}[]=[];
if(process.argv[3]){
  const file=JSON.parse(await readFile(process.argv[3],'utf8'));
  boxLevels.push(...file.boxingAudio);
  rolls=file.cutRolls??[];
}
await mkdir(output,{recursive:true});
function spectrumCenter(pcm:Float32Array){
  const n=2**Math.ceil(Math.log2(pcm.length));
  const fft=new FFT(n),signal=new Float64Array(n),spectrum=fft.createComplexArray();
  signal.set(pcm);fft.realTransform(spectrum,signal);
  let weight=0,power=0;
  for(let i=1;i<n/2;i++){
    const square=spectrum[2*i]**2+spectrum[2*i+1]**2;power+=square;weight+=square*i;
  }
  return CUT_RATE*weight/(n*power);
}
async function saveClang(pcm:Float32Array){
  const wav=Buffer.alloc(44+pcm.length*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(CUT_RATE,24);wav.writeUInt32LE(CUT_RATE*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
  wav.write('data',36);wav.writeUInt32LE(pcm.length*2,40);
  let peak=0,sum=0;
  for(let i=0;i<pcm.length;i++){
    const sample=pcm[i];peak=Math.max(peak,Math.abs(sample));sum+=sample**2;
    wav.writeInt16LE(Math.round(sample*32767),44+2*i);
  }
  const row=[20*Math.log10(peak),10*Math.log10(sum/pcm.length),spectrumCenter(pcm),1000*pcm.length/CUT_RATE];
  lines.push('| clang.wav | '+row.map((n,i)=>n.toFixed(i===2?0:2)).join(' | ')+' |');
  await writeFile(path.join(output,'clang.wav'),wav);
}
for(const {label,url} of CUT_CHOICES){
  const wav=await readFile(path.join('public',url));
  let at=12;
  while(wav.toString('ascii',at,at+4)!=='data'&&at+8<wav.length){
    const size=wav.readUInt32LE(at+4);
    at+=8+size+(size%2);
  }
  if(at+8>=wav.length)throw Error(label+' WAV 데이터가 없습니다.');
  const frames=wav.readUInt32LE(at+4)/4,channels=[new Float32Array(frames),new Float32Array(frames)];
  let peak=0,energy=0;
  for(const [channel,samples] of channels.entries())for(let i=0;i<frames;i++){
    const value=wav.readInt16LE(at+8+i*4+channel*2)/32768;
    samples[i]=value;peak=Math.max(peak,Math.abs(value));energy+=value*value;
  }
  const center=channels.reduce((sum,pcm)=>sum+spectrumCenter(pcm),0)/channels.length;
  const row=[20*Math.log10(peak),10*Math.log10(energy/(frames*2)),center,1000*frames/CUT_RATE];
  lines.push('| '+label+' | '+row.map((n,i)=>n.toFixed(i===2?0:2)).join(' | ')+' |');
}
await saveClang(synthesizeClang());
if(boxLevels.length){
  lines.push('','## 복싱 비교','',
    '같은 브라우저에서 베이크한 기존 복싱 소스. 각 수치는 세 세트·세 라운드 합계의 dBFS 평균이다. 180 ms 창은 음 시작부터 계산했다.','',
    '| 판정 | 피크 | 복싱 전체 RMS | 복싱 첫 180 ms RMS |',
    '|---|---:|---:|---:|---:|');
  for(const [g,grade] of HIT_GRADES.entries()){
    const samples=boxLevels[g],average=(n:number)=>samples.reduce((sum,row)=>sum+row[n],0)/samples.length;
    lines.push('| '+grade+' | '+[average(0),average(1),average(2)].map(n=>n.toFixed(2)).join(' | ')+' |');
  }
}
if(rolls.length)lines.push('','## 초당 8회 연속 절삭','',
  '음량 100%, 양손 번갈아 팬 적용, POWER 100과 인게임 리미터를 사용한 스테레오 오프라인 측정이다.','',
  '| 세트 | 피크 (dBFS) | RMS (dBFS) |','|---|---:|---:|',
  ...rolls.map(row=>'| '+row.voice+' | '+row.peak.toFixed(2)+' | '+row.rms.toFixed(2)+' |'));
await writeFile(path.join(output,'levels.md'),lines.join('\n')+'\n');
