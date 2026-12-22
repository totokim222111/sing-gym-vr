import type {Grade} from '../game/judge';
import type {HapticPattern} from '../objects/types';

/** A strong click ends in a softer fall right behind it, as one blow. Two separate taps read as two hits. */
const TAIL=.42,TAIL_MS=28;
/** Two hits of one hand closer than this (s) are a run: short clicks keep a silence between them. */
const RUN_GAP=.20,RUN_MS=38;
/** Quiet kept after a hit or a wrong cut (s) before a softer cue may use the same controller. */
const REST=.045;

/**
 * Pulses of the two controllers. A pulse replaces the one still running on its controller, so hits start at
 * once and everything else (combo, energy, guard cues) waits for them or is dropped. Times are in seconds of
 * the game clock; `update` runs once per frame.
 */
export class HandHaptics {
  private last=new Float64Array(2).fill(-10);private until=new Float64Array(2).fill(-10);private busy=new Float64Array(2).fill(-10);
  private strength=new Float32Array(2);
  // The part of a pattern that follows its first pulse.
  private nextAt=new Float64Array(2).fill(-1);private nextStrength=new Float32Array(2);private nextMs=new Uint16Array(2);
  private at=new Float64Array(16).fill(-1);private hand=new Uint8Array(16);private power=new Float32Array(16);private ms=new Uint16Array(16);
  private cursor=0;
  constructor(private readonly send:(hand:number,strength:number,ms:number)=>void){}
  hit(h:number,{strength,duration}:Pick<HapticPattern,'strength'|'duration'>,now:number){
    const run=now-this.last[h]<RUN_GAP;
    // One stroke through a stack: the later, weaker note must not soften the click that is still running.
    if(now<this.until[h])strength=Math.max(strength,this.strength[h]);
    const ms=run?Math.min(duration,RUN_MS):duration,tail=!run&&strength>.6;
    this.last[h]=now;this.strength[h]=strength;this.until[h]=now+ms/1000;
    this.nextAt[h]=tail?this.until[h]:-1;this.nextStrength[h]=strength*TAIL;this.nextMs[h]=TAIL_MS;
    this.busy[h]=this.until[h]+(tail?TAIL_MS/1000:0)+REST;
    this.send(h,strength,ms);
  }
  /** Wrong hand or direction: two dry ticks, unlike any hit. */
  wrong(h:number,{strength,duration,gap=0}:Pick<HapticPattern,'strength'|'duration'|'gap'>,now:number){
    this.nextAt[h]=now+(duration+gap)/1000;this.nextStrength[h]=strength;this.nextMs[h]=duration;
    this.busy[h]=this.nextAt[h]+duration/1000+REST;
    this.send(h,strength,duration);
  }
  queue(h:number,strength:number,ms:number,at:number){
    const i=this.cursor++%16;this.at[i]=at;this.hand[i]=h;this.power[i]=strength;this.ms[i]=ms;
  }
  update(now:number){
    for(let h=0;h<2;h++)if(this.nextAt[h]>=0&&now>=this.nextAt[h]-.001){this.nextAt[h]=-1;this.send(h,this.nextStrength[h],this.nextMs[h]);}
    for(let i=0;i<16;i++)if(this.at[i]>=0&&now>=this.at[i]){
      this.at[i]=-1;if(now>=this.busy[this.hand[i]])this.send(this.hand[i],this.power[i],this.ms[i]);
    }
  }
  /** Ends the running patterns (a pause); `all` also drops the waiting cues. */
  clear(all=true){this.nextAt.fill(-1);this.busy.fill(-10);this.until.fill(-10);this.last.fill(-10);if(all)this.at.fill(-1);}
}

const timing:Record<Grade,number>={PERFECT:1,GREAT:.96,GOOD:.88,WEAK:.78,MISS:0};
const punch={strength:0,duration:0};
/** A punch is felt as hard as it was thrown: `power` is its POWER share (0 to 1). Reuses one record. */
export function punchPulse(power:number,grade:Grade){
  const force=Math.min(1,Math.max(0,power)/.6);
  punch.strength=(.60+.40*force)*timing[grade];
  // Whole frames at 72 Hz, so the fall starts as the click ends.
  punch.duration=force<.25?27:force<.60?41:force<.95?55:69;
  return punch;
}
