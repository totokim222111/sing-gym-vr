import * as T from 'three';
import { brightStage, GAME_NAME, horizonColor, ink, stageRing } from './tuning';
import { makeCard, type CardKind } from './cards';
import { menuFonts } from '../menu/graphics';
import { currentCoach } from './coachSelection';
import { coachNames,coachProfile,type RigCoachId } from '../coach/rig/selection';
import { LoadingCard, type LoadingChoices } from './loadingCard';
import { Backdrop } from './backdrop';
import { Portrait } from '../coach/rig/portrait';
import { RigAnimator } from '../coach/rig/animator';
import type { VoiceCaption } from '../coach/voice/director';
import { animateVoice } from '../coach/voice/rig';
import { placeCallPortrait } from '../menu/coach';
import type { Mood } from '../render/mood';
import type { GameMode } from '../game/types';
import type { EnvironmentSettings } from '../environments/types';
import { warmScene } from './warm';

const sat=T.MathUtils.clamp;
const flat=(color:string)=>new T.MeshBasicMaterial({color,transparent:true,depthTest:false,depthWrite:false,toneMapped:false,fog:false});
export class FlowStage {
  readonly scene=new T.Scene();
  private anchor=new T.Group();
  readonly loadingCard=new LoadingCard();
  private backdrop=new Backdrop();
  private maps=new Map<string,T.Texture>();
  private songs=new Map<string,T.CanvasTexture>();
  private card=new T.Mesh(new T.PlaneGeometry(1,1),flat('#ffffff'));
  private beam={value:-2};
  private dust:T.Points<T.BufferGeometry,T.ShaderMaterial>;
  private rig?:Portrait;
  private warmedPortrait?:Portrait;
  private disposed=false;
  private horizonFrom=new T.Color();
  private horizonTo=new T.Color();
  private horizonAt=-Infinity;
  private neonStage=false;
  private lobbyVisuals=false;
  private loadingCoach?:RigCoachId;
  private coach=currentCoach();
  private actor=new RigAnimator(coachProfile(this.coach));
  private caption?:VoiceCaption;
  private eye=1.6;
  private kind:CardKind='song';
  private size=3;
  private zoom=1;
  private releaseFonts?:()=>void;
  readonly ready:Promise<void>;
  currentTitle='';
  opacity=0;
  constructor(cinematic=true){
    this.card.renderOrder=4;
    this.card.material.onBeforeCompile=shader=>{
      shader.uniforms.uSweep=this.beam;
      shader.fragmentShader='uniform float uSweep;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
      #ifdef USE_MAP
      diffuseColor.rgb+=vec3(.35,.85,.95)*exp(-90.*abs(vMapUv.x-.18*vMapUv.y-uSweep))*diffuseColor.a;
      #endif
`);
    };
    const pixelsCanvas=document.createElement('canvas');pixelsCanvas.width=1024;pixelsCanvas.height=384;
    const c=pixelsCanvas.getContext('2d')!;
    const g=new T.BufferGeometry();
    this.dust=new T.Points(g,new T.ShaderMaterial({uniforms:{gather:{value:0},alpha:{value:1},tint:{value:new T.Color(ink.edge)}},
      vertexShader:'attribute vec3 scatter;uniform float gather;void main(){vec4 p=modelViewMatrix*vec4(mix(scatter,position,gather),1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(8./-p.z,1.5,4.);}',
      fragmentShader:`uniform float alpha;uniform vec3 tint;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(tint,alpha*(1.-smoothstep(.25,.5,r)));
      #include <colorspace_fragment>
      }`,transparent:true,depthWrite:false,depthTest:false}));
    this.dust.frustumCulled=false;this.dust.renderOrder=2;
    this.scene.add(this.backdrop.mesh,this.anchor);this.anchor.add(this.card,this.dust,this.loadingCard.root);
    this.clear();this.alignRing(0,0);
    this.ready=cinematic?menuFonts().then(async release=>{
      if(this.disposed){release();return;}
      this.releaseFonts=release;
      const mark=new Image();
      mark.src=new URL('environments/kit/flow-wordmark.webp',document.baseURI).href;
      let logo:T.Texture<HTMLImageElement|HTMLCanvasElement>;
      try{
        await mark.decode();
        if(this.disposed)return;
        logo=new T.Texture(mark);
        logo.colorSpace=T.SRGBColorSpace;
        logo.generateMipmaps=false;logo.minFilter=T.LinearFilter;logo.needsUpdate=true;
      }catch{
        if(this.disposed)return;
        logo=makeCard('logo',GAME_NAME);
      }
      this.maps.set('logo',logo);
      c.drawImage(logo.image,0,0,1024,384);
      const pixels=c.getImageData(0,0,1024,384).data,target:number[]=[],scatter:number[]=[];
      let seed=31;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      for(let y=45;y<308;y+=6)for(let x=45;x<979;x+=6)if(pixels[(y*1024+x)*4+3]>190){
        target.push((x-512)*3.25/1024,(192-y)*3.25/1024,0);
        scatter.push((rand()-.5)*8,(rand()-.5)*3,rand()*-2);
      }
      g.setAttribute('position',new T.Float32BufferAttribute(target,3));
      g.setAttribute('scatter',new T.Float32BufferAttribute(scatter,3));
    }):Promise.resolve();
  }
  async warmOpening(renderer:T.WebGLRenderer,camera:T.Camera,signal:AbortSignal){
    await this.ready;signal.throwIfAborted();
    this.card.material.map=this.maps.get('logo')??null;
    await warmScene(renderer,this.backdrop.mesh,camera,this.scene,signal,undefined,'entry/sky');
    await warmScene(renderer,this.card,camera,this.scene,signal,undefined,'entry/wordmark');
    await warmScene(renderer,this.dust,camera,this.scene,signal,undefined,'entry/dust');
  }
  warmCount(renderer:T.WebGLRenderer){
    for(const key of ['READY','3','2','1','GO']){
      if(this.maps.has(key))continue;
      const map=makeCard('count',key);
      this.maps.set(key,map);renderer.initTexture(map);
    }
  }
  setCoach(id:RigCoachId){
    if(this.disposed)return Promise.resolve();
    if(this.rig&&id===this.coach&&this.rig.status!=='fallback')return this.rig.ready;
    this.coach=id;this.caption=undefined;this.rig?.dispose();
    this.rig=new Portrait(id);this.actor=new RigAnimator(coachProfile(id));
    this.anchor.add(this.rig.mesh);this.rig.frameCall(.66,.68);this.rig.mesh.renderOrder=5;
    return this.rig.ready;
  }
  loadingCoachIsWarm(id:RigCoachId){return this.coach===id&&!!this.rig&&this.warmedPortrait===this.rig;}
  async warmLoadingCoach(renderer:T.WebGLRenderer,camera:T.Camera,signal:AbortSignal){
    const rig=this.rig;
    if(!rig||rig.status!=='ready'||rig===this.warmedPortrait)return;
    await warmScene(renderer,rig.mesh,camera,this.scene,signal,undefined,'song/coach-gpu');
    this.warmedPortrait=rig;
  }
  coverLoading(){
    const u=this.backdrop.uniforms;
    const line=u.line.value,fill=u.fill.value,strength=u.strength.value,sweep=u.sweep.value;
    this.loadingCard.fade(0);this.line(0);this.progress(-1);
    return ()=>{
      this.line(line);this.progress(fill,strength,!!sweep);this.loadingCard.reveal();
    };
  }
  horizon(id:string,animate=true){
    const sky=this.backdrop.uniforms.sky.value;
    this.horizonFrom.copy(sky);
    this.horizonTo.set(id==='random'?'#b9f4ff':horizonColor(id));
    this.horizonAt=animate?performance.now():-Infinity;
    if(!animate)sky.copy(this.horizonTo);
    if(this.lobbyVisuals)this.backdrop.selectAmbient(id);
  }
  showLobby(id:string){this.lobbyVisuals=true;this.backdrop.selectAmbient(id);}
  prepareLobbyAmbient(id:string,renderer:T.WebGLRenderer,signal:AbortSignal){return this.backdrop.prepareAmbient(id,renderer,signal);}
  holdLobby(){this.backdrop.holdAmbient();}
  neon(id:string,animate=false){
    this.neonStage=true;
    const u=this.backdrop.uniforms;
    u.day.value=0;u.dark.value.set(ink.dark);u.rim.value.set('#b7f5ff');
    this.scene.userData.mood='night';this.scene.userData.flowDay=false;
    this.horizon(id,animate);
  }
  arena(){this.neonStage=false;this.lobbyVisuals=false;}
  holdBackdrop(){this.fade(1);this.line(1);this.progress(1,.92,true);}
  place(x:number,y:number,z:number,yaw:number,env:string,mood:Mood='night',lighting?:EnvironmentSettings['lighting']){
    this.eye=y;this.anchor.position.set(x,0,z);this.anchor.rotation.y=yaw;
    const day=brightStage(env,mood),u=this.backdrop.uniforms;
    u.origin.value.set(x,y-.65,z);
    this.dust.position.set(0,y+.28,-2.75);
    if(this.neonStage)return;
    this.scene.userData.mood=mood;this.scene.userData.flowDay=day;
    u.day.value=Number(day);
    u.sky.value.set(day?lighting?.sky??'#a8d9ee':horizonColor(env));
    u.rim.value.set(day?lighting?.rim??'#c6f3ea':ink.mint);
    u.dark.value.set(day?'#102236':ink.dark);
  }
  get openingShade(){return this.backdrop.uniforms.day.value?.76:1;}
  get blackOnly(){const u=this.backdrop.uniforms;return this.opacity>=.999&&u.line.value<.001&&u.fill.value<0&&!this.card.visible&&!this.dust.visible&&!this.loadingCard.root.visible;}
  alignRing(x:number,z:number){this.backdrop.uniforms.rimOrigin.value.set(x,.017,z+stageRing.z);}
  fade(v:number){this.opacity=sat(v,0,1);this.backdrop.uniforms.opacity.value=this.opacity;}
  line(v:number){this.backdrop.uniforms.line.value=v;}
  progress(v:number,strength=1,sweep=false){
    const u=this.backdrop.uniforms;u.fill.value=v;u.strength.value=strength;u.sweep.value=Number(sweep);
  }
  showLoading(title:string,meta:string,choices:LoadingChoices){
    this.loadingCoach=choices.coach;this.backdrop.uniforms.rim.value.set(ink.edge);
    this.currentTitle=[title,meta,choices.venue.title].join(' · ');this.card.visible=false;
    this.loadingCard.show(this.eye,title,meta,choices);
  }
  loading(value:number){this.loadingCard.progress(value);}
  particles(gather:number,alpha:number){this.dust.visible=alpha>0;this.dust.material.uniforms.gather.value=gather;this.dust.material.uniforms.alpha.value=alpha;}
  cardFade(v:number){
    this.card.visible=v>.002;this.card.material.opacity=v;
    const w=this.size*this.zoom*(.965+.035*v);this.card.scale.set(w,w*384/1024,1);
  }
  private display(kind:CardKind,map:T.Texture|undefined,title:string){
    if(!map)return;
    this.kind=kind;this.currentTitle=title;this.beam.value=-2;this.zoom=1;
    this.size=kind==='call'?2.65:kind==='logo'?3.25:kind==='count'?3.12:kind==='finish'?3.65:3.8;
    this.card.position.set(0,this.eye+(kind==='logo'?.28:.035),kind==='logo'?-2.75:-2.55);
    this.card.material.map=map;this.cardFade(1);
  }
  logo(alpha:number,p:number){this.display('logo',this.maps.get('logo'),GAME_NAME);this.beam.value=p*1.65-.3;this.cardFade(alpha);}
  finishAt(p:number){
    if(this.kind!=='finish'&&!this.caption)this.actor.play('finish',performance.now()/1000);
    if(!this.maps.has('finish'))this.maps.set('finish',makeCard('finish','FINISH'));
    this.display('finish',this.maps.get('finish'),'FINISH');this.zoom=.77+.23*Math.min(1,p*6)+.08*Math.sin(Math.PI*Math.min(1,p*5));this.beam.value=p*2.2-.5;this.cardFade(Math.min(1,p*12,(1-p)*8));
  }
  title(title:string){
    const key=title==='GO!'?'GO':title;
    if(!this.maps.has(key))this.maps.set(key,makeCard('count',key));
    this.display('count',this.maps.get(key),key);
  }
  songCard(title:string,subtitle:string,detail:string){
    const key=[title,subtitle,detail].join('|');let map=this.songs.get(key);
    if(!map){map=makeCard('song',title,subtitle,detail);this.songs.set(key,map);
      if(this.songs.size>5){const oldest=this.songs.keys().next().value!;this.songs.get(oldest)?.dispose();this.songs.delete(oldest);}
    }
    return {map,key};
  }
  showSong(card:ReturnType<FlowStage['songCard']>){
    this.loadingCard.complete();this.display('song',card.map,card.key);this.cardFade(0);
  }
  greet(){this.display('call',this.maps.get('call'),this.caption?.text??'');}
  showVoice(caption:VoiceCaption, card:'call'|'finish'|'loading', mode?:GameMode){
    this.caption=caption;
    animateVoice(this.actor,caption,performance.now()/1000);
    if(card==='loading'){this.loadingCard.voice(this.coach,caption.text);return;}
    this.maps.get(card)?.dispose();
    this.maps.set(card,card==='call'
      ?makeCard('call',caption.text,coachNames[this.coach],`트리거 또는 ${mode==='sword'?'휘두르기로':'펀치로'} 건너뛰기`)
      :makeCard('finish','FINISH','',caption.text));
    if(card==='call')this.greet();
  }
  clear(){this.caption=undefined;this.actor.speak('',performance.now()/1000);this.loadingCard.root.visible=false;this.fade(0);this.line(0);this.progress(-1);this.cardFade(0);this.particles(0,0);this.currentTitle='';}
  render(renderer:T.WebGLRenderer,camera:T.Camera,head:T.Vector3){
    if(this.neonStage){
      const p=sat((performance.now()-this.horizonAt)/400,0,1);
      this.backdrop.uniforms.sky.value.copy(this.horizonFrom).lerp(this.horizonTo,p*p*(3-2*p));
    }
    this.backdrop.update(head,this.lobbyVisuals);if(this.loadingCard.root.visible)this.loadingCard.tick();
    if(!this.backdrop.mesh.visible&&!this.card.visible&&!this.dust.visible&&!this.loadingCard.root.visible)return 0;
    const rig=this.rig?.mesh;
    const loading=this.loadingCard.root.visible;
    if(rig)rig.visible=!!(loading&&this.loadingCoach===this.coach||(this.kind==='finish'||this.kind==='call')&&this.card.visible&&this.card.material.opacity>.02)&&this.rig?.status==='ready';
    if(rig?.visible){
      if(loading){
        if(rig.parent!==this.loadingCard.call)placeCallPortrait(this.rig!,this.loadingCard.call);
      }else{
        if(rig.parent!==this.anchor){
          this.anchor.add(rig);this.rig!.frameCall(.66,.68);rig.renderOrder=5;
        }
        rig.position.copy(this.card.position);
        if(this.kind==='finish'){
          const pixel=this.card.scale.x/1024;
          rig.position.x+=(258-512)*pixel;rig.position.y+=(192-317)*pixel;rig.position.z+=.012;
          rig.scale.setScalar(89*pixel);
        }else{
          const k=this.card.scale.x/2.65;
          rig.position.x-=.88*k;rig.position.y-=.005*k;rig.position.z+=.01;
          rig.scale.setScalar(.65*k*Math.min(1,this.card.material.opacity*1.7));
        }
      }
      this.actor.setMouthOpen(this.caption?.playing()?this.caption.mouth():null);
      this.rig?.apply(this.actor.update(performance.now()/1000));
    }

    const start=renderer.info.render.calls;
    renderer.render(this.scene,camera);
    return renderer.info.render.calls-start;
  }
  dispose(){this.disposed=true;this.loadingCard.dispose();this.rig?.dispose();this.releaseFonts?.();for(const map of [...this.maps.values(),...this.songs.values()])map.dispose();this.backdrop.dispose();for(const m of [this.card,this.dust]){m.geometry.dispose();m.material.dispose();}}
}

