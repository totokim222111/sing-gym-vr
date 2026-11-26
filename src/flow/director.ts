import { FlowMachine,Timeline } from './machine';
import { FlowStage } from './stage';
import { timing as t } from './tuning';
import type { TransitionSound } from './sound';

export class Director {
  readonly timeline:Timeline;
  constructor(readonly flow:FlowMachine,readonly stage:FlowStage,private sound:()=>TransitionSound|undefined){this.timeline=new Timeline(flow);}
  fade(to:number,seconds=t.fade){
    const from=this.stage.opacity;
    return this.timeline.step(seconds,p=>this.stage.fade(from+(to-from)*p));
  }
  async opening(returning:boolean,greeting:()=>number=()=>0){
    const s=this.stage,duration=returning?t.returning:t.opening,shade=s.openingShade;
    s.clear();s.fade(shade);
    this.sound()?.play('rise');
    await this.timeline.step(duration*t.horizon,p=>s.line(p));
    this.sound()?.play('kick');
    await this.timeline.step(duration*(t.ignition-t.horizon),p=>s.progress(p,1,true));
    await this.timeline.step(duration*(t.logo-t.ignition),p=>s.particles(1-(1-p)**3,p));
    await this.timeline.step(duration*(t.greeting-t.logo),p=>{s.particles(1,Math.max(0,1-p*5));s.logo(Math.min(1,p*9,(1-p)*8),p);});
    const spoken=greeting();
    if(spoken){s.greet();await this.timeline.step(spoken,p=>s.cardFade(Math.min(1,p*7,(1-p)*7)));}
    s.cardFade(0);s.particles(0,0);s.holdBackdrop();
  }
  async closeMenu(fold:(p:number)=>void){
    this.sound()?.play('whoosh');
    await this.timeline.step(t.fold,p=>fold(1-p));
  }
  async reveal(retry=false){
    const s=this.stage;
    this.sound()?.play('rise');
    const shade=s.opacity,loading=s.loadingCard.root.visible;
    await this.timeline.step(retry?t.retryReveal:t.reveal,p=>{
      if(loading)s.loadingCard.fade(Math.max(0,1-p*4));
      s.cardFade(Math.min(1,p*5,(1-p)*3));s.fade(shade*(1-p));
    });
    s.clear();
  }
  async finish(){
    const s=this.stage;
    this.sound()?.play('kick');s.finishAt(0);
    await this.timeline.step(t.finish,p=>{
      s.fade(.66*Math.min(1,p*7)+.34*Math.max(0,(p-.85)/.15));
      s.progress(Math.min(1,p*2.5),1-.4*p,true);s.finishAt(p);
    });
    s.clear();s.fade(1);
  }
}

