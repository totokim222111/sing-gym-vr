import type {FxLevel} from '../game/events';

type Display={
  readonly frameRate?:number|null;
  readonly supportedFrameRates?:ArrayLike<number>|null;
  updateTargetFrameRate?:(hz:number)=>Promise<void>;
};

const minimumHz=72,windowMs=2000;
const levels:FxLevel[]=['low','mid','high'];

/** Observe only uninterrupted, visible XR gameplay. Nominal display rate is
 * not evidence of delivered frames. All adaptive choices are session-local. */
export class XrPacing {
  private display?:Display;
  private rates:number[]=[];
  private tried=new Set<number>();
  private last=-1;
  private rate=0;
  private elapsed=0;
  private late=0;
  private samples=0;
  private stressed=0;
  private stable=0;
  private intervals=new Uint32Array(1001);
  private count=0;
  private total=0;
  private spikes=0;
  private worst=0;
  private calls=0;
  private triangles=0;
  private scenery=0;
  private heaviest='';
  private level:FxLevel;
  private minimum:FxLevel;

  constructor(private preference:FxLevel,private notify:(value:FxLevel)=>void){
    this.level=this.minimum=preference;
  }
  get detail(){return this.level;}
  private select(level:FxLevel){
    this.level=level;
    if(levels.indexOf(level)<levels.indexOf(this.minimum))this.minimum=level;
    this.notify(level);
  }
  prefer(level:FxLevel){
    this.preference=level;
    this.select(level);
    this.interrupt();
  }
  private readHz(){
    const rate=this.display?.frameRate;
    return rate&&Number.isFinite(rate)&&rate>0?rate:0;
  }
  private request(hz:number){
    const device=this.display;
    if(!device?.updateTargetFrameRate||this.tried.has(hz))return false;
    this.tried.add(hz);
    // The runtime can refuse a target or keep its own rate. Never block
    // entry, assume acceptance, or retry the same target on every frame.
    try{void device.updateTargetFrameRate(hz).catch(()=>{});}
    catch{return false;}
    return true;
  }
  bind(session:Display){
    this.display=session;
    this.tried.clear();
    this.intervals.fill(0);this.count=this.total=this.spikes=this.worst=0;
    this.calls=this.triangles=this.scenery=0;this.heaviest='';
    this.minimum=this.preference;
    if(this.level!==this.preference)this.select(this.preference);
    this.rate=this.readHz();
    this.interrupt();
    this.rates=Array.from(session.supportedFrameRates??[])
      .filter(hz=>Number.isFinite(hz)&&hz>=minimumHz-.1).sort((a,b)=>a-b);
    if(this.rate&&this.rate<minimumHz-.1&&this.rates.length)this.request(this.rates[0]);
  }
  end(){
    this.display=undefined;this.interrupt();
    if(this.level!==this.preference)this.select(this.preference);
  }
  interrupt(){
    this.last=-1;this.stressed=this.stable=0;
    this.elapsed=this.samples=this.late=0;
  }
  observe(ms:number,active:boolean){
    if(!this.display||!active||!Number.isFinite(ms)){
      if(this.last>=0)this.interrupt();
      return;
    }
    const rate=this.readHz();
    if(this.rate!==rate||this.last>ms){this.interrupt();this.rate=rate;}
    const dt=this.last<0?0:ms-this.last;
    this.last=ms;
    if(dt<=0)return;
    this.intervals[Math.min(1000,Math.ceil(dt))]++;
    this.count++;this.total+=dt;
    if(dt>this.worst)this.worst=dt;
    if(dt>50)this.spikes++;
    // Without a nominal rate there is no way to tell 60 Hz from a slow 72 Hz session.
    if(!this.rate)return;
    this.elapsed+=dt;this.samples++;
    if(dt*this.rate>=1500)this.late++;
    if(this.elapsed<windowMs)return;
    const share=this.late/this.samples;
    this.stressed=share>=.08?this.stressed+1:0;
    this.stable=share<=.01?this.stable+1:0;
    this.elapsed=this.samples=this.late=0;
    if(this.stressed>=2){
      this.stressed=0;
      // Stay at or above the 72 Hz floor. A stable 90/120 Hz device is untouched.
      for(let i=this.rates.length-1;i>=0;i--){
        const target=this.rates[i];
        if(target<this.rate-.1&&this.request(target))return;
      }
      const level=levels.indexOf(this.level);
      if(level>0)this.select(levels[level-1]);
    }else if(this.stable>=6){
      this.stable=0;
      const level=levels.indexOf(this.level);
      if(level<levels.indexOf(this.preference))this.select(levels[level+1]);
    }
  }
  /** Three reports the sum of the two eye submissions. The per-view average
   * excludes the loading card, hidden warmups and the desktop mirror. */
  rendered(calls:number,triangles:number,scenery:number,venue:string,views:number){
    if(!this.display||views<1)return;
    this.calls=Math.max(this.calls,Math.ceil(calls/views));
    this.triangles=Math.max(this.triangles,Math.ceil(triangles/views));
    if(scenery/views>this.scenery){this.scenery=Math.ceil(scenery/views);this.heaviest=venue;}
  }
  snapshot(){
    let p95=0,seen=0;
    if(this.count)for(let i=0;i<this.intervals.length;i++){
      seen+=this.intervals[i];
      if(seen>=this.count*.95){p95=i;break;}
    }
    return {nominalHz:this.rate,requestedHz:[...this.tried],intervals:this.count,
      meanHz:this.total?Math.round(10000*this.count/this.total)/10:0,
      p95Ms:p95,peakMs:Math.round(this.worst*10)/10,over50ms:this.spikes,
      preference:this.preference,detail:this.level,minimumDetail:this.minimum,
      peakViewCalls:this.calls,peakViewTriangles:this.triangles,peakSceneryCalls:this.scenery,peakScenery:this.heaviest};
  }
}

export function xrReport(data:ReturnType<XrPacing['snapshot']>){
  if(!data.intervals)return '';
  const target=data.nominalHz?' · 마지막 주사율 '+Math.round(data.nominalHz)+' Hz':'';
  const load=data.peakViewCalls?' · 눈당 평균 최대 '+data.peakViewCalls+'콜 / '+data.peakViewTriangles+'삼각형'+
    (data.peakScenery?' · '+data.peakScenery+' 배경 '+data.peakSceneryCalls+'콜':''):'';
  return 'VR 플레이 평균 '+data.meanHz+' fps'+target+' · 프레임 간격 P95 '+data.p95Ms+' ms · 50 ms 초과 '+data.over50ms+'회'+load;
}
