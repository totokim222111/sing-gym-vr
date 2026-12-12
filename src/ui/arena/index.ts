import * as T from 'three';
import type { UiContext,GameUI } from '../types';
import type { FxLevel,StateEvent,HitEvent,GamePhase } from '../../game/events';
import type { LastResult } from '../../game/results';
import type { VoiceCaption } from '../../coach/voice/director';
import { voiceExpression } from '../../coach/voice/rig';
import { releaseMeshes } from '../../render/dispose';
import { pillarGeometry,flameGeometry,halo } from './props';
import { ResultBoard } from './resultBoard';
import { toonMat,outlineMat } from '../../render/toon';
import { fontsReady } from '../../render/style';
import { Type3D,textGeometry } from '../../render/type3d';
import { Builder,KoreanPlate,batch,C } from './geometry';
import { ScoreFlights } from './scoreFlight';
import { ArenaAudio } from './audio';

export const meta={id:'arena',title:'아레나',description:'입체 스코어·콤보와 파워 타워·경기장 반응'};
const dummy=new T.Object3D(),color=new T.Color(),target=new T.Vector3(),goldTone=new T.Color('#ffbd3d'),offMint=new T.Color('#b8f0db');
const TAU=Math.PI*2,noise=(i:number)=>{const v=Math.sin(i*127.1+311.7)*43758.5453;return v-Math.floor(v);};

class Arena implements GameUI {
  readonly id='arena';readonly root:T.Group;readonly ready:Promise<void>;readonly flights=new ScoreFlights();
  private scoreFrame=new T.Group();private left=new T.Group();private right=new T.Group();private comboRoot=new T.Group();private badge=new T.Group();private bell=new T.Group();private coin=new T.Group();
  private score=new Type3D(7,.34,C.cream,2.0);private combo=new Type3D(4,.75);private multiplier=new Type3D(4,.23,C.navy);private speed=new Type3D(6,.17,C.cream);private max=new Type3D(4,.24,C.coral);private banner=new Type3D(12,.53,C.yellow);private count=new Type3D(7,.95,C.yellow);private rank=new Type3D(1,1.1,C.yellow);
  private info=new KoreanPlate(3.15,2.05);private bubble=new KoreanPlate(1.6,.6,C.cream,.02,true);private name=new KoreanPlate(.75,.24);private portrait:T.Mesh;private portraitCanvas=document.createElement('canvas');private portraitMap:T.CanvasTexture;
  private pose:T.Mesh;private images=new Map<string,HTMLImageElement>();private poseImages=new Map<string,T.Texture>();
  private fx:FxLevel;private phase:GamePhase='select';private time=0;private eye=1.6;private energy=0;private beat=0;private lastMultiplier=0;private nextProgress=0;private progress=0;private off:(()=>unknown)[]=[];
  private scoreAt=-100;private comboAt=-100;private breakAt=-100;private energyAt=-100;private powerAt=-100;private bellAt=-100;private bannerAt=-100;private countAt=-100;private perfectAt=-100;private resultAt=-100;private bubbleAt=-100;private coinAt=-100;
  private caption?:VoiceCaption;private lastCombo=0;private power=0;private best=0;private expression='deadpan';private pendingExpression='deadpan';private speech='';private typed=-1;private result?:LastResult;private resultRow=-1;private lastTally=-1;
  private chips:T.InstancedMesh;private trails:T.InstancedMesh;private rings:T.InstancedMesh;private pillars:T.InstancedMesh;private cores:T.InstancedMesh;private beams:T.InstancedMesh;private heat:T.InstancedMesh;private ticks:T.InstancedMesh;private flames:T.InstancedMesh;
  private resultBoard=new ResultBoard();private resultBubble=new KoreanPlate(1.85,.52,C.cream,.025,true,'down');private marquee:T.InstancedMesh;private beads:T.InstancedMesh;private haloMesh:T.Mesh;private pillarInk:T.InstancedMesh;private failureAt=-100;private alert={value:0};
  private progressMesh:T.Mesh;private firePlayed=new Uint8Array(5);
  private flameTime={value:0};private pillarPos=new Float32Array(24);
  private fireBorn=new Float64Array(5).fill(-100);private fireX=new Float32Array(5);private fireY=new Float32Array(5);private fireZ=new Float32Array(5);private fireSeed=0;
  private texts:Type3D[];private batches:T.InstancedMesh[];private audio=new ArenaAudio();private unlock=()=>this.audio.unlock();
  private sword=false;
  constructor({root,events,fx,eye,mode}:UiContext){
    this.root=root;this.fx=fx;this.eye=eye;root.name='ui-arena';root.add(this.resultBoard,this.resultBubble,this.left,this.right,this.banner,this.count,this.rank,this.info,this.pose=new T.Mesh(new T.PlaneGeometry(1.1,1.7),new T.MeshBasicMaterial({transparent:true,alphaTest:.08,depthWrite:true,toneMapped:false})));
    this.sword=mode==='sword';this.placeSides();
    const b=new Builder();
    b.box(2.45,.82,.25,C.navy,0,.48,-.16,.10).box(2.30,.66,.075,C.yellow,0,.48,-.008,.07).box(2.18,.54,.06,C.navy,0,.48,.045,.055);
    for(const x of [-1.08,1.08])for(const y of [.18,.78])b.add(new T.CylinderGeometry(.037,.037,.045,6),C.cream,x,y,.105,Math.PI/2);
    const frame=b.mesh(this.scoreFrame);this.alarmMaterial(frame.material as T.MeshToonMaterial);frame.geometry.translate(0,-.48,0);this.scoreFrame.position.y=.48;this.left.add(this.scoreFrame);
    for(const x of [-.91,.91])b.box(.11,1.65,.16,C.navy,x,-.74,-.19).box(.25,.12,.28,C.yellow,x,-1.52,-.15);
    b.ring(.47,.06,C.navy,-.78,-.42,0).ring(.414,.027,C.yellow,-.78,-.42,.04).box(.73,.22,.08,C.navy,-.78,-1.09,0);
    // A small embossed legend, physically part of the frame.
    b.mesh(this.left);
    this.score.position.set(0,0,.12);this.scoreFrame.add(this.score);this.left.add(this.badge,this.coin,this.bubble,this.name);this.score.set('0000000',-100,false);this.score.shine();
    this.badge.position.set(1.05,1.02,.08);new Builder().add(new T.CylinderGeometry(.36,.36,.15,40),C.navy,0,0,0,Math.PI/2).add(new T.CylinderGeometry(.305,.305,.17,40),C.yellow,0,0,.02,Math.PI/2).mesh(this.badge);this.multiplier.position.z=.22;this.badge.add(this.multiplier);this.multiplier.set('×1',-100,false);
    this.coin.position.set(-.78,-.42,.06);this.portraitCanvas.width=this.portraitCanvas.height=512;this.portraitMap=new T.CanvasTexture(this.portraitCanvas);this.portraitMap.colorSpace=T.SRGBColorSpace;
    this.portrait=new T.Mesh(new T.CircleGeometry(.386,48),new T.MeshBasicMaterial({map:this.portraitMap,toneMapped:false,side:T.DoubleSide}));this.coin.add(this.portrait);
    this.bubble.position.set(.52,-.42,.09);this.name.position.set(-.78,-1.09,.06);this.name.draw('지피짱');this.bubble.visible=false;
    const r=new Builder();r.box(.85,2.63,.30,C.navy,.92,-.20,-.20,.12).box(.35,2.12,.04,C.cream,.92,-.22,-.025,.10).box(1.05,.18,.52,C.navy,.92,-1.55,-.17).box(.92,.09,.48,C.yellow,.92,-1.42,-.13);
    r.box(.84,.34,.10,C.navy,.92,-1.16,.25,.05).add(textGeometry('M/S',.13),C.cream,1.17,-1.16,.325);
    // Finial arch with a real bell below it.
    r.box(.1,.50,.12,C.navy,.58,1.14,-.16).box(.1,.50,.12,C.navy,1.25,1.14,-.16).box(.78,.10,.12,C.navy,.92,1.39,-.16);this.alarmMaterial(r.mesh(this.right).material as T.MeshToonMaterial);
    this.right.add(this.comboRoot,this.speed,this.max,this.bell);this.comboRoot.position.set(-.55,.32,.06);this.comboRoot.add(this.combo);this.combo.position.y=.14;new Builder().add(textGeometry('COMBO',.17),C.navy,0,-.51,-.03).mesh(this.comboRoot);this.combo.set('0',-100,false);this.comboRoot.visible=false;
    this.speed.position.set(.72,-1.15,.34);this.speed.set('0.0',-100,false);this.max.position.set(.92,1.64,.12);this.max.set('MAX!',-100,false);this.max.visible=false;
    this.bell.position.set(.92,1.2,-.02);new Builder().add(new T.CylinderGeometry(.13,.24,.28,16),C.yellow,0,-.13,0).ring(.24,.035,C.navy,0,-.28,0).add(new T.SphereGeometry(.045,8,6),C.coral,0,-.32,0).mesh(this.bell);
    this.ticks=batch(this.right,new T.BoxGeometry(1,1,1),15);
    const pillarGeo=pillarGeometry();this.pillars=batch(root,pillarGeo,8);(this.pillars.material as T.MeshToonMaterial).vertexColors=true;this.pillarInk=batch(root,pillarGeo,8,outlineMat(.005,C.navy));this.cores=batch(root,new T.OctahedronGeometry(1,0),8,toonMat('#ffffff',{steps:3,emissive:'#ffffff',emissiveIntensity:.3}));
    const xs=[1.9,4.6,5.6,5.4],zs=[-9.5,-6.5,-3.4,-.4];
    for(let i=0;i<8;i++){const pair=i>>1,x=(i%2?-1:1)*xs[pair],z=zs[pair];this.pillarPos[i*3]=x;this.pillarPos[i*3+2]=z;dummy.position.set(x,0,z);dummy.rotation.set(0,0,0);dummy.scale.setScalar(1);dummy.updateMatrix();this.pillars.setMatrixAt(i,dummy.matrix);this.pillarInk.setMatrixAt(i,dummy.matrix);this.pillars.setColorAt(i,color.set('#ffffff'));}this.pillars.count=this.pillarInk.count=8;
    this.marquee=batch(this.scoreFrame,new T.IcosahedronGeometry(.027,0),40,new T.MeshBasicMaterial({color:'#ffffff'}));this.beads=batch(root,new T.IcosahedronGeometry(1,0),80,new T.MeshBasicMaterial({color:'#ffffff'}));
    this.chips=batch(root,new T.BoxGeometry(1,1,1),2000,toonMat('#ffffff',{steps:3,rim:{width:.15,strength:.35},emissive:'#ffffff',emissiveIntensity:.12}));
    this.trails=batch(root,new T.CylinderGeometry(.006,.003,1,3),500,new T.MeshBasicMaterial({color:'#ffffff',blending:T.AdditiveBlending,transparent:true,depthWrite:false}));
    this.beams=batch(root,new T.BoxGeometry(.025,1,.025),8,new T.MeshBasicMaterial({color:C.yellow,blending:T.AdditiveBlending,transparent:true,opacity:.38,depthWrite:false}));
    this.heat=batch(root,new T.BoxGeometry(.012,.025,1),40,new T.MeshBasicMaterial({color:C.yellow,transparent:true,opacity:.22,depthWrite:false}));
    const progressGeo=new T.RingGeometry(5.105,5.135,128,1,Math.PI/2,-TAU);const progressIndex=progressGeo.index!;for(let i=0;i<progressIndex.count;i+=3){const b=progressIndex.getX(i+1);progressIndex.setX(i+1,progressIndex.getX(i+2));progressIndex.setX(i+2,b);}this.progressMesh=new T.Mesh(progressGeo,new T.MeshBasicMaterial({color:C.mint}));this.progressMesh.rotation.x=-Math.PI/2;this.progressMesh.position.set(0,.018,1.5);root.add(this.progressMesh);
    this.rings=batch(root,new T.TorusGeometry(1,.014,3,12),160,new T.MeshBasicMaterial({color:'#ffffff'}));
    const flameMat=toonMat(C.yellow,{steps:3,emissive:C.coral,emissiveIntensity:.35});const compile=flameMat.onBeforeCompile.bind(flameMat);flameMat.onBeforeCompile=(shader,renderer)=>{compile(shader,renderer);shader.uniforms.flameTime=this.flameTime;shader.vertexShader='uniform float flameTime;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed.x+=sin(position.y*4.+flameTime*6.)*max(0.,position.y+.1)*.17;');};flameMat.customProgramCacheKey=()=> 'arena-flames';
    this.flames=batch(this.comboRoot,flameGeometry(),10,flameMat);flameMat.color.set('#ffffff');flameMat.vertexColors=true;this.haloMesh=halo(this.comboRoot);
    this.resultBoard.position.set(.55,eye-.2,-4.7);this.resultBubble.position.set(-2.8,eye+1.0,-4.6);this.resultBubble.visible=false;this.info.position.set(.50,eye+.1,-4.2);this.count.position.set(0,eye+.15,-6);this.banner.position.set(0,5.15,-6);this.rank.position.set(0,eye+1.38,-4.2);this.pose.position.set(-2.4,eye-.1,-4.15);this.pose.visible=this.rank.visible=this.count.visible=this.banner.visible=false;
    this.texts=[this.score,this.combo,this.multiplier,this.speed,this.max,this.banner,this.count,this.rank,this.resultBoard.score];this.batches=[this.chips,this.trails,this.rings,this.cores,this.beams,this.heat,this.ticks,this.flames,this.marquee,this.beads];
    this.off.push(events.on('state',s=>this.state(s)),events.on('hit',h=>{if(!h.pendingSwing)this.hit(h);}),events.on('swingScore',h=>this.hit(h)),events.on('reset',()=>this.reset()),events.on('fx',v=>{this.fx=v.value;}),events.on('comboBreak',v=>this.comboBreak(v.combo,v.time)),events.on('energy',v=>this.energyChange(v.level,v.previous,v.time)),events.on('phase',v=>{this.phase=v.value;if(v.value!=='playing')this.comboRoot.visible=false;this.info.visible=v.value!=='playing'&&v.value!=='countdown';if(v.value!=='playing')this.count.visible=false;this.rank.visible=this.pose.visible=false;this.resultBoard.visible=this.resultBubble.visible=v.value==='results';if(v.value!=='results'){this.left.visible=this.right.visible=true;this.left.position.y=this.leftHeight;this.right.position.y=this.rightHeight;}if(v.value==='countdown'){this.count.scale.setScalar(1);this.count.position.z=-6;this.count.tint(C.yellow);}if(v.value==='playing'){this.left.visible=this.right.visible=true;}}),events.on('panel',v=>{if(this.phase!=='results'){this.info.draw(v.text);this.info.visible=v.visible&&this.phase!=='countdown';}}),events.on('countdown',v=>{this.countAt=v.time;this.count.set(v.value>0?String(v.value):'GO!',v.time);this.count.visible=true;this.audio.play('count');}),events.on('results',v=>this.showResults(v.result,v.time)),events.on('layout',v=>{this.eye=v.eye;this.left.position.y=this.leftHeight;this.right.position.y=this.rightHeight;this.info.position.y=v.eye+.1;}));
    this.off.push(events.on('mode',v=>{this.sword=v.value==='sword';this.placeSides();}));
    document.addEventListener('pointerdown',this.unlock,{once:true});document.addEventListener('keydown',this.unlock,{once:true});
    this.ready=Promise.all([fontsReady,...['deadpan','smug','delight','shock','apology'].map(name=>this.loadImage(name)),...['cheer','praise','finish'].map(name=>new Promise<void>((resolve,reject)=>{const texture=new T.TextureLoader().load(new URL(`assets/coach/chatjip/chibi/pose/${name}.png`,document.baseURI).href,()=>resolve(),undefined,reject);texture.colorSpace=T.SRGBColorSpace;this.poseImages.set(name,texture);}))]).then(()=>{this.drawPortrait();this.name.refresh();this.info.refresh();this.resultBoard.instructions.refresh();});
  }
  get displayedScore(){return this.flights.displayed;}
  private get leftHeight(){return this.eye+(this.sword?1.83:1.05);}
  private get rightHeight(){return this.eye+(this.sword?1.65:1.12);}
  private placeSides(){
    const left=this.sword?4.72:2.7,right=this.sword?3.52:2.7,depth=this.sword?5.9:5.5;
    this.left.position.set(-left,this.leftHeight,-depth);this.left.rotation.y=Math.atan2(left,depth);
    this.right.position.set(right,this.rightHeight,-depth);this.right.rotation.y=-Math.atan2(right,depth);
  }
  private loadImage(name:string){return new Promise<void>((resolve,reject)=>{const image=new Image();image.onload=()=>{this.images.set(name,image);resolve();};image.onerror=()=>reject(Error(`코치 초상화: ${name}`));image.src=new URL(`assets/coach/chatjip/chibi/expr/${name}.png`,document.baseURI).href;});}
  private drawPortrait(){const c=this.portraitCanvas.getContext('2d')!;c.fillStyle=C.cream;c.fillRect(0,0,512,512);const image=this.images.get(this.expression);if(image){const s=512/image.height;c.drawImage(image,256-image.width*s/2,0,image.width*s,512);}this.portraitMap.needsUpdate=true;}
  showVoice(caption:VoiceCaption,time:number){this.caption=caption;const text=caption.text,expression=voiceExpression(caption);if(this.phase==='results')this.resultBubble.draw(text);this.speech=text;this.bubbleAt=time;this.typed=-1;this.pendingExpression=expression;if(expression!==this.expression)this.coinAt=time;}
  private state(s:StateEvent){this.progress=s.progress;this.nextProgress=s.nextMultiplier;if(s.combo!==this.lastCombo){this.comboAt=this.time;if(s.combo!==0||this.time-this.breakAt>.75){this.combo.set(String(s.combo),this.time);this.comboRoot.visible=s.combo>=5;}this.lastCombo=s.combo;}if(s.multiplier!==this.lastMultiplier){this.lastMultiplier=s.multiplier;this.multiplier.set(`×${s.multiplier}`,this.time);}}
  private hit(h:HitEvent){if(h.grade==='MISS'){if(h.noteKind!=='punch'&&h.noteKind!=='slash')this.failureAt=h.time;return;}this.flights.launch(h.score,h.x,h.y,h.z,(h.noteKind==='punch'||h.noteKind==='slash')?(h.hand==='L'?0:1):2,h.grade==='PERFECT'?7:h.grade==='GREAT'?5:3,h.time);if(h.noteKind!=='punch'&&h.noteKind!=='slash'){if(h.grade==='PERFECT')this.perfectAt=h.time;return;}this.power=h.power;this.best=Math.max(this.best,h.power);this.powerAt=h.time;this.speed.set(h.speed.toFixed(1),h.time);if(h.grade==='PERFECT')this.perfectAt=h.time;if(h.power>=1){this.bellAt=h.time;this.audio.play('bell',1);}}
  private energyChange(level:number,previous:number,time:number){this.energy=level;this.energyAt=time;this.score.tint(level===4?C.yellow:C.cream);this.combo.tint(level>=3?C.yellow:level===2?C.coral:level===1?C.yellow:C.cream);if(level>previous){this.milestone(level===4?'FEVER!':level===3?'×3!':level===2?'25 COMBO!':'×1.5!',time);this.audio.play(level===4?'fever':'rise');}}
  private milestone(text:string,time:number){this.banner.set(text,time);this.bannerAt=time;this.audio.play('banner');if(this.fx!=='low')for(let i=0;i<(this.fx==='high'?5:2);i++){this.fireBorn[i]=time+.12*i;this.fireX[i]=(i%2?-1:1)*(4+noise(i+this.fireSeed)*5);this.fireY[i]=7+noise(i+10)*4;this.fireZ[i]=-16-noise(i+20)*12;}this.firePlayed.fill(0);this.fireSeed++;}
  private comboBreak(combo:number,time:number){this.breakAt=time;this.lastCombo=combo;this.combo.set(String(combo),time,false);this.comboRoot.visible=true;this.audio.play('break');}
  private showResults(result:LastResult,time:number){this.result=result;this.resultAt=time;this.resultBoard.show(result);this.resultBubble.visible=false;this.count.visible=false;this.count.tint(C.navy);this.resultRow=-1;this.lastTally=-1;this.info.visible=false;this.rank.visible=this.pose.visible=true;this.rank.set(result.rank,time);this.rank.tint(result.rank==='S'||result.rank==='A'?C.yellow:C.cream);(this.pose.material as T.MeshBasicMaterial).map=this.poseImages.get(result.rank==='S'||result.rank==='A'?'cheer':result.rank==='B'?'praise':'finish')!;(this.pose.material as T.MeshBasicMaterial).needsUpdate=true;this.audio.play('rank');if(result.rank==='S'||result.rank==='A')this.milestone(result.rank==='S'?'SUPER!':'AMAZING!',time+.2);}
  private reset(){this.caption=undefined;this.failureAt=-100;this.alert.value=0;this.scoreAt=this.comboAt=this.coinAt=this.bubbleAt=-100;this.speed.set('0.0',-100,false);this.count.visible=false;this.count.tint(C.yellow);this.flights.reset();this.score.set('0000000',-100,false);this.lastCombo=this.energy=this.best=0;this.lastMultiplier=1;this.multiplier.set('×1',-100,false);this.energyAt=-100;this.left.visible=this.right.visible=true;this.left.position.y=this.leftHeight;this.right.position.y=this.rightHeight;this.resultBoard.visible=this.resultBubble.visible=false;this.score.tint(C.cream);this.result=undefined;this.resultAt=this.bellAt=this.breakAt=this.bannerAt=this.powerAt=this.perfectAt=-100;this.fireBorn.fill(-100);this.rank.visible=this.pose.visible=false;}
  private alarmMaterial(material:T.MeshToonMaterial){const compile=material.onBeforeCompile.bind(material);material.onBeforeCompile=(shader,r)=>{compile(shader,r);shader.uniforms.arenaAlert=this.alert;shader.fragmentShader='uniform float arenaAlert;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight=mix(outgoingLight,vec3(1.,.25,.12),arenaAlert);\n#include <opaque_fragment>');};material.customProgramCacheKey=()=> 'arena-alarm';}
  private put(mesh:T.InstancedMesh,x:number,y:number,z:number,sx:number,sy:number,sz:number,hex:string,rx=0,ry=0,rz=0){if(mesh.count>=mesh.instanceMatrix.count)return;dummy.position.set(x,y,z);dummy.rotation.set(rx,ry,rz);dummy.scale.set(sx,sy,sz);dummy.updateMatrix();mesh.setMatrixAt(mesh.count,dummy.matrix);mesh.setColorAt(mesh.count++,color.set(hex));}
  update(time:number,beatPhase:number){
    this.time=time;this.alert.value=time>=this.failureAt?Math.max(0,1-(time-this.failureAt)/.3)*.85:0;this.beat=beatPhase;this.flameTime.value=time;for(const text of this.texts)text.update(time);for(const mesh of this.batches)mesh.count=0;
    const pulse=Math.pow(1-beatPhase,3),breakAge=time-this.breakAt,dark=breakAge<.4?.18+.82*breakAge/.4:1;
    if(this.flights.update(time)){this.scoreAt=this.flights.arrivalAt;this.score.set(String(Math.round(this.displayedScore)).padStart(7,'0'),this.scoreAt);this.audio.play('tick',-1);}
    const scoreAge=time-this.scoreAt;this.scoreFrame.scale.setScalar(1+(scoreAge<.24?.06*Math.sin(scoreAge/.24*Math.PI):0));
    const ca=time-this.comboAt;this.combo.scale.setScalar(1+(ca<.25?.25*Math.sin(ca/.25*Math.PI):0));this.combo.rotation.z=ca<.25?Math.sin(ca/.25*Math.PI)*.07*(this.lastCombo%2?1:-1):0;
    if(breakAge<.75){this.comboRoot.visible=breakAge<.18;this.comboRoot.rotation.z=breakAge*.4;this.comboRoot.position.y=.32-3*breakAge*breakAge;for(let j=0;j<24;j++){const x=2.2+(noise(j)*1.1-.55),y=this.eye+.58+noise(j+30)*.65-4*breakAge*breakAge;this.put(this.chips,x+(noise(j+50)-.5)*breakAge*2,y,-5.4+noise(j+80)*.3,.12,.16,.08,j%2?C.cream:C.yellow,breakAge*8,j,breakAge*5);}}else{this.comboRoot.rotation.z=0;this.comboRoot.position.y=.32;}
    const ea=time-this.energyAt;this.badge.rotation.y=ea>=0&&ea<.55?Math.sin(ea/.55*TAU)*.24:0;this.badge.scale.setScalar(1+(ea<.55?.2*Math.sin(ea/.55*Math.PI):0));
    const bubbleAge=time-this.bubbleAt;this.bubble.visible=this.caption?.playing()??false;this.bubble.scale.setScalar(Math.max(.01,Math.min(1,bubbleAge/.16)+Math.sin(Math.min(1,bubbleAge/.28)*Math.PI)*.12)*Math.min(1,Math.max(0,((this.caption?.duration??0)-bubbleAge)/.15)));
    if(this.bubble.visible){const typed=Math.floor(Math.min(1,bubbleAge/.25)*this.speech.length);if(typed!==this.typed){this.typed=typed;const value=this.speech.slice(0,typed);this.bubble.draw(value);}}
    const coinAge=time-this.coinAt;this.coin.rotation.y=coinAge<.18?Math.PI*coinAge/.18:0;if(coinAge>=.09&&this.expression!==this.pendingExpression){this.expression=this.pendingExpression;this.drawPortrait();}this.portrait.scale.x=coinAge>=.09&&coinAge<.18?-1:1;this.coin.position.y=-.42+(bubbleAge<.6?Math.sin(bubbleAge*18)*.035*Math.max(0,1-bubbleAge/.6):0);
    this.left.updateMatrixWorld();this.right.updateMatrixWorld();
    // Score embers travel on different quadratic arcs and arrive together at 450ms.
    target.set(0,.48,.22);target.applyMatrix4(this.left.matrix);if(scoreAge>=0&&scoreAge<.18){const r=.12+scoreAge*2;this.put(this.rings,target.x,target.y,target.z+.02,r,r,r,C.yellow);}
    for(let i=0;i<this.flights.capacity;i++){const age=time-this.flights.born[i],delay=this.flights.hand[i]===2?0:.15;if(age<delay||age>=.45||this.fx==='low')continue;const p=(age-delay)/(.45-delay),o=i*3,count=this.fx==='high'?this.flights.quality[i]:3,hex=this.flights.hand[i]===2?C.yellow:this.flights.hand[i]===0?C.mint:C.coral;
      for(let j=0;j<count;j++){const lift=.9+noise(i*11+j)*1.5,sway=(noise(i*21+j)-.5)*1.4,x=this.flights.xyz[o]*(1-p)+target.x*p+Math.sin(p*Math.PI)*sway,y=this.flights.xyz[o+1]*(1-p)+target.y*p+Math.sin(p*Math.PI)*lift,z=this.flights.xyz[o+2]*(1-p)+target.z*p+Math.sin(p*Math.PI)*(noise(j)-.5);this.put(this.chips,x,y,z,.035+.018*(j%2),.055,.035,hex,time*9,j,time*6);this.put(this.trails,x+.025,y-.055,z+.025,1,.12,1,hex,.25,0,-.45);}}
    const marqueePhase=Math.floor(time*(this.energy===4?18:4)+this.beat*4)%36;
    for(let i=0;i<36;i++){const q=i/36*6.02;let x,y;if(q<2.30){x=-1.15+q;y=.355;}else if(q<3.01){x=1.15;y=.355-(q-2.30);}else if(q<5.31){x=1.15-(q-3.01);y=-.355;}else{x=-1.15;y=-.355+(q-5.31);}const hot=scoreAge<.13||i===marqueePhase||this.energy===4&&i%3===marqueePhase%3;this.put(this.marquee,x,y,.10,1,1,1,hot?C.yellow:'#a3a38e');}
    // Power puck rises in 120ms then falls under gravity. Twelve cells retain heat.
    const pa=time-this.powerAt,puck=pa<.12?this.power*Math.sin(Math.max(0,pa)/.12*Math.PI/2):Math.max(0,this.power-3.8*(pa-.12)**2);
    for(let i=0;i<12;i++){const passed=this.power>i/12&&pa>=.12*(i/12)/Math.max(.01,this.power)&&pa<.92,hex=passed?(i<5?C.mint:i<9?C.yellow:C.coral):C.navy;this.put(this.ticks,.92,-1.00+i*.155,.065,.25,.115,.055,hex);if(passed)this.ticks.setColorAt(this.ticks.count-1,color.set(hex).multiplyScalar(.35+.65*Math.max(0,1-Math.max(0,pa-.12)/.8)));}
    this.put(this.ticks,.92,-1.03+puck*1.98,.17,.31,.13,.13,C.yellow);this.put(this.ticks,1.28,-1.00+this.best*1.98,.10,.14,.035,.09,C.coral,0,0,.6);this.put(this.ticks,1.28,-1.06+this.best*1.98,.10,.14,.035,.09,C.coral,0,0,-.6);
    const bellAge=time-this.bellAt;this.bell.rotation.z=bellAge<.8?Math.sin(bellAge*35)*.28*(1-bellAge/.8):0;this.max.visible=bellAge<.7;this.max.scale.setScalar(1+(bellAge<.3?.3*Math.sin(bellAge/.3*Math.PI):0));
    if(bellAge<.6)for(let j=0;j<12;j++){const a=j*TAU/12;this.put(this.chips,3.5+Math.cos(a)*bellAge*1.7,this.eye+1.45+Math.sin(a)*bellAge*1.7,-5.3,.06,.06,.04,C.yellow,0,0,time*5+j);}
    // Obelisk cores remain opaque; optional beams have a tiny screen footprint.
    for(let i=0;i<8;i++){const on=(i>>1)<this.energy,o=i*3,x=this.pillarPos[o],z=this.pillarPos[o+2],fill=on?Math.min(1,Math.max(0,ea*3-(i>>1)*.12)):0;
      this.put(this.cores,x,.65,z+.145,.07*(1+.10*pulse),.51,.045,on?(dark<.9?C.mint:this.energy>=3?'#ffcb45':C.yellow):'#b8f0db');if(on)this.cores.setColorAt(this.cores.count-1,color.set(C.yellow).lerp(goldTone,.15+.75*pulse).lerp(offMint,1-fill).multiplyScalar(.90+.10*pulse));
      if(on&&this.fx!=='low'){this.put(this.beams,x,2.1+pulse*.3,z,1,(1.3+pulse*.6)*dark,1,C.yellow);for(let j=0;j<3;j++){const a=(time*.55+j*.33+i*.15)%1;this.put(this.chips,x+Math.sin(j*3+i)*.13,1.6+a*1.5,z,.025,.04,.025,C.yellow);}}}
    // Opaque toon flame tongues behind the combo, with vertex-shader movement.
    if(this.energy>=2&&this.comboRoot.visible)for(let j=0;j<8;j++){const a=(j/7-.5)*Math.PI*.9;this.put(this.flames,(j-3.5)*.18,-.30,-.14,.95,(this.energy===4?1.50:this.energy===3?1.25:1)*(.73+.28*noise(j+40)),1,'#ffffff',0,0,(j%2?.08:-.08)+a*.10);}
    if(this.energy===1&&this.comboRoot.visible)for(let j=0;j<5;j++){const a=time*1.5+j*TAU/5;this.put(this.chips,2.1+Math.cos(a)*.61,this.eye+.57+Math.sin(a)*.55,-5.3,.06,.06,.04,C.yellow,0,0,a);}
    if(this.energy>=3&&this.comboRoot.visible&&Math.sin(time*24)>0)for(let j=0;j<4;j++)this.put(this.chips,2.1+(j-1.5)*.23,this.eye+1.15,-5.3,.025,.25,.025,C.lavender,0,0,j%2?.6:-.6);
    this.haloMesh.visible=this.energy===4;this.haloMesh.rotation.z=time*.55;
    if(this.energy===4&&this.fx!=='low')for(let i=0;i<(this.fx==='high'?36:16);i++){const side=i%2?-1:1,z=-18+((time*5+i*.65)%16);this.put(this.heat,side*(1.48+noise(i)*.8),.28+noise(i+70)*1.2,z,1,1,.32+noise(i),C.yellow);}
    // Fireworks: five fixed origins, 32/64 opaque elongated sparks each.
    for(let i=0;i<5;i++){const age=time-this.fireBorn[i];if(age<0||age>1.45||this.fx==='low')continue;if(!this.firePlayed[i]){this.firePlayed[i]=1;this.audio.play('firework',i%2?-1:1);}const n=this.fx==='high'?24:16;
      for(let j=0;j<n;j++){const az=j*2.39996,dy=1-2*(j+.5)/n,dx=Math.sqrt(1-dy*dy),speed=2.2+noise(j+i*9)*2.3,x=this.fireX[i]+Math.cos(az)*dx*age*speed,y=this.fireY[i]+dy*age*speed-1.6*age*age,z=this.fireZ[i]+Math.sin(az)*dx*age*speed,s=.025*Math.min(1,(1.45-age)*3);this.put(this.chips,x,y,z,s,.16+age*.08,s,j%3===0?C.yellow:i%2?C.coral:C.mint,0,az,-az);}}
    const ba=time-this.bannerAt;this.banner.visible=ba>=0&&ba<1.25;this.banner.position.z=-6-Math.max(0,1-ba/.28)*16;this.banner.position.y=5.2;this.banner.scale.setScalar(ba<.98?1:Math.max(.01,1-(ba-.98)/.27));if(ba>=.98&&ba<1.4&&this.fx!=='low')for(let j=0;j<36;j++){const age=ba-.98,a=j*2.4;this.put(this.chips,Math.cos(a)*age*5,5.2+Math.sin(a)*age*3,-6,.05,.10,.035,j%2?C.yellow:C.mint,age*10,j,0);}
    // Shared ring batch: multiplier progress, voice ripples, floor and song progress.
    for(let i=0;i<32;i++){if(i/32>this.nextProgress)break;target.set(1.05+Math.sin(i*TAU/32)*.40,1.02+Math.cos(i*TAU/32)*.40,.16);target.applyMatrix4(this.left.matrix);this.put(this.beads,target.x,target.y,target.z,.018,.018,.018,C.mint);}
    for(let i=0;i<20;i++){const a=i*TAU/20+time*.15;target.set(-.78+Math.cos(a)*.53,-.42+Math.sin(a)*.53,.04);target.applyMatrix4(this.left.matrix);this.put(this.beads,target.x,target.y,target.z,.013,.013,.013,C.lavender);}
    if(bubbleAge>=0&&bubbleAge<.75)for(let i=0;i<3;i++){const a=(bubbleAge+i*.18)% .75;target.set(-.78,-.42,.025);target.applyMatrix4(this.left.matrix);this.put(this.rings,target.x,target.y,target.z,.43+a*.3,.43+a*.3,.43+a*.3,C.yellow);}
    this.progressMesh.geometry.setDrawRange(0,Math.round(this.progress*128)*6);const progressAngle=this.progress*TAU;this.put(this.chips,Math.sin(progressAngle)*5.12,.035,1.5-Math.cos(progressAngle)*5.12,.06,.025,.06,C.cream);
    const perfectAge=time-this.perfectAt;if(perfectAge<.3)this.put(this.rings,0,.025,0,.6+perfectAge*6,.6+perfectAge*6,.6+perfectAge*6,C.yellow,Math.PI/2);
    const countAge=time-this.countAt;if(this.phase==='countdown'||(this.count.visible&&countAge<.45)){this.count.position.y=this.eye+.15+Math.max(0,1-countAge/.14)*2;this.count.scale.setScalar(countAge<.15?1+.12*Math.sin(countAge/.15*Math.PI):1);if(countAge<.3)this.put(this.rings,0,.035,-6,.2+countAge*5,.2+countAge*5,.2+countAge*5,C.yellow,Math.PI/2);}else if(this.phase!=='results')this.count.visible=false;
    if(this.phase==='results'&&this.result){const r=this.result,age=time-this.resultAt,slide=Math.min(1,Math.max(0,age/.38));this.left.position.y=this.leftHeight-slide*5;this.right.position.y=this.rightHeight-slide*5;this.left.visible=this.right.visible=slide<1;this.comboRoot.visible=false;this.bubble.visible=false;this.info.visible=false;this.count.visible=false;
      this.rank.position.set(.55,this.eye+1.8+Math.max(0,1-age/.35)*3,-4.7);this.rank.rotation.z=age<.55?Math.sin(age*30)*.035:0;this.pose.position.set(-2.8,this.eye-.18+Math.abs(Math.sin(age*3))*.05,-4.6);this.pose.visible=true;this.resultBoard.position.set(.55,this.eye-.2,-4.7);this.resultBubble.position.set(-2.8,this.eye+1.0,-4.6);
      const tally=Math.round(r.score*Math.min(1,Math.max(0,age-.4)/1.1)),row=Math.min(6,Math.floor(Math.max(0,age-.45)*5));if(tally!==this.lastTally){this.lastTally=tally;this.resultBoard.score.set(String(tally),time,false);if(age<1.5)this.audio.play('tally');}this.resultBoard.reveal(row);this.resultBubble.visible=this.caption?.playing()??false;
      if(age<.4)this.put(this.rings,.55,.04,-4.2,.3+age*5,.3+age*5,.3+age*5,C.yellow,Math.PI/2);
      if((r.rank==='S'||r.rank==='A')&&age<6&&this.fx!=='low')for(let j=0;j<(this.fx==='high'?200:70);j++){const a=(age+noise(j)*3)%4;this.put(this.chips,(noise(j+100)-.5)*11+Math.sin(age+j)*.2,6-a*1.5,-3-noise(j+200)*5,.045,.085,.012,j%3===0?C.yellow:j%3===1?C.mint:C.coral,age*3+j,age*2,j);}
    }
    for(const mesh of this.batches){mesh.visible=mesh.count>0;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
  }
  dispose(){for(const fn of this.off)fn();document.removeEventListener('pointerdown',this.unlock);document.removeEventListener('keydown',this.unlock);this.audio.dispose();releaseMeshes(this.root,true);for(const texture of this.poseImages.values())texture.dispose();this.root.clear();}
}
export function createUI(context:UiContext):GameUI{return new Arena(context);}
