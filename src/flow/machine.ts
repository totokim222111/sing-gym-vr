export type FlowState = 'landing'|'entering'|'opening'|'setup'|'lobby'|'songIntro'|'loadError'|'countdown'|'playing'|'paused'|'finish'|'results'|'unlock'|'choices'|'summary'|'hiit'|'exit';
export type SetupStep = 'height'|'reach'|'ready'|'choice';
const edges:Record<FlowState,readonly FlowState[]> = {
  landing:['entering'], entering:['opening','lobby'], opening:['setup','lobby'],
  setup:['lobby','countdown'], lobby:['songIntro','setup','hiit'], songIntro:['setup','countdown','loadError','lobby'],
  loadError:['songIntro','lobby'], countdown:['playing','paused','lobby'], playing:['paused','finish','lobby'],
  paused:['playing','countdown','songIntro','lobby'], finish:['results','lobby'], results:['songIntro','lobby','unlock','choices'],
  unlock:['choices','lobby'], choices:['songIntro','summary','lobby'],summary:['lobby'],
  // The partner workout keeps its own clock. For everything else the game is busy.
  hiit:['lobby'],
  exit:['landing'],
};
export class FlowMachine {
  state:FlowState='landing';
  setup:SetupStep='height';
  private controller=new AbortController();
  private skipped=false;
  get signal(){return this.controller.signal;}
  get active(){return this.state!=='landing';}
  get phase(){
    switch(this.state){
      case 'setup': return this.setup==='choice'?'select':this.setup;
      case 'hiit':case 'songIntro':case 'loadError':case 'opening':case 'entering':case 'exit':case 'finish':return 'loading';
      case 'unlock':case 'choices':case 'summary':return 'results';
      case 'lobby':case 'landing':return 'select';
      default:return this.state;
    }
  }
  move(next:FlowState){
    if(next===this.state)return;
    if(!(next==='exit'&&this.active)&&!edges[this.state].includes(next))throw Error(`Invalid flow transition ${this.state} → ${next}`);
    this.controller.abort();
    this.controller=new AbortController();
    this.skipped=false;
    this.state=next;
  }
  skip(){
    if(!['opening','songIntro','results','finish'].includes(this.state))return false;
    this.skipped=true;
    return true;
  }
  get skipRequested(){return this.skipped;}
}

/** Only animation time is skippable. Resource readiness always gates the next state. */
export class Timeline {
  private job?:{start:number;seconds:number;paint:(progress:number)=>void;finish:()=>void;cancel:()=>void;skippable:boolean};
  constructor(readonly flow:FlowMachine,private clock=()=>performance.now()/1000){}
  step(seconds:number,paint:(progress:number)=>void,skippable=true){
    const signal=this.flow.signal;
    signal.throwIfAborted();
    this.job?.cancel();
    if(skippable&&this.flow.skipRequested){paint(1);return Promise.resolve();}
    return new Promise<void>((resolve,reject)=>{
      const abort=()=>{signal.removeEventListener('abort',abort);this.job=undefined;reject(signal.reason??new DOMException('Animation replaced','AbortError'));};
      signal.addEventListener('abort',abort,{once:true});
      this.job={start:this.clock(),seconds,paint,skippable,cancel:abort,finish:()=>{signal.removeEventListener('abort',abort);resolve();}};
      paint(0);
    });
  }
  cancel(){this.job?.cancel();}
  update(){
    const job=this.job;if(!job)return;
    const p=job.skippable&&this.flow.skipRequested?1:Math.min(1,(this.clock()-job.start)/Math.max(.001,job.seconds));
    job.paint(p);
    if(p>=1){this.job=undefined;job.finish();}
  }
}

