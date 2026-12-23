import {PerspectiveCamera,Quaternion,Vector3,type Object3D} from 'three';
import {cutAxes} from '../../game/swordLayout';
import type {SlashNote} from '../../game/types';
import {glows} from '../../render/glow';
import {copyLighting,getSceneLook} from '../../render/sceneLook';
import {buildObjects as buildOrbs} from '../orbs';
import {artFinish,SwordEffects,SwordNotes,SwordSabers,SwordStrokes,type SwordNote} from '../swordArt';
import type {GameObjects,SkinContext} from '../types';
import {attachSabers} from './grips';
import type {BladeStyle} from './blades';
import {isBeadStyle,readShellStyle} from './shells';

export const meta={id:'swords',title:'듀얼 소드',description:'원뿔에 싸인 구슬과 양손 에너지 검'};
/** How clean the cut looks, from its grade at the contact (the swing up to the bead and how central it was). */
const cutQuality={PERFECT:1,GREAT:.88,GOOD:.66,WEAK:.2,MISS:0};
const isVisible=(object:Object3D)=>!!object.parent&&object.visible&&object.parent.visible;
const menuSkins=new WeakSet<GameObjects>();
/** The menu and the movement target occupy separate vertical fields.
 * Retract the beam at their sight line, keeping the hilt and low target visible.
 * Gameplay, pose calibration and the tracking data are untouched. */
export function setMenuBlades(skin:GameObjects,menu:boolean){
  if(menu)menuSkins.add(skin);else menuSkins.delete(skin);
}
export function menuBeamFraction(base:Vector3,tip:Vector3,eye:Vector3){
  const a=base.y-eye.y+.535*(eye.z-base.z),b=tip.y-eye.y+.535*(eye.z-tip.z);
  if(b<=0)return 1;
  return a>=0?.07:Math.max(.07,-a/(b-a));
}
const sabersBySkin=new WeakMap<GameObjects,SwordSabers>();
export function setSwordBlade(skin:GameObjects,style:BladeStyle){sabersBySkin.get(skin)?.setStyle(style);}
export function swordBladeMeshes(skin:GameObjects){return sabersBySkin.get(skin)?.warmMeshes??[];}

export function createObjects(context:SkinContext):GameObjects {
  const build=buildObjects(context);
  for(;;){const step=build.next();if(step.done)return step.value;}
}
export function* buildObjects(context:SkinContext):Generator<void,GameObjects> {
  const {stage,scene,events,renderer}=context,objects=yield* buildOrbs(context);
  const active=context.active??(()=>true);
  const finish=artFinish({multisampled:renderer.getContext().getContextAttributes()?.antialias??true});
  const notes=new SwordNotes(finish,160,true);yield;
  const sabers=new SwordSabers(finish);yield;
  const effects=new SwordEffects(finish);yield;
  const strokes=new SwordStrokes();
  stage.add(notes.root,sabers.root,effects.root,strokes.mesh);
  // Each bead's halo goes into the stage's shared glow batch (the boxing targets reset it every frame).
  notes.glow=glows(stage);
  // Build every bead × cone program now (three by four), so a style chosen later or picked at random per song is ready.
  if(!context.deferShaders)void finish.precompile(renderer,new PerspectiveCamera()).catch(()=>{});
  const gloves=objects.gloves,blades=attachSabers(gloves.roots);
  const setHands=gloves.setArt!.bind(gloves);
  gloves.setArt=()=>setHands('new','mechanical');
  const target=objects.targets,begin=target.begin.bind(target),end=target.end.bind(target);
  const eye=new Vector3(),base=new Vector3(),tip=new Vector3(),rotation=new Quaternion();
  const position=new Vector3(),visual:SwordNote={position,hand:'L',kind:'any',angle:0};
  const blow=new Vector3();
  let time=0,fx=1,length=1;
  const setHousing=(id:string)=>finish.setStyle(isBeadStyle(id)?{bead:id}:{shell:readShellStyle(id)});

  function describe(n:SlashNote,x:number,y:number,z:number,scale:number,index=-1){
    const [dx,dy]=cutAxes[n.dir];
    position.set(x,y,z);visual.hand=n.hand;visual.scale=scale;
    // The chart index gives each note its own wobble, filament turn and sparkle timing, steady while it flies.
    visual.seed=index>=0?index*.6180339887%1:undefined;
    visual.angle=n.dir==='any'?0:Math.atan2(-dx,dy);
    visual.kind=n.dir==='any'?'any':'directional';
  }
  const off=[
    events.on('fx',e=>{fx=e.value==='high'?1:e.value==='mid'?.55:.18;}),
    events.on('hit',e=>{
      if(!active()||e.noteKind!=='slash')return;
      target.hit(e.x,e.y,e.z,e.vx,e.vy,e.vz,e.hand,e.grade,e.time,e.streak,true);
      effects.clearClang(e.index);
      if(!e.cut||e.grade==='MISS')return;
      describe(e.cut.note,e.x,e.y,e.z,e.cut.scale,e.index);
      effects.cut(visual,e.cut.normal,e.cut.path,e.time,e.power,fx,e.cut.point,cutQuality[e.grade],Math.hypot(e.vx,e.vy,e.vz));
      gloves.hit(e.hand,e.time);objects.stage.spawn(e.time);
    }),
    events.on('deflect',e=>{
      if(!active()||e.kind!=='clang'||!e.cut)return;
      describe(e.cut.note,e.x,e.y,e.z,e.cut.scale,e.index);effects.clearClang(e.index);
      blow.set(e.vx,e.vy,e.vz);effects.clang(visual,e.cut.point,e.time,blow.length()/8,fx,undefined,e.index,blow);
    }),
    events.on('reset',()=>{if(active()){effects.reset();sabers.hide('L');sabers.hide('R');}}),
  ];
  const fit=blades.fit;
  const setOrbHousing=target.setHousing!.bind(target);
  target.setHousing=id=>{setOrbHousing(id);setHousing(id);};
  blades.fit=(h,pose,metres)=>{length=metres;fit(h,pose,metres);};
  target.begin=(now,beat,x,y,z,ax,ay,az)=>{
    time=now;eye.set(x,y,z);
    copyLighting(finish.uniforms,getSceneLook(scene).lighting);
    notes.begin(time,eye);strokes.begin(eye);begin(now,beat,x,y,z,ax,ay,az);
  };
  target.slash=(n,x,y,z,scale,index=-1)=>{
    describe(n,x,y,z,scale,index);
    if(index<0||!effects.followClang(index,position,time))notes.add(visual,undefined,0,index<0?.40:0);
  };
  target.cutPractice=(at,contact,plane,path,scale,hand,now)=>{
    position.copy(at);visual.kind='any';visual.angle=0;visual.scale=scale;visual.hand=hand;visual.seed=undefined;
    effects.cut(visual,plane,path,now,.7,fx,contact);gloves.hit(hand,now);
  };
  target.end=()=>{
    for(let h=0;h<2;h++){
      const hand=h===0?'L':'R';
      if(!isVisible(gloves.roots[h])){sabers.hide(hand);continue;}
      blades.segment(h,length,base,tip);blades.rotation(h,rotation);
      stage.worldToLocal(base);stage.worldToLocal(tip);
      if(menuSkins.has(skin))tip.lerp(base,1-menuBeamFraction(base,tip,eye));
      sabers.poseSegment(hand,base,tip,rotation,time,strokes);
    }
    sabers.crossing(time,strokes);effects.update(time,eye,notes,strokes);
    notes.end();strokes.end();end();
  };
  // The saber ribbon follows the actual segment. The glove still supplies impact lighting.
  gloves.sample=()=>{};
  const saberMeshes=new Set([...sabers.root.children,...sabers.warmMeshes]);
  const skin:GameObjects={...objects,id:meta.id,blades,lobbyMeshes:[...objects.lobbyMeshes,notes.root,...saberMeshes,effects.root,strokes.mesh],
    setArt(mode){objects.setArt?.(mode,'mechanical');},
    dispose(){for(const unsub of off)unsub();notes.dispose();sabers.dispose();effects.dispose();strokes.dispose();finish.material.dispose();objects.dispose();},
  };
  sabersBySkin.set(skin,sabers);
  return skin;
}
