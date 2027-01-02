import * as T from 'three';
import {prepareArtwork} from '../flow/achievements';
import type {MilestoneStage} from '../progress';
import {warmScene} from '../flow/warm';
import {loadEnvironment} from '../environments/registry';
import {environments} from '../environments/catalog';
import type {GameEnvironment} from '../environments/types';
import {HiitChoices} from './choices';
import {MovementArrows} from './arrows';
import {createDeck} from '../objects/orbs/deck';
import {IntervalEnergy} from './energy';
import {EyeSamples,fallbackEye,standingEye} from '../game/playerHeight';
import {HandHaptics,punchPulse} from '../app/handHaptics';
import {volumeGain} from '../game/audioVolume';
import type {Training} from '../progress';
import type {LookQuality} from '../render/sceneLook';
import type {Coach} from './coach';
import {coaches,lookOf,type CoachId,type Outfit} from './names';
import {REACH,PUSH,blockFor,guard,handFor,prepareStep,reach,talk,type Body} from './choreography';
import {createPose} from './rig';
import {bestKey,levelOf} from './intensity';
import {LOOK_AHEAD} from './trails';
import {Leader,stepTime} from './pace';
import {posture,type Step} from './routine';
import {secondsOf,type Partner,type Script} from './course';
import {Round,combine,resultOf,facing,tilt,targetScale,stationPoint,type Point,type RoundEvent,type RoundResult} from './session';
import {Blocks,Sparks,DirectionCue} from './blocks';
import {targetLabel} from './skins';
import {Beam,Board,Choice,COACH_Z,PODIUM,podium} from './stage';
import {Hands,savedProfile,type Grip} from './hands';
import {CLOSING,membersOf,rememberPattern,type Supplies,type Workout} from './supplies';
import {partners,type HiitLobby} from './lobby';
import type {Slot} from './music';

/** What the game lends to the workout: its renderer and session, the player's controllers, and its own hit sounds. */
export interface Host {
  renderer:T.WebGLRenderer;
  quality():LookQuality;
  grip(hand:number):Grip|undefined;
  rumble(hand:number,strength:number,ms:number):void;
  hit(power:number,x:number):void;
  miss(x:number,level:number):void;
  /** Resolves in the next frame, so the loading ring keeps moving. */
  nextFrame():Promise<void>;
  /** A workout was finished, or left before its end. */
  ended(training:Training):Promise<MilestoneStage[]>;
  leave():void;
}
export type Room=Awaited<ReturnType<typeof createRoom>>;

/** The room with the coach. It has its own scene and draws with the game's renderer while the game's scene rests. */
export async function createRoom(host:Host,supplies:Supplies,lobby:HiitLobby){
const {renderer}=host,{voice,music}=supplies,{store}=lobby;let saved=savedProfile();
// ---- Scene ----
const scene=new T.Scene(),camera=new T.PerspectiveCamera(72,1,.03,1000);scene.userData.mood='day';camera.position.set(0,1.6,0);
const world=new T.Group();scene.add(world,camera);
const picks=new HiitChoices();
let arena:GameEnvironment|undefined;
async function loadRoom(){
  const id=picks.venue(store.venue);
  if(arena?.id===id)return arena.ready;
  arena?.dispose();arena=undefined;
  const open=async(key:string)=>{
    scene.userData.mood=environments.find(e=>e.id===key)?.fixedMood??'day';
    const venue=loadEnvironment(key,{scene,quality:host.quality,xr:()=>renderer.xr.isPresenting});
    try{await venue.ready;arena=venue;}catch(error){venue.dispose();throw error;}
  };
  try{await open(id);}catch(error){
    if(id==='arena')throw error;
    await open('arena');
  }
}
const deck=createDeck(world);
podium(world);
const gear=new T.Group();world.add(gear);
const beam=new Beam(world),board=new Board(world),blocks=new Blocks(gear),sparks=new Sparks(gear),hands=new Hands(gear,saved,host.grip);
const choices={again:new Choice(world,'한 번 더','#5fe3c0',{x:-.30,y:.86,z:-.52}),resume:new Choice(world,'계속하기','#5fe3c0',{x:-.30,y:.86,z:-.52}),leave:new Choice(world,'끝내기','#ff9a7c',{x:.30,y:.86,z:-.52})};
const cast=new Map<CoachId,Coach>();
const arrows=new MovementArrows(world),cue=new DirectionCue(world),cueAt=new T.Vector3();

// ---- Sound ----
function chime(notes:readonly number[],level=.16,gap=.085){
  const {ctx}=supplies;notes.forEach((hz,i)=>{const o=ctx.createOscillator(),o2=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+i*gap;o.type='triangle';o.frequency.value=hz;o2.type='sine';o2.frequency.value=hz*2.01;
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level*volumeGain(saved.hit)/Math.max(.01,volumeGain(80)),t+.006);g.gain.exponentialRampToValueAtTime(.0006,t+.34);o.connect(g);o2.connect(g);g.connect(ctx.destination);o.start(t);o2.start(t);o.stop(t+.36);o2.stop(t+.36);o.onended=()=>g.disconnect();});
}
// ---- Workout ----
type Phase='idle'|'welcome'|'demo'|'work'|'cooldown'|'results';
const eyes=new EyeSamples(),events:RoundEvent[]=[];
let phase:Phase='idle',clock=0,phaseAt=0,plan:Script[]=[],at=0,workout:Workout|undefined,round:Round|undefined,leader:Leader|undefined,results:RoundResult[]=[],total=0,eye=1.6,coach:Coach|undefined,incoming:Coach|undefined;
let demoLength=15,showFrom=0,mix:{slot:Slot;at:number}|undefined,counted=4,praised=0,remarks=0,coachT=0,coachHit=0,lastTouch=0,pops:{x:number;y:number;z:number;yaw:number;pitch:number;hand:'L'|'R'|'B';t:number}[]=[],pulse=0,automatic=false;
const since=()=>clock-phaseAt,body=(c:Coach):Body=>({eye:c.rig.eye,shoulder:c.rig.shoulder,arm:c.rig.arm});
const enter=(p:Phase)=>{phase=p;phaseAt=clock;};
let paused=false,ran=0,misses=0,energy:IntervalEnergy|undefined;
const songAt=(i:number)=>workout?.slots.filter(s=>s.from<=i).at(-1);
const head=new T.Vector3(),step=new T.Vector3();

function show(next:Coach){for(const c of cast.values())c.root.visible=c===next;if(coach!==next){coach=next;next.snap();}}
/** Starts the workout that was drawn up. On a screen without a headset a demo player does it. */
function begin(){
  workout=supplies.take();if(!workout)return;automatic=!renderer.xr.isPresenting;
  voice.output.gain.value=saved.voice;music.volume=volumeGain(saved.music)*.42;
  plan=workout.plan;at=0;results=[];total=0;round=undefined;leader=undefined;mix=undefined;eyes.clear();eye=saved.height&&!automatic?fallbackEye(saved.height):1.6;ran=misses=0;energy=undefined;offer();
  show(cast.get(plan[0].coach)!);sign();
  const first=workout.slots[0];if(first)music.play(first.song);music.duck(saved.voice?saved.duck:1);
  store.heard=[...store.heard,...workout.slots.map(s=>s.song.id)].slice(-24);lobby.keep();
  voice.say(plan[0].coach,workout.opening);enter('welcome');
}
const nameOf=(id:CoachId)=>coaches.find(c=>c.id===id)!.name,colorOf=(id:CoachId)=>coaches.find(c=>c.id===id)!.color;
/** The board for the round that comes now. */
function sign(){
  const r=plan[at],count=plan.filter(p=>p.mark!=='more').length;
  blocks.use(picks.shape(store.shell,r.exercise.id));
  board.round(r.exercise,at,count,nameOf(r.coach),colorOf(r.coach),{extra:r.mark==='more',title:songAt(at)?.song.title,left:secondsOf(plan,at)+CLOSING});
}
function startDemo(){
  const r=plan[at];round=undefined;leader=new Leader(r.exercise);counted=4;coachPop=undefined;pops=[];
  // The coach who led the round ends it. The next one arrives while the player catches a breath.
  showFrom=r.show;demoLength=r.length;arrival={at:r.at,done:false,change:r.change,lines:r.lines};incoming=r.change?cast.get(r.coach):undefined;
  if(r.ending)voice.say(plan[at-1].coach,r.ending);
  // A new song comes in during the break, early enough to get going when the work begins.
  const slot=at?workout?.slots.find(s=>s.from===at):undefined;mix=slot&&{slot,at:Math.max(.2,demoLength-slot.song.kick)};
  if(at>0)sign();music.duck(saved.voice?saved.duck:1);enter('demo');
}
let arrival={at:0,done:false,change:false,lines:[] as string[]};
let ducked=false;
function startWork(){
  leader=undefined;round=new Round(plan[at].exercise,plan[at].seconds,eye);praised=remarks=0;coachT=0;coachHit=0;lastTouch=0;pops=[];
  rememberPattern(round.exercise.key,workout!.level);
  const slot=workout?.slots.find(s=>s.from===at+1);if(slot)music.cue(slot.song);
  hands.fit(eye);ducked=saved.voice>0;voice.say(plan[at].coach,'count_go');enter('work');
}
function endWork(){
  const r=resultOf(round!);results.push(r);total+=r.score;round=undefined;chime([523,392],.2,.16);coach?.cheer(1.8);
  if(++at<plan.length){startDemo();return;}
  voice.say(plan.at(-1)!.coach,workout!.closing);music.duck(saved.voice?saved.duck:1);enter('cooldown');
}
function finish(){
  const {partner,level}=workout!,key=bestKey(partner,level),best=store.best[key]??0,record=total>best;if(!automatic&&record){store.best[key]=total;lobby.keep();}
  const caption=worked(),summary=combine(results),completed=workout,scored=total;
  const show=(awards:MilestoneStage[]=[])=>board.results(summary,scored,automatic?0:Math.max(best,scored),!automatic&&record,caption,awards);
  show();
  void report(false)?.then(async unlocked=>{
    const awards=[...new Map(unlocked.filter(s=>s.character==='qwen').map(s=>[s.id,s])).values()];
    if(!awards.length||phase!=='results'||workout!==completed)return;
    await prepareArtwork(awards);
    if(phase==='results'&&workout===completed)show(awards);
  });
  music.duck(.3,1.5);
  offer('again');enter('results');void supplies.renew(partner,level).catch(()=>{/* The same workout can be done again. */});
}
/** Shows the two pads in front of the player, or takes them away. */
function offer(kind?:'again'|'resume'){
  for(const [name,c] of Object.entries(choices)){c.panel.mesh.visible=!!kind&&(name==='leave'||name===kind);if(kind)c.place(eye);}
}
/** Save a tracked session once the first active interval has begun. */
function report(partial:boolean){
  if(automatic||!workout||!energy||energy.work<=0||energy.elapsed<1)return;
  const hits=results.reduce((n,r)=>n+r.touches,0)+(round?.touches??0);
  const savedResult=host.ended({title:'HIIT',detail:`${partners.find(p=>p.id===workout!.partner)!.name} · ${levelOf(workout!.level).name} · ${results.length}라운드`,createdAt:new Date().toISOString(),
    seconds:energy.elapsed,workSeconds:energy.work,weight:energy.kg,kcal:energy.kcal,hits,misses,score:total+(round?.score??0),partial});energy=undefined;return savedResult;
}
const worked=()=>{
  const s=Math.round(energy?.work??plan.reduce((t,r)=>t+r.seconds,0));
  const time=Math.floor(s/60)+'분 '+s%60+'초';
  return automatic||!energy?time+' · 미리 보기':levelOf(workout!.level).name+' · '+time+' 실전 · 추정 '+energy.kcal.toFixed(1)+' kcal';
};
function react(list:RoundEvent[]){
  const id=plan[at].coach;
  for(const e of list){
    if(e.type==='touch'){
      demoT=0;const p=round!.place(e.step),yaw=facing(p.x,p.z,e.step.need,round!.scale),power=.45+.55*Math.max(e.power,e.fast);
      host.hit(power,p.x);hands.gloves.hit(e.hand===0?'L':'R',clock);pulse=1;lastTouch=clock;
      haptics.hit(e.hand,punchPulse(power*.6,power>.7?'PERFECT':'GREAT'),clock);
      sparks.burst(p.x,p.y,p.z+.05,e.step.hand,e.last?12:5,e.last?1:.6+e.power*.4);
      if(e.last){if(round!.step!==e.step)pops.push({...p,yaw,pitch:tilt(e.step),hand:e.step.hand,t:0});coachT=Math.max(coachT,REACH);}else{coachT=0;coachHit++;}
    }else if(e.type==='set'){
      chime(e.clean?[659,880,1175]:[659,880],.15);if(e.clean&&e.count>praised&&voice.cue(id,'set',3.6)){praised=e.count+1;coach?.cheer();}
    }else if(e.type==='next'){coachT=0;coachHit=0;demoT=0;}
    else if(e.type==='wrong'){misses++;host.miss(hands.fists[e.hand].x,-3);haptics.wrong(e.hand,{strength:.35,duration:22,gap:30},clock);voice.cue(id,'fix-hand',4);}
    else if(e.type==='weak'){misses++;host.miss(hands.fists[e.hand].x,-6);voice.cue(id,'fix-punch',4.5);}
    else if(e.type==='form'){
      host.miss(0,-6);
      const goal=posture(e.need);
      if(goal.drop&&head.y>eye-goal.drop*round!.scale)voice.cue(id,'fix-squat',4);
    }
  }
}

// ---- A player for the screen: it shows the flow without a headset ----
const demoHands:[Point,Point]=[{x:-.18,y:1.3,z:-.28},{x:.18,y:1.3,z:-.28}],demoHead=new T.Vector3(0,1.6,0);let demoT=0;
function autoPlayer(dt:number){
  const goalHead=step.set(0,eye,0),home=[{x:-.17,y:eye*.83,z:-.26},{x:.17,y:eye*.83,z:-.26}];
  if(round&&!round.done){
    const s=round.step,p=round.place(s),need=posture(s.need);
    goalHead.set(need.shift?need.shift*1.5:p.x*.12,eye-(need.drop?need.drop+.105:0),-need.forward*1.4);
    if(s.flow)goalHead.set(p.x*.52,eye-Math.max(0,.84-s.y)*eye*.55,0);
    demoT+=dt/(s.hand==='B'?stepTime(round.exercise.id,s):round.exercise.pace*.92);const h=s.hand==='L'?0:s.hand==='R'?1:round.touches%2,k=Math.sin(Math.min(1,demoT)*Math.PI/2);
    if(demoT>.35){const q=(k-.52)/.48,g=home[h];g.x+=(p.x-g.x)*q;g.y+=(p.y-g.y)*q;g.z+=(p.z+.02-g.z)*q;}
    for(const g of home){g.x+=demoHead.x*.8*(1-(g===home[h]&&demoT>.35?(k-.52)/.48:0));if(g!==home[h])g.y-=s.flow?eye-demoHead.y:need.drop;}
  }else demoT=0;
  demoHead.lerp(goalHead,1-Math.exp(-dt*11));for(const h of [0,1]){const a=1-Math.exp(-dt*26);demoHands[h].x+=(home[h].x-demoHands[h].x)*a;demoHands[h].y+=(home[h].y-demoHands[h].y)*a;demoHands[h].z+=(home[h].z-demoHands[h].z)*a;}
}

// ---- Frame ----
const nextStance=createPose();
function choreograph(dt:number){
  const c=coach;if(!c)return;const g=c.goal,b=body(c);let yaw=0;
  c.speaking=voice.level(c.id);
  if(phase==='demo'&&leader&&since()>=showFrom&&(arrival.done||!arrival.change)){
    const e=plan[at].exercise;
    if(leader.advance(dt,stepTime(e.id,leader.step),REACH)){
      if(leader.left===1&&leader.upcoming!==leader.step){
        const p=blockFor(leader.step,b,step);coachPop={x:p.x,y:p.y,z:p.z,hand:leader.step.hand,t:0};
      }
      c.kick(handFor(leader.step,leader.hit),PUSH[leader.step.move??e.id]);
    }
    reach(g,b,leader.step,e.id,leader.t,clock,leader.hit);yaw=e.turn;
    if(leader.left===1)prepareStep(g,nextStance,b,leader.step,leader.upcoming,e.id,leader.t,clock);
  }else if(phase==='work'&&round){
    // She keeps to the player's current block and shows it again while they look for it.
    const e=round.exercise,waiting=clock-lastTouch>1.6;coachT+=dt/(stepTime(e.id,round.step)*(waiting?1.15:.85));if(coachT>1){coachT=waiting?0:1;if(waiting)coachHit++;}
    if(coachT<REACH)struck=false;else if(!struck){struck=true;c.kick(handFor(round.step,coachHit),PUSH[round.step.move??e.id]);}
    reach(g,b,round.step,e.id,coachT,clock,coachHit);
    // Let the coach finish crossing the floor before committing her arm.
    // The player's clock, contact window and rapid-fire drills stay live.
    if(!round.step.flow&&coachT<.24&&c.changingStation)coachT=Math.min(.13,coachT);
  }else if(phase==='welcome'||phase==='demo'||phase==='idle')talk(g,b,clock,c.speaking>.02?1:.25);
  else guard(g,b,clock,.8);
  const d=Math.atan2(Math.sin(yaw-c.root.rotation.y),Math.cos(yaw-c.root.rotation.y));c.root.rotation.y+=d*(1-Math.exp(-6*dt));
  c.update(dt,phase==='work'?1.2:1);
}
let struck=false;
let coachPop:{x:number;y:number;z:number;hand:'L'|'R'|'B';t:number}|undefined;
const cv=new T.Vector3();
function drawCoachBlocks(dt:number){
  if(phase!=='demo'||!leader||!coach||since()<showFrom)return;
  const b=body(coach),yaw=coach.root.rotation.y;
  const age=(leader.t+leader.hit)*stepTime(leader.exercise.id,leader.step);
  const put=(s:Step,glyph:string|undefined,bright:number,glow:number,size:number)=>{const p=blockFor(s,b);cv.set(p.x,p.y,p.z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw).add(coach!.root.position);blocks.add(cv.x,cv.y,cv.z,yaw,{hand:s.hand,skin:store.skin,age:bright===1?age:undefined,glyph,bright,pulse:glow,size:size*targetScale(s.hand)});};
  const now=leader.step,next=leader.upcoming;
  put(now,targetLabel(store.skin,now,leader.left),1,.12+.10*Math.sin(clock*7),.62);if(next!==now)put(next,undefined,.25,0,.5);
  if(coachPop){coachPop.t+=dt/.22;if(coachPop.t<1){cv.set(coachPop.x,coachPop.y,coachPop.z).applyAxisAngle(T.Object3D.DEFAULT_UP,yaw).add(coach.root.position);blocks.add(cv.x,cv.y,cv.z,yaw,{hand:coachPop.hand,skin:store.skin,bright:1,pulse:1-coachPop.t,size:.62*targetScale(coachPop.hand)*(1+.35*coachPop.t)*(1-coachPop.t*coachPop.t)});}else coachPop=undefined;}
}
function drawBlocks(dt:number){
  pulse=Math.max(0,pulse-dt/.12);const scale=eye/1.6,soon=phase==='demo'&&demoLength-since()<2.6;
  const e=round?.exercise??(soon?plan[at].exercise:undefined);
  const grow=round?Math.min(1,since()/.25):soon?Math.min(1,(2.6-(demoLength-since()))/.4)*.9:0;
  const put=(s:Step,glyph:string|undefined,bright:number,glow:number,size:number)=>{const {x,y,z}=stationPoint(s,eye,cv);blocks.add(x,y,z,facing(x,z,s.need,scale),{hand:s.hand,pitch:tilt(s),skin:store.skin,age:bright===1?round?.waited:undefined,glyph,bright,pulse:glow,size:size*scale*grow*targetScale(s.hand)});};
  const label=(s:{hand:'L'|'R'|'B';hits:number},left=s.hits)=>targetLabel(store.skin,s,left);
  if(e&&round){
    const now=round.step,next=round.upcoming,steps=e.steps;
    const ready=round.formOk(now,head);
    put(now,label(now,round.hitsLeft),ready?1:.69,.10+.08*Math.sin(clock*6)+(now.hits>1?pulse*.5:0),now.hits>1?1+.05*pulse:1);
    preview(steps,round.index,s=>put(s,s===next?label(s):undefined,s===next?.45:s.flow?.20:.06,0,s===next?(s.flow?.75:.90):s.flow?.50:.70));
  }else if(e){
    const first=e.steps[0];put(first,label(first),.9,0,1);
    preview(e.steps,0,s=>put(s,undefined,.15,0,.78));
  }
  for(const p of pops){p.t+=dt/.20;if(p.t<1)blocks.add(p.x,p.y,p.z-.05*p.t,p.yaw,{hand:p.hand,pitch:p.pitch,skin:store.skin,bright:1,pulse:1-p.t,size:scale*targetScale(p.hand)*(1+.32*p.t)*(1-p.t*p.t)});}
  if(pops.length&&pops[0].t>=1)pops.shift();
}
/** Visit each physical target once in priority order, even if a triangle comes back with the other hand. */
function preview(steps:readonly Step[],index:number,put:(s:Step)=>void){
  const end=steps[index].flow?Math.min(steps.length,LOOK_AHEAD+1):steps.length;
  for(let i=1;i<end;i++){
    const p=steps[(index+i)%steps.length];let clear=true;
    for(let k=0;k<i;k++){
      const q=steps[(index+k)%steps.length];
      if(Math.abs(p.x-q.x)<.16&&Math.abs(p.y-q.y)<.105&&Math.abs(p.z-q.z)<.18){clear=false;break;}
    }
    if(clear)put(p);
  }
}
function advance(dt:number){
  clock+=dt;voice.update();
  if(phase==='welcome'){if(since()>Math.max(2.8,voice.duration(plan[0].coach,workout!.opening)+.7))settleEye(),startDemo();}
  else if(phase==='demo'){
    const t=since(),id=plan[at].coach;
    if(mix&&t>=mix.at){const {song}=mix.slot;music.play(song,Math.max(0,song.kick-(demoLength-t)));mix=undefined;}
    if(!arrival.done&&t>=arrival.at){
      if(arrival.change&&incoming){beam.play(colorOf(id));arrival.done=true;const next=incoming;swap={at:clock+.33,next,lines:arrival.lines};}
      else{arrival.done=true;voice.say(id,...arrival.lines);}
    }
    const left=demoLength-t;
    if(left<=3&&counted>Math.ceil(left)&&Math.ceil(left)>0){counted=Math.ceil(left);voice.say(id,'count_'+counted);chime([660],.10);}
    if(left<=0){if(at===0){settleEye();energy?.interrupt(eye);}startWork();}
  }else if(phase==='work'&&round){
    events.length=0;const was=round.left;round.update(dt,head,hands.fists,hands.before,hands.radius,events);voice.room=(was>10?round.left-10:round.left)-.1;react(events);
    const id=plan[at].coach,left=round.left;
    if(was>10&&left<=10)voice.say(id,plan[at].ten);
    if(round.exercise.id==='twist'&&remarks<2&&round.time>7+13*remarks&&voice.cue(id,'fix-twist',3))remarks++;
    const idle=Math.min(round.waited,clock-lastTouch);
    if(!remarks&&round.time>14&&left>13&&idle>round.exercise.pace*1.6&&voice.cue(id,'faster',4.5))remarks=1;
    // Silence is dull in an interval: she drives the player on whenever nothing else was said for a while.
    if(round.time>3&&left>3.4)voice.cue(id,'push',4.2);
    const talking=saved.voice>0&&voice.busy;
    if(ducked!==talking){ducked=talking;music.duck(talking?saved.duck:1,talking?.05:.26);}
    if(left<=3&&left>0&&Math.ceil(left)!==Math.ceil(was))chime([523],.09);
    if(round.done)endWork();
  }else if(phase==='cooldown'){if(since()>Math.max(3,voice.duration(plan.at(-1)!.coach,workout!.closing)+.5))finish();}
  else if(phase==='results'){
    if(choices.again.update(dt,hands.fists))begin();
    else if(choices.leave.update(dt,hands.fists))host.leave();
  }
  if(swap&&clock>=swap.at){show(swap.next);voice.say(swap.next.id,...swap.lines);swap=undefined;}
}
let swap:{at:number;next:Coach;lines:string[]}|undefined;
/** The standing height is measured while the coach talks, never while the player squats. */
function settleEye(){if(!renderer.xr.isPresenting){eye=1.6;return;}const measured=eyes.percentile(eye,.9);eye=Math.max(1.05,Math.min(2.05,standingEye(measured,saved.height)));}

// ---- Frame ----
let last=0,originDue=0,baseSpace:XRReferenceSpace|null=null,held=0,warming=0,peakMs=0;
/** Puts the middle of the deck under the player. The front stays where the game has it. */
function placeOrigin(){
  const xr=renderer.xr;if(!baseSpace)return;const p=new T.Vector3().setFromMatrixPosition(xr.getCamera().matrixWorld);
  xr.setReferenceSpace(baseSpace.getOffsetReferenceSpace(new XRRigidTransform({x:p.x+moved.x,y:0,z:p.z+moved.z})));moved.x+=p.x;moved.z+=p.z;
}
const moved={x:0,z:0};
const stopPressed=()=>[...renderer.xr.getSession()?.inputSources??[]].some(s=>s.gamepad?.buttons[5]?.pressed);
const underway=()=>phase!=='idle'&&phase!=='results';
function pause(){
  if(paused||!underway())return;paused=true;held=-1;energy?.interrupt();haptics.clear(false);music.pause();void supplies.ctx.suspend();offer('resume');
}
function resume(){
  if(!paused)return;paused=false;held=-1;offer();void supplies.ctx.resume();music.resume();
}
function frame(ms:number){
  const started=performance.now(),real=Math.min(.05,Math.max(0,(ms-last)/1000)),dt=paused?0:real;last=ms;const presenting=renderer.xr.isPresenting;
  if(presenting){
    head.setFromMatrixPosition(renderer.xr.getCamera().matrixWorld);
    if(originDue&&head.y>.4&&++originDue>3){originDue=0;placeOrigin();}
    if(!originDue&&(phase==='welcome'||phase==='demo'&&at===0))eyes.add(head.y,clock);
    hands.update(real||1/72,clock,renderer.xr.getCamera());
    // B or Y, held as in the songs, stops the clock. The button must be let go before it counts again.
    if(!stopPressed())held=0;else if(held>=0&&(held+=real)>.6){if(paused)resume();else pause();held=-1;}
  }else{
    autoPlayer(dt);head.copy(demoHead);camera.position.copy(demoHead);const goal=round?.step;
    const yaw=goal?-Math.atan2(goal.x-demoHead.x,-goal.z+demoHead.z)*(goal.z===0?.91:.62):0;
    const pitch=goal?Math.atan2(goal.y*eye-demoHead.y,-goal.z+demoHead.z)*.60:-.13;
    camera.rotation.set(T.MathUtils.damp(camera.rotation.x,pitch,6,dt),T.MathUtils.damp(camera.rotation.y,yaw,6,dt),0,'YXZ');
    hands.update(real||1/60,clock,camera,demoHands);
  }
  if(paused){if(choices.resume.update(real,hands.fists))resume();else if(choices.leave.update(real,hands.fists)){host.leave();}}
  else if(phase!=='idle'){
    if(underway()){
      ran+=dt;
      if(!automatic&&presenting){
        energy??=new IntervalEnergy(workout!.length+60,saved.weight,eye);
        energy.sample(ms/1000,phase==='work',originDue?null:head,hands.fists);
      }else energy?.interrupt();
    }
    advance(dt);
  }
  choreograph(dt);
  blocks.begin();if(!paused){drawBlocks(dt);drawCoachBlocks(dt);}blocks.end();sparks.update(dt);beam.update(dt);haptics.update(clock);
  const view=presenting?renderer.xr.getCamera():camera;
  if(!paused&&round&&round.step.need&&!round.step.flow){
    round.formOk(round.step,head);
    arrows.update(view,dt,round.correction,round.step);
  }else arrows.update(view,dt);
  if(!paused&&presenting&&round&&(round.step.flow||round.waited>.12)){
    round.place(round.step,cueAt);cue.update(renderer.xr.getCamera(),cueAt,round.step.hand);
  }else cue.update(camera);
  if(phase==='demo')board.numbers(demoLength-since(),plan[at].exercise.grid?0:results.reduce((s,r)=>s+r.sets,0),total,at&&since()<showFrom?'rest':'demo');
  else if(phase==='work'&&round)board.numbers(round.left,round.exercise.grid?round.touches:round.sets,total+round.score,'work',energy?.kcal);
  else if(phase==='welcome')board.numbers(plan[0].length,0,0,'demo');
  draw(ms);peakMs=Math.max(peakMs*.995,performance.now()-started);
}
function draw(ms:number){
  const view=renderer.xr.isPresenting?renderer.xr.getCamera():camera;arena?.update(ms/1000,clock*2.05%1,view);deck.update(clock,clock*2.05%1);
  renderer.info.reset();renderer.clear();renderer.render(scene,camera);
}
const haptics=new HandHaptics(host.rumble);

// ---- Life ----
/** While the loading card is up, one real frame sends new shaders and pictures to the GPU, for both eyes. */
function warm(ms:number){if(warming){warming--;draw(ms);renderer.clear();}}
/** The models that stand in the room. */
const looks=()=>new Set([...cast.values()].map(c=>c.look));
function strip(o:T.Object3D){
  o.traverse(o=>{if(!(o instanceof T.Mesh))return;o.geometry.dispose();if(o instanceof T.InstancedMesh)o.dispose();if(o instanceof T.SkinnedMesh)o.skeleton.dispose();for(const m of [o.material].flat() as T.Material[]){(m as T.MeshBasicMaterial).map?.dispose();m.dispose();}});
}
async function prepare(partner:Partner,outfit:Outfit,progress:(done:number)=>void,signal:AbortSignal){
  const wanted=membersOf(partner),here=looks();let done=0;const all=wanted.length*2+5,tick=()=>{signal.throwIfAborted();progress(++done/all);};
  const prime=(root:T.Object3D)=>warmScene(renderer,root,camera,scene,signal,undefined,undefined,renderer.xr.isPresenting?host.nextFrame:undefined);
  const flash=async()=>{for(warming=1;warming;){await host.nextFrame();signal.throwIfAborted();}};
  saved=savedProfile();
  if(arena)arena.root.visible=false;
  for(const c of cast.values())c.root.visible=false;
  await hands.wear(saved);signal.throwIfAborted();
  blocks.begin();blocks.add(0,1.4,-1,0,{hand:'L',skin:store.skin,glyph:targetLabel(store.skin,{hand:'L',hits:1}),bright:1,pulse:0,size:1});blocks.end();
  await prime(gear);await flash();tick();
  const gathered=supplies.gather(partner,outfit,here,store.level);
  gathered.catch(()=>{/* Reported when the workout is joined below. */});
  for(const id of wanted){
    let c=cast.get(id);
    if(c?.look!==lookOf(id,outfit)){
      const old=c;c=await supplies.coach(id,outfit);signal.throwIfAborted();
      // She comes back in other clothes. The ones she wore leave the memory of the headset.
      if(old){old.root.removeFromParent();strip(old.root);if(coach===old)coach=undefined;}
      c.root.position.set(0,PODIUM,COACH_Z);guard(c.goal,body(c),0);c.snap();c.update(1/60);world.add(c.root);cast.set(id,c);tick();
    }else tick();
    // Relay coaches never share a warm-up draw. Five full rigs would overflow the eye budget.
    c.root.visible=true;
    await prime(c.root);await flash();c.root.visible=false;
    tick();
  }
  await gathered;tick();
  show(cast.get(supplies.upcoming!.plan[0].coach)!);
  offer('again');choices.resume.panel.mesh.visible=true;board.upload(renderer);beam.mesh.visible=true;
  await loadRoom();tick();
  const room=arena!;
  room.root.visible=true;room.update(0,0,camera);
  await prime(room.root);tick();
  await flash();await flash();
  blocks.begin();blocks.end();
  signal.throwIfAborted();beam.mesh.visible=false;offer();tick();
  // The player stands wherever the lobby left them.
  baseSpace=renderer.xr.isPresenting?renderer.xr.getReferenceSpace():null;moved.x=moved.z=0;if(baseSpace)placeOrigin();
}
/** The headset was recentred. Its floor space has a new middle, so the player is put there again. */
function recentre(){if(!baseSpace)return;renderer.xr.setReferenceSpace(baseSpace);moved.x=moved.z=0;originDue=1;energy?.interrupt();}
function visible(on:boolean){if(!on){if(underway())pause();else music.pause();}else if(!paused)music.resume();else if(automatic)resume();}
function stop(){
  if(underway())report(true);
  if(paused){paused=false;void supplies.ctx.resume();}
  haptics.clear();voice.stop();music.stop();supplies.playing=undefined;round=undefined;leader=undefined;swap=undefined;incoming=undefined;pops=[];mix=undefined;offer();
  phase='idle';phaseAt=clock;if(baseSpace&&renderer.xr.isPresenting)renderer.xr.setReferenceSpace(baseSpace);baseSpace=null;
}
function resize(width:number,height:number){camera.aspect=width/height;camera.fov=width<height?86:72;camera.updateProjectionMatrix();}
function dispose(){
  stop();arrows.dispose();arena?.dispose();for(const g of hands.gloves.roots)g.removeFromParent();
  blocks.dispose();
  strip(scene);
}
/** For screenshots and long checks. */
const lab={renderer,scene,camera,world,cast,looks,board,hands,get arena(){return arena;},voice,music,store,supplies,plan:()=>plan,phase:()=>phase,at:()=>at,results:()=>results,round:()=>round,total:()=>total,coach:()=>coach,demo:()=>demoLength,since,workout:()=>workout,ran:()=>ran,energy:()=>energy,peak:()=>peakMs,choices,paused:()=>paused,
  run(seconds:number,rate=60){for(let i=0;i<seconds*rate;i++){last=0;frame(1000/rate);}return {phase,at,t:since()};}};
return {prepare,begin,frame,warm,pause,visible,recentre,stop,resize,dispose,lab};
}
