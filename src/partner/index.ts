import * as T from 'three';
import {eyeLimit} from '../render/stereoFraming';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PartnerRig} from './rig';
import {PartnerKit} from './kit';
import {PartnerTrack} from './track';
import type {GameMode,PlayChart} from '../game/types';
import {partnerDefaults,type PartnerSettings} from './settings';

const partnerPath='models/chatjip-chibi-vr.glb';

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

/** One optional, shared partner lives under the recentered stage, independent
 * of the two resident player skins. No subscriptions to game or input events. */
export class TrainingPartner {
  readonly root=new T.Group();
  private loading?:Promise<void>;
  private transfer?:Promise<void>;
  private bytes?:ArrayBuffer;
  private rig?:PartnerRig;
  private kit?:PartnerKit;
  private track?:PartnerTrack;
  private showcase?:PartnerTrack;
  constructor(){
    this.root.name='training-partner';this.root.visible=false;
    placePartner(this.root,1.6);
  }
  get ready(){return !!this.rig;}
  // Start the transfer once the lobby is interactive. Only decode on a loading
  // screen or in pause, never on a live stroke when a slow response arrives.
  prefetch(){
    if(this.rig||this.bytes||this.transfer)return;
    this.transfer=this.download().catch(error=>{
      console.warn('치비 모델을 내려받지 못했습니다.',error);
    }).finally(()=>{this.transfer=undefined;});
  }
  private async download(){
    const url=new URL(partnerPath,document.baseURI);
    const response=await fetch(url,{signal:AbortSignal.timeout(60_000)});
    if(!response.ok)throw Error('Partner HTTP '+response.status);
    this.bytes=await response.arrayBuffer();
  }
  load(){
    if(this.rig)return Promise.resolve();
    return this.loading??=this.prepare().catch(error=>{
      console.warn('치비 파트너를 불러오지 못했습니다.',error);
    }).finally(()=>{this.loading=undefined;});
  }
  // The song's audio or venue may take longer than our optional wait. Reuse
  // any completed download before GPU warm-up without adding a second wait.
  loadBuffered(){
    if(this.bytes)return this.load();
  }
  private async prepare(){
    this.prefetch();
    if(this.transfer){
      let timer:ReturnType<typeof setTimeout>|undefined;
      const limit=new Promise<void>(resolve=>{timer=setTimeout(resolve,8500);});
      try{await Promise.race([this.transfer,limit]);}
      finally{clearTimeout(timer);}
    }
    if(!this.bytes)return;
    const url=new URL(partnerPath,document.baseURI);
    const gltf=await new GLTFLoader().parseAsync(this.bytes,new URL('.',url).href)
      .finally(()=>{this.bytes=undefined;});
    const model=gltf.scene.getObjectByName('Chatjip');
    if(!(model instanceof T.SkinnedMesh)||Array.isArray(model.material)||!model.material.map)throw Error('Invalid partner mesh');
    const old=model.material;
    model.material=jacket(old.map);old.dispose();
    // Cover the envelope of every pose. Never compute CPU skin bounds during play.
    model.boundingSphere=new T.Sphere(new T.Vector3(0,.47,0),.80);
    const rig=new PartnerRig(model,gltf.animations[0]);
    this.kit=new PartnerKit(this.root);
    this.root.add(gltf.scene);
    this.rig=rig;
  }
  bind(chart:PlayChart){
    if(this.rig&&this.track?.chart!==chart)this.track=new PartnerTrack(chart);
  }
  celebrate(at:number){this.track?.celebrate(at);}
  preview(mode:GameMode,eye:number,time:number,settings:PartnerSettings){
    if(!this.rig||!this.kit){this.root.visible=false;return;}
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
    this.rig.update(time,beat,track);
    this.kit.update(track,this.rig,t);
  }
  stop(){this.root.visible=false;this.track=undefined;}
  update(chart:PlayChart|undefined,eye:number,time:number,beat:number,views?:readonly T.Camera[],settings:PartnerSettings=partnerDefaults){
    if(!chart||!this.rig||!this.kit){this.root.visible=false;return;}
    this.bind(chart);
    const track=this.track!;
    const toPlayer=placePartner(this.root,eye,views,settings);
    this.root.visible=true;
    track.sample(time,beat);
    this.rig.update(time,beat,track,toPlayer);
    this.kit.update(track,this.rig,time);
  }
}
