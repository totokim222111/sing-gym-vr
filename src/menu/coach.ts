import * as T from 'three';
import { C, Surface, outline, rule, textWidth, wrap, write, type Ink } from './graphics';
import { Portrait } from '../coach/rig/portrait';
import { currentCoach } from '../flow/coachSelection';
import { coachNames,coachProfile,type RigCoachId } from '../coach/rig/selection';
import { RigAnimator } from '../coach/rig/animator';
import type { ResultRank } from '../game/results';
import type { VoiceCaption } from '../coach/voice/director';
import { animateVoice } from '../coach/voice/rig';
import { speechLines } from './speech';
import type { VoiceLanguage } from '../coach/voice/script';

export function drawCoachCall(c:Ink,id:RigCoachId,line:string,random=false,captionSize=29){
  outline(c,{x:8,y:8,w:524,h:line?491:393});
  write(c,coachNames[id],31,53,43,C.cream,'left',undefined,'',750);
  if(random)write(c,'무작위',502,53,32,C.edge,'right');
  if(!line)return;
  rule(c,29,397,482);
  const width=450,weight=650;
  const split=(size:number)=>speechLines(line,width,text=>textWidth(c,text,size,weight));
  let size=Math.min(captionSize,31),lines=split(size);
  if(lines.length>1){
    size=27;
    lines=split(size);
  }
  if(lines.length>2){
    size=24;
    lines=split(size);
  }
  const step=lines.length>2?36:46;
  lines.forEach((text,i)=>write(c,text,270,449+(i-(lines.length-1)/2)*step,size,C.cream,'center',undefined,'',weight));
}

const lobbyCallWidth=492,lobbyCallHeight=814;
function* drawLobbyCall(c:Ink,id:RigCoachId,line:string,random:boolean){
  outline(c,{x:5,y:7,w:482,h:line?735:622});
  const center=lobbyCallWidth/2;
  const tint=c.createRadialGradient(center,258,20,center,258,309);
  tint.addColorStop(0,'#35617b9e');tint.addColorStop(1,'#10283d68');
  c.beginPath();c.roundRect(10,12,472,547,12);c.fillStyle=tint;c.fill();
  c.fillStyle='#102c40ed';c.beginPath();c.roundRect(17,557,458,61,8);c.fill();
  write(c,coachNames[id],37,586,41,C.cream,'left',undefined,'',750);
  if(random)write(c,'무작위',460,586,27,C.edge,'right',undefined,'',650);
  if(!line)return;
  yield;
  rule(c,18,636,456);
  const size=29,width=442,weight=650;
  const lines=speechLines(line,width,text=>textWidth(c,text,size,weight));
  const visible=lines.length<=2&&lines.every(text=>textWidth(c,text,size,weight)<=width)
    ?lines:wrap(c,line,width,size,2,weight);
  visible.forEach((text,i)=>write(c,text,center,687+(i-(visible.length-1)/2)*39,size,C.cream,'center',undefined,'',weight));
}

export function placeCallPortrait(rig:Portrait,parent:T.Group){
  rig.frameCall(.80,.70);
  rig.mesh.scale.setScalar(.68);rig.mesh.position.set(0,.045,.015);
  rig.mesh.rotation.y=0;rig.mesh.renderOrder=30;
  parent.add(rig.mesh);
}

/** World-anchored call window. Captions have their own strip below the portrait. */
export class MenuCoach{
  readonly root=new T.Group();
  private plate=new Surface(540,507,'lobby-call',27,1.2,25,false);
  private lobbyPlate?:Surface;
  private inLobby=false;
  private id=currentCoach();
  private rig?:Portrait;
  private hiitPhoto?:HTMLImageElement;
  private pending?:{id:RigCoachId;rig:Portrait;ready:Promise<void>;request:AbortController};
  private random=false;
  private disposed=false;
  private actor=new RigAnimator(coachProfile(this.id));
  private line?:string;
  private caption?:VoiceCaption;
  private warmed=new WeakMap<T.Texture,number>();
  readonly ready:Promise<void>;
  constructor(eager=true,private warm?:(root:T.Object3D,signal:AbortSignal)=>Promise<void>){
    this.root.name='menu:coach';
    this.root.position.set(1.54,1.55,-2.10);this.root.rotation.y=-.60;
    this.root.add(this.plate.mesh);
    this.ready=eager?this.setCoach(this.id):Promise.resolve();
  }
  setCoach(id:RigCoachId=this.id,random=false,warm=true):Promise<void>{
    this.hiitPhoto=undefined;
    if(this.rig)this.rig.mesh.visible=true;
    this.random=random;
    this.line=undefined;
    this.paint(this.caption?.text??'');
    if(this.pending?.id===id)return this.pending.ready;
    this.cancelPending();
    if(this.disposed||this.rig&&id===this.id)return Promise.resolve();
    const rig=new Portrait(id),request=new AbortController();
    const ready=rig.ready.then(async()=>{
      if(request.signal.aborted)return;
      if(warm&&rig.status==='ready')await this.warm?.(rig.mesh,request.signal);
      if(this.pending?.rig!==rig)return;
      this.pending=undefined;
      if(rig.status!=='ready'){rig.dispose();return;}
      this.rig?.dispose();this.rig=rig;this.id=id;
      this.actor=new RigAnimator(coachProfile(id));this.placePortrait(rig);
      this.line=undefined;this.showVoice();
    }).catch(()=>{
      if(this.pending?.rig===rig)this.cancelPending();
    });
    this.pending={id,rig,ready,request};
    return ready;
  }
  /** Qwen uses the same rendered outfit portrait as the HIIT selector.
   * Keep the dialogue rig for the song coach independent. */
  async setHiitPortrait(url:string){
    if(this.disposed||this.hiitPhoto?.src===url)return;
    this.cancelPending();
    if(this.rig)this.rig.mesh.visible=false;
    const photo=this.hiitPhoto=new Image();
    photo.src=url;
    this.line=undefined;this.paint('');
    try{await photo.decode();}catch{return;}
    if(!this.disposed&&this.hiitPhoto===photo){this.line=undefined;this.paint('');}
  }
  private cancelPending(){
    this.pending?.request.abort();this.pending?.rig.dispose();this.pending=undefined;
  }
  *textures(){yield* this.plate.textures();if(this.lobbyPlate)yield* this.lobbyPlate.textures();}
  setLobby(inLobby:boolean){
    if(this.inLobby===inLobby)return;
    this.inLobby=inLobby;this.line=undefined;
    if(inLobby&&!this.lobbyPlate){
      this.lobbyPlate=new Surface(lobbyCallWidth,lobbyCallHeight,'lobby-call-tall',27,1.2,4,false);
      this.root.add(this.lobbyPlate.mesh);
    }
    if(this.lobbyPlate)this.lobbyPlate.mesh.visible=inLobby;
    this.plate.mesh.visible=!inLobby;
    if(this.rig)this.placePortrait(this.rig);
    if(this.hiitPhoto)this.paint('');
  }
  layout(x:number,z:number,scale:number){
    this.root.rotation.y=this.inLobby?-.32:x<0?.60:-.60;
    this.root.position.x=x;
    this.root.position.z=z;
    this.root.scale.setScalar(scale);
  }
  private placePortrait(rig:Portrait){
    placeCallPortrait(rig,this.root);
    if(this.inLobby){
      rig.mesh.scale.setScalar(1.09);
      rig.mesh.position.set(0,.246,.015);
      rig.setFraming(.96,-.013,.425,true);
    }
  }
  async warmPostgame(language:VoiceLanguage,upload:(texture:T.Texture)=>Promise<void>,signal:AbortSignal){
    const situations=new Set(['milestone','milestone_big','session_result','next_song','new_record','water_break','full_combo']);
    const prepare=async(text:string)=>{
      signal.throwIfAborted();this.paint(text);
      const map=this.plate.texture;
      if(this.warmed.get(map)===map.version)return;
      await upload(map);this.warmed.set(map,map.version);
    };
    const {voiceScripts}=await import('../coach/voice/script');
    for(const line of voiceScripts[this.id].lines){
      if(situations.has(line.situation))await prepare(line[language]);
    }
    await prepare('');
  }
  celebrate(){this.actor.play('cheer',performance.now()/1000,7);}
  show(rank?:ResultRank){this.actor.play(rank?'praise':'greet',performance.now()/1000);}
  showVoice(caption?:VoiceCaption){
    this.caption=caption;
    const time=performance.now()/1000;
    if(caption)animateVoice(this.actor,caption,time);
    else this.actor.speak('',time);
    this.paint(caption?.text??'');
  }
  get lobbyCaptionKey(){return this.id+'/'+this.random;}
  *prepareLobbyCaption(line:string):Generator<void,T.Texture|undefined>{
    const plate=this.lobbyPlate;
    if(!plate)return;
    const key=this.lobbyCaptionKey+'/'+line;
    const cached=plate.pageTexture(key);
    return cached??(yield* plate.preparePage(key,c=>drawLobbyCall(c,this.id,line,this.random)));
  }
  private paint(line:string){
    if(this.line===line)return;
    this.line=line;
    const plate=this.inLobby?this.lobbyPlate!:this.plate;
    const photo=this.hiitPhoto;
    if(photo){
      const tall=this.inLobby;
      plate.paint(c=>{
        const w=tall?492:540,h=tall?620:400;
        outline(c,{x:8,y:7,w:w-16,h:h-8});
        if(photo.naturalWidth){
          const pw=photo.naturalWidth*(h-70)/photo.naturalHeight;
          c.drawImage(photo,(w-pw)/2,12,pw,h-70);
        }
        write(c,'큐웬짱',w/2,h-30,39,C.cream,'center',w-20,'',750);
      });
      return;
    }
    if(plate.usePage(this.id+'/'+this.random+'/'+line))return;
    plate.paint(c=>this.inLobby?drawLobbyCall(c,this.id,line,this.random):drawCoachCall(c,this.id,line,this.random));
  }
  update(time:number,eye:number){
    this.root.position.y=eye-(this.inLobby?.067:.06);
    if(this.caption&&!this.caption.playing())this.showVoice();
    if(this.hiitPhoto)return;
    this.actor.setMouthOpen(this.caption?.mouth()??null);
    this.rig?.apply(this.actor.update(time));
    if(this.inLobby)this.rig?.setFraming(.96,-.013,.425,true);
  }
  dispose(){
    this.disposed=true;
    this.cancelPending();
    this.rig?.dispose();this.plate.dispose();this.lobbyPlate?.dispose();
  }
}
