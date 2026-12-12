import * as T from 'three';
import {eyeLimit} from '../render/stereoFraming';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PartnerRig} from './rig';
import {PartnerKit} from './kit';
import {PartnerTrack} from './track';
import type {PlayChart} from '../game/types';

const partnerPath='models/chatjip-chibi-vr.glb';

const stageHeight=(eye:number)=>Math.max(.12,eye-1.075);
/** Fit the jacket, hair and pedestal in the common field of view. Allow for
 * the offset in an asymmetric XR frustum and a 76 mm IPD. The position never
 * follows head pose: leaning and turning must preserve world-space parallax. */
export function placePartner(stage:T.Group,eye:number,views?:readonly T.Camera[]){
  const slope=Math.min(1,eyeLimit(views,1));
  // Both lanes face straight down the venue. With the short end of the
  // stage nearest to the viewer, the body determines the right-hand extent.
  const radius=.323+.087*T.MathUtils.clamp((.97-slope)/.20,0,1);
  const clearance=.038+radius*Math.sqrt(1+slope*slope);
  const distance=T.MathUtils.clamp((1.45+clearance)/slope,1.95,2.83);
  const x=T.MathUtils.clamp(distance*slope-clearance,1.12,1.45);
  stage.position.set(x,stageHeight(eye),-distance);
  stage.rotation.y=Math.PI;
  stage.scale.setScalar(1.03);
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
  stop(){this.root.visible=false;this.track=undefined;}
  update(chart:PlayChart|undefined,eye:number,time:number,beat:number,views?:readonly T.Camera[]){
    if(!chart||!this.rig||!this.kit){this.root.visible=false;return;}
    this.bind(chart);
    const track=this.track!;
    placePartner(this.root,eye,views);
    this.root.visible=true;
    track.sample(time,beat);
    this.rig.update(time,beat,track);
    this.kit.update(track,this.rig,time);
  }
}
