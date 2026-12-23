import * as T from 'three';
import {artFinish,SwordNotes,SwordEffects,SwordSabers,SwordStrokes,HAND_COLORS,type SwordNote,type Hand,type ShellStyle,type NoteKind} from '../objects/swordArt';
import {beadLabels,beadStyles,readBeadStyle,readShellStyle,shellLabels,shellStyles,type BeadStyle} from '../objects/swords/shells';
import {bladeChoices,bladeLabels,readBladeStyle,type BladeStyle} from '../objects/swords/blades';
import {loadEnvironment} from '../environments/registry';
import type {GameEnvironment} from '../environments/types';
import {copyLighting,getSceneLook} from '../render/sceneLook';
import {glows} from '../render/glow';
import {readEnvironmentMood} from '../render/mood';
import {preloadGlove,findModel} from '../render/models';
import {mechanicalGlove} from '../render/gloveAppearance';
import {Targets} from '../objects/orbs/targets';
import type {PlayChart,PunchNote,SlashNote} from '../game/types';
import {GameEngine} from '../game/engine';
import {GameEvents} from '../game/events';
import {cutAxes,slashPoint} from '../game/swordLayout';
import {readChart} from '../game/chart';

const $=<E extends HTMLElement>(s:string)=>document.querySelector<E>(s)!;
const stage=$('#stage'),labels=$('#labels'),hint=$('#hint'),place=$<HTMLSelectElement>('#place');
const auto=$<HTMLInputElement>('#auto'),length=$<HTMLInputElement>('#length');
const params=new URLSearchParams(location.search);
const views=['near','far','sabers','wave','cut','clang','hilt','ribbon','beads','cones','combos','vs','play','distant','cost','blades','closeup','tip','stroke'] as const;
type View=typeof views[number];
let view:View='near',ready=false,env:GameEnvironment,elapsed=0,frozen=false,eventStart=0;
const fixed=params.has('t')?Number(params.get('t')):null;
const renderer=new T.WebGLRenderer({antialias:true,alpha:false});
renderer.setPixelRatio(Math.min(2,devicePixelRatio));stage.prepend(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.035,550);
scene.userData.mood=readEnvironmentMood(params.get('mood'));
const bench=new T.Color('#243335'),background=new T.Color('#a9c5d1');
const params0=new URLSearchParams(location.search);
// The picked bead and cone render as the game does: one finish, one set of batches, the sabers and the cut
// pieces. Views that put several combinations side by side draw each other combination with its own finish.
const finish=artFinish({bead:readBeadStyle(params0.get('bead')),shell:readShellStyle(params0.get('shell'))});
const notes=new SwordNotes(finish),sabers=new SwordSabers(finish),fx=new SwordEffects(finish),strokes=new SwordStrokes();
// ?blade=<id from bladeChoices> picks the blade style; ?swing keeps the automatic swing on a fixed clock (?t=) for captures;
// ?bench hides the place behind the blade views so pixel metrics measure the blades alone.
let pickedBlade:BladeStyle=readBladeStyle(params.get('blade'));sabers.setStyle(pickedBlade);
const swingOnFixedClock=params.has('swing'),benchOnly=params.has('bench');
let closeDistance=.62;
// ?stroke=h|v|8 swings on a script: a horizontal slash, a vertical (overhead) slash or a figure-eight, with ?speed=
// the peak tip speed in m/s. A slash rests for 0.6 s, sweeps 150° once and rests again; ?t= freezes an instant.
const stroke=params.get('stroke'),strokeSpeed=Number(params.get('speed')??15),yAxis=new T.Vector3(0,1,0);
const strokeDir=new T.Vector3(),strokeA=new T.Vector3(),strokeB=new T.Vector3(),strokeC=new T.Vector3();
/** Peak-speed sweep time of a scripted slash (s): the eased 150° sweep reaches strokeSpeed at its middle. */
const slashTime=()=>1.5*2.6*(.117+Number(length.value)/100)/strokeSpeed;
/** Blade direction of hand h at script time t (the left hand mirrored), in the frame of the lab camera. */
function strokeDirection(h:number,t:number,out:T.Vector3){
  const reach=.117+Number(length.value)/100,omega=strokeSpeed/reach;
  if(stroke==='8'){
    const A=1,B=.42,w=omega/Math.hypot(A,2*B);
    strokeA.set(0,.862,-.507);strokeB.set(1,0,0);strokeC.set(0,.507,.862);
    out.copy(strokeA).addScaledVector(strokeB,A*Math.sin(w*t)).addScaledVector(strokeC,B*Math.sin(2*w*t));
  }else{
    const k=T.MathUtils.clamp((t-.6)/slashTime(),0,1),angle=2.6*(k*k*(3-2*k)-.5);
    // Both slash planes are turned to face the lab camera so the swept surface reads.
    if(stroke==='v'){strokeA.set(0,1,0);strokeB.set(-.82,0,-.57).normalize();out.copy(strokeA).multiplyScalar(Math.cos(angle+.6)).addScaledVector(strokeB,Math.sin(angle+.6));}
    else{strokeA.set(0,.75,-.66).normalize();strokeB.set(1,0,0);out.copy(strokeA).multiplyScalar(Math.cos(angle)).addScaledVector(strokeB,-Math.sin(angle));}
  }
  out.normalize();if(h===0)out.x=-out.x;return out;
}
const fists=new T.Group(),boxingRoot=new T.Group(),glowRoot=new T.Group();scene.add(notes.root,sabers.root,fx.root,strokes.mesh,fists,boxingRoot,glowRoot);
// The bead halos go into a shared glow batch, as the game's stage batch (begun once per frame).
const halos=glows(glowRoot);notes.glow=halos;
const others=new Map<string,{finish:ReturnType<typeof artFinish>;notes:SwordNotes}>();
function notesFor(bead:BeadStyle,cone:ShellStyle){
  if(bead===finish.style.bead&&cone===finish.style.shell)return notes;
  const key=bead+'+'+cone;let entry=others.get(key);
  if(!entry){const f=artFinish({bead,shell:cone});entry={finish:f,notes:new SwordNotes(f,48)};entry.notes.glow=halos;scene.add(entry.notes.root);others.set(key,entry);}
  return entry.notes;
}
const allNotes=()=>[notes,...[...others.values()].map(o=>o.notes)];
function beginNotes(t:number){
  for(const o of others.values())copyLighting(o.finish.uniforms,getSceneLook(scene).lighting);
  halos.begin(!params.has('nohalo'));for(const n of allNotes())n.begin(t,camera.position);
}
function endNotes(){for(const n of allNotes())n.end();}
// A boxing target (the default 메탈 코어 housing) under the same camera and place lighting.
const boxing=new Targets(boxingRoot);
const hands:Hand[]=['L','R'];
// Every bead and cone from the one exported list, with the menu's Korean labels.
const coneStyles=shellStyles;
type Bead=BeadStyle;
const coneLabels:Record<string,string>=shellLabels;
const readBead=readBeadStyle,readCone=readShellStyle;
let pickedBead=readBead(params.get('bead')),pickedCone=readCone(params.get('shell'));
const positions=new T.Vector3(),a=new T.Vector3(),b=new T.Vector3();
const q=new T.Quaternion(),angles=new T.Euler(),zAxis=new T.Vector3(0,0,1);
const normal=new T.Vector3(),bladePath=new T.Vector3();
const note:SwordNote={position:positions,angle:0,hand:'L',kind:'directional',scale:1.25};
const sample:SwordNote={...note,position:new T.Vector3()};
const gloveTurn=hands.map((_,i)=>new T.Quaternion().setFromEuler(new T.Euler(.14,i?-.48:.48,i?1.38:-1.38,'ZYX')));
const gripPoint=new T.Vector3();
let pointer=0,lastPointer=0,simulation=0,previous=0;
/** Applies one bead and one cone to a note record. */
let noteBead:Bead='gel',noteCone:ShellStyle='steel';
function dress(_target:SwordNote,bead:Bead,cone:ShellStyle){noteBead=bead;noteCone=cone;}
const combos=beadStyles.flatMap(bead=>coneStyles.map(cone=>({bead,cone})));

function label(x:number,y:number,text:string,cls=''){
  const el=document.createElement('span');el.className='label '+cls;el.style.left=x*100+'%';el.style.top=y*100+'%';el.textContent=text;labels.append(el);
}
function rule(y:number){const el=document.createElement('i');el.className='rule';el.style.top=y*100+'%';labels.append(el);}
const heights=[.575,.685,.795,.905],distances=[3,15,45],farDistances=[12,20];
const names=['위','왼쪽 위','왼쪽','왼쪽 아래','아래','오른쪽 아래','오른쪽','오른쪽 위','자유'];
const xColumn=(k:number)=>.145+k*.09;
const compact=()=>camera.aspect<.86;
function cellX(k:number){return compact()?.20+(k%5)*.171:xColumn(k);}
function cellY(k:number,row:number){return compact()?.435+(row*2+Math.floor(k/5))*.075:heights[row];}
const handName=(h:Hand)=>h==='L'?'왼손':'오른손';
const gridX=(i:number,n:number)=>(i+.5)/n;
const farX=(i:number)=>.13+i*.824/(combos.length-1);
function describe(){
  labels.replaceChildren();
  const cone0=coneStyles[0],cone1=coneStyles[1]??coneStyles[0];
  if(view==='near'){
    label(.27,compact()?.32:.385,coneLabels[cone0],'hero');label(.71,compact()?.32:.385,coneLabels[cone1],'hero');rule(compact()?.365:.432);
    if(!compact())names.forEach((n,k)=>label(xColumn(k),.475,n,'row'));
    for(let row=0;row<4;row++)label(.072,cellY(0,row),coneLabels[row<2?cone0:cone1]+' · '+(row%2?'오른손':'왼손'),'row');
  }
  if(view==='far'){
    for(let row=0;row<3;row++){const y=.225+row*.30;label(.066,y,distances[row]+' m','distance');if(row<2)rule(y+.15);}
    for(let i=0;i<4;i++)label(.24+i*.205,.07,coneLabels[i<2?cone0:cone1]+' · '+(i%2?'오른손':'왼손'),'legend');
  }
  if(view==='beads'||view==='cones'){
    const list=view==='beads'?beadStyles.map(id=>beadLabels[id]):coneStyles.map(id=>coneLabels[id]);
    list.forEach((name,i)=>label(gridX(i,list.length),.07,name,'hero'));
    hands.forEach((h,row)=>label(.04,.30+row*.42,handName(h),'row'));
  }
  if(view==='combos'){
    combos.forEach((c,i)=>{const n=coneStyles.length,col=i%n,row=Math.floor(i/n);label(gridX(col,n),.035+row*.322,beadLabels[c.bead]+' · '+coneLabels[c.cone],'legend');});
  }
  if(view==='vs'){
    vsCells().forEach((c,i)=>label(gridX(i%4,4),.05+Math.floor(i/4)*.47,c.name,'legend'));
  }
  if(view==='distant'){
    farDistances.forEach((d,row)=>{label(.045,.34+row*.32,d+' m','distance');});
    combos.forEach((c,i)=>label(farX(i),.08,beadLabels[c.bead]+'\n'+coneLabels[c.cone],'row'));
  }
  if(view==='cut'||view==='clang')label(.5,.925,view==='cut'?beadLabels[pickedBead]+' 절단':coneLabels[pickedCone]+' 충돌','hero');
  hint.textContent=({near:'둥근 머리에서 뾰족한 끝으로 베세요.',far:'같은 크기의 노트를 실제 거리에서 비교합니다.',sabers:'화면을 좌우로 끌어 광검을 휘두르세요.',wave:'여러 거리에서 날아오는 타깃',cut:'베기를 누르면 절단을 다시 봅니다.',clang:'튕기기를 누르면 충돌을 다시 봅니다.',hilt:'기계 주먹과 방출구의 결합부',ribbon:'빠른 스윙의 잔광',
    beads:'구슬 세 가지를 양손 색으로 비교합니다.',cones:'원뿔 네 가지를 양손 색으로 비교합니다.',combos:'구슬과 원뿔의 열두 가지 조합',vs:'복싱 기물과 같은 조명·카메라에서 비교합니다.',play:'게임 화면 구도에서 날아오는 타깃',distant:'12 m와 20 m에서 보는 먼 거리 모델',cost:'성능 측정용 화면',
    blades:'양손 검날을 가까이에서 비교합니다.',closeup:'오른손 검날 하나를 눈앞에서 봅니다.',tip:'검날 끝을 옆에서 가까이 봅니다.',stroke:'정해진 스윙으로 잔상을 봅니다.'} as Record<View,string>)[view];
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.view===view)));
}
function at(out:T.Vector3,u:number,v:number,d:number){
  const span=2*d*Math.tan(T.MathUtils.degToRad(camera.fov)/2);
  return out.set((u-.5)*span*camera.aspect,camera.position.y+(.5-v)*span,-d);
}
const forced:{bead:Bead;cone:ShellStyle}|null=params.has('force')?{bead:pickedBead,cone:pickedCone}:null;
function submit(hand:Hand,cone:ShellStyle,kind:NoteKind,angle:number,scale:number,bead:Bead=pickedBead){
  if(forced){bead=forced.bead;cone=forced.cone;}
  note.hand=hand;dress(note,bead,cone);note.kind=kind;note.angle=angle;note.scale=scale;
  notesFor(noteBead,noteCone).add(note);
}
function gallery(){
  const narrow=Math.min(1,camera.aspect/.98),cone0=coneStyles[0],cone1=coneStyles[1]??cone0;
  for(let i=0;i<2;i++){
    at(positions,i?.71:.27,.215,2.35);submit(hands[i],i?cone1:cone0,'directional',i?-2.19:2.19,1.83*narrow);
  }
  for(let row=0;row<4;row++)for(let k=0;k<names.length;k++){
    at(positions,cellX(k),cellY(k,row),3);
    submit(hands[row%2],row>>1?cone1:cone0,k===8?'any':'directional',k<8?k*Math.PI/4:-.46,.71*narrow);
  }
}
/** One column per style by two hands: the same pose per column so the material is the only difference. */
function styleGrid(kind:'beads'|'cones'){
  const n=kind==='beads'?beadStyles.length:coneStyles.length,narrow=Math.min(1,camera.aspect/1.4);
  for(let i=0;i<n;i++)for(let row=0;row<2;row++){
    at(positions,gridX(i,n),.30+row*.42,2.2);
    const bead=kind==='beads'?beadStyles[i]:pickedBead,cone=kind==='cones'?coneStyles[i]:pickedCone;
    submit(hands[row],cone,'directional',row?-2.75:2.75,1.55*narrow,bead);
  }
}
function comboGrid(){
  const narrow=Math.min(1,camera.aspect/1.4);
  combos.forEach((c,i)=>{
    const n=coneStyles.length,col=i%n,row=Math.floor(i/n);at(positions,gridX(col,n),.19+row*.322,2.9);
    submit(hands[(col+row)%2],c.cone,'directional',[2.19,-2.19,2.6][(i+row)%3],1.25*narrow,c.bead);
  });
}
function vsCells(){
  const cells:{name:string;bead?:Bead;cone?:ShellStyle;boxing?:boolean}[]=[];
  for(const bead of beadStyles)cells.push({name:beadLabels[bead]+' · '+coneLabels[pickedCone],bead,cone:pickedCone});
  while(cells.length%4!==3)cells.push({name:'',bead:undefined});
  cells.push({name:'복싱 메탈 코어',boxing:true});
  for(const cone of coneStyles)cells.push({name:beadLabels[pickedBead]+' · '+coneLabels[cone],bead:pickedBead,cone});
  while(cells.length%4!==3)cells.push({name:'',bead:undefined});
  cells.push({name:'복싱 메탈 코어',boxing:true});
  return cells;
}
const punch:PunchNote={t:0,b:0,k:'punch',hand:'L',row:'mid',col:0,dir:'F'};
function vsBoard(t:number){
  const cells=vsCells(),narrow=Math.min(1,camera.aspect/1.4);
  boxing.begin(t,.5,camera.position.x,camera.position.y,camera.position.z,camera.position.x,camera.position.y,camera.position.z);
  cells.forEach((c,i)=>{
    const col=i%4,row=Math.floor(i/4);at(positions,gridX(col,4),.29+row*.47,2.35);
    if(c.boxing){punch.hand=hands[row%2];boxing.put(40+i,punch,positions.x,positions.y,positions.z,1,0,0,1,false,1.25*narrow,positions.z);}
    else if(c.cone&&c.bead)submit(hands[row%2],c.cone,'directional',row?-2.19:2.19,1.25*narrow,c.bead);
  });
  boxing.end();boxing.update(t,camera);
}
function distanceRows(){
  for(let row=0;row<3;row++)for(let group=0;group<4;group++)for(let k=0;k<2;k++){
    const d=distances[row];at(positions,.24+group*.205+(k-.5)*.085,.225+row*.30,d);
    submit(hands[group%2],group>>1?(coneStyles[1]??coneStyles[0]):coneStyles[0],'directional',(group*2+k)*Math.PI/4,1.25);
  }
}
/** Every combination at 12 m and 20 m, at the game's field of view. */
function farRows(){
  farDistances.forEach((d,row)=>combos.forEach((c,i)=>{
    at(positions,farX(i),.34+row*.32,d);
    submit(hands[i%2],c.cone,'directional',[0,Math.PI*.75,-Math.PI/2,Math.PI/4][i%4],1.25,c.bead);
  }));
}
// The game's framing: eye at 1.6 m, targets on the sword lattice flying from the spawn plane to the cut plane.
const PLAY_EYE=.936*1.70,playCells=[
  [-2,1,'U'],[2,0,'D'],[-1,2,'UL'],[1,2,'R'],[-2,0,'DL'],[2,2,'any'],[0,0,'UR'],[-1,0,'L'],[1,1,'DR'],[0,2,'D'],[-2,2,'U'],
] as const;
const playAngles:Record<string,number>={U:0,D:Math.PI,L:Math.PI/2,R:-Math.PI/2,UL:Math.PI/4,UR:-Math.PI/4,DL:Math.PI*.75,DR:-Math.PI*.75};
function placePlayCell(col:SlashNote['col'],row:SlashNote['row'],z:number){
  const {x,y}=slashPoint({col,row},PLAY_EYE,1.25);
  positions.set(x,y,z);
}
function playField(t:number){
  const pairs=playPairs();
  playCells.forEach(([col,row,dir],i)=>{
    const z=i===playCells.length-1?-10.6:-1.6-i*.68;
    placePlayCell(col,row,z);
    const p=pairs[i%pairs.length];
    submit(hands[i%2],p.cone,dir==='any'?'any':'directional',dir in playAngles?playAngles[dir]:0,1.25,p.bead);
  });
}
function playPairs(){
  const set=params.get('set');
  if(set===null)return [{bead:pickedBead,cone:pickedCone}];
  const k=Number(set)||0,n=coneStyles.length;
  return beadStyles.map((bead,i)=>({bead,cone:coneStyles[(i+k)%n]}));
}
/** Twelve large targets of one combination filling the frame: the fragment-cost workload. */
function costField(){
  for(let i=0;i<12;i++){
    const col=i%4,row=Math.floor(i/4);at(positions,.14+col*.24,.2+row*.3,1.05);
    submit(hands[i%2],pickedCone,'directional',[2.19,-2.19,2.6,-2.6][i%4],1.35);
  }
}
function setSample(){
  at(sample.position as T.Vector3,.47,.48,1.71);sample.angle=params.has('angle')?Number(params.get('angle')):-1.97;sample.scale=1.60;dress(sample,pickedBead,pickedCone);sample.hand=params.get('hand')==='R'?'R':'L';
}
function impact(){
  fx.reset();eventStart=elapsed;setSample();bladePath.set(-Math.sin(sample.angle),Math.cos(sample.angle),0);
  normal.set(Math.cos(sample.angle)*.82,Math.sin(sample.angle)*.82,.57).normalize();
  if(view==='cut')fx.cut(sample,normal,bladePath,eventStart,.96,1);
  else{
    a.set(.047,.104,.094).multiplyScalar(sample.scale!).applyAxisAngle(zAxis,sample.angle).add(sample.position);
    fx.clang(sample,a,eventStart,.96,1);
  }
}
function setCamera(){
  const game=view==='play'||view==='distant';
  camera.fov=game?72:50;camera.position.set(0,game?PLAY_EYE:2.05,0);camera.updateProjectionMatrix();
}
function switchView(next:View){
  view=next;fx.reset();setCamera();if(next==='cut'||next==='clang')impact();
  describe();
}
function wave(t:number,crowded=false){
  for(let i=0;i<48;i++){
    const distance=crowded?1.2+(i%12)*.56:.98+((i*1.11+54-t*4.35)%54+54)%54;
    const lane=i%8,hand=hands[i%2];
    if(lane>=5)continue;
    positions.set((hand==='L'?-1:1)*(.31+.14*Math.sin(i*1.87)),camera.position.y-.10+.31*Math.sin(i*.72),-distance);
    const c=combos[(i>>1)%combos.length];
    submit(hand,c.cone,lane===4?'any':'directional',Math.floor(i*2.39)%8*Math.PI/4,1.25,c.bead);
  }
}
function grips(t:number){
  const isWave=view==='wave'||view==='play';
  for(let h=0;h<2;h++){
    const sign=h?1:-1,w=auto.checked&&(fixed===null||swingOnFixedClock)?Math.sin(t*(view==='ribbon'||view==='closeup'?9.7:5.7)+(h?.76:0))*.64:pointer;
    const fist=fists.children[h];
    if(stroke&&(view==='stroke'||view==='play')){
      if(view==='stroke'&&stroke!=='8'&&h===0){sabers.hide('L');if(fist)fist.visible=false;continue;}
      if(fist)fist.visible=true;
      if(view==='stroke')at(gripPoint,h?(stroke==='8'?.60:.56):.40,.86,1.45);
      else{at(gripPoint,h?.80:.20,.97,.62);gripPoint.y-=.04;}
      q.setFromUnitVectors(yAxis,strokeDirection(h,t,strokeDir));
      sabers.pose(hands[h],gripPoint,q,t,strokes,Number(length.value)/100);
      if(fist){fist.position.copy(gripPoint);fist.quaternion.copy(q).multiply(gloveTurn[h]);}
      continue;
    }
    if(view==='blades'||view==='closeup'||view==='tip'){
      // Near blade views: both blades leaning out from the bottom of the frame, or the right blade alone close to the eye.
      if((view==='closeup'||view==='tip')&&h===0){sabers.hide('L');if(fist)fist.visible=false;continue;}
      if(fist)fist.visible=true;
      // ?swing makes it a fast swing (about 6–7 m/s at the tip), the speed that sheds wisps.
      const reach=swingOnFixedClock?.85:.45;
      if(view==='blades'){at(gripPoint,h?.64:.36,.93,1.25);q.setFromEuler(angles.set(-.42,.10*sign,-sign*.30+w*reach,'ZYX'));}
      else if(view==='tip'){at(gripPoint,-.36,.56,.5);q.setFromEuler(angles.set(-.12,0,-1.5708+w*reach*.4,'ZYX'));}
      else{at(gripPoint,.80,1.0,closeDistance);q.setFromEuler(angles.set(-.50,.12,.95+w*reach,'ZYX'));}
      sabers.pose(hands[h],gripPoint,q,t,strokes,Number(length.value)/100);
      if(fist){fist.position.copy(gripPoint);fist.quaternion.copy(q).multiply(gloveTurn[h]);}
      continue;
    }
    if(fist)fist.visible=true;
    const d=view==='hilt'?.47:view==='play'?.62:isWave?1.30:1.74;
    at(gripPoint,h?(view==='play'?.80:.71):(view==='play'?.20:.29),view==='hilt'?.61:view==='play'?.97:isWave?.92:.79,d);
    if(!isWave)gripPoint.y-=.04;
    q.setFromEuler(angles.set(view==='hilt'?-.50:-.24+sign*.06,.15*sign,sign*(view==='hilt'?.96:view==='play'?-.42+w*.83:.56+w*.83),'ZYX'));
    sabers.pose(hands[h],gripPoint,q,t,strokes,Number(length.value)/100);
    if(fist){fist.position.copy(gripPoint);fist.quaternion.copy(q).multiply(gloveTurn[h]);}
  }
}
function draw(t:number,dx=0,dy=0,artOnly=false,crowded=false,playNotes=playField){
  if(!env)return;
  const showPlace=view==='sabers'||view==='wave'||view==='hilt'||view==='ribbon'||view==='play'||view==='blades'||view==='closeup'||view==='tip'||view==='stroke';
  const w=renderer.domElement.width,h=renderer.domElement.height;
  camera.setViewOffset(w,h,dx,dy,w,h);camera.updateMatrixWorld();
  env.root.visible=showPlace&&!artOnly&&!benchOnly;fists.visible=showPlace&&!artOnly&&!benchOnly;sabers.root.visible=showPlace;boxingRoot.visible=view==='vs';
  scene.background=env.root.visible?background:bench;
  env.update(t,0,camera);copyLighting(finish.uniforms,getSceneLook(scene).lighting);
  beginNotes(t);strokes.begin(camera.position);
  if(view==='near')gallery();
  if(view==='far')distanceRows();
  if(view==='wave')wave(t,crowded);
  if(view==='beads'||view==='cones')styleGrid(view);
  if(view==='combos')comboGrid();
  if(view==='vs')vsBoard(t);
  if(view==='play'&&!benchOnly)playNotes(t);
  if(view==='distant')farRows();
  if(view==='cost')costField();
  if(showPlace){grips(t);sabers.crossing(t,strokes);}
  if(view==='cut'||view==='clang'){
    const age=t-eventStart;
    if(age<0||age>=(view==='cut'?.32:.19)){
      if(view==='clang'||age<0||age>.63)notes.add(sample);
    }
  }
  fx.update(t,camera.position,notes,strokes);endNotes();strokes.end();
  if(params.has('nostrokes'))strokes.mesh.visible=false;
  renderer.render(scene,camera);camera.clearViewOffset();
}
async function setPlace(id:string){
  ready=false;env?.dispose();env=loadEnvironment(id,{scene,quality:'high'});place.value=id;
  const current=env;await current.ready;if(env!==current)return;
  draw(elapsed);ready=true;
}
function fillSelect(select:HTMLSelectElement,ids:readonly string[],names:Record<string,string>,value:string){
  select.replaceChildren(...ids.map(id=>{const o=document.createElement('option');o.value=id;o.textContent=names[id];return o;}));select.value=value;
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(el=>el.onclick=()=>switchView(el.dataset.view as View));
$('#cut').onclick=()=>switchView('cut');$('#clang').onclick=()=>switchView('clang');
const beadSelect=$<HTMLSelectElement>('#bead'),coneSelect=$<HTMLSelectElement>('#cone');
fillSelect(beadSelect,beadStyles,beadLabels,pickedBead);fillSelect(coneSelect,coneStyles,coneLabels,pickedCone);
// The blade style picker sits beside the bead and cone pickers (the lab page itself stays as it is).
const bladeSelect=document.createElement('select'),bladeField=document.createElement('label');
bladeField.className='place';bladeField.append('검날 ',bladeSelect);coneSelect.closest('label')?.after(bladeField);
fillSelect(bladeSelect,bladeChoices,bladeLabels,pickedBlade);
bladeSelect.onchange=()=>{pickedBlade=readBladeStyle(bladeSelect.value);sabers.setStyle(pickedBlade);draw(elapsed);};
beadSelect.onchange=()=>{pickedBead=readBead(beadSelect.value);finish.setStyle({bead:pickedBead});switchView(view);};
coneSelect.onchange=()=>{pickedCone=readCone(coneSelect.value);finish.setStyle({shell:pickedCone});switchView(view);};
place.onchange=()=>void setPlace(place.value);length.oninput=()=>{$('#cm').textContent=length.value+' cm';};
auto.checked=!matchMedia('(prefers-reduced-motion: reduce)').matches;
renderer.domElement.onpointerdown=e=>{lastPointer=e.clientX;auto.checked=false;renderer.domElement.setPointerCapture(e.pointerId);};
renderer.domElement.onpointermove=e=>{if(!e.buttons)return;pointer=T.MathUtils.clamp(pointer+(e.clientX-lastPointer)*.011,-1.65,1.65);lastPointer=e.clientX;};
function resize(){const w=stage.clientWidth,h=stage.clientHeight;camera.aspect=w/h;camera.updateProjectionMatrix();renderer.setSize(w,h,false);describe();if(view==='cut'||view==='clang')setSample();draw(elapsed);}
new ResizeObserver(resize).observe(stage);resize();

async function init(){
  await preloadGlove('mechanical');const model=findModel('mechanical-hand');
  if(model)hands.forEach((h,i)=>fists.add(mechanicalGlove(i,HAND_COLORS[h],model.geometry)));
  const requested=params.get('view') as View;
  switchView(views.includes(requested)?requested:'near');
  await setPlace(['lake','rooftop','mirror','geode'].includes(params.get('place')??'')?params.get('place')!:'lake');
  // A scripted stroke replays 0.55 s at 72 Hz before the frozen instant, so the whole trail exists; others 8 frames.
  if(fixed!==null){elapsed=fixed;if(stroke)for(let i=40;i>0;i--)draw(fixed-i/72);else for(let i=8;i>0;i--)draw(fixed-i*.012);draw(fixed);}
  renderer.setAnimationLoop(ms=>{
    if(!previous)previous=ms;
    if(!frozen&&fixed===null)simulation+=Math.min(.05,(ms-previous)/1000);previous=ms;
    if(!frozen&&fixed===null){elapsed=simulation;draw(elapsed);}
  });
}
function finishGPU(){const gl=renderer.getContext(),px=new Uint8Array(4);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);}

/** Replays the chart's busiest second using the same lake, gloves and sabers as the play benchmark. */
function chartCounts(input:PlayChart,start:number){
  const chart=readChart(input);
  const engine=new GameEngine(chart,{height:170,weight:70,reach:0,offsetMs:0,maxSpeed:0},new GameEvents());
  engine.setEyeHeight(PLAY_EYE);
  const frames=[];
  for(let frame=0;frame<=72;frame++){
    const t=start+frame/72;
    let live=0;
    draw(elapsed,0,0,false,false,()=>{
      for(const [i,n] of chart.notes.entries()){
        if(n.k!=='slash'||engine.appearAt(i)>t||n.t<=t)continue;
        const [x,y]=cutAxes[n.dir];
        positions.set(engine.x(i,t),engine.y(i,t),engine.z(i,t));
        note.seed=i*.6180339887%1;
        submit(n.hand,pickedCone,n.dir==='any'?'any':'directional',n.dir==='any'?0:Math.atan2(-x,y),engine.scaleAt(i,t));
        live++;
      }
      note.seed=undefined;
    });
    let targetTriangles=0,targetCalls=0;
    for(const child of notes.root.children){
      const mesh=child as T.InstancedMesh;
      if(mesh.count===0)continue;
      targetCalls++;
      targetTriangles+=mesh.count*(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3;
    }
    const {calls,triangles}=renderer.info.render;
    frames.push({t,live,calls,triangles,targetCalls,targetTriangles,haloTriangles:halos.mesh.count*2});
  }
  draw(elapsed);
  return {speed:engine.speed,lead:engine.approach,frames};
}

/** Only the requested target is rendered, using the play camera projection and place lighting. */
function createApproachCapture(){
  const capture=new T.WebGLRenderer({antialias:true,alpha:true});
  const black=new T.Scene(),eye=new T.PerspectiveCamera(72,1440/900,.035,550);
  eye.position.y=PLAY_EYE;
  const art=artFinish(),target=new SwordNotes(art,1),glowGroup=new T.Group();
  const targetGlow=glows(glowGroup);
  black.add(target.root,glowGroup);
  const center=new T.Vector3(0,PLAY_EYE,0);
  const item:SwordNote={position:center,kind:'directional',hand:'L',angle:Math.PI/4,seed:.37};
  const copy=document.createElement('canvas'),pixels=copy.getContext('2d',{willReadFrequently:true})!;
  const fullWidth=1440*4,fullHeight=900*4,projection=fullHeight/(2*Math.tan(T.MathUtils.degToRad(36)));
  return (bead:BeadStyle,shell:ShellStyle,kind:NoteKind,distance:number)=>{
    art.setStyle({bead,shell});copyLighting(art.uniforms,getSceneLook(scene).lighting);
    center.z=-distance;item.kind=kind;
    // A centered subregion of a 5760×3600 frame. The full viewport sets the pixel footprint in the shader.
    const size=Math.min(fullHeight,2*Math.ceil(.45*projection/(distance-.24)));
    capture.setSize(size,size,false);
    capture.setViewport((size-fullWidth)/2,(size-fullHeight)/2,fullWidth,fullHeight);
    copy.width=copy.height=size;
    targetGlow.begin(true);target.glow=targetGlow;
    target.begin(elapsed,eye.position);target.add(item);target.end();
    glowGroup.visible=false;capture.render(black,eye);
    pixels.drawImage(capture.domElement,0,0);
    const rgba=pixels.getImageData(0,0,size,size).data;
    let left=size,top=size,right=-1,bottom=-1;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(rgba[(y*size+x)*4+3]){
      left=Math.min(x,left);top=Math.min(y,top);right=Math.max(x,right);bottom=Math.max(y,bottom);
    }
    if(left<=0||top<=0||right>=size-1||bottom>=size-1||right<left)throw new Error(`Approach silhouette outside capture at ${distance} m`);
    glowGroup.visible=true;capture.render(black,eye);
    pixels.fillStyle='#000';pixels.fillRect(0,0,size,size);pixels.drawImage(capture.domElement,0,0);
    return {left,top,width:right-left+1,height:bottom-top+1,png:copy.toDataURL('image/png')};
  };
}
let approachCapture:ReturnType<typeof createApproachCapture>|undefined;
const api={
  get ready(){return ready;},
  totals(){return {calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};},
  freeze(value:boolean){frozen=value;},
  step(dt:number){simulation=elapsed+=dt;draw(elapsed);},
  render(dx=0,dy=0){draw(elapsed,dx,dy);},
  chartCounts,
  approach(...args:Parameters<ReturnType<typeof createApproachCapture>>){
    return (approachCapture??=createApproachCapture())(...args);
  },
  // Dense mixed wave with both event types active. Per-eye asset-only submission.
  budget(crowded=false){
    const old=view;view='wave';fx.reset();setSample();
    fx.cut(sample,normal.set(.9,.1,.42).normalize(),bladePath.set(.9,.4,0),elapsed-.07);
    fx.clang(sample,sample.position,elapsed-.04);draw(elapsed,0,0,true,crowded);
    const {calls,triangles}=renderer.info.render;fx.reset();view=old;
    if(old==='cut'||old==='clang')impact();draw(elapsed);return {calls,triangles};
  },
  /** Draw calls and triangles of the current view (the play view is the 12-target budget scene). */
  counts(artOnly=false){draw(elapsed,0,0,artOnly);const {calls,triangles}=renderer.info.render;return {calls,triangles};},
  /** All twelve play targets are directional, the most detailed kind. */
  nearCounts(){
    const old=view;view='play';draw(elapsed);const real={...renderer.info.render};
    beginNotes(elapsed);strokes.begin(camera.position);
    playCells.forEach(([col,row],i)=>{placePlayCell(col,row,-.95-i*.6);const p=playPairs()[i%playPairs().length];submit(hands[i%2],p.cone,'directional',0,1.25,p.bead);});
    endNotes();strokes.end();
    // Re-render with the same venue, fists and sabers but every target near.
    const w=renderer.domElement.width,h=renderer.domElement.height;camera.setViewOffset(w,h,0,0,w,h);camera.updateMatrixWorld();
    renderer.render(scene,camera);camera.clearViewOffset();
    const near={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
    view=old;draw(elapsed);return {play:{calls:real.calls,triangles:real.triangles},allNear:near};
  },
  /** Milliseconds for the first frame that shows each combination after a frame that showed only the first one. */
  /**
   * First-appearance cost: renders the current view with the picked combination, then switches the game's
   * finish to each other combination for one frame (after `precompile`, as the game does) and times it.
   */
  async hitch(precompile=true){
    const times:Record<string,number>={},start={...finish.style};
    if(precompile){const t0=performance.now();await finish.precompile(renderer,camera);times.precompileMs=performance.now()-t0;}
    const frame=()=>{const t0=performance.now();draw(elapsed);finishGPU();return performance.now()-t0;};
    for(let i=0;i<4;i++)frame();
    const steady:number[]=[];for(let i=0;i<5;i++)steady.push(frame());
    times.steadyMedian=steady.sort((x,y)=>x-y)[2];
    for(const c of combos){if(c.bead===start.bead&&c.cone===start.shell)continue;finish.setStyle({bead:c.bead,shell:c.cone});pickedBead=c.bead;pickedCone=c.cone;times[c.bead+'+'+c.cone]=frame();}
    finish.setStyle(start);pickedBead=start.bead;pickedCone=start.shell;draw(elapsed);return times;
  },
  /** Switches the lab to one of its views (also the blade views that have no button). */
  show(next:string){if((views as readonly string[]).includes(next))switchView(next as View);draw(elapsed);return view;},
  /** Shows the given blade style (the same switch the game makes) and redraws. */
  bladeStyle(style:BladeStyle){pickedBlade=readBladeStyle(style);sabers.setStyle(pickedBlade);bladeSelect.value=pickedBlade;draw(elapsed);return pickedBlade;},
  /**
   * Fragment cost of the blades. The close-up blade is rendered alone over the bench colour at device pixel
   * ratio 2, at a distance where its plasma covers about a third of the view, alternating every style and
   * nothing in every round. Each sample is the mean of `frames` renders closed by a pixel read; the blade
   * cost is the median sample minus the median empty frame. GPU timer queries are added when available.
   */
  async bladeCost(rounds=9,frames=40,distance=.42){
    const oldView=view,oldStyle=pickedBlade,oldRatio=renderer.getPixelRatio(),oldDistance=closeDistance;
    const shown=scene.children.map(o=>[o,o.visible] as const);
    view='closeup';closeDistance=distance;setCamera();renderer.setPixelRatio(2);resize();draw(elapsed);
    const hilt=sabers.root.children[0];
    for(const o of scene.children)o.visible=o===sabers.root;hilt.visible=false;scene.background=bench;
    const gl=renderer.getContext() as WebGL2RenderingContext,timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const queries:{style:string;query:WebGLQuery}[]=[];
    const sample=(style:BladeStyle|null)=>{
      if(style)sabers.setStyle(style);sabers.root.visible=!!style;
      renderer.render(scene,camera);finishGPU();
      let query:WebGLQuery|null=null;
      if(timer){query=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,query!);}
      const t0=performance.now();
      for(let i=0;i<frames;i++)renderer.render(scene,camera);
      if(timer&&query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push({style:style??'none',query});}
      finishGPU();return (performance.now()-t0)/frames;
    };
    // Pixel coverage of each style (share of the view that is not bench colour).
    const coverage=(style:BladeStyle)=>{
      sabers.setStyle(style);sabers.root.visible=true;renderer.render(scene,camera);
      const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,px=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);
      const ref=new Uint8Array(4);sabers.root.visible=false;renderer.render(scene,camera);gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,ref);
      let n=0;for(let i=0;i<px.length;i+=4)if(Math.abs(px[i]-ref[0])+Math.abs(px[i+1]-ref[1])+Math.abs(px[i+2]-ref[2])>6)n++;
      return n/(w*h);
    };
    const cases:(BladeStyle|null)[]=[...bladeChoices,null],empty=()=>Object.fromEntries(cases.map(style=>[style??'none',[] as number[]]));
    const cover=Object.fromEntries(bladeChoices.map(style=>[style,coverage(style)])),times:Record<string,number[]>=empty();
    for(let r=0;r<rounds;r++){
      const order=cases.map((_,i)=>cases[(i*(r%2?1:cases.length-1)+r)%cases.length]);
      for(const style of order)times[style??'none'].push(sample(style));
      await new Promise(done=>setTimeout(done,0));
    }
    const median=(list:number[])=>{const v=[...list].sort((x,y)=>x-y);return v.length%2?v[v.length>>1]:(v[v.length/2-1]+v[v.length/2])/2;};
    const medians=(lists:Record<string,number[]>)=>Object.fromEntries(Object.entries(lists).map(([key,list])=>[key,median(list)])),m=medians(times);
    // Each style's cost over the empty frame, in units of the beam's.
    const ratios=(v:Record<string,number>)=>Object.fromEntries(bladeChoices.map(style=>[style,(v[style]-v.none)/Math.max(1e-6,v.beam-v.none)]));
    let gpu:Record<string,number>|null=null;
    if(timer){
      await new Promise(done=>setTimeout(done,300));
      const lists:Record<string,number[]>=empty();
      for(const {style,query} of queries){
        if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(timer.GPU_DISJOINT_EXT))lists[style].push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6/frames);
        gl.deleteQuery(query);
      }
      if(Object.values(lists).every(list=>list.length))gpu=medians(lists);
    }
    const result={frames,rounds,distance,pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight],coverage:cover,msPerRender:m,samples:times,
      ratio:ratios(m),gpu,gpuRatio:gpu?ratios(gpu):null};
    for(const [o,v] of shown)o.visible=v;hilt.visible=true;
    closeDistance=oldDistance;renderer.setPixelRatio(oldRatio);view=oldView;setCamera();resize();
    sabers.setStyle(oldStyle);pickedBlade=oldStyle;draw(elapsed);
    return result;
  },
  /**
   * Whole-blade brightness over `frames` steps of 1/72 s at rest: the light the blade adds over the background
   * (hilt hidden), summed per frame. Open the page with ?bench so only the blade is drawn.
   */
  bladeFlicker(style:BladeStyle,frames=72){
    sabers.setStyle(style);pickedBlade=style;
    const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,px=new Uint8Array(w*h*4),hilt=sabers.root.children[0];
    const sums:number[]=[];let t=elapsed;
    for(let i=0;i<frames;i++){
      t+=1/72;draw(t);hilt.visible=false;renderer.render(scene,camera);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,px);hilt.visible=true;
      const k=((h-1)*w+(w-1))*4,bg=.2126*px[k]+.7152*px[k+1]+.0722*px[k+2];
      let sum=0;for(let j=0;j<px.length;j+=4){const l=.2126*px[j]+.7152*px[j+1]+.0722*px[j+2]-bg;if(l>0)sum+=l;}
      sums.push(sum);
    }
    elapsed=simulation=t;draw(t);
    const mean=sums.reduce((a,b)=>a+b,0)/sums.length,sd=Math.sqrt(sums.reduce((a,b)=>a+(b-mean)**2,0)/sums.length);
    return {style,frames,meanLight:mean,maxDeviationPct:100*Math.max(...sums.map(v=>Math.abs(v-mean)))/mean,sdPct:100*sd/mean};
  },
  /** Draw calls and triangles of the blades alone (hilt, fists, place and strokes hidden) for the current style. */
  bladeCounts(){
    draw(elapsed);const shown=scene.children.map(o=>[o,o.visible] as const),hilt=sabers.root.children[0];
    for(const o of scene.children)o.visible=o===sabers.root;hilt.visible=false;
    renderer.render(scene,camera);const {calls,triangles}=renderer.info.render;
    for(const [o,v] of shown)o.visible=v;hilt.visible=true;draw(elapsed);return {style:pickedBlade,calls,triangles};
  },
  /**
   * Cost of building a fresh SwordSabers and compiling its blade programs on a fresh renderer (as the game's
   * loader does with warmMeshes), then the first frame after a style switch on the lab's warmed renderer.
   */
  async bladeWarmup(){
    const art=artFinish(),t0=performance.now(),fresh=new SwordSabers(art),built=performance.now()-t0;
    const other=new T.WebGLRenderer({antialias:true});other.setSize(64,64,false);
    const warm=new T.Scene(),eye=new T.PerspectiveCamera(50,1,.01,10);eye.position.z=2;
    const meshes=[...fresh.warmMeshes];for(const m of meshes){m.visible=true;warm.add(m);}
    const t1=performance.now();other.compile(warm,eye);other.render(warm,eye);
    const g=other.getContext(),px=new Uint8Array(4);g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px);
    const compiled=performance.now()-t1,programs=other.info.programs?.length??0;
    fresh.dispose();for(const m of meshes)m.removeFromParent();art.material.dispose();other.dispose();
    // The lab's renderer: compile every mesh (hidden ones too), then time the first frame after each switch.
    renderer.compile(scene,camera);
    const frame=()=>{const t=performance.now();draw(elapsed);finishGPU();return performance.now()-t;};
    for(let i=0;i<4;i++)frame();
    const steady:number[]=[];for(let i=0;i<5;i++)steady.push(frame());steady.sort((x,y)=>x-y);
    // First switch after compiling only (it also uploads the flame's noise tile), then switches after one warm draw
    // of each style, which is what the game's loader does with warmMeshes.
    const start=pickedBlade,switches:Record<string,number>={};
    for(const next of bladeChoices)if(next!==start){
      sabers.setStyle(next);switches['first to '+next]=frame();sabers.setStyle(start);frame();
      sabers.setStyle(next);switches['warm to '+next]=frame();sabers.setStyle(start);switches['warm back from '+next]=frame();
    }
    pickedBlade=start;
    return {constructMs:built,compileAndFirstDrawMs:compiled,programs,steadyFrameMs:steady[2],switchFrameMs:switches};
  },
  /** Draw calls and triangles of the swing ribbon alone (both hands) in the current frame, and per hand. */
  ribbonCounts(style:BladeStyle){
    sabers.setStyle(style);pickedBlade=style;draw(elapsed);
    const ribbon=sabers.ribbonMesh,shown=scene.children.map(o=>[o,o.visible] as const),inner=sabers.root.children.map(o=>[o,o.visible] as const);
    for(const o of scene.children)o.visible=o===sabers.root;for(const [o] of inner)if(o!==ribbon)o.visible=false;
    renderer.render(scene,camera);const {calls,triangles}=renderer.info.render;
    for(const [o,v] of [...inner,...shown])o.visible=v;draw(elapsed);
    return {style,calls,triangles,perHand:{L:sabers.ribbonTriangles('L'),R:sabers.ribbonTriangles('R')}};
  },
  /**
   * GPU time of the whole frame with and without the swing ribbon while both blades keep swinging (open with
   * ?view=play&stroke=8): every round advances the script six frames, then renders that frame `frames` times
   * with the ribbon and without it (order alternating), closed by a pixel read; GPU timer queries when available.
   */
  async ribbonCost(style:BladeStyle,rounds=9,frames=60){
    sabers.setStyle(style);pickedBlade=style;
    const gl=renderer.getContext() as WebGL2RenderingContext,timer=gl.getExtension('EXT_disjoint_timer_query_webgl2'),ribbon=sabers.ribbonMesh;
    const wall:Record<'on'|'off',number[]>={on:[],off:[]},queries:{key:'on'|'off';query:WebGLQuery}[]=[];
    let t=elapsed,covered=0;
    for(let r=0;r<rounds;r++){
      for(let i=0;i<6;i++){t+=1/72;draw(t);}
      const shown=ribbon.visible;
      if(r===0){
        const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,a=new Uint8Array(w*h*4),b=new Uint8Array(w*h*4);
        renderer.render(scene,camera);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a);ribbon.visible=false;renderer.render(scene,camera);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,b);
        let n=0;for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>3)n++;covered=n/(w*h);ribbon.visible=shown;
      }
      for(const key of (r%2?['off','on']:['on','off']) as ('on'|'off')[]){
        ribbon.visible=key==='on'&&shown;renderer.render(scene,camera);finishGPU();
        let query:WebGLQuery|null=null;if(timer){query=gl.createQuery();gl.beginQuery(timer.TIME_ELAPSED_EXT,query!);}
        const t0=performance.now();for(let i=0;i<frames;i++)renderer.render(scene,camera);
        if(timer&&query){gl.endQuery(timer.TIME_ELAPSED_EXT);queries.push({key,query});}
        finishGPU();wall[key].push((performance.now()-t0)/frames);
      }
      ribbon.visible=shown;await new Promise(done=>setTimeout(done,0));
    }
    elapsed=simulation=t;
    const median=(list:number[])=>{const v=[...list].sort((x,y)=>x-y);return v.length%2?v[v.length>>1]:(v[v.length/2-1]+v[v.length/2])/2;};
    let gpu:Record<string,number>|null=null;
    if(timer){
      await new Promise(done=>setTimeout(done,300));
      const lists:Record<'on'|'off',number[]>={on:[],off:[]};
      for(const {key,query} of queries){if(gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)&&!gl.getParameter(timer.GPU_DISJOINT_EXT))lists[key].push(gl.getQueryParameter(query,gl.QUERY_RESULT)/1e6/frames);gl.deleteQuery(query);}
      if(lists.on.length&&lists.off.length)gpu={on:median(lists.on),off:median(lists.off)};
    }
    const m={on:median(wall.on),off:median(wall.off)};
    return {style,rounds,frames,pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight],ribbonCoverage:covered,msPerFrame:m,ratio:m.on/m.off,gpu,gpuRatio:gpu?gpu.on/gpu.off:null};
  },
  /**
   * Opacity of the swing ribbon: rendered alone into a half-float target (no clamping between stacked layers) over
   * two flat backgrounds; per pixel α = 1 − Δ/Δbackground, so stacked layers count as they combine. Also the peak
   * light it adds over black in the ordinary 8-bit canvas.
   */
  ribbonOpacity(style:BladeStyle){
    sabers.setStyle(style);pickedBlade=style;draw(elapsed);
    const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
    const target=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,samples:0,depthBuffer:true});
    const dark=new Uint16Array(w*h*4),grey=new Uint16Array(w*h*4),canvas=new Uint8Array(w*h*4);
    const ribbon=sabers.ribbonMesh,shown=scene.children.map(o=>[o,o.visible] as const),inner=sabers.root.children.map(o=>[o,o.visible] as const),bg=scene.background;
    for(const o of scene.children)o.visible=o===sabers.root;for(const [o] of inner)if(o!==ribbon)o.visible=false;
    scene.background=new T.Color(0,0,0);renderer.render(scene,camera);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
    renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.readRenderTargetPixels(target,0,0,w,h,dark);
    scene.background=new T.Color(.5,.5,.5);renderer.render(scene,camera);renderer.readRenderTargetPixels(target,0,0,w,h,grey);
    renderer.setRenderTarget(null);target.dispose();
    scene.background=bg;for(const [o,v] of [...inner,...shown])o.visible=v;draw(elapsed);
    const half=T.DataUtils.fromHalfFloat,k=((h-1)*w+(w-1))*4,step=half(grey[k])-half(dark[k]),alphas:number[]=[];
    let peakLight=0;
    for(let i=0;i<dark.length;i+=4){
      const d=half(dark[i])+half(dark[i+1])+half(dark[i+2]),g=half(grey[i])+half(grey[i+1])+half(grey[i+2]);
      const a=Math.max(0,1-(g-d)/(3*step));
      if(d<1e-3&&a<.004)continue;
      alphas.push(a);peakLight=Math.max(peakLight,canvas[i],canvas[i+1],canvas[i+2]);
    }
    alphas.sort((x,y)=>x-y);
    return {style,pixels:alphas.length,maxAlpha:alphas.at(-1)??0,p99Alpha:alphas[Math.floor(alphas.length*.99)]??0,
      over035:alphas.filter(a=>a>.35).length,meanAlpha:alphas.reduce((x,y)=>x+y,0)/Math.max(1,alphas.length),peakLight:peakLight/255};
  },
  /**
   * Fade check (open with ?stroke=h&bench): the ribbon alone over black, frame by frame at 72 Hz from `from` s
   * after the slash ends; counts lit pixels (over 8/255) that brighten by more than 2/255 from one frame to the next.
   */
  ribbonMonotonic(from=.1,frames=30){
    const gl=renderer.getContext(),w=gl.drawingBufferWidth,h=gl.drawingBufferHeight,a=new Uint8Array(w*h*4),b=new Uint8Array(w*h*4);
    const ribbon=sabers.ribbonMesh,stop=.6+slashTime();let t=stop+from,prev=a,next=b,brighter=0,lit=0,worst=0;
    const frame=(time:number,out:Uint8Array)=>{
      draw(time);const shown=scene.children.map(o=>[o,o.visible] as const),inner=sabers.root.children.map(o=>[o,o.visible] as const),bg=scene.background;
      for(const o of scene.children)o.visible=o===sabers.root;for(const [o] of inner)if(o!==ribbon)o.visible=false;
      scene.background=new T.Color(0,0,0);renderer.render(scene,camera);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,out);
      scene.background=bg;for(const [o,v] of [...inner,...shown])o.visible=v;
    };
    for(let i=0;i<40;i++)draw(t-(40-i)/72);
    frame(t,prev);
    for(let f=0;f<frames;f++){
      t+=1/72;frame(t,next);
      for(let i=0;i<prev.length;i+=4){
        const p=Math.max(prev[i],prev[i+1],prev[i+2]),n=Math.max(next[i],next[i+1],next[i+2]);
        if(p>8){lit++;if(n-p>2){brighter++;worst=Math.max(worst,n-p);}}
      }
      [prev,next]=[next,prev];
    }
    elapsed=simulation=t;draw(t);
    return {fromAfterStop:from,frames,litPixelFrames:lit,brighterPixelFrames:brighter,worstStep:worst};
  },
  /** Link status and info logs of every compiled program (an empty list means no warnings). */
  shaderLog(){
    const gl=renderer.getContext(),out:string[]=[];
    for(const {program,name} of renderer.info.programs??[]){
      const p=program as WebGLProgram;
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))out.push(name+' failed to link');
      const log=gl.getProgramInfoLog(p)?.trim();if(log)out.push(name+': '+log);
      for(const s of gl.getAttachedShaders(p)??[]){const l=gl.getShaderInfoLog(s)?.trim();if(l)out.push(name+': '+l);}
    }
    return out;
  },
};
Object.assign(window,{__qaHook:api,swordLab:api});
void init().catch(e=>{hint.textContent='미리보기를 열 수 없습니다. '+String(e);console.error(e);});
