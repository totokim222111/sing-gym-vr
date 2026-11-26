import * as T from 'three';
import type { GameUI,UiContext } from '../types';
import { currentCoach } from '../../flow/coachSelection';
import { coachNames,coachProfile,type RigCoachId } from '../../coach/rig/selection';
import { Portrait } from '../../coach/rig/portrait';
import { RigAnimator } from '../../coach/rig/animator';
import { RigReactions } from '../../coach/rig/reactions';
import { glassBob, glassDepth, glassIntro } from '../glass';
import type { FxLevel,StateEvent,HitEvent,GamePhase } from '../../game/events';
import type { LastResult } from '../../game/results';
import type { VoiceCaption } from '../../coach/voice/director';
import { animateVoice, voiceExpression } from '../../coach/voice/rig';
import { C,ScreenAtlas } from './atlas';
import { QuadBatch,RollingNumber,frame,screenUniforms } from './graphics';
import type { Frame } from './graphics';
import { coachCallLayout, callHeight, callWidth, playCall, playCallHeight, playCallVideoHeight, scoreColumn, setCallFrame, videoHeight } from './callPlacement';
import { ScoreFlights } from './flights';
import { ScreenParticles } from './particles';
import { ScreenAudio } from './audio';
import { coachBubbleText,resultBubbleText,wrapSpeech } from './speech';
import type { SpeechLine } from './speech';

export const meta={id:'screen',title:'스크린',description:'공간에 떠 있는 AR 글래스 HUD'};
const TAU=Math.PI*2;
const noise=(n:number)=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v);};
const stageColors=[C.cream,C.yellow,C.mint,C.coral,C.gold];
const goDiscSize=(label:string)=>label==='GO!'?1.62:1.26;
const openAt=(age:number)=>.025+.975*T.MathUtils.smoothstep(age,0,glassIntro);
const glassOpacity={score:.67,power:.68,speech:.70,combo:.67,note:.67,large:.67,chip:.68};

/** World-space screens, no DOM overlay, camera changes, lights or post-processing. */
export class ScreenUI implements GameUI {
  readonly id='screen';readonly root:T.Group;readonly ready:Promise<void>;
  readonly flights=new ScoreFlights();readonly atlas:ScreenAtlas;readonly uniforms=screenUniforms();readonly batch:QuadBatch;readonly particles:ScreenParticles;
  private coach:RigCoachId;
  private portrait:Portrait;private actor:RigAnimator;private reactions:RigReactions;
  private spoken?:VoiceCaption;
  private audio=new ScreenAudio();private off:(()=>unknown)[]=[];private loaded=false;private disposed=false;
  private left=frame();private right=frame();private middle=frame();private ribbon=frame();
  private menuResult=false;
  private phaseAt=-100;private panelAt=-100;private comboGlassAt=-100;
  private judgementAt=-100;private judgement:HitEvent['grade']='PERFECT';
  private fx:FxLevel;private phase:GamePhase='select';private eye:number;private time=0;private energy=0;private combo=0;private breakCombo=0;private multiplier=1;private progress=0;private nextProgress=0;
  private score=new RollingNumber(7);private powerNumber=new RollingNumber(3);private resultNumber=new RollingNumber(7);
  private calories=new RollingNumber(6,1);
  /** Song time left; hidden until a state carries it (-1). */
  private clock=new RollingNumber(4,0,true);private remaining=-1;
  private hitAt=-100;private scoreAt=-100;private comboAt=-100;private breakAt=-100;private energyAt=-100;private powerAt=-100;private maxAt=-100;private bubbleAt=-100;private bannerAt=-100;private countAt=-100;private resultAt=-100;private failureAt=-100;
  private popupAt=-100;private popupPoints=0;private popupScale=1;
  private power=0;private peak=0;private peakAt=-100;private speed=0;private expression='deadpan';private speech='';private banner='';private countdown='3';private panelText='곡을 고르고 시작하세요.';private panelVisible=true;
  private result?:LastResult;private unlock=()=>this.audio.unlock();
  private speechLines:SpeechLine[]=[];private resultLeft:string[][]=[];private resultRight:string[][]=[];
  constructor({root,events,fx,eye,coach=currentCoach(),legacyCoachArt=true}:UiContext){
    this.coach=coach;this.portrait=new Portrait(coach);this.atlas=new ScreenAtlas(legacyCoachArt);
    this.actor=new RigAnimator(coachProfile(coach));this.reactions=new RigReactions(this.actor);
    this.root=root;root.name='ui-screen';this.fx=fx;this.eye=eye;this.batch=new QuadBatch(root,this.atlas,this.uniforms);this.particles=new ScreenParticles(root);root.add(this.portrait.mesh);
    this.score.reset();this.powerNumber.reset();this.resultNumber.reset();this.calories.reset();this.place();
    this.off.push(
      events.on('reset',()=>this.reset()),events.on('state',s=>this.state(s)),events.on('hit',h=>this.hit(h)),
      events.on('fx',v=>{this.fx=v.value;}),events.on('layout',v=>{this.eye=v.eye;this.place();}),
      events.on('phase',v=>{if(this.phase!==v.value&&!(this.phase==='countdown'&&v.value==='playing'))this.phaseAt=v.time;this.phase=v.value;if(v.value!=='results')this.result=undefined;else if(!this.result)this.reactions.play('finish',v.time);if(v.value==='playing'||v.value==='countdown')this.panelVisible=false;}),
      events.on('panel',v=>{if(v.visible&&(!this.panelVisible||this.phaseAt>this.panelAt))this.panelAt=this.time;this.panelText=v.text;this.panelVisible=v.visible;}),
      events.on('bodyWarning',w=>this.reactions.warning(w)),
      events.on('miss',v=>{this.failureAt=v.time;}),
      events.on('comboBreak',v=>{this.reactions.play('shock',v.time);this.breakCombo=v.combo;this.breakAt=this.failureAt=v.time;this.audio.play('break');}),
      events.on('energy',v=>this.energyChange(v.level,v.previous,v.time)),
      events.on('countdown',v=>{this.reactions.play('count',v.time);this.countdown=v.value>0?String(v.value):'GO!';this.countAt=v.external?-100:v.time;this.audio.play(v.value>0?'count':'go');}),
      events.on('results',v=>{this.menuResult=!!v.menu;this.showResults(v.result,v.time);}),
    );
    document.addEventListener('pointerdown',this.unlock,{once:true});document.addEventListener('keydown',this.unlock,{once:true});
    this.ready=Promise.all([this.atlas.ready,this.portrait.ready]).then(()=>{if(!this.disposed){this.loaded=true;this.layoutSpeech();this.update(this.time,0);}});
  }
  setCoach(id:RigCoachId){
    if(this.coach===id)return;
    this.coach=id;this.portrait.dispose();this.portrait=new Portrait(id);this.root.add(this.portrait.mesh);
    this.actor=new RigAnimator(coachProfile(id));this.reactions=new RigReactions(this.actor);
    return this.portrait.ready;
  }
  get displayedScore(){return this.flights.displayed;}
  private place(){
    Object.assign(this.left,frame(-2.4,this.eye+.2,-5,Math.atan2(2.4,5)));
    Object.assign(this.right,frame(2.4,this.eye+.2,-5,-Math.atan2(2.4,5)));
    Object.assign(this.middle,frame(0,this.eye+.1,-4.2));Object.assign(this.ribbon,frame(0,this.eye+2.05,-6));
    this.left.radius=10;this.right.radius=10;this.middle.radius=12;this.ribbon.radius=12;
  }
  showVoice(caption:VoiceCaption,time:number){
    this.spoken=caption;
    animateVoice(this.actor,caption,time);
    this.speech=caption.text.normalize('NFC');if(this.loaded)this.layoutSpeech();
    this.bubbleAt=time;this.expression=voiceExpression(caption);
  }
  private layoutSpeech(){
    const style=this.phase==='results'?resultBubbleText:coachBubbleText;
    const playing=this.phase==='playing'||this.phase==='countdown';
    const width=playing?scoreColumn.width-2*playCall.padding:style.width;
    const height=playing?playCall.textHeight:style.height;
    this.speechLines=wrapSpeech(this.speech,width,line=>this.textWidth(line,height));
  }
  private state(s:StateEvent){
    this.progress=s.progress;this.nextProgress=s.nextMultiplier;this.multiplier=s.multiplier;this.energy=s.energy;
    this.calories.set(s.calories??0,this.time);
    if(s.remaining!==undefined){
      const places=s.remaining>599?5:4;if(places!==this.clock.places)this.clock=new RollingNumber(places,0,true);
      this.remaining=s.remaining;this.clock.set(s.remaining,this.time,this.phase==='playing');
    }
    if(s.combo!==this.combo){
      this.comboAt=this.hitAt>-99?this.hitAt:this.time;
      if(this.combo<5&&s.combo>=5)this.comboGlassAt=this.comboAt;
      this.combo=s.combo;
    }
  }
  private hit(h:HitEvent){
    this.reactions.hit(h);this.hitAt=h.time;this.judgementAt=h.time;this.judgement=h.grade;if(h.grade==='MISS'){this.failureAt=h.time;return;}
    const hand=h.noteKind==='punch'?(h.hand==='L'?0:1):2,tint=hand===0?C.mint:hand===1?C.coral:C.yellow,n=h.grade==='PERFECT'?6:h.grade==='GREAT'?5:3;
    this.flights.launch(h.score,h.points,h.x,h.y,h.z,hand,n,h.time);
    this.popupAt=h.time;this.popupPoints=h.points;this.popupScale=h.grade==='PERFECT'?1.16:h.grade==='GREAT'?1.06:1;
    if(this.fx!=='low'){
      const x=scoreColumn.x,y=.25,z=.05,co=Math.cos(this.left.ry),si=Math.sin(this.left.ry);
      const tx=this.left.x+x*co+z*si,ty=this.left.y+y,tz=this.left.z-x*si+z*co;
      for(let j=0;j<n;j++)this.particles.put(h.time,.45,h.x,h.y,h.z,tx,ty,tz,(noise(j+h.index*9)-.5)*1.1,.6+noise(j+2)*.8,(noise(j+4)-.5)*.4,tint,.055+j%2*.015);
    }
    if(h.noteKind!=='punch')return;
    this.power=Math.min(1,Math.max(0,h.power));this.powerAt=h.time;this.speed=h.speed;this.powerNumber.set(this.power*100,h.time);
    if(h.time-this.peakAt>1.5||this.power>=this.peak){this.peak=this.power;this.peakAt=h.time;}
    if(this.power>=1){this.maxAt=h.time;this.audio.play('max');}
  }
  private energyChange(level:number,previous:number,time:number){
    this.energy=level;this.energyAt=level>previous?time:-100;
    if(level>previous){this.reactions.play('cheer',time);this.milestone(level===4?'FEVER!':level===3?'×3!':level===2?'25 COMBO!':'×1.5!',time);}
  }
  private milestone(text:string,time:number){
    this.banner=text;this.bannerAt=time;this.audio.play('milestone');
    if(this.fx!=='low')this.particles.fireworks(time,this.eye,this.fx==='high'?5:2);
  }
  private showResults(result:LastResult,time:number){
    // Results payloads may be reused by the sender. Consume all values here.
    this.result={...result,counts:{...result.counts},bodySuccess:{...result.bodySuccess},bodyAttempts:{...result.bodyAttempts}};
    const b=result.bodySuccess??{squat:0,weave:0,step:0,guard:0};
    this.resultLeft=[['최대 콤보',String(result.maxCombo)],['정확도',`${result.accuracy.toFixed(1)}%`],['펀치',`${result.punches}회`],['스쿼트',`${b.squat}회·${(result.squatHoldSeconds??0).toFixed(1)}초`],['위빙',`${b.weave}회`],['스텝',`${b.step}회`],['가드',`${b.guard}타`],['운동 시간',`${Math.round(result.duration)}초`]];
    this.resultRight=[['PERFECT',String(result.counts.PERFECT)],['GREAT',String(result.counts.GREAT)],['GOOD',String(result.counts.GOOD)],['WEAK',String(result.counts.WEAK)],['MISS',String(result.counts.MISS)],['평균 속도',`${result.averageSpeed.toFixed(1)} m/s`],['최고 속도',`${result.maxSpeed.toFixed(1)} m/s`],['추정치',`${result.calories.toFixed(1)} kcal`]];
    this.reactions.play('finish',time);this.phase='results';this.resultAt=time;this.resultNumber.reset();this.audio.play('results');
    if(!this.menuResult&&(result.rank==='S'||result.rank==='A')&&this.fx!=='low'){
      this.particles.fireworks(time+.15,this.eye,this.fx==='high'?5:2);
      this.particles.confetti(time+.2,this.eye);
    }
  }
  private reset(){
    this.spoken=undefined;this.speech='';this.speechLines=[];
    this.reactions.reset();this.expression='deadpan';this.flights.reset();this.particles.reset();this.score.reset();this.powerNumber.reset();this.resultNumber.reset();this.calories.reset();this.clock.reset();this.remaining=-1;
    this.combo=this.energy=this.power=this.peak=this.speed=this.progress=this.nextProgress=0;this.multiplier=1;this.result=undefined;
    this.hitAt=this.scoreAt=this.comboAt=this.breakAt=this.energyAt=this.powerAt=this.maxAt=this.bubbleAt=this.bannerAt=this.countAt=this.resultAt=this.failureAt=this.popupAt=this.peakAt=-100;
    this.judgementAt=this.comboGlassAt=-100;
    this.left.scale=this.right.scale=1;
  }
  private quad(f:Frame,x:number,y:number,z:number,w:number,h:number,key='white',tint:string=C.cream,kind=0,birth=-100,a=0,b=0,alpha=1,rotation=0){this.batch.quad(f,x,y,z,w,h,this.atlas.get(key),tint,key.includes('/')?13:kind,birth,a,b,alpha,rotation);}
  private textWidth(text:string,height:number){
    let width=0;
    for(const ch of text)width+=height*this.atlas.get(ch).aspect*.88;
    return width;
  }
  private text(f:Frame,text:string,x:number,y:number,h:number,tint:string=C.cream,maxWidth=Infinity,z=.006,rotation=0,birth=-100,typewriter=false,shine=false,opacity=1,typewriterOffset=0){
    let width=this.textWidth(text,h);
    const scale=Math.min(1,maxWidth/Math.max(.001,width));h*=scale;width*=scale;let at=-width/2;
    const co=Math.cos(rotation),si=Math.sin(rotation);
    let i=0;
    for(const ch of text){const tile=this.atlas.get(ch),w=h*tile.aspect*.88;
      if(ch!==' ')this.batch.quad(f,x+(at+w*.5)*co,y+(at+w*.5)*si,z,w*1.18,h,tile,tint,0,birth,0,0,opacity,rotation,tile,0,typewriter?((typewriterOffset+i)/Math.max(1,this.speech.length))*.25:0,shine?1:0);at+=w;
      i+=ch.length;
    }
  }
  private lines(text:string,maxChars=12){
    const lines:string[]=[];for(const line of text.split('\n')){let rest=line;while(rest.length>maxChars){let split=rest.lastIndexOf(' ',maxChars);if(split<maxChars*.45)split=maxChars;lines.push(rest.slice(0,split));rest=rest.slice(split).trimStart();}lines.push(rest);}return lines;
  }
  private panel(f:Frame,x:number,y:number,w:number,h:number,opacity:number,role=0,opening=f.open){
    this.quad(f,x,y,0,w,h,'white',C.cream,1,-100,role,opening,opacity);
  }
  private disc(f:Frame,x:number,y:number,z:number,size:number,opacity:number){
    this.quad(f,x,y,z,size,size,'white',C.cream,15,-100,4,f.open,opacity);
  }
  private roll(f:Frame,n:RollingNumber,x:number,y:number,h:number,width:number,tint:string=C.cream,flash=false){
    const step=width/n.places;
    for(let i=0;i<n.places;i++){
      const current=n.value[i]??'0',previous=n.previous[i]??current,delay=(n.places-i-1)*.02;
      if(current===' '&&(previous===' '||this.time-n.at>.12+delay))continue;
      this.batch.quad(f,x+(i-(n.places-1)/2)*step,y,.008,step*1.08,h,this.atlas.get(current),tint,current===previous?0:2,n.at,flash?2:0,0,1,0,this.atlas.get(previous),delay,0,1);
    }
  }
  private leftScreen(time:number){
    const f=this.left,scoreAge=time-this.scoreAt,energyAge=time-this.energyAt,tone=stageColors[this.energy];
    const playing=this.phase==='playing',active=playing||this.phase==='countdown',column=scoreColumn;
    f.y=this.eye+(active?column.eyeOffset:.2)+glassBob(time);f.scale=1+(scoreAge>=0&&scoreAge<.24?.05*Math.sin(scoreAge/.24*Math.PI):0);
    this.panel(f,column.x,.25,column.width,.68,glassOpacity.score,1);this.text(f,'SCORE',-.65,.43,.145,C.cream,.5);this.roll(f,this.score,column.x,.19,.39,1.53,C.cream,true);
    if(playing){
      this.panel(f,column.x,column.caloriesY,column.width,.20,glassOpacity.chip,5);
      this.quad(f,-.72,column.caloriesY,.008,.155,.18,'white',C.coral,14);
      this.roll(f,this.calories,.11,column.caloriesY,.175,.60);
      this.text(f,'kcal',.59,column.caloriesY,.145,C.lavender,.23);
    }
    const clock=active&&this.remaining>=0;
    if(clock){
      // Song time left, just above the score panel and clear of the multiplier disc on the right.
      const y=.73,step=.105;
      this.panel(f,-.22,y,1.23,.20,glassOpacity.chip,5);
      this.text(f,'남은 시간',-.50,y,.12,C.lavender,.52);
      this.roll(f,this.clock,.14,y,.175,step*this.clock.places,this.remaining<=10?C.coral:C.cream);
    }
    // Put the multiplier above the score edge without obscuring the digits.
    const spin=energyAge>=0&&energyAge<.5?TAU*(1-Math.pow(1-energyAge/.5,3)):0,pop=energyAge>=0&&energyAge<.45?1+.4*Math.sin(energyAge/.45*Math.PI):1;
    this.disc(f,.69,.77,.015,.40*pop,glassOpacity.chip);
    this.text(f,`×${this.multiplier}`,.69,.77,.19*pop,C.cream,.39*pop,.054,spin,-100,false,this.energy===4);
    this.quad(f,.69,.77,.053,.47*pop,.47*pop,'white',tone,4,-100,1,.017);
    if(this.fx!=='low'&&energyAge>=0&&energyAge<.45)for(let i=0;i<5;i++){const a=i*TAU/5,r=.23+energyAge*.2;this.quad(f,.69+Math.cos(a)*r,.77+Math.sin(a)*r,.05,.07,.07,'white',tone,11,-100,0,0,1-energyAge/.45,a);}
    const pa=time-this.popupAt;
    if(pa>=0&&pa<.65){
      const rise=1-Math.pow(1-Math.min(1,pa/.18),3),visibility=Math.min(1,(.65-pa)/.20);
      const y=(clock?1.0:.88)+pa*.32;
      this.panel(f,.05,y,1.03,.26*openAt(pa),glassOpacity.chip*visibility,5,openAt(pa));
      this.text(f,`+${this.popupPoints}`,.05,y,.215*this.popupScale*rise,C.cream,.84,.008,0,-100,false,true,visibility);
    }
    const {lobby,distance}=coachCallLayout,call=this.callFrame;
    if(active)this.callWindow(f,column.x,column.callTop,1);
    else{
      setCallFrame(call,f,this.eye,distance);
      this.callWindow(call,this.batch.narrowXR?lobby.narrowX:lobby.x,Math.max(lobby.y,(.15-call.y)/distance+callHeight*lobby.size/2),lobby.size);
    }
  }
  private readonly caption={frame:frame(),x:0,y:0,size:1};
  private readonly callFrame=frame();
  private showCaption=false;
  private callWindow(f:Frame,x:number,y:number,size:number){
    this.showCaption=true;
    Object.assign(this.caption.frame,f);
    this.caption.x=x;this.caption.y=y;this.caption.size=size;
  }
  private callPortrait(f:Frame,x:number,y:number,width:number,video:number){
    if(this.portrait.status==='ready'){
      this.portrait.frameCall(width,video);
      const mesh=this.portrait.mesh,angle=f.ry;
      const z=(glassDepth(x,f.radius)+.014)*f.scale,xx=x*f.scale;
      mesh.position.set(f.x+xx*Math.cos(angle)+z*Math.sin(angle),f.y+y*f.scale*f.open,f.z-xx*Math.sin(angle)+z*Math.cos(angle));
      mesh.rotation.y=angle;mesh.scale.set(video*f.scale,video*f.scale*f.open,1);
      mesh.visible=true;
    }else if(this.atlas.tiles.has(`expr/${this.expression}`)){
      this.quad(f,x,y,.01,.75*video,.75*video,`expr/${this.expression}`,'#ffffff');
    }
  }
  private playCall(f:Frame,x:number,top:number){
    const age=this.time-this.bubbleAt,duration=this.spoken?.duration??0;
    const lines=age>=0&&age<duration?this.speechLines:[];
    const height=playCallHeight(lines.length),width=scoreColumn.width;
    const video=playCallVideoHeight(lines.length);
    const opacity=Math.max(0,Math.min(1,(duration-age)/.14));
    const headerY=top-playCall.header/2;
    const videoY=top-playCall.header-video/2;
    const captionTop=videoY-video/2-playCall.padding/2;
    this.panel(f,x,top-height/2,width,height,.83,0);
    this.callPortrait(f,x,videoY,width-.07,video);
    this.quad(f,x-.69,headerY,.025,.052,.052,'white',C.mint,16);
    this.text(f,coachNames[this.coach],x-.39,headerY,.155,C.cream,.47,.026);
    if(lines.length){
      this.quad(f,x,captionTop,.025,width-2*playCall.padding,.012,'white',C.edge,17,-100,0,0,.47);
      lines.forEach((line,i)=>this.text(f,line.text,x,captionTop-playCall.captionHeight*(i+.61),
        playCall.textHeight,C.cream,width-2*playCall.padding,.027,0,this.bubbleAt,true,false,opacity,line.offset));
    }
  }
  private callCaption(){
    if(!this.showCaption)return;
    const {frame:f,x,y,size}=this.caption,width=callWidth*size,video=videoHeight*size;
    this.batch.beginCaption();
    if(this.phase==='playing'||this.phase==='countdown'){
      this.playCall(f,x,y);return;
    }
    this.panel(f,x,y,width,callHeight*size,.83,0);
    this.callPortrait(f,x,y+.018*size,width-.036*size,video);
    const capY=y+.552*size,footY=y-.539*size;
    this.quad(f,x-width*.315,capY,.025,.042*size,.042*size,'white',C.mint,16);
    this.text(f,'LIVE',x-width*.133,capY,.108*size,C.cream,.24*size,.026);
    this.text(f,coachNames[this.coach],x-width*.115,footY,.151*size,C.cream,.46*size,.026);
    const level=this.actor.level;
    if(level>0)for(let i=0;i<4;i++){
      const h=(.026+level*(.032+.048*Math.abs(Math.sin(this.time*14+i*1.2))))*size;
      this.quad(f,x+(.154+i*.040)*size,footY,.026,.024*size,h,'white',C.mint);
    }
    const lines=this.speechLines;
    if(!lines.length)return;
    if(this.phase==='results'){
      const result=this.result?coachCallLayout.result:coachCallLayout.menuResult;
      const gap=this.result ? .22 : .21,sy=result.speechY;
      const height=this.result ? Math.max(.55,lines.length*gap+.13) : Math.max(.59,lines.length*gap+.16);
      this.panel(f,x,sy,1.70,height,glassOpacity.speech,3);
      lines.forEach((line,i)=>this.text(f,line.text,x,sy+((lines.length-1)/2-i)*gap,resultBubbleText.height,C.cream,resultBubbleText.width,.008,0,this.bubbleAt,!!this.result,false,1,line.offset));
    }else{
      const age=this.time-this.bubbleAt;
      const duration=this.spoken?.duration??0;
      if(age<0||age>=duration)return;
      const gap=.25;
      const s=Math.max(.01,openAt(age))*Math.min(1,(duration-age)/.14),height=Math.max(.59,lines.length*gap+.16);
      const speech=coachCallLayout.sideSpeech;
      const sy=y+speech.y-(height-.59)/2,tx=x+speech.x;
      this.panel(f,tx,sy,speech.width,height*s,glassOpacity.speech,3,s);
      lines.forEach((line,i)=>this.text(f,line.text,tx,sy+((lines.length-1)/2-i)*gap*s,coachBubbleText.height*s,C.cream,Math.min(coachBubbleText.width,speech.width-.14),.008,0,this.bubbleAt,true,false,1,line.offset));
    }
  }
  private rightScreen(time:number){
    const f=this.right,tone=stageColors[this.energy],ca=time-this.comboAt,ba=time-this.breakAt;f.y=this.eye+.2+glassBob(time+.45);f.scale=1;
    const comboX=-.22,comboY=.28;
    if(this.combo>=5||ba>=0&&ba<.5){
      const reveal=openAt(time-this.comboGlassAt);
      const opening=f.open;
      f.open*=reveal;
      this.panel(f,comboX,.12,1.45,1.14,glassOpacity.combo,4);
      if(ba>=0&&ba<.5){
        const value=String(this.breakCombo),h=.68,w=Math.min(1.34,value.length*.38),step=w/value.length;
        for(let j=0;j<4;j++)for(let i=0;i<value.length;i++)this.batch.quad(f,comboX+(i-(value.length-1)/2)*step+(j-1.5)*ba*.22,comboY-ba*ba*2.6+(j%2?1:-1)*ba*.10,.005,step*1.15,h,this.atlas.get(value[i]),C.cream,9,this.breakAt,j,0,Math.min(1,(.5-ba)/.15),(j-1.5)*ba*.20);
      }else{
        if(this.energy>=2&&this.fx!=='low'){
          if(this.energy===4)this.quad(f,comboX,comboY+.12,-.05,1.58,1.58,'white',C.gold,6,-100,0,0,.85);
          this.quad(f,comboX,comboY+.24,-.048,1.62,this.energy===4?1.52:this.energy===3?1.38:1.18,'white',tone,3);
        }
        const pop=ca>=0&&ca<.23?1+.25*Math.sin(ca/.23*Math.PI):1,tilt=ca>=0&&ca<.23?Math.sin(ca/.23*Math.PI)*.07*(this.combo%2?1:-1):0;
        this.text(f,String(this.combo),comboX,comboY,.68*pop,C.cream,1.37,.006,tilt,-100,false,true);
        if(this.fx!=='low'&&this.energy>=1)for(let i=0;i<(this.energy>=3?4:3);i++){
          const a=time*.65+i*TAU/4,x=comboX+Math.cos(a)*.71,y=comboY+.12+Math.sin(a)*.52;
          this.quad(f,x,y,.008,this.energy>=3?.13:.12,this.energy>=3?.23:.12,'white',tone,this.energy>=3?12:11,-100,0,0,.8+Math.sin(time*8+i)*.2,Math.sin(time*2+i)*.4);
        }
      }
      this.text(f,'COMBO',comboX,-.17,.19,C.cream,1.05);
      f.open=opening;
    }
    if(this.phase==='playing'||this.phase==='countdown'){
      for(let i=0;i<4;i++){
        const ea=time-this.energyAt,on=i<this.energy,pop=on&&ea>=0&&ea<.4?1+.25*Math.sin(ea/.4*Math.PI):1;
        this.quad(f,comboX+(i-1.5)*.23,-.48,.005,.20*pop,.20*pop,'white',on?tone:C.navy,7);
      }
    }
    this.panel(f,.83,.05,.51,1.86,glassOpacity.power,2);this.text(f,'POWER',.83,.73,.145,C.cream,.42);this.roll(f,this.powerNumber,.83,.51,.26,.39);
    this.quad(f,.83,-.06,.004,.38,.87,'white',C.cream,5);
    this.text(f,`${this.speed.toFixed(1)}`,.83,-.62,.19,C.cream,.39);this.text(f,'m/s',.83,-.73,.12,C.lavender,.35);
    const ma=time-this.maxAt;
    if(ma>=0&&ma<.62){
      if(this.fx!=='low')this.quad(f,.83,1.22,.05,.39,.39,'white',C.gold,6,-100,0,0,1-ma/.62);
      const opening=openAt(ma),visibility=Math.min(1,(.62-ma)/.16);
      this.panel(f,.83,1.24,.60,.23*opening,glassOpacity.chip*visibility,5,opening);
      this.text(f,'MAX',.83,1.24,.19*opening,C.cream,.52,.008,0,-100,false,true,visibility);
    }
  }
  private centerScreen(time:number){
    const f=this.middle,ba=time-this.bannerAt;
    if(this.phase!=='results'&&ba>=0&&ba<1.18){
      const enter=Math.min(1,ba/.18),exit=Math.max(0,(ba-.9)/.28);this.ribbon.x=-6*Math.pow(1-enter,3)+6*exit*exit;
      this.ribbon.open=openAt(ba);this.panel(this.ribbon,0,0,3.25,.53,glassOpacity.large);this.text(this.ribbon,this.banner,0,0,.39,C.yellow,2.8,.01,-.018);
      if(this.fx!=='low')for(let i=0;i<3;i++)this.quad(this.ribbon,-1.85-i*.18,.14-i*.13,0,.36,.035,'white',i%2?C.mint:C.yellow,0,-100,0,0,.85,-.18);
    }
    const age=time-this.countAt;
    if(age>=0&&age<.75&&(this.phase==='countdown'||this.phase==='playing')){
      f.open=openAt(age);
      this.disc(f,0,0,0,goDiscSize(this.countdown),.55);
      const go=this.countdown==='GO!',pop=age<.14?1.38-.38*Math.sin(age/.14*Math.PI/2):1,scale=go?1+age*.55:1;
      this.quad(f,0,0,-.05,1.3+age*1.2,1.3+age*1.2,'white',go?C.mint:C.yellow,4,-100,0,.022,Math.max(0,1-age/.7));
      this.text(f,this.countdown,0,0,1.03*pop*scale,C.cream,2.4,.05,0,-100,false,true);
      f.open=1;
    }
    if(this.phase!=='playing'&&this.phase!=='countdown'&&this.phase!=='results'&&this.panelVisible){
      const explicit=this.panelText.split('\n').map(line=>line.trim()).filter(Boolean);
      const wrapped=explicit.flatMap(line=>this.lines(line,22));
      const lines=wrapped.length<=6?wrapped:explicit.length<=6?explicit:[...explicit.slice(0,5),explicit.slice(5).join(' · ')];
      const x=.38,width=2.9,gap=.26,height=Math.max(.70,lines.length*gap+.32);
      f.open=openAt(time-Math.max(this.panelAt,this.phaseAt));
      this.panel(f,x,0,width,height,glassOpacity.large);
      lines.forEach((line,i)=>this.text(f,line,x,((lines.length-1)/2-i)*gap,.215,C.cream,width-.30));
    }
  }
  private judgementScreen(time:number){
    const age=time-this.judgementAt;
    if(this.phase!=='playing'||age<0||age>=.62)return;
    const f=this.middle,y=.54+age*.055,visible=Math.min(1,(.62-age)/.16);
    f.open=openAt(age);
    this.panel(f,0,y,1.24,.28,glassOpacity.note*visible,this.judgement==='MISS'?6:5);
    this.text(f,this.judgement,0,y,.205,C.cream,1.09,.008,0,-100,false,false,visible);
    f.open=1;
  }
  private resultsScreen(time:number){
    if(!this.result||this.menuResult){
      this.right.y=this.eye+.2+glassBob(time);this.right.open=1;
      const site=coachCallLayout.menuResult;
      this.callWindow(this.right,this.batch.narrowXR?site.narrowX:site.x,site.y,site.size);
      return;
    }
    const r=this.result,f=this.middle,age=Math.max(0,time-this.resultAt);f.y=this.eye+.1+glassBob(time);f.open=openAt(age);
    this.panel(f,0,0,3.8,2.8,glassOpacity.large);
    const stamp=Math.max(0,1-age/.23),rankScale=1+stamp*.75;
    if(this.fx!=='low'){
      this.quad(f,0,.94,.004,1.4,1.4,'white',C.gold,6,-100,0,0,Math.min(1,age*6));
      if(age<.6)for(let i=0;i<5;i++){const a=i*TAU/5;this.quad(f,Math.cos(a)*(.48+age*.3),.94+Math.sin(a)*(.35+age*.2),.05,.11,.11,'white',C.gold,11,-100,0,0,1-age/.6,a);}
    }
    this.text(f,r.rank,0,.94,.67*rankScale,C.cream,1.0,.05,0,-100,false,true);
    const tally=Math.floor(r.score*Math.min(1,Math.max(0,age-.28)/1.1));this.resultNumber.set(tally,time,false);
    this.roll(f,this.resultNumber,0,.49,.36,1.65);
    for(let i=0;i<8;i++){
      const t=Math.max(0,Math.min(1,(age-.40-i*.085)/.22));if(t<=0)continue;const slide=(1-t)**3*.22,y=.16-i*.195;
      for(let col=0;col<2;col++){const data=(col===0?this.resultLeft:this.resultRight)[i],center=col===0?-.91:.91;
        this.text(f,data[0],center-.39-slide,y,.19,C.lavender,.85);
        this.text(f,data[1],center+.42-slide,y,.19,C.cream,.86);
      }
    }
    this.panel(f,0,-1.62,3.8,.30,glassOpacity.chip);this.text(f,'트리거 다시 · 그립 곡 선택 · 스틱 조정',0,-1.62,.192,C.cream,3.4);
    const site=coachCallLayout.result;
    this.callWindow(f,site.x,site.y,site.size);
  }
  update(time:number,_beatPhase:number){
    if(this.disposed)return;this.time=time;if(!this.loaded)return;
    if(this.spoken&&!this.spoken.playing()){
      this.spoken=undefined;this.speech='';this.speechLines=[];this.actor.speak('',time);
    }
    this.actor.setMouthOpen(this.spoken?.mouth()??null);
    this.portrait.apply(this.actor.update(time));
    this.showCaption=false;this.portrait.mesh.visible=false;
    if(this.flights.update(time)){this.scoreAt=this.flights.arrivalAt;this.score.set(this.displayedScore,this.scoreAt);this.uniforms.uHand.value.set(this.flights.arrivalHand===0?C.mint:this.flights.arrivalHand===1?C.coral:C.yellow);}
    const u=this.uniforms;u.uTime.value=time;u.uEnergy.value=this.energy;u.uProgress.value=this.progress;u.uNext.value=this.nextProgress;u.uFailure.value=this.failureAt;u.uScoreAt.value=this.scoreAt;u.uPower.value=this.power;u.uPowerAt.value=this.powerAt;u.uPeak.value=time-this.peakAt<1.5?this.peak:0;u.uFx.value=this.fx==='low'?0:1;
    this.batch.begin();if(this.phase==='results')this.resultsScreen(time);else{this.left.open=this.right.open=openAt(time-this.phaseAt);this.middle.y=this.eye+.1+glassBob(time);this.middle.open=1;this.leftScreen(time);this.rightScreen(time);this.centerScreen(time);this.judgementScreen(time);}this.callCaption();this.batch.end();this.particles.update(time,this.fx!=='low');
  }
  diagnostics(){return {id:this.id,rig:this.portrait.status,rigTriangles:this.portrait.triangles,motion:this.actor.motion,voiceLevel:this.actor.level,loaded:this.loaded,disposed:this.disposed,atlas:{...this.atlas.stats,textureVersion:this.atlas.texture.version,artTextureVersion:this.atlas.artTexture.version},quads:this.batch.count,peakQuads:this.batch.peak,quadCapacity:this.batch.capacity,particleCapacity:this.particles.capacity,fx:this.fx,energy:this.energy,power:this.power,combo:this.combo,displayedScore:this.displayedScore,calories:this.calories.value.trim(),clock:this.remaining>=0?this.clock.value.trim():undefined,phase:this.phase,result:this.result?{rank:this.result.rank,score:this.result.score}:undefined};}
  dispose(){if(this.disposed)return;this.disposed=true;for(const fn of this.off)fn();this.off.length=0;document.removeEventListener('pointerdown',this.unlock);document.removeEventListener('keydown',this.unlock);this.portrait.dispose();this.audio.dispose();this.atlas.dispose();this.batch.dispose();this.particles.dispose();}
}
export function createUI(context:UiContext):GameUI{return new ScreenUI(context);}
