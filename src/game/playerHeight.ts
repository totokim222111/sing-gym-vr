export const DUCK_DEPTHS=['shallow','normal','deep'] as const;
export type DuckDepth=typeof DUCK_DEPTHS[number];
export const DUCK_LABELS={shallow:'얕게',normal:'보통',deep:'깊게'} satisfies Record<DuckDepth,string>;
export const EYE_ALIGNMENT_SECONDS=.5;
export const PRE_COUNTDOWN_SECONDS=3;

export function readDuckDepth(value:unknown):DuckDepth{
  return value==='shallow'||value==='deep'?value:'normal';
}
export const fallbackEye=(height:number)=>.936*height;
export const shoulderHeight=(eye:number)=>.875*eye;
export const standingEye=(sample:number,calibratedHeight:number)=>
  calibratedHeight>0?Math.max(sample,fallbackEye(calibratedHeight)-.08):sample;

export class EyeSamples {
  private heights=new Float64Array(512);
  private times=new Float64Array(512);
  private sorted=new Float64Array(512);
  private count=0;
  private cursor=0;
  clear(){this.count=this.cursor=0;}
  add(height:number,time=0){
    if(!Number.isFinite(height)||height<.50||height>2.30)return;
    this.heights[this.cursor]=height;this.times[this.cursor]=time;
    this.cursor=(this.cursor+1)%this.heights.length;this.count=Math.min(this.count+1,this.heights.length);
  }
  percentile(fallback:number,fraction=.9,since=-Infinity){
    let size=0;
    for(let i=0;i<this.count;i++)if(this.times[i]>=since)this.sorted[size++]=this.heights[i];
    if(!size)return fallback;
    const sample=this.sorted.subarray(0,size).sort(),rank=(size-1)*fraction;
    const lower=Math.floor(rank),upper=Math.ceil(rank);
    return sample[lower]+(sample[upper]-sample[lower])*(rank-lower);
  }
  median(fallback:number){return this.percentile(fallback,.5);}
}
