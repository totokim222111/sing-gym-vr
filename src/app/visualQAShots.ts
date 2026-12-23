import * as T from 'three';
import { environments } from '../environments/catalog';
import type { GameEnvironment } from '../environments/types';
import { ladder,prepareArtwork } from '../flow/achievements';
import type { FlowMachine,FlowState } from '../flow/machine';
import type { LobbyChoices } from '../flow/songConditions';
import type { FlowStage } from '../flow/stage';
import { countInUnit,timing } from '../flow/tuning';
import { workout } from '../flow/workout';
import { GameEngine } from '../game/engine';
import { readChart } from '../game/chart';
import { GameEvents } from '../game/events';
import { createBodyPose } from '../game/bodyJudge';
import { aimedStrikeDirection,SWEEP_DEPTH_TOLERANCE,strikeFaceAxis } from '../game/judge';
import { TrackedHand } from '../game/trackedHand';
import type { PlayChart as Chart,Hand,Profile,SlashNote,PlayNote } from '../game/types';
import {SWORD_FEEDBACK_SPEED} from '../game/modes';
import {PreviewStroke} from '../game/swordPreview';
import {fistRotation} from '../objects/swords/grips';
import { Board,labels } from '../menu/boards';
import { MenuRay } from '../menu/ray';
import type { Difficulty,MenuController } from '../menu';
import type { SettingPage } from '../menu/settings';
import type { GameObjects } from '../objects/types';
import { housings as housingCatalog } from '../objects/orbs/housingRegistry';
import type { MilestoneStage } from '../progress';
import type { Mood } from '../render/mood';
import { getSceneLook } from '../render/sceneLook';
import type { SongEntry } from '../songs/library';
import type { GameUI } from '../ui/types';
import { voiceScripts } from '../coach/voice/script';
import type { RigCoachId } from '../coach/rig/selection';
import { inventory,type VisualQA } from './visualQA';

type InspectionMenu=MenuController&{
  root:T.Group;
  coach:{plate:{mesh:T.Mesh}};
  lobby:Board;modePanel:Board;center:Board;left:Board;pause:Board;gallery:Board;categories:Board;
  sessionBoard:Board;sessionAwards:Board;awardBoard:Board;
  quick:{strip:Board;images:Map<string,HTMLImageElement>};
  quickLayout?:{bounds:{h:number};content:number};setListOffset(offset:number):void;
  activate(id:string):void;
};
interface Host {
  libraryReady:Promise<void>;flow:FlowMachine;flowStage:FlowStage;
  renderer:T.WebGLRenderer;camera:T.PerspectiveCamera;scene:T.Scene;objectRoot:T.Group;uiRoot:T.Group;
  events:GameEvents;objects:GameObjects;profile:Profile;choices:LobbyChoices;
  ensureMenu():MenuController;ensureHUD():GameUI;warmArt():Promise<void>;
  loadChart(song:string,difficulty:Difficulty):Promise<Chart>;
  songs:SongEntry[];coach:RigCoachId;environment:GameEnvironment;
  anchorFlow():void;setLobbyBackdrop(visible:boolean):void;move(state:FlowState):void;
  setPhase(phase:'loading'|'playing'|'results'|'select'):void;
  venue(id:string,mood:Mood):Promise<void>;grips:T.Group[];controllers:T.Group[];
  glovePoseChanged():void;applyHousing(id:string):void;model(chart:Chart,engine:GameEngine<Chart>):void;
  count(at:number,unit:number):void;paused():void;unlocks(unlocks:MilestoneStage[]):void;
  strike(i:number,hand:Hand,x:number,y:number,z:number,at:number,speed:number):number|null;
  frame(ms:number):void;draw():void;
}

const eye=1.59, songId='bittersweet-echoes', playTime=46.08, clockStart=100;
const settings:Record<string,SettingPage>={'settings-play':'play','settings-fist':'hands','settings-sound':'voice','settings-coach':'coach','settings-other':'other'};
const bodyShots:Record<string,string>={'play-squat':'squat','play-weave':'weave','play-step':'step','play-guard':'guard'};
const housings:Record<string,string>={'play-forge':'forge','play-optic':'optic','play-turbine':'turbine','play-drum':'drum','play-speaker':'speaker'};
const swordSettingsShots:Record<string,SettingPage>={'sword-settings':'sword','sword-settings-sound':'voice'};
const swordVenues:Record<string,string>={
  'sword-play-eclipse':'eclipse','sword-play-dark':'rooftop','sword-play-bright':'mirror','sword-play-new':'geode',
  'sword-play-coast':'coast','sword-play-coast-night':'coast',
  'sword-play-neogym':'neogym','sword-play-neogym-night':'neogym',
  'sword-play-classic':'classic','sword-play-classic-night':'classic',
};
// Any catalog venue or housing: play-venue-<id>[-night], sword-play-venue-<id>[-night], play-housing-<id>.
const namedVenue=(id:string)=>/^(?:sword-)?play-venue-([a-z]+)/.exec(id)?.[1];
const namedHousing=(id:string)=>/^play-housing-(\w+)$/.exec(id)?.[1];
/** `?place=<venue>` moves a contact shot elsewhere. */
const requestedVenue=()=>new URLSearchParams(location.search).get('place')??undefined;
const swordTime=16;
function swordScenario(id:string,chart:Chart):Chart{
  const note=(dt:number,hand:Hand,col:SlashNote['col'],row:SlashNote['row'],dir:SlashNote['dir']):SlashNote=>
    ({t:swordTime+dt,b:(swordTime+dt)*chart.bpm/60,k:'slash',hand,col,row,dir});
  const notes:PlayNote[]=[note(.034,'L',-1,2,'UR'),note(.080,'R',1,1,'DL'),note(.25,'R',0,2,'D'),note(.35,'L',0,1,'any')];
  if(id==='sword-cut'||id==='sword-cut-late'||id==='sword-clang')notes.splice(0,2,note(0,'L',0,2,'UR'));
  if(id==='sword-double')notes.splice(0,2,note(0,'L',-1,2,'UL'),note(0,'R',1,2,'UR'));
  if(id==='sword-arc')notes.splice(0,2,note(.018,'L',-2,1,'UR'),{...note(.095,'L',-1,2,'UR'),arc:true},{...note(.163,'L',0,2,'R'),arc:true});
  if(id==='sword-squat'||id==='sword-weave'||id==='sword-step'){
    const t=swordTime+.32,b=t*chart.bpm/60;
    notes.splice(0,2,id==='sword-squat'?{t,b,k:'squat',len:.6}:id==='sword-weave'?{t,b,k:'weave',dir:'LR'}:{t,b,k:'step',side:'R'});
  }
  if(id==='sword-far')notes.splice(0,notes.length,...[15,22,29,37,45].map((d,i)=>
    note((d-.95)/14,i%2?'R':'L',(i-2) as SlashNote['col'],(i%2+1) as SlashNote['row'],(['UL','UR','DL','DR','UR'] as const)[i])));
  else for(let i=0;i<16;i++)notes.push(note(.46+i*.26,i%2?'R':'L',(i%5-2) as SlashNote['col'],(i%3) as SlashNote['row'],
    (['UR','DL','L','U','DR','D','UL','R'] as const)[i%8]));
  if(id.startsWith('sword-play'))for(let i=0;i<52;i++)notes.push(note(-10.5+i*.15,i%2?'R':'L',i%2?1:-1,1,i%2?'DR':'UL'));
  if(id.startsWith('sword-budget-')){
    notes.length=0;
    for(let i=0;i<92;i++)notes.push(note(-1+i/8,i%2?'R':'L',(i%5-2) as SlashNote['col'],(i%3) as SlashNote['row'],
      (['UR','DL','any','U','DR','D','UL','R'] as const)[i%8]));
    const t=swordTime+.85,b=t*chart.bpm/60;
    notes.push({t,b,k:'squat',len:.6},{t:t+1.35,b:b+1.35*chart.bpm/60,k:'step',side:'R'});
  }
  const fixture={...chart,notes:notes.sort((a,b)=>a.t-b.t)};
  return id==='sword-arc'?readChart(fixture):fixture;
}
const elapsed=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
async function waitFor(predicate:()=>boolean,description:string){
  const deadline=performance.now()+10000;
  while(!predicate()){
    if(performance.now()>deadline)throw Error(`QA assets not ready: ${description}`);
    await elapsed();
  }
}

export function installVisualQAShots(qa:VisualQA,host:Host){
  const {camera,renderer,scene,flowStage,profile,objects,grips,controllers}=host;
  const backdrop=(flowStage as unknown as {backdrop:{uniforms:{ambientTo:{value:T.Texture}};neutral:T.Texture}}).backdrop;
  let active=false,clock=clockStart,shot='',chart:Chart|undefined;
  let contact:Record<string,unknown>|undefined;
  let budget:{frames:number;calls:number;triangles:number;notesPerSecond:number;leadSeconds:number;speed:number}|undefined;
  let completedCalories:{hud:number;result:number;session:number}|undefined;
  let selectedVenue='lake',selectedMood:Mood='day';
  const menu=()=>host.ensureMenu() as InspectionMenu;
  const pose=createBodyPose();pose.hy=eye;
  const showHands=(visible:boolean,close=false)=>{
    for(let i=0;i<2;i++){
      const side=i===0?-1:1;
      controllers[i].userData.source={handedness:i===0?'left':'right',profiles:['oculus-touch-v3']};
      grips[i].position.set(side*(close?.23:.26),close?1.36:1.33,close?-.39:-.45);
      grips[i].rotation.set(close?1.18:.95,-side*.20,side*.20);
      grips[i].add(objects.gloves.roots[i]);grips[i].visible=visible;objects.gloves.roots[i].visible=visible;
      grips[i].updateMatrix();
    }
    host.glovePoseChanged();
  };
  function frame(dt=0){
    clock+=dt;qa.time=clock;
    if(host.flow.state==='playing'&&qa.songTime!==undefined)qa.songTime+=dt;
    host.frame(clock*1000);
  }
  function settleMenu(seconds=.65){frame(.02);frame(seconds);frame(.02);}
  function aim(target:T.Object3D,zoom=1){
    camera.lookAt(target.getWorldPosition(new T.Vector3()));camera.zoom=zoom;camera.updateProjectionMatrix();
  }
  function render(dx=0,dy=0){
    const previous=performance.now,view=camera.view;
    if(dx||dy)camera.setViewOffset(renderer.domElement.width,renderer.domElement.height,dx,dy,renderer.domElement.width,renderer.domElement.height);
    // Use the same timestamp on the normal and shifted draws, including shader and portrait clocks.
    performance.now=()=>clock*1000;
    try{host.draw();}finally{
      performance.now=previous;
      if(dx||dy){camera.view=view?.enabled?{...view}:null;camera.updateProjectionMatrix();}
    }
  }
  async function lobby(song:SongEntry,level:Difficulty,fixture?:ReturnType<GameEngine['result']>){
    await workout.begin(false);
    if(fixture)await workout.save(fixture,host.coach);
    host.move('entering');host.setLobbyBackdrop(true);host.anchorFlow();
    flowStage.holdBackdrop();flowStage.showLobby('lake');
    host.move('lobby');
    const panels=menu();
    panels.primeLobby({songId:song.id,difficulty:level});
    await panels.setCoach(host.coach,false,false);
    frame(.6);frame(.1);
    const thumbs=['environments/lake/thumb.webp',`assets/coach/${host.coach}/thumb.webp`];
    if(profile.mode!=='sword')thumbs.push('assets/housings/core/thumb.webp');
    await waitFor(()=>backdrop.uniforms.ambientTo.value!==backdrop.neutral&&thumbs.every(path=>panels.quick.images.has(path)),'lake lobby panorama and quick-choice thumbnails');
  }
  function replay(active:GameEngine<Chart>,until:number,settle=0){
    const hit:Parameters<GameEngine['advance']>[3]=(i,score,vx,vy,vz,miss)=>{
      const note=active.chart.notes[i];
      if(note.k==='slash'){if(!miss){active.syntheticCut(i,note.hand,clockStart+note.t-settle);active.swing(note.t,6.4);}return;}
      if(note.k!=='punch')return;
      const at=clockStart+note.t-settle;
      active.break(i,miss?0:score,vx,vy,vz,at,miss,true,undefined,true,note.hand,6.4);
      if(!miss)active.swing(note.t,6.4);
    };
    for(let t=0;t<until;t+=.05){active.advance(t,clockStart+t-settle,true,hit);active.advanceBodies(t,clockStart+t-settle,pose,true);}
    active.advance(until,clockStart+until-settle,true,hit);active.advanceBodies(until,clockStart+until-settle,pose,true);
  }
  async function resultView(id:string,song:SongEntry,loaded:Chart){
    const replayEvents=new GameEvents();
    const active=new GameEngine(loaded,profile,replayEvents);
    let hudCalories=0;
    replayEvents.on('state',state=>{hudCalories=state.calories??0;});
    replay(active,loaded.duration);
    active.hud(loaded.duration);
    const result=active.result(loaded.duration);
    const saved=await workout.save(result,host.coach);
    const session=workout.summary().totals.kcal;
    completedCalories={hud:hudCalories,result:result.calories,session};
    if(hudCalories.toFixed(1)!==result.calories.toFixed(1)||session.toFixed(1)!==result.calories.toFixed(1)){
      throw Error(`Completed replay kcal mismatch: ${JSON.stringify(completedCalories)}`);
    }
    host.unlocks(saved.unlocked);await prepareArtwork(saved.unlocked);
    if(id==='records'||id==='milestones'){
      if(id==='milestones')await prepareArtwork(ladder(workout.progress,'minutes').tiles);
      const panels=menu();panels.activate(id==='records'?'records':'gallery');
      settleMenu();
      const main=panels.gallery.root.getWorldPosition(new T.Vector3());
      const sidebar=panels.categories.root.getWorldPosition(new T.Vector3());
      camera.lookAt(main.lerp(sidebar,.42));
      return;
    }
    host.setPhase('loading');menu().hide();
    host.setLobbyBackdrop(false);
    await Promise.all([host.venue('lake','day'),host.warmArt()]);
    camera.rotation.set(0,0,0);camera.updateMatrixWorld();host.anchorFlow();
    host.move('countdown');host.move('playing');host.move('finish');
    flowStage.clear();
    await menu().prepareResults(result,saved.receipt,async texture=>{renderer.initTexture(texture);},host.flow.signal);
    menu().showResults(result,song.id,loaded.difficulty.id,saved.receipt);host.setPhase('results');
    if(id==='result'||id==='sword-result'){frame(.4);menu().finishTally();frame(.02);return;}
    frame(timing.results+.1);menu().activate('afterResult');settleMenu(.85);
    if(id==='award'){
      if(menu().view!=='unlock')throw Error('Fixture did not earn a milestone');
      return;
    }
    for(const _award of saved.unlocked){
      if(menu().view!=='unlock')break;
      menu().activate('awardNext');settleMenu(.85);
    }
    if(menu().view!=='choices')throw Error('Fixture did not reach next workout');
    if(id==='summary'||id==='sword-summary'){menu().activate('summary');settleMenu();}
  }
  // A side view of two boxing down strikes beside a standing figure with height marks.
  async function downStrike(supplied:Chart){
    const at=playTime,punch=(dt:number,hand:Hand,row:'low'|'mid',dir:'D'|'DL'|'DR')=>
      ({t:at+dt,b:(at+dt)*supplied.bpm/60,k:'punch' as const,hand,row,col:1,dir});
    const loaded:Chart={...supplied,notes:[punch(.03,'L','low','D'),punch(.10,'R','mid','D')]};
    selectedVenue='lake';selectedMood='day';
    host.setPhase('loading');menu().hide();host.setLobbyBackdrop(false);flowStage.clear();
    const hud=host.ensureHUD();host.applyHousing('core');
    await Promise.all([host.venue('lake','day'),host.warmArt(),hud.ready]);
    const active=new GameEngine(loaded,profile,host.events);active.setEyeHeight(eye);
    host.model(loaded,active);host.anchorFlow();showHands(false);
    host.count(clock,1);host.setPhase('playing');
    clock=clockStart+at;qa.songTime=at;qa.time=clock;active.time=at;
    frame();host.uiRoot.visible=false;
    const shoulder=.875*eye,marks=new T.Group(),ink=new T.MeshBasicMaterial({color:'#ffffff',depthTest:false});
    const label=(text:string,y:number,color:string)=>{
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=64;
      const c=canvas.getContext('2d')!;c.font='700 40px "Malgun Gothic", sans-serif';c.fillStyle=color;c.fillText(text,6,46);
      const sprite=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(canvas),depthTest:false}));
      sprite.scale.set(.84,.105,1);sprite.position.set(0,y+.05,.78);sprite.renderOrder=11;marks.add(sprite);
    };
    const line=(y:number,color:string,text:string)=>{
      const bar=new T.Mesh(new T.BoxGeometry(.004,.005,2.5),ink.clone());(bar.material as T.MeshBasicMaterial).color.set(color);
      bar.position.set(0,y,-.75);bar.renderOrder=10;marks.add(bar);label(text,y,color);
    };
    line(eye,'#ffffff',`눈 ${eye.toFixed(2)} m`);
    line(shoulder,'#ffe27a',`어깨 ${shoulder.toFixed(2)} m`);
    line(shoulder-.18,'#7affc8','어깨 - 0.18 m');
    line(.55*eye,'#ff9a7a',`바닥 한계 ${(.55*eye).toFixed(2)} m`);
    const body=new T.MeshBasicMaterial({color:'#9fb4c8',transparent:true,opacity:.55,depthTest:false});
    const head=new T.Mesh(new T.SphereGeometry(.1,16,12),body);head.position.set(0,eye+.02,.08);
    const hip=.53*eye;
    const torso=new T.Mesh(new T.BoxGeometry(.2,shoulder-hip,.22),body);torso.position.set(0,(shoulder+hip)/2,.08);
    const legs=new T.Mesh(new T.BoxGeometry(.16,hip,.18),body);legs.position.set(0,hip/2,.08);
    for(const part of [head,torso,legs]){part.renderOrder=9;marks.add(part);}
    scene.add(marks);
    const centers=loaded.notes.map((_,i)=>({y:active.y(i),z:active.z(i),radius:active.radiusAt(i)}));
    contact={eye,shoulder,orbs:centers.map(c=>({...c,top:c.y+c.radius,belowShoulder:shoulder-(c.y+c.radius)}))};
    // Far and narrow so the side view is close to orthographic: heights read directly against the marks.
    camera.position.set(16,1.02,-.62);camera.lookAt(0,1.02,-.62);camera.zoom=7.2;camera.updateProjectionMatrix();
  }
  async function arena(id:string,loaded:Chart){
    if(id==='down-strike')return downStrike(loaded);
    if(id.startsWith('sword-'))return swordArena(id,loaded);
    const venue=requestedVenue()??namedVenue(id)??swordVenues['sword-'+id]??'lake';
    const mood=id.endsWith('-night')?'night':'day';
    selectedVenue=venue;selectedMood=mood;
    host.setPhase('loading');menu().hide();host.setLobbyBackdrop(false);flowStage.clear();
    const hud=host.ensureHUD();host.applyHousing(namedHousing(id)??housings[id]??'core');
    await Promise.all([host.venue(venue,mood),host.warmArt(),hud.ready,hud.setCoach?.(host.coach)]);
    const active=new GameEngine(loaded,profile,host.events);active.setEyeHeight(eye);
    host.model(loaded,active);host.anchorFlow();showHands(true,id.startsWith('fists'));
    if(id==='countdown'){
      const unit=countInUnit(loaded.bpm);
      host.count(clock-2.35*unit,unit);qa.songTime=-1.65*unit;
      frame(.02);return;
    }
    host.count(clock,1);host.setPhase('playing');
    const body=loaded.notes.find(n=>n.k===bodyShots[id]);
    const hits=id==='play-hit'||id==='play-deflect';
    const index=hits?loaded.notes.findIndex(n=>n.k==='punch'&&n.t>playTime&&
      (id==='play-deflect'?n.dir!=='F'&&n.row==='mid':n.dir==='F'&&n.row==='high')):-1;
    const note=loaded.notes[index];
    const time=note?note.t:body?body.t-.32:playTime;
    if(bodyShots[id]&&!body)throw Error(`Chart has no ${bodyShots[id]}`);
    if(hits&&note?.k!=='punch')throw Error('No suitable contact fixture');
    replay(active,time-(hits?.04:.001),1.8);
    clock=clockStart+time;qa.songTime=time;qa.time=clock;
    hud.update(clock-.4,0);
    const line=voiceScripts[host.coach].lines.find(l=>l.situation==='combo_50');
    if(line)hud.showVoice?.({line,text:line.ko,duration:2,playing:()=>true,mouth:()=>.26},clock-.4);
    if(note?.k==='punch'){
      active.time=time;
      const speed=7.2, before=active.deflects;
      const off=host.events.on('hit',value=>{if(value.index===index)contact={grade:value.grade,index,time,position:[value.x,value.y,value.z],speed};});
      const deflected=host.events.on('deflect',value=>{if(value.index===index)contact={metal:value.metal,index,time,position:[value.x,value.y,value.z],speed};});
      const cx=active.x(index),cy=active.y(index),cz=active.z(index);
      if(id==='play-hit'){
        const [vx,vy,vz]=aimedStrikeDirection(note.dir,0);
        host.strike(index,note.hand,vx*speed,vy*speed,vz*speed,time,speed);
        if(contact?.grade!=='PERFECT')throw Error('Fixture did not make a perfect hit');
      }else{
        // A rear-only pass emits metal on *exit*. Sweep across the closed side
        // so this exercises the same two tracked hand samples as a player.
        const axis=new T.Vector3(),hand=new TrackedHand();
        strikeFaceAxis('core',note.dir,-cx,active.punchEyeAt(index)-cy,-cz,axis,-active.beatAt(index));
        const rear=new T.Vector3(cx,cy,cz-Math.sign(axis.z)*SWEEP_DEPTH_TOLERANCE)
          .addScaledVector(axis,-.97*(active.radiusAt(index)+active.fistRadius));
        const tangent=new T.Vector3(-axis.y,axis.x,0).normalize().multiplyScalar(.10);
        hand.sample(rear.x-tangent.x,rear.y-tangent.y,rear.z,clock-.20/speed,time,active.head.z);
        hand.sample(rear.x+tangent.x,rear.y+tangent.y,rear.z,clock,time,active.head.z);
        const bounce=active.strikeTracked(index,note.hand,hand,clock);
        if(bounce!==-1||active.deflects!==before+1||active.states[index]||contact?.metal!==true)throw Error('Fixture did not make a metal deflect');
      }
      off();deflected();
      const h=Number(note.hand==='R');grips[h].position.set(cx*.86,cy-.10,cz+.26);
      grips[h].updateMatrix();
      clock+=.04;qa.songTime+=.04;
    }
    frame();
    // The game restores its neutral pitch on the first frame after leaving a board.
    if(id==='play-deflect'){camera.lookAt(-.28,1.37,-.64);frame();}
    else if(hits){camera.rotation.x=-.15;frame();}
    if(id.startsWith('fists')){camera.lookAt(0,1.25,-.58);frame();}
    if(id==='pause'){
      host.paused();flowStage.clear();flowStage.fade(.42);settleMenu();
    }
  }

  // SWORD-FEEL review: identical notes and cameras before and after the change.
  async function swordFeel(id:string,supplied:Chart){
    const [,,kind,style='steel',view='front']=id.split('-');
    const note=(dt:number,hand:Hand,col:SlashNote['col'],row:SlashNote['row'],dir:SlashNote['dir']):SlashNote=>
      ({t:swordTime+dt,b:(swordTime+dt)*supplied.bpm/60,k:'slash',hand,col,row,dir});
    const notes:SlashNote[]=kind==='targets'?[note(.10,'L',0,2,'R'),note(.10,'R',0,1,'R'),note(.10,'R',0,0,'any')]:
      kind==='count12'?Array.from({length:12},(_,i)=>note(.16+i*.06,i%2?'R':'L',(i%5-2) as SlashNote['col'],(i%3) as SlashNote['row'],
        (['UR','DL','any','U','DR','D','UL','R','any','L','DR','U'] as const)[i])):
      [note(3,'L',0,1,'U')];
    const loaded:Chart={...supplied,notes};
    selectedVenue='lake';selectedMood='day';
    host.setPhase('loading');menu().hide();host.setLobbyBackdrop(false);flowStage.clear();
    const hud=host.ensureHUD();host.applyHousing(style==='stone'?'stone':'steel');
    await Promise.all([host.venue('lake','day'),host.warmArt(),hud.ready]);
    const active=new GameEngine(loaded,profile,host.events);active.setEyeHeight(eye);
    host.model(loaded,active);host.anchorFlow();showHands(kind==='pose');
    host.count(clock,1);host.setPhase('playing');
    clock=clockStart+swordTime;qa.songTime=swordTime;qa.time=clock;active.time=swordTime;
    frame();host.uiRoot.visible=false;
    if(kind==='count12'){
      render();const all={...renderer.info.render};
      host.objectRoot.visible=false;render();const scene={...renderer.info.render};host.objectRoot.visible=true;
      contact={frame:{calls:all.calls,triangles:all.triangles},withoutObjects:{calls:scene.calls,triangles:scene.triangles},
        notes:{calls:all.calls-scene.calls,triangles:all.triangles-scene.triangles},
        positions:notes.map((_,i)=>[active.x(i),active.y(i),active.z(i)])};
      return;
    }
    if(kind==='pose'){
      // A right fist in a neutral handshake (punching forward, thumb up), seen from its right side.
      const settings={default:{},x90:{bladeAngleX:90},z10:{bladeOffsetZ:10}}[style as 'default'|'x90'|'z10']??{};
      Object.assign(profile,{bladeAngleX:0,bladeAngleY:0,bladeAngleZ:0,bladeOffsetX:0,bladeOffsetY:0,bladeOffsetZ:0,bladeLength:1},settings);
      grips[0].visible=objects.gloves.roots[0].visible=false;
      const grip=grips[1],root=objects.gloves.roots[1];
      grip.position.set(0,1.2,-.55);grip.updateMatrix();host.glovePoseChanged();
      grip.quaternion.copy(fistRotation(1,new T.Vector3(0,0,-1),new T.Vector3(0,1,0))).multiply(root.quaternion.clone().invert());
      grip.updateMatrix();grip.updateMatrixWorld(true);
      frame();host.uiRoot.visible=false;
      const base=new T.Vector3(),tip=new T.Vector3();objects.blades!.segment(1,1,base,tip);
      contact={settings,fist:root.getWorldPosition(new T.Vector3()).toArray(),base:base.toArray(),tip:tip.toArray(),
        upDegrees:tip.clone().sub(base).angleTo(new T.Vector3(0,1,0))*180/Math.PI};
      camera.position.set(3.2,1.62,-.98);camera.lookAt(0,1.62,-.98);camera.zoom=2.3;camera.updateProjectionMatrix();
      return;
    }
    if(kind==='settings'){
      // The paused board with the sword settings tab open.
      host.paused();flowStage.clear();flowStage.fade(.42);
      const panels=menu();panels.showPause('sword');settleMenu();
      aim(panels.pause.root,1.62);return;
    }
    if(kind==='targets'){
      const y=active.y(1),z=active.z(1);
      contact={positions:notes.map((_,i)=>[active.x(i),active.y(i),active.z(i)]),scale:active.radiusAt(1)};
      if(view==='exposed')camera.position.set(-1.7,y,z);else camera.position.set(0,y,z+1.7);
      camera.lookAt(0,y,z);camera.zoom=1;camera.updateProjectionMatrix();
    }
  }

  /** `sword-stream`: a real chart (`?chart=<url>&at=<seconds>`), shifted so that moment falls on the shot's clock. */
  async function streamed(supplied:Chart):Promise<Chart>{
    const query=new URLSearchParams(location.search),at=Number(query.get('at')??30);
    const source:Chart=await (await fetch(query.get('chart')!)).json();
    const notes=source.notes.map(n=>({...n,t:n.t-at+swordTime})).filter(n=>n.t>5&&n.t<swordTime+20);
    return {...supplied,notes,difficulty:source.difficulty};
  }
  async function swordArena(id:string,supplied:Chart){
    if(id.startsWith('sword-feel-'))return swordFeel(id,supplied);
    const loaded=id==='sword-stream'?await streamed(supplied):swordScenario(id,supplied);
    const venue=id.startsWith('sword-budget-')?id.slice('sword-budget-'.length):requestedVenue()??namedVenue(id)??swordVenues[id]??'lake';
    const mood=environments.find(place=>place.id===venue)?.fixedMood??(id.endsWith('-night')?'night':'day');
    selectedVenue=venue;selectedMood=mood;
    host.setPhase('loading');menu().hide();host.setLobbyBackdrop(false);flowStage.clear();
    const hud=host.ensureHUD();
    host.applyHousing(id==='sword-play-dark'||id==='sword-play-new'||id==='sword-clang'?'stone':'steel');
    await Promise.all([host.venue(venue,mood),host.warmArt(),hud.ready,hud.setCoach?.(host.coach)]);
    if(id==='sword-far')Object.assign(profile,{orbSpeedMode:'manual',orbSpeed:14,flightLead:5});
    if(id.startsWith('sword-budget-'))Object.assign(profile,{orbSpeedMode:'manual',orbSpeed:8,flightLead:5});
    const active=new GameEngine(loaded,profile,host.events);active.setEyeHeight(eye);
    host.model(loaded,active);host.anchorFlow();showHands(id!=='sword-far');
    if(id==='sword-pause')for(const grip of grips){grip.rotation.x=.64;grip.updateMatrix();}
    host.count(clock,1);host.setPhase('playing');
    clock=clockStart+swordTime;qa.songTime=swordTime;qa.time=clock;
    active.time=swordTime;
    if(id.startsWith('sword-budget-')){
      budget={frames:0,calls:0,triangles:0,notesPerSecond:8,leadSeconds:active.approach,speed:active.speed};
      for(let i=0;i<105;i++){
        const slice=swordTime+i/72;
        active.advance(slice,clock,true,(index,_score,_vx,_vy,_vz,miss)=>{
          const n=loaded.notes[index];if(!miss&&n.k==='slash')active.syntheticCut(index,n.hand,clock);
        });
        frame(1/72);
        budget.frames++;budget.calls=Math.max(budget.calls,renderer.info.render.calls);
        budget.triangles=Math.max(budget.triangles,renderer.info.render.triangles);
      }
      return;
    }
    const line=voiceScripts[host.coach].lines.find(l=>l.situation==='combo_50');
    if(id.startsWith('sword-play')||id==='sword-stream'){
      replay(active,swordTime-.001,1.8);
      if(line)hud.showVoice?.({line,text:line.ko,duration:2,playing:()=>true,mouth:()=>.26},clock-.4);
    }
    if(id==='sword-cut'||id==='sword-cut-late'||id==='sword-clang'||id==='sword-double'){
      const contacts:unknown[]=[];
      const unhit=host.events.on('hit',e=>{if(e.cut)contacts.push({index:e.index,grade:e.grade,point:{...e.cut.point},normal:{...e.cut.normal},speed:e.speed});});
      const unclang=host.events.on('deflect',e=>{if(e.cut)contacts.push({index:e.index,grade:'clang',point:{...e.cut.point}});});
      const stroke=new PreviewStroke(),axis=new T.Vector3(),offset=new T.Vector3(),origin=new T.Vector3(),end=new T.Vector3();
      for(let i=0;i<(id==='sword-double'?2:1);i++){
        const n=loaded.notes[i] as SlashNote,wrong=id==='sword-clang',hand=wrong?'R':n.hand,h=Number(hand==='R');
        const result=active.syntheticCut(i,hand,clock);
        if(wrong?result!==-1:!result||result===-1||result.grade!=='PERFECT')throw Error('소드 접촉 검증 실패');
        stroke.place(n,hand,active.x(i),active.y(i),active.beatAt(i),eye,profile.bladeLength!,active.radiusAt(i)+.03,SWORD_FEEDBACK_SPEED,wrong?.028:.04);
        const grip=grips[h],root=objects.gloves.roots[h];
        objects.blades!.segment(h,profile.bladeLength!,origin,end);
        axis.subVectors(end,origin).normalize().applyQuaternion(grip.quaternion.clone().invert());
        grip.quaternion.setFromUnitVectors(axis,stroke.axis);
        grip.position.copy(stroke.grip).sub(offset.copy(root.position).applyQuaternion(grip.quaternion));grip.updateMatrix();
      }
      const age=id==='sword-clang'?.022:id==='sword-cut-late'?.218:.04;
      unhit();unclang();contact={hits:contacts,ageMs:age*1000};frame(age);
    }else frame();
    if(id==='sword-far'){
      camera.zoom=2.8;camera.updateProjectionMatrix();host.uiRoot.visible=false;
      contact={distances:loaded.notes.map((_,index)=>-active.z(index))};
    }
    if(id==='sword-pause'){host.paused();flowStage.clear();flowStage.fade(.42);settleMenu();}
  }

  async function goto(id:string){
    if(active)throw Error('Load a fresh page for each shot');
    active=true;shot=id;
    await host.libraryReady;await document.fonts.ready;
    if(id==='entry')return;
    qa.frozen=true;
    // Immersive eye buffers exclude the page's desktop exit control.
    const pageHeader=document.querySelector<HTMLElement>('#stage header');
    if(pageHeader)pageHeader.style.display='none';
    const song=host.songs.find(s=>s.id===songId);
    if(!song)throw Error(`Missing review song ${songId}`);
    Object.assign(profile,{height:eye/.936*100,weight:72,reach:.748});
    Object.assign(host.choices,{venue:'lake',mood:'day',housing:'core'});
    camera.position.set(0,eye,0);camera.rotation.set(0,0,0);
    const panels=menu();
    const body=bodyShots[id];
    let sampleSong=song,level:Difficulty='hard';
    chart=await host.loadChart(song.id,level);
    if(body&&!chart.notes.some(n=>n.k===body)){
      outer:for(const candidate of [song,...host.songs.filter(s=>s.id!==song.id)])for(const difficulty of ['normal','easy','hard'] as const){
        if(!candidate.chartUrl[difficulty])continue;
        const alternate=await host.loadChart(candidate.id,difficulty);
        if(alternate.notes.some(n=>n.k===body)){chart=alternate;sampleSong=candidate;level=difficulty;break outer;}
      }
    }
    const rankFixture=id==='lobby-board'?new GameEngine(chart,profile,new GameEvents()):undefined;
    if(rankFixture)replay(rankFixture,chart.duration);
    await lobby(sampleSong,level,rankFixture?.result(chart.duration));
    if(id==='lobby-board')panels.activate('favorite');
    if(id==='sword-lobby'||id==='sword-list-shell'||swordSettingsShots[id]||id.startsWith('lobby')||id.startsWith('settings')||id.startsWith('list')){
      if(settings[id])panels.showSettings(settings[id]);
      if(swordSettingsShots[id])panels.showSettings(swordSettingsShots[id]);
      if(id==='sword-list-shell')panels.activate('quickList/housing');
      if(id.startsWith('list')){
        const kind=id==='list-venue'?'venue':'housing';
        panels.activate('quickList/'+kind);
        if(kind==='venue')panels.setListOffset(290);
        const thumbnails=kind==='venue'?environments.flatMap(place=>place.thumb?[place.thumb]:[]):housingCatalog.map(entry=>`assets/housings/${entry.id}/thumb.webp`);
        await waitFor(()=>thumbnails.every(path=>panels.quick.images.has(path)),`${kind} thumbnails`);
      }
      if(id==='sword-lobby'||id.startsWith('lobby')){
        await host.warmArt();showHands(true);
        if(id==='sword-lobby')for(const grip of grips){grip.rotation.x=.64;grip.updateMatrix();}
      }
      settleMenu();
      if(id==='sword-lobby'){
        const board=panels.modePanel,rays:Record<string,string[]>={};
        for(const hand of ['left','right'] as const){
          const ray=new MenuRay(hand,panels.root),grip=grips[Number(hand==='right')],rayOrigin=grip.getWorldPosition(new T.Vector3());
          rays[hand]=board.areas.map(area=>{
            const center=board.surface.mesh.localToWorld(new T.Vector3((area.x+area.w/2-board.surface.w/2)/500,
              (board.surface.h/2-area.y-area.h/2)/500,0));
            const selected=ray.read({hand,rayOrigin,rayDir:center.sub(rayOrigin).normalize(),trigger:false,stickY:0,buttonB:false},[board,panels.lobby]);
            if(selected!==area.id)throw Error(`Mode target missed by ${hand} controller: ${area.id}`);
            return selected;
          });
        }
        contact={modeRayHits:rays};
      }
      if(id==='lobby-coach')aim(panels.coach.plate.mesh,1.52);
      if(id==='lobby-board'||id.startsWith('list'))aim(panels.lobby.root,2.24);
      if(id==='lobby-strip')aim(panels.quick.strip.root,2.45);
      if(settings[id])aim(panels.center.root,1.34);
      if(id==='sword-list-shell'){
        camera.lookAt(panels.lobby.root.localToWorld(new T.Vector3(.12,(panels.lobby.surface.h/2-165)/500,0)));
        camera.zoom=1.22;camera.updateProjectionMatrix();
      }
      if(swordSettingsShots[id])aim(panels.center.root,1.34);
    }else if(id==='loading'||id==='sword-loading'){
      host.setPhase('loading');panels.hide();host.setLobbyBackdrop(false);host.anchorFlow();
      flowStage.holdBackdrop();flowStage.showLoading(song.title,labels[level]+'  ·  '+Math.round(song.bpm)+' BPM',{
        venue:environments.find(x=>x.id==='lake')!,mood:'day',coach:host.coach,random:[],mode:profile.mode,
      });
      await Promise.all([flowStage.setCoach(host.coach),flowStage.loadingCard.preparePicture(host.coach,host.flow.signal,profile.mode)]);
      flowStage.loading(.64);frame(.02);
    }else if(['result','award','next','summary','records','milestones','sword-result','sword-next','sword-summary'].includes(id)){
      await resultView(id,sampleSong,chart);
    }else await arena(id,chart);
    render();await elapsed();
  }

  function inspect(){
    const panels=menu();scene.updateMatrixWorld(true);
    const text:Record<string,Map<string,{px:number;meters:number;deg:number;distance:number;font:string}>>={};
    const sections:T.Object3D[]=[panels.root,host.uiRoot,flowStage.scene];
    for(const name of ['power-tier-meter','power-result']){
      const plate=scene.getObjectByName(name);
      if(plate?.visible)sections.push(plate);
    }
    const p=new T.Vector3(),s=new T.Vector3();
    const canvases=new Set<HTMLCanvasElement>();
    const paints=new Map<string,number>(),tint=new T.Color();
    const add=(color:string,count:number)=>paints.set(color,(paints.get(color)??0)+count);
    let hudQuads=0;
    for(const root of sections)root.traverseVisible(node=>{
      const mesh=node as T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
      if(mesh.name==='screen:batched-quads'||mesh.name==='screen:call-caption'){
        const {drawRange}=mesh.geometry;
        const ink=mesh.geometry.getAttribute('ink');
        for(let i=drawRange.start*2/3;i<(drawRange.start+drawRange.count)*2/3;i+=4){
          if(ink.getW(i)<.01)continue;
          hudQuads++;
          tint.setRGB(ink.getX(i),ink.getY(i),ink.getZ(i));
          add('#'+tint.getHexString().toUpperCase(),1);
        }
      }
      const canvas=mesh.material?.map?.image;
      if(canvas instanceof HTMLCanvasElement)canvases.add(canvas);
      if(!(canvas instanceof HTMLCanvasElement)||!mesh.geometry?.parameters?.height)return;
      const label=mesh.name||mesh.material.map?.name||'flow card';
      mesh.getWorldPosition(p);mesh.getWorldScale(s);
      const distance=p.distanceTo(camera.position), height=mesh.geometry.parameters.height*s.y;
      const entries=text[label]??=new Map();
      for(const {px,size,text:value} of qa.ink.get(canvas)?.values()??[]){
        const meters=size/canvas.height*height,deg=2*Math.atan(meters/(2*distance))*180/Math.PI;
        entries.set(`${px}/${deg.toFixed(3)}`,{px,meters,deg,distance,font:value});
      }
    });
    for(const canvas of canvases)for(const [color,count] of qa.colors.get(canvas)??[])add(color,count);
    if(shot==='entry')for(const element of document.querySelectorAll('#landing .title-art, #launch, #landing nav a')){
      const style=getComputedStyle(element);
      for(const paint of [style.color,style.backgroundColor,style.backgroundImage,style.borderTopColor,style.textDecorationColor]){
        for(const rgb of paint.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/g)){
          if(rgb[4]==='0')continue;
          add('#'+rgb.slice(1,4).map(value=>(+value).toString(16).padStart(2,'0')).join('').toUpperCase(),1);
        }
      }
    }
    const lighting=getSceneLook(scene).lighting;
    const isPortrait=(node:T.Object3D)=>node.name==='coach:portrait';
    const groups={objects:inventory([host.objectRoot,...objects.gloves.roots]),
      ui:inventory(sections,node=>!isPortrait(node)),coach:inventory(sections,isPortrait),
      place:inventory([host.environment.root],undefined,[lighting.lookProbe.value])};
    return {shot,flow:host.flow.state,menu:panels.view,venue:selectedVenue,mood:selectedMood,
      song:chart?.songId,difficulty:chart?.difficulty.id,songTime:qa.songTime,contact,completedCalories,budget,
      camera:{eye:camera.position.toArray(),rotation:camera.quaternion.toArray(),fov:camera.getEffectiveFOV(),zoom:camera.zoom},
      renderer:{...renderer.info.render,programs:renderer.info.programs?.length},
      colors:[...paints],hudQuads,text:Object.fromEntries(Object.entries(text).map(([key,rows])=>[key,[...rows.values()]])),groups};
  }
  async function places(){
    const rows=[];
    for(const place of environments){
      await host.venue(place.id,place.fixedMood??'day');host.environment.update(2,0,camera);
      const {lighting}=getSceneLook(scene);
      const day=lighting.lookProbe.value?.image as HTMLImageElement|undefined;
      let nightProbe;
      if(!place.fixedMood){
        scene.userData.mood='night';host.environment.update(2,0,camera);
        const image=lighting.lookProbe.value?.image as HTMLImageElement|undefined;
        if(image&&image!==day)nightProbe={url:image.src,w:image.naturalWidth,h:image.naturalHeight};
        scene.userData.mood='day';host.environment.update(2,0,camera);
      }
      rows.push({id:place.id,stats:{...host.environment.stats},probe:!!lighting.useProbe.value,nightProbe,
        ...inventory([host.environment.root],undefined,[lighting.lookProbe.value])});
    }
    return rows;
  }
  Object.assign(window,{__qaHook:{goto,freeze(value:boolean){qa.frozen=value;},step:frame,render,inspect,places,menu,settleMenu,camera,scene,ui:host.uiRoot,grips,objects}});
}
