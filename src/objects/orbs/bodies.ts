import * as T from 'three';
import type {BodyNote,Chart} from '../../game/types';
import type {HitEvent} from '../../game/events';
import type {DuckDepth} from '../../game/playerHeight';
import {bodyFlightY,bodyZ,dodgeSign,guardBeatTime,GUARD_STRIKE_Z,STEP_WALL_HEIGHT,WEAVE_SLOPE,squatSpanCount} from '../../game/bodyJudge';
import {BODY_PREVIEW_LEAD,FLIGHT_LEAD,type Approach} from '../../game/trajectory';
import {copyLighting,getSceneLook,lightingUniforms,type LightingPalette} from '../../render/sceneLook';
import {instances} from './common';
import {emitterMaterial,fieldMaterial,HAZARD_CORE,HAZARD_EDGE} from './bodyMaterial';
import {bladeGeometry,emitterGeometry,GATE_HALF,WALL_WIDTH} from './bladeGeometry';
import {floorCueMaterial,floorGlyph,guardMaterial} from './bodyCues';

const violet=new T.Color(HAZARD_EDGE),pink=new T.Color(HAZARD_CORE);
const failed=new T.Color(HAZARD_CORE).multiplyScalar(.64),hardware=new T.Color(0xffffff);
const matrix=new T.Object3D(),color=new T.Color();
type Kind=BodyNote['k'];
const kinds:Kind[]=['squat','weave','step','guard'];

export class Bodies {
  private lighting=lightingUniforms();
  private metal:T.InstancedMesh;private roof:T.InstancedMesh;private feet:T.InstancedMesh;
  private contrast={value:0};
  private palette?:LightingPalette;
  private daylightContrast=0;
  private blades:Record<Kind,T.InstancedMesh>;
  private bladeAlpha:Record<Kind,T.InstancedBufferAttribute>;
  private warning:T.InstancedMesh;private waves:T.InstancedMesh;
  private meshes:T.InstancedMesh[];
  private clock={value:0};private pulse={value:0};private eye=1.6;
  private guardLight=guardMaterial(this.pulse);
  private floorLight=floorCueMaterial(this.contrast);
  private cueData=new T.InstancedBufferAttribute(new Float32Array(24*3),3).setUsage(T.DynamicDrawUsage);
  private difficulty:Chart['difficulty']['id']='normal';private depth:DuckDepth='normal';private speed=5;
  private headZ=0;
  private born=new Float64Array(16).fill(-100);private success=new Uint8Array(16);private cursor=0;
  private failAt=new Float64Array(0);

  constructor(private parent:T.Group){
    const glass=fieldMaterial('beam',this.clock,this.contrast);
    const wall=fieldMaterial('wall',this.clock,this.contrast);
    const ink=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
    const pool=(name:string,geometry:T.BufferGeometry,mat:T.Material,count:number)=>{
      const mesh=instances(geometry,mat,count,parent);
      mesh.name=name;mesh.setColorAt(0,hardware);return mesh;
    };
    this.blades=Object.fromEntries(kinds.map(k=>[k,pool(k==='squat'?'duck-bars':'blade-'+k,bladeGeometry(k),k==='step'?wall:k==='guard'?this.guardLight:glass,k==='squat'?128:24)])) as Record<Kind,T.InstancedMesh>;
    this.bladeAlpha=Object.fromEntries(kinds.map(kind=>[kind,new T.InstancedBufferAttribute(
      new Float32Array(this.blades[kind].instanceMatrix.count),1).setUsage(T.DynamicDrawUsage)])) as Record<Kind,T.InstancedBufferAttribute>;
    for(const k of kinds)this.blades[k].geometry.setAttribute('bladeAlpha',this.bladeAlpha[k]);
    this.metal=pool('gate-emitters',emitterGeometry(),emitterMaterial(this.lighting),320);
    const horizontal=(name:string,kind:'roof'|'foot',capacity:number)=>{
      const geometry=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
      geometry.setAttribute('bladeAlpha',new T.InstancedBufferAttribute(new Float32Array(capacity).fill(1),1));
      return pool(name,geometry,fieldMaterial(kind,this.clock,this.contrast),capacity);
    };
    this.roof=horizontal('hold-ceiling','roof',128);
    this.feet=horizontal('gate-contact','foot',128);
    this.warning=pool('blade-crossing-preview',new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),this.floorLight,24);
    this.warning.geometry.setAttribute('floorCue',this.cueData);
    this.waves=pool('body-outcome',new T.RingGeometry(.975,1,64).rotateX(-Math.PI/2),ink,16);
    this.meshes=[...Object.values(this.blades),this.warning,this.waves,this.metal,this.roof,this.feet];
  }
  reset(count:number){this.failAt=new Float64Array(count).fill(-100);this.born.fill(-100);}
  private lead=FLIGHT_LEAD;
  approach?:Approach;
  begin(time:number,beat:number,eye:number,difficulty:Chart['difficulty']['id'],speed:number,headZ:number,_reach=.68,duckDepth:DuckDepth='normal',lead=FLIGHT_LEAD){
    this.lead=lead;
    const {lighting,palette}=getSceneLook(this.parent);
    if(palette!==this.palette){
      this.palette=palette;
      // The authored ground and horizon pigments are cheap proxies for lane luminance.
      const luminance=(hex:string)=>{const {r,g,b}=color.set(hex);return .2126*r+.7152*g+.0722*b;};
      this.daylightContrast=T.MathUtils.smoothstep(Math.max(luminance(palette.ground),luminance(palette.fog)),.07,.30);
    }
    this.contrast.value=this.daylightContrast*(1-lighting.landscapeAmount.value);
    copyLighting(this.lighting,lighting);
    this.headZ=headZ;
    this.clock.value=time;this.pulse.value=Math.pow(1-beat,3);
    this.eye=eye;this.depth=duckDepth;this.difficulty=difficulty;this.speed=speed;
    for(const mesh of this.meshes)mesh.count=0;
  }
  private stamp(mesh:T.InstancedMesh,x:number,y:number,z:number,hex:T.Color,sx=1,sy=1,sz=1,ry=0,rz=0){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    matrix.position.set(x,y,z);matrix.rotation.set(0,ry,rz);matrix.scale.set(sx,sy,sz);matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count,matrix.matrix);mesh.setColorAt(mesh.count++,hex);
  }
  private stampBlade(kind:Kind,y:number,z:number,hex:T.Color,alpha:number,turn=0,scale=1){
    const blade=this.blades[kind];
    if(blade.count>=blade.instanceMatrix.count)return;
    this.bladeAlpha[kind].setX(blade.count,hex===failed?.62*alpha:alpha);
    this.stamp(blade,0,y,z,hex,scale,scale,1,turn);
  }
  private preview(kind:Kind,delta:number,direction=1){
    if(delta<0||delta>BODY_PREVIEW_LEAD)return;
    if(this.warning.count>=this.warning.instanceMatrix.count)return;
    this.cueData.setXYZ(this.warning.count,floorGlyph[kind],direction,.48+.48*(1-delta));
    this.stamp(this.warning,kind==='step'?direction*.45:0,.018,-2.75,violet,1.12,1,1.14);
  }
  private rail(x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
    this.stamp(this.metal,x,y,z,hardware,w,h,d,0,angle);
  }
  private base(x:number,z:number,top:number){
    this.rail(x,.065,z,.20,.13,.24);
    this.rail(x,top/2+.05,z,.093,Math.max(.08,top-.10),.13);
    this.rail(x,top,z,.145,.17,.18);
  }
  private frame(kind:Kind,y:number,z:number,sign:number,scale=1){
    if(kind==='guard'){
      this.rail(0,y,z-.036,.22*scale,.47*scale,.074,Math.PI/2);
      for(let side=-1;side<=1;side+=2){
        this.rail(0,y,z-.035,.085*scale,.94*scale,.075,side*.99);
        this.rail(side*.394*scale,y,z-.033,.055*scale,.48*scale,.075);
      }
      this.stamp(this.feet,0,.014,z,violet,.81*scale,1,.47);
    }else if(kind==='step'){
      const centre=-sign*WALL_WIDTH/2;
      this.base(0,z,STEP_WALL_HEIGHT);this.base(centre*2,z,STEP_WALL_HEIGHT);
      this.rail(centre,.07,z,.075,WALL_WIDTH,.13,Math.PI/2);
      this.rail(centre,STEP_WALL_HEIGHT,z,.083,WALL_WIDTH,.13,Math.PI/2);
      this.stamp(this.feet,sign*.41,.016,z,violet,.89,1,.61);
    }else{
      for(let side=-1;side<=1;side+=2){
        const x=side*GATE_HALF;
        this.base(x,z,y+(kind==='weave'?WEAVE_SLOPE*x*sign:0));
      }
      this.stamp(this.feet,0,.016,z,violet,2*GATE_HALF+.19,1,.56);
    }
  }
  put(index:number,n:BodyNote,songTime:number,guardStep=0,eye=this.eye,depth=this.depth,appearAt=n.t-this.lead,previewTime=songTime){
    if(previewTime<appearAt)return;
    const delta=n.t-songTime;
    const y=bodyFlightY(n,eye,this.difficulty,depth);
    const z=bodyZ(n.t,songTime,this.speed,0,this.approach);
    const hex=this.clock.value-this.failAt[index]<.30?failed:pink;
    if(n.k==='guard'){
      for(let j=guardStep;j<n.count;j++){
        const at=guardBeatTime(n,j),remaining=at-songTime;
        if(previewTime<(j===0?appearAt:at-this.lead))break;
        const gz=bodyZ(at,songTime,this.speed,GUARD_STRIKE_Z,this.approach);
        if(gz>.12)continue;
        const next=j===guardStep;
        // Keep the visual seats at judging width as the plate reaches the player.
        const scale=1+.2*T.MathUtils.smoothstep(-gz,1.5,7);
        this.stampBlade(n.k,y,gz,hex,next?1:.5,0,scale);
        this.frame(n.k,y,gz,1,scale);
        if(next){
          this.preview(n.k,remaining);
        }
      }
    }else if(n.k==='step'){
      if(z>this.headZ+.15)return;
      const side=dodgeSign(n);
      this.stampBlade(n.k,y,z,hex,1,side<0?0:Math.PI);
      this.frame(n.k,y,z,side);
      this.preview(n.k,delta,side);
    }else{
      const side=dodgeSign(n);
      this.preview(n.k,delta,side);
      const length=n.k==='squat'?n.len:0;
      const spans=squatSpanCount(length,this.speed);
      if(length>0&&delta<0&&delta+length>0){
        const remaining=Math.min(4.6,(delta+length)*this.speed);
        for(let side=-1;side<=1;side+=2){
          if(this.warning.count>=this.warning.instanceMatrix.count)break;
          this.cueData.setXYZ(this.warning.count,floorGlyph.line,1,.48);
          this.stamp(this.warning,side*1.24,.012,-remaining/2,violet,.012,1,remaining);
        }
      }
      if(spans){
        const front=Math.min(this.headZ+.15,z);
        const back=Math.max(bodyZ(n.t+length,songTime,this.speed,0,this.approach),bodyZ(this.lead,0,this.speed,0,this.approach));
        if(front>back)this.stamp(this.roof,0,y+.060,(front+back)/2,violet,2*GATE_HALF,1,front-back);
      }
      for(let j=0;j<=spans;j++){
        const at=n.t+(spans?length*j/spans:0);
        if(previewTime<(j===0?appearAt:at-this.lead))break;
        const bz=bodyZ(at,songTime,this.speed,0,this.approach);
        if(bz>this.headZ+.15)continue;
        if(!j||j===spans){
          this.stampBlade(n.k,y,bz,hex,j===0?1:.75,side<0?Math.PI:0);
          this.frame(n.k,y,bz,side);
        }else{
          // Physical ribs give a grazing view of the canopy depth in a single metal batch.
          this.rail(0,y+.073,bz,.043,2*GATE_HALF,.061,Math.PI/2);
        }
      }
    }
  }
  hit(event:HitEvent){
    const i=this.cursor++%this.born.length;
    this.born[i]=event.time;this.success[i]=Number(event.grade!=='MISS');
    if(event.grade==='MISS')this.failAt[event.index]=event.time;
  }
  end(){
    for(let i=0;i<this.born.length;i++){
      const age=this.clock.value-this.born[i];if(age<0||age>.4)continue;
      const radius=.20+age*2.8;this.stamp(this.waves,0,.024,-.55,this.success[i]?violet:failed,radius,1,radius);
    }
    for(const mesh of this.meshes){mesh.visible=mesh.count>0;if(mesh.visible){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor!.needsUpdate=true;}}
    for(const kind of kinds)if(this.blades[kind].visible)this.bladeAlpha[kind].needsUpdate=true;
    if(this.warning.visible)this.cueData.needsUpdate=true;
  }
}

