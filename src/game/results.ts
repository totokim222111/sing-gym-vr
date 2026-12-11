import type { PlayChart as Chart, Profile,BodyKind } from './types';
import type { Grade } from './judge';
import { powerTier,type PowerCounts } from './punchPower';
import { DEFAULT_CALORIE_WEIGHT, type CalorieBreakdown, type MotionEnergy } from './motionEnergy';
export type MotionCalories = { calorieModel: 2; calorieBreakdown: CalorieBreakdown };
export type ResultRank='S'|'A'|'B'|'C'|'D';
export function resultRank(accuracy:number,missFraction:number):ResultRank{return accuracy>=90&&missFraction<=.02?'S':accuracy>=80&&missFraction<=.05?'A':accuracy>=65?'B':accuracy>=50?'C':'D';}
export class RunStats {
  score=0; combo=0; maxCombo=0; raw=0; speedSum=0; speedMax=0; punches=0;
  private cuts=0;private pre=0;private post=0;private center=0;
  swingScore(pre:number,post:number,center:number){this.cuts++;this.pre+=pre;this.post+=post;this.center+=center;}
  private swingSummary(){
    if(!this.cuts)return {};
    return {cutStats:{count:this.cuts,before:this.pre/this.cuts,after:this.post/this.cuts,center:this.center/this.cuts}};
  }
  private powerSum=0;private powerHits=0;private powerCounts:PowerCounts=[0,0,0,0,0,0];
  punchPower(value:number){this.powerSum+=value;this.powerHits++;this.powerCounts[powerTier(value)]++;}
  counts: Record<Grade,number>={PERFECT:0,GREAT:0,GOOD:0,WEAK:0,MISS:0};
  bodySuccess:Record<BodyKind,number>={squat:0,weave:0,step:0,guard:0};
  bodyAttempts:Record<BodyKind,number>={squat:0,weave:0,step:0,guard:0};
  squatHoldSeconds=0;bodyUnitTotal=0;private bodyTimes=new Float64Array(2048);private bodyWeights=new Float32Array(2048);private bodyEffort=new Float32Array(2048);private bodySize=0;
  body(kind:BodyKind,time:number,units:number,score:number,len=0){this.bodyAttempts[kind]++;if(score<0)return;this.bodySuccess[kind]++;if(kind==='squat')this.squatHoldSeconds+=len;this.bodyUnitTotal+=units;const i=this.bodySize++%2048;this.bodyTimes[i]=time;this.bodyWeights[i]=units;this.bodyEffort[i]=Math.max(.6,score/100);}
  // Actual swings (including swings at missed pads) feed the rolling 10s load.
  swingTimes = new Float64Array(4096); swingSpeeds = new Float32Array(4096); swings=0;
  swing(time: number,speed: number) {
    if(this.swings>=this.swingTimes.length) return -1;
    const index=this.swings;
    this.swingTimes[this.swings]=time; this.swingSpeeds[this.swings++]=speed;
    this.punches++; this.speedSum+=speed; this.speedMax=Math.max(this.speedMax,speed);
    return index;
  }
  updateSwing(index:number,speed:number) {const old=this.swingSpeeds[index];if(speed<=old)return;this.swingSpeeds[index]=speed;this.speedSum+=speed-old;this.speedMax=Math.max(this.speedMax,speed);}
  private loadCalories(profile: Profile, duration: number) {
    let kcal=0;
    for(let t=0;t<duration;t+=.1) {
      let units=0,speed=0;
      for(let i=0;i<this.swings;i++) if(this.swingTimes[i]>t-10 && this.swingTimes[i]<=t) { units++; speed+=this.swingSpeeds[i]; }
      let effortUnits=0;for(let i=0;i<Math.min(this.bodySize,2048);i++)if(this.bodyTimes[i]>t-10&&this.bodyTimes[i]<=t){units+=this.bodyWeights[i];effortUnits+=this.bodyWeights[i]*this.bodyEffort[i];}
      const effort=units?Math.max(.6,Math.min(1.25,(speed/profile.maxSpeed+effortUnits)/units)):.6;
      const met=Math.min(11,2.5+2.05*units/10)*effort;
      kcal+=met*3.5*(profile.weight||DEFAULT_CALORIE_WEIGHT)/200*(Math.min(.1,duration-t)/60);
    }
    return kcal;
  }
  result(chart: Chart, profile: Profile, duration: number, motion?: MotionEnergy) {
    const measurement: Partial<MotionCalories> = motion?.measured
      ? {calorieModel:2,calorieBreakdown:motion.breakdown(motion.elapsed)} : {};
    const kcal=motion?.measured ? motion.value(motion.elapsed) : this.loadCalories(profile,duration);
    const total=Object.values(this.counts).reduce((a,b)=>a+b,0);
    return {...this.swingSummary(),mode:chart.mode??'boxing' as const,songId:chart.songId,title:chart.title,difficulty:chart.difficulty.id,partial:duration<chart.duration-.1,rank:resultRank(total?this.raw/total:0,total?this.counts.MISS/total:1),bodySuccess:{...this.bodySuccess},bodyAttempts:{...this.bodyAttempts},squatHoldSeconds:this.squatHoldSeconds,bodyUnits:this.bodyUnitTotal,score:this.score,counts:{...this.counts},maxCombo:this.maxCombo,accuracy:total?this.raw/total:0,averageSpeed:this.punches?this.speedSum/this.punches:0,maxSpeed:this.speedMax,punches:this.punches,duration,calories:kcal,...measurement,estimated:true,weight:profile.weight||DEFAULT_CALORIE_WEIGHT,defaultWeight:!profile.weight,createdAt:new Date().toISOString(),averagePower:this.powerHits?this.powerSum/this.powerHits:0,powerCounts:[...this.powerCounts] as PowerCounts};
  }
}
export type RunResult = ReturnType<RunStats['result']>;
export type LastResult = Omit<RunResult,'mode'> & {mode?:RunResult['mode']} & {hitSummary?:string};

export function calorieShares(result: Pick<RunResult, 'calorieModel' | 'calorieBreakdown'>) {
  const breakdown = result.calorieBreakdown;
  if (result.calorieModel !== 2 || !breakdown) return '';
  const active = breakdown.arms + breakdown.legs + breakdown.move;
  if (active === 0) return '';
  const arms = Math.round(breakdown.arms / active * 100);
  const armsAndLegs = Math.round((breakdown.arms + breakdown.legs) / active * 100);
  return `팔 ${arms}% · 하체 ${armsAndLegs - arms}% · 몸 이동 ${100 - armsAndLegs}%`;
}
