import {pleatMask,contactGLSL,legUniforms} from './cloth/envelope';
import {Gauntlets} from './gauntlets';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {CoachRig,createPose,type Pose} from './rig';
import {Momentum} from './motion';
import {createMotion} from './cloth/cast-motion.mjs';
import {qwenContactGLSL} from './cloth/qwen-contact';
import {qwenMotion} from './cloth/qwen';
import {HemResponse} from './cloth/hem';
import type {CoachId} from './names';


const faces:Record<CoachId,{blink:string[];smile:Record<string,number>;cheer:Record<string,number>;mouth:string}>={
  chatjip:{blink:['blink'],smile:{fun:.35},cheer:{joy:.8},mouth:'aa'},
  gemhwang:{blink:['blink'],smile:{fun:.55},cheer:{joy:.9},mouth:'aa'},
  claude:{blink:['blink'],smile:{fun:.45},cheer:{joy:.8},mouth:'aa'},
  deepseek:{blink:['blinkL','blinkR'],smile:{smile:.55},cheer:{smile:.8,joyL:.9,joyR:.9},mouth:'aa'},
  qwen:{blink:['blinkL','blinkR'],smile:{smile:.153,joyL:.18,joyR:.18},cheer:{smile:.78,joyL:.72,joyR:.72,browUp:.24},mouth:'aa'},
  grok:{blink:['blink'],smile:{fun:.45},cheer:{joy:.75},mouth:'aa'},
};

/** One light for the whole coach, worked out per vertex: a warm key from the upper left and a cool edge.
 * Skin (`_skin`, 0 for models without it) gets its own light: red shadows, a warm band where light turns to shade, a soft sheen. */
function coachMaterial(source:T.MeshStandardMaterial,legs?:ReturnType<typeof legUniforms>,coat?:T.Vector2,fit=false){
  const mat=new T.MeshBasicMaterial({map:source.map,vertexColors:true,side:T.DoubleSide,toneMapped:false,fog:false,alphaTest:source.alphaTest>0||source.transparent?.5:0});
  mat.name=fit?'hiit-coach-plum':legs?'hiit-coach-pleats':coat?'hiit-coach-jacket':'hiit-coach';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='attribute float _skin;varying vec3 vCoachLight;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec3 coachNormal=vec3(normal);`).replace('#include <skinning_vertex>',`#include <skinning_vertex>
      coachNormal=(skinMatrix*vec4(coachNormal,0.)).xyz;`).replace('#include <project_vertex>',`#include <project_vertex>
      vec3 n=normalize(mat3(modelMatrix)*coachNormal);
      float key=smoothstep(-.55,.85,dot(n,normalize(vec3(-.42,.70,.58))));
      float rim=1.-abs(dot(normalize(-mvPosition.xyz),normalize(mat3(viewMatrix)*n)));
      vCoachLight=vec3(.50,.49,.60)+key*vec3(.60,.57,.50)+rim*rim*rim*vec3(.20,.27,.34)*(.4+.6*key);
      vec3 skinLight=mix(vec3(.76,.560,.510),vec3(1.05,1.01,.985),key)+vec3(.07,.012,-.004)*4.*key*(1.-key)+rim*rim*vec3(.13,.075,.055)*(.35+.65*key);
      vCoachLight=mix(vCoachLight,skinLight,_skin);`);
    if(legs){
      Object.assign(shader.uniforms,legs);
      if(fit){
        shader.vertexShader='attribute float _fit;\n'+qwenContactGLSL+'\n'+shader.vertexShader.replace('#include <project_vertex>',`
          transformed=qwenContact(transformed,position,_fit);
          #include <project_vertex>`);
      }else shader.vertexShader='attribute float _pleat;\n'+contactGLSL+'\n'+shader.vertexShader.replace('#include <project_vertex>',`
        if(_pleat>.5)transformed=drapeCloth(transformed);
        #include <project_vertex>`);
    }
    if(coat){
      shader.uniforms.coatFlex={value:coat};
      shader.vertexShader='attribute vec4 _coat;uniform vec2 coatFlex;\n'+shader.vertexShader.replace('#include <project_vertex>',`
        transformed+=_coat.xyz*mix(coatFlex.x,coatFlex.y,_coat.w);
        #include <project_vertex>`);
    }
    shader.fragmentShader='varying vec3 vCoachLight;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      diffuseColor.rgb*=vCoachLight;`);
  };
  mat.customProgramCacheKey=()=>mat.name;
  return mat;
}

export class Coach {
  readonly root=new T.Group();readonly rig:CoachRig;readonly meshes:T.SkinnedMesh[]=[];
  /** The pose the choreography asks for. The body follows it with its own weight. */
  readonly goal=createPose();private motion=new Momentum();
  speaking=0;/** Joy that comes from outside, 0..1. */joy=0;private mood=0;private cheerUntil=-1;private time=0;private nextBlink=1.2;private blinkAt=-1;private open=0;
  private physics:ReturnType<typeof createMotion>;
  private readonly cloth?:HemResponse;
  /** The model's name: `<id>`, or `<id>-gym` in workout clothes. */
  readonly look:string;
  readonly gloves?:Gauntlets;
  private constructor(readonly id:CoachId,model:T.Object3D,equip:boolean){
    this.root.name='hiit-coach-'+id;this.root.add(model);
    this.rig=new CoachRig(model);
    this.look=model.getObjectByName(id+'-gym')?id+'-gym':id;
    this.cloth=HemResponse.forModel(model,this.look);
    model.traverse(o=>{
      if(!(o instanceof T.SkinnedMesh))return;
      const old=o.material as T.MeshStandardMaterial;
      const fit=id==='qwen'&&o.geometry.hasAttribute('_fit');
      o.material=coachMaterial(old,fit||pleatMask(o)?legUniforms(this.rig):undefined,this.cloth?.front(o),fit);old.dispose();
      // Poses never leave this sphere. Do not measure skinned bounds while playing.
      o.boundingSphere=new T.Sphere(new T.Vector3(0,.95,0),1.45);o.frustumCulled=true;this.meshes.push(o);
    });
    const rig=id==='chatjip'?'jipi':id==='gemhwang'?'gem':id;
    // The sheet driver owns contact, hair, torso and clothing. Only run it once, after IK.
    this.physics=rig==='qwen'?qwenMotion(this.rig):createMotion(T,model,rig,{external:true});
    if(equip){this.gloves=new Gauntlets(this.rig);this.root.add(this.gloves.mesh);}
  }
  static async parse(id:CoachId,file:ArrayBuffer,folder:string,equip=true){
    const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
    return new Coach(id,(await loader.parseAsync(file,folder)).scene,equip);
  }
  get talking(){return this.speaking>.02;}
  cheer(seconds=1.4){this.cheerUntil=this.time+seconds;}
  /** A touch pushes back through the arm into the trunk. Hand 0 is her right. */
  kick(hand:number,power=1){this.motion.kick(hand,power);this.gloves?.kick(hand,power);}
  snap(){this.motion.reset();this.cloth?.reset();this.physics.reset();this.gloves?.reset();}
  /** Used only by the coach's free-running demonstration in a live set. */
  get changingStation(){
    const f=this.motion.pose.feet,t=this.goal.feet;
    return Math.max(f[0].distanceTo(t[0]),f[1].distanceTo(t[1]))>.32;
  }
  /** `quick` above 1 makes her sharper, for the work phase. */
  update(dt:number,quick=1){this.hold(this.motion.update(this.goal,dt,quick),dt);}
  /** The body exactly as `pose` says, for movement that is already timed to a song. Hair and clothes still follow by their own weight. */
  hold(pose:Pose,dt:number){
    this.time+=dt;
    this.cloth?.restore();
    this.physics.restore();
    this.rig.apply(pose);
    this.physics.update(Math.min(dt,.05));
    this.cloth?.update(this.rig,.30*pose.twist+pose.hipTurn,dt,pose.drop);
    this.gloves?.update(dt);
    this.face(dt);
  }
  private set(name:string,value:number){for(const m of this.meshes){const i=m.morphTargetDictionary?.[name];if(i!==undefined)m.morphTargetInfluences![i]=value;}}
  private face(dt:number){
    const f=faces[this.id];
    this.mood+=((this.time<this.cheerUntil?1:this.joy)-this.mood)*(1-Math.exp(-9*dt));
    this.open+=(Math.min(1,this.speaking*5.5)-this.open)*(1-Math.exp(-26*dt));
    if(this.time>this.nextBlink){this.blinkAt=this.time;this.nextBlink=this.time+2.2+Math.random()*2.8;}
    const age=this.time-this.blinkAt,lid=age<0||age>.17?0:Math.sin(age/.17*Math.PI);
    const values:Record<string,number>={};
    for(const [k,v] of Object.entries(f.smile))values[k]=(values[k]??0)+v*(1-this.mood);
    for(const [k,v] of Object.entries(f.cheer))values[k]=(values[k]??0)+v*this.mood;
    for(const k of f.blink)values[k]=Math.max(values[k]??0,lid*(1-this.mood*.9));
    if(this.id==='qwen'){values.joyL*=1-lid;values.joyR*=1-lid;}
    values[f.mouth]=this.open*.62;
    for(const [k,v] of Object.entries(values))this.set(k,v);
  }
}
