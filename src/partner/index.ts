import * as T from 'three';
import {eyeLimit} from '../render/stereoFraming';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PartnerRig} from './rig';
import {PartnerKit} from './kit';
import {PartnerTrack} from './track';
import type {GameMode,PlayChart} from '../game/types';
import {partnerDefaults,type PartnerLook,type PartnerSettings} from './settings';
import type {Figure} from './figure';

const chibi:PartnerLook={who:'chibi',outfit:'gym'};
const keyOf=(look:PartnerLook)=>look.who==='chibi'?'chibi':look.who+'/'+look.outfit;

/** Fit the jacket, hair and pedestal in the common field of view. Allow for
 * the offset in an asymmetric XR frustum and a 76 mm IPD. The position never
 * follows head pose. Return the signed angle to the standing player for a glance. */
export function placePartner(stage:T.Group,eye:number,views?:readonly T.Camera[],
  settings:Readonly<PartnerSettings>=partnerDefaults,preview=false){
  const side=settings.partnerSide==='left'?-1:1;
  const size=settings.partnerSize/100;
  const growth=Math.max(0,size-1);
  const yaw=T.MathUtils.degToRad(settings.partnerAngle);
  // Rotate the complete stage, including the lane, targets and hit effects.
  // Never mirror the skeleton or swap chart hands when changing sides.
  stage.rotation.y=Math.PI+side*yaw;
  if(preview){
    const px=1.49+.50*growth,pz=2.22;
    stage.position.set(side*px,Math.max(.1,eye-.37-.43*size),-pz);
    stage.scale.setScalar(.8*size);
    return side*(Math.PI-Math.atan2(px,pz)-yaw);
  }
  const slope=Math.min(1,eyeLimit(views,side));
  const radius=(.323+.087*T.MathUtils.clamp((.97-slope)/.20,0,1))*size;
  const clearance=.038+radius*Math.sqrt(1+slope*slope);
  const lateral=1.45+.65*growth;
  const baseDepth=T.MathUtils.clamp((lateral+clearance)/slope,1.95,2.83+growth);
  // Keep the hair below the HUD and the near lip of the rotated runway in
  // the lower field of view. Only projection limits affect the placement.
  const drop=1.075+.71*(size-1)+(side<0?.075:0);
  let bottom=Infinity;
  if(views)for(const view of views){
    const m=view.projectionMatrix.elements;
    const limit=(.98-m[9])/m[5];
    if(Number.isFinite(limit)&&limit>.3)bottom=Math.min(bottom,limit);
  }
  const near=Math.max(.33,-.76*Math.cos(yaw)+.15*Math.sin(yaw));
  const lowerSlope=Number.isFinite(bottom)?Math.max(.72,bottom):.72;
  const depth=Math.max(baseDepth,(drop+.06*size)/lowerSlope+near*1.03*size);
  const x=T.MathUtils.clamp(depth*slope-clearance,1.12+growth,lateral+.60*(depth-baseDepth));
  stage.position.set(side*x,Math.max(.10,eye-drop),-depth);
  stage.scale.setScalar(1.03*size);
  return side*(Math.PI-Math.atan2(x,depth)-yaw);
}

/** A coach of full height stands on the floor beside the lane, a little further away than the chibi's little stage.
 * `unit` is how many metres one unit of the stage is at her real height. She never looms over the player: her
 * head stays under the score boards, which end at eye level. */
export function placeCompanion(stage:T.Group,unit:number,eye:number,views?:readonly T.Camera[],
  settings:Readonly<PartnerSettings>=partnerDefaults){
  const side=settings.partnerSide==='left'?-1:1,yaw=T.MathUtils.degToRad(settings.partnerAngle);
  const scale=Math.min(unit,(eye-.03)/1.05)*settings.partnerSize/100;
  stage.rotation.y=Math.PI+side*yaw;
  const slope=Math.min(1,eyeLimit(views,side)),radius=.34*scale,clearance=.038+radius*Math.sqrt(1+slope*slope);
  let bottom=.86;
  if(views)for(const view of views){
    const m=view.projectionMatrix.elements,limit=(.98-m[9])/m[5];
    if(Number.isFinite(limit)&&limit>.3)bottom=Math.min(bottom,limit);
  }
  // The feet stay in view while the player looks straight ahead.
  const depth=Math.max(2.45,(1.72+clearance)/slope,eye/bottom+.33*scale);
  const x=T.MathUtils.clamp(depth*slope-clearance,1.5,1.78+.5*Math.max(0,scale/unit-1));
  stage.position.set(side*x,.064*scale,-Math.min(3.6,depth));stage.scale.setScalar(scale);
  return side*(Math.PI-Math.atan2(x,depth)-yaw);
}

// A soft studio key and cool rim keep the face legible in night and day venues.
// Use the skinned normals after the morph and skinning chunks, once per vertex.
function jacket(texture:T.Texture){
  const mat=new T.MeshBasicMaterial({map:texture,side:T.DoubleSide,toneMapped:false});
  mat.name='partner-jacket';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vJacketLight;\n'+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      vec3 n=normalize(mat3(modelMatrix)*objectNormal);
      float light=smoothstep(-.62,.81,dot(n,vec3(-.42,.78,.46)));
      float rim=1.-abs(dot(normalize(-mvPosition.xyz),normalize(normalMatrix*objectNormal)));
      vJacketLight=vec3(.53,.53,.68)+light*vec3(.58,.55,.50)+rim*rim*vec3(.14,.22,.29);`);
    shader.fragmentShader='varying vec3 vJacketLight;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      diffuseColor.rgb*=vJacketLight;`);
  };
  mat.customProgramCacheKey=()=>mat.name;
  return mat;
}

async function createChibi(file:ArrayBuffer,folder:string):Promise<{figure:Figure;root:T.Object3D}>{
  const gltf=await new GLTFLoader().parseAsync(file,folder),model=gltf.scene.getObjectByName('Chatjip');
  if(!(model instanceof T.SkinnedMesh)||Array.isArray(model.material)||!model.material.map)throw Error('Invalid partner mesh');
  const old=model.material;
  model.material=jacket(old.map);old.dispose();
  // Cover the envelope of every pose. Never compute CPU skin bounds during play.
  model.boundingSphere=new T.Sphere(new T.Vector3(0,.47,0),.80);
  const figure:Figure=new PartnerRig(model,gltf.animations[0]);
  figure.dispose=()=>{gltf.scene.removeFromParent();model.geometry.dispose();model.skeleton.dispose();model.material.map?.dispose();model.material.dispose();};
  return {figure,root:gltf.scene};
}
/** The coaches exist only in builds with the HIIT. Everything about them is behind this import. */
const coaches=__HIIT__?()=>import('../hiit/companion'):undefined;

interface Cast {key:string;figure:Figure;kit:PartnerKit;/** Set for a coach of full height. */unit?:number}

/** One optional, shared partner lives under the recentered stage, independent
 * of the two resident player skins. No subscriptions to game or input events. */
export class TrainingPartner {
  readonly root=new T.Group();
  private loading?:Promise<void>;
  private transfer?:Promise<void>;
  /** Who the latest transfer is for. */
  private coming='';
  private bytes?:{key:string;file:ArrayBuffer};
  private look=chibi;
  private cast?:Cast;
  private track?:PartnerTrack;
  private showcase?:PartnerTrack;
  constructor(){
    this.root.name='training-partner';this.root.visible=false;
    placePartner(this.root,1.6);
  }
  /** The chosen partner stands on the stage. */
  get ready(){return this.cast?.key===this.key;}
  /** Names the model, so warm-up can tell one partner from another. */
  get key(){return keyOf(this.look);}
  /** Says who comes next. Whoever is on the stage stays until the next `load`. */
  choose(look:PartnerLook){this.look=coaches?look:chibi;}
  // Start the transfer once the lobby is interactive. Only decode on a loading
  // screen or in pause, never on a live stroke when a slow response arrives.
  prefetch(){
    if(this.ready||this.bytes?.key===this.key||this.transfer)return;
    this.transfer=this.download().catch(error=>{
      console.warn('파트너 모델을 내려받지 못했습니다.',error);
    }).finally(()=>{this.transfer=undefined;});
  }
  private async file(){
    const {who,outfit}=this.look;
    return who==='chibi'||!coaches?'models/chatjip-chibi-vr.glb':(await coaches()).companionFile(who,outfit);
  }
  private async download(){
    const key=this.coming=this.key,url=new URL(await this.file(),document.baseURI);
    const response=await fetch(url,{signal:AbortSignal.timeout(60_000)});
    if(!response.ok)throw Error('Partner HTTP '+response.status);
    this.bytes={key,file:await response.arrayBuffer()};
  }
  load(){
    if(this.ready)return Promise.resolve();
    if(this.loading)return this.loading;
    let key='';
    const work=this.prepare(tried=>{key=tried;}).catch(error=>{
      console.warn('파트너를 불러오지 못했습니다.',error);
    }).then(():Promise<void>|undefined=>{
      this.loading=undefined;
      // Someone else may have been chosen while this one was on the way.
      if(key!==this.key)return this.load();
    });
    return this.loading=work;
  }
  // The song's audio or venue may take longer than our optional wait. Reuse
  // any completed download before GPU warm-up without adding a second wait.
  loadBuffered(){
    if(this.bytes?.key===this.key)return this.load();
  }
  private async prepare(trying:(key:string)=>void){
    // The one on her way may be an earlier choice. Then the chosen one is fetched after her.
    for(let i=0;i<2&&this.bytes?.key!==this.key;i++){
      this.prefetch();
      if(!this.transfer)break;
      let timer:ReturnType<typeof setTimeout>|undefined;
      const limit=new Promise<void>(resolve=>{timer=setTimeout(resolve,8500);});
      try{await Promise.race([this.transfer,limit]);}
      finally{clearTimeout(timer);}
      if(this.coming===this.key)break;
    }
    const {bytes,look}=this,key=this.key;trying(key);
    if(!bytes||bytes.key!==key)return;
    this.bytes=undefined;
    const folder=new URL('models/',document.baseURI).href;
    let made:{figure:Figure;root:T.Object3D;unit?:number};
    if(look.who==='chibi'||!coaches)made=await createChibi(bytes.file,folder);
    else{const c=await (await coaches()).Companion.parse(look.who,bytes.file,folder);made={figure:c,root:c.root,unit:c.unit};}
    this.clear();
    this.cast={key,figure:made.figure,kit:new PartnerKit(this.root,made.figure),unit:made.unit};
    this.root.add(made.root);
  }
  private clear(){
    this.cast?.figure.dispose?.();this.cast?.kit.dispose();this.cast=undefined;
  }
  bind(chart:PlayChart){
    if(this.cast&&this.track?.chart!==chart)this.track=new PartnerTrack(chart);
  }
  celebrate(at:number){this.track?.celebrate(at);}
  preview(mode:GameMode,eye:number,time:number,settings:PartnerSettings){
    if(!this.cast){this.root.visible=false;return;}
    // A short, silent loop independent of the song clock and the scoring engine.
    const sword=mode==='sword';
    if(!this.showcase||(this.showcase.chart.mode==='sword')!==sword){
      this.showcase=new PartnerTrack({mode:sword?'sword':undefined,bpm:100,duration:4.8,
        notes:sword?[
          {k:'slash',t:1.2,b:2,hand:'L',col:-1,row:1,dir:'DR'},
          {k:'slash',t:1.8,b:3,hand:'R',col:1,row:1,dir:'DL'},
          {k:'slash',t:3,b:5,hand:'L',col:-1,row:2,dir:'U'},
        ]:[
          {k:'punch',t:1.2,b:2,hand:'L',col:-1,row:'mid',dir:'F'},
          {k:'punch',t:1.8,b:3,hand:'R',col:1,row:'mid',dir:'F'},
          {k:'punch',t:3,b:5,hand:'L',col:-1,row:'high',dir:'R'},
        ]});
    }
    const t=time%4.8,beat=t/.6,track=this.showcase;
    placePartner(this.root,eye,undefined,settings,true);
    this.root.visible=true;
    track.sample(t,beat);
    this.cast.figure.update(time,beat,track);
    this.cast.kit.update(track,t);
  }
  stop(){this.root.visible=false;this.track=undefined;}
  update(chart:PlayChart|undefined,eye:number,time:number,beat:number,views?:readonly T.Camera[],settings:PartnerSettings=partnerDefaults){
    if(!chart||!this.cast){this.root.visible=false;return;}
    this.bind(chart);
    const track=this.track!,{figure,kit,unit}=this.cast;
    const toPlayer=unit?placeCompanion(this.root,unit,eye,views,settings):placePartner(this.root,eye,views,settings);
    this.root.visible=true;
    track.sample(time,beat);
    figure.update(time,beat,track,toPlayer);
    kit.update(track,time);
  }
}
