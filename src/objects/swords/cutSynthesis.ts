import type {HIT_GRADES} from '../orbs/hitSynthesis';

export const CUT_CHOICES = [
  {cut:'sliceAir',label:'날 선 바람',url:'./audio/sfx/sword-slice-air.wav'},
  {cut:'sliceQuick',label:'짧은 연타 바람',url:'./audio/sfx/sword-slice-quick.wav'},
  {cut:'sliceMetal',label:'얇은 금속 잔향',url:'./audio/sfx/sword-slice-metal.wav'},
] as const;
export type CutSfx = typeof CUT_CHOICES[number]['cut'];
export type CutGrade = typeof HIT_GRADES[number];
export const DEFAULT_CUT_SFX = CUT_CHOICES[0].cut;
export const CUT_RATE = 44100;

export const readCutSfx = (value:unknown):CutSfx =>
  CUT_CHOICES.find(choice=>choice.cut===value)?.cut ?? DEFAULT_CUT_SFX;

export const cutChoiceLabel = (cut:CutSfx) =>
  CUT_CHOICES.find(choice=>choice.cut===cut)!.label;

export function stepCutChoice(cut:CutSfx,direction:number):{cutSfx:CutSfx}{
  const at=CUT_CHOICES.findIndex(choice=>choice.cut===cut);
  return {cutSfx:CUT_CHOICES[(at+Math.sign(direction)+CUT_CHOICES.length)%CUT_CHOICES.length].cut};
}

const gradeDb={PERFECT:0,GREAT:-2.09,GOOD:-5.07,WEAK:-8.34} as const;
const gradeRate={PERFECT:1,GREAT:.99,GOOD:.975,WEAK:.95} as const;
const amplitude=(db:number)=>10**(db/20);
export function sliceShape(grade:CutGrade,power:number,hand:'L'|'R',arc:boolean,random=Math.random()){
  const powerRate=.925+.15*Math.max(0,Math.min(1,power));
  const rate=powerRate*gradeRate[grade]*(1+(hand==='L'?-.03:.03)+(random*2-1)*.02);
  return {rate,level:amplitude(gradeDb[grade]-(arc?12:0))};
}

const tau=Math.PI*2;
const decay=(t:number,attack:number,tail:number)=>Math.min(1,t/attack)*Math.exp(-t/tail);

/** Deterministic sample normalization with a soft peak ceiling. */
function level(samples:Float32Array,rmsDb:number,peakDb:number){
  const target=amplitude(rmsDb),ceiling=amplitude(peakDb);
  let lo=0,hi=32;
  for(let pass=0;pass<14;pass++){
    const gain=(lo+hi)*.5;let sum=0;
    for(const s of samples)sum+=(ceiling*Math.tanh(s*gain))**2;
    if(sum/samples.length<target**2)lo=gain;else hi=gain;
  }
  const gain=(lo+hi)*.5;
  for(let i=0;i<samples.length;i++)samples[i]=ceiling*Math.tanh(samples[i]*gain);
  return samples;
}

export function synthesizeClang(){
  const length=.107;
  const samples=new Float32Array(Math.round(length*CUT_RATE));
  let seed=0x713a69f,low=0,high=0;
  for(let i=0;i<samples.length;i++){
    const t=i/CUT_RATE;
    seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;
    const white=(seed>>>0)/2147483648-1;
    high+=(white-high)*.25;
    low+=(high-low)*.08;
    const tone=(hz:number)=>Math.sin(tau*hz*t);
    const body=(.55*tone(227)+.25*tone(363)+.14*tone(639)+.10*tone(1047))*decay(t,.001,.020)
      +1.1*(high-low)*decay(t,.001,.012);
    samples[i]=body*Math.min(1,(length-t)/.014);
  }
  return level(samples,-23,-10);
}
