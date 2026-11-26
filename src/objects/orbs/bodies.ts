import * as T from 'three';
import type {BodyNote,Chart} from '../../game/types';
import type {HitEvent} from '../../game/events';
import type {DuckDepth} from '../../game/playerHeight';
import {bodyFlightY,bodyZ,dodgeSign,guardBeatTime,GUARD_STRIKE_Z,squatSpanCount} from '../../game/bodyJudge';
import {BODY_PREVIEW_LEAD,FLIGHT_LEAD} from '../../game/trajectory';
import {getSceneLook,type LightingPalette} from '../../render/sceneLook';
import {glows} from '../../render/glow';
import {instances} from './common';
import {bladeMaterial,stepWallMaterial} from './bodyMaterial';
import {bladeGeometry} from './bladeGeometry';
import {floorCueMaterial,floorGlyph,guardMaterial} from './bodyCues';

const violet='#d144ff',pink='#ff43e6',failed='#ff486d';
const matrix=new T.Object3D(),color=new T.Color();
type Kind=BodyNote['k'];
const kinds:Kind[]=['squat','weave','step','guard'];

export class Bodies {
  private night=0;
  private contrast={value:0};
  private palette?:LightingPalette;
  private daylightContrast=0;
  private profiles=kinds.map(kind=>{
    const geometry=bladeGeometry(kind);
    return [kind==='step'?geometry:bladeGeometry(kind,false),geometry];
  });
  private blades:Record<Kind,T.InstancedMesh>;
  private bladeAlpha:Record<Kind,T.InstancedBufferAttribute>;
  private warning:T.InstancedMesh;private waves:T.InstancedMesh;
  private meshes:T.InstancedMesh[];private halos:ReturnType<typeof glows>;
  private clock={value:0};private pulse={value:0};private eyeZ={value:0};private eye=1.6;
  private guardLight=guardMaterial(this.pulse);
  private floorLight=floorCueMaterial(this.contrast);
  private cueData=new T.InstancedBufferAttribute(new Float32Array(24*3),3).setUsage(T.DynamicDrawUsage);
  private difficulty:Chart['difficulty']['id']='normal';private depth:DuckDepth='normal';private speed=5;
  private headZ=0;
  private born=new Float64Array(16).fill(-100);private success=new Uint8Array(16);private cursor=0;
  private failAt=new Float64Array(0);

  constructor(private parent:T.Group){
    this.halos=glows(parent);
    const glass=bladeMaterial(this.clock,this.pulse,this.eyeZ,this.contrast);
    const wall=stepWallMaterial(this.clock,this.eyeZ,this.contrast);
    const ink=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.65,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
    const pool=(name:string,geometry:T.BufferGeometry,mat:T.Material,count:number)=>{
      const mesh=instances(geometry,mat,count,parent);
      mesh.name=name;mesh.setColorAt(0,color.set('#ffffff'));return mesh;
    };
    this.blades=Object.fromEntries(kinds.map((k,i)=>[k,pool(k==='squat'?'duck-bars':'blade-'+k,this.profiles[i][0],k==='step'?wall:glass,k==='squat'?128:24)])) as Record<Kind,T.InstancedMesh>;
    this.bladeAlpha=Object.fromEntries(kinds.map(kind=>[kind,new T.InstancedBufferAttribute(
      new Float32Array(this.blades[kind].instanceMatrix.count),1).setUsage(T.DynamicDrawUsage)])) as Record<Kind,T.InstancedBufferAttribute>;
    kinds.forEach((kind,i)=>{
      const mesh=this.blades[kind];
      for(const geometry of this.profiles[i])geometry.setAttribute('bladeAlpha',this.bladeAlpha[kind]);
      mesh.addEventListener('removed',()=>{for(const g of this.profiles[i])if(g!==mesh.geometry)g.dispose();});
    });
    this.warning=pool('blade-crossing-preview',new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),this.floorLight,24);
    this.warning.geometry.setAttribute('floorCue',this.cueData);
    this.blades.guard.addEventListener('removed',()=>{if(this.blades.guard.material!==this.guardLight)this.guardLight.dispose();});
    this.waves=pool('body-outcome',new T.RingGeometry(.975,1,64).rotateX(-Math.PI/2),ink,16);
    this.meshes=[...Object.values(this.blades),this.warning,this.waves];
  }
  reset(count:number){this.failAt=new Float64Array(count).fill(-100);this.born.fill(-100);}
  private lead=FLIGHT_LEAD;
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
    const next=lighting.nightAmount.value;
    if(next!==this.night){
      this.night=next;
      const material=this.blades.squat.material as T.ShaderMaterial;
      material.defines.LEGACY_BLADE=Number(!next);
      material.needsUpdate=true;
      this.blades.guard.material=next?this.guardLight:material;
      kinds.forEach((kind,i)=>{this.blades[kind].geometry=this.profiles[i][next?1:0];});
    }
    this.headZ=headZ;
    this.clock.value=time;this.pulse.value=Math.pow(1-beat,3);this.eyeZ.value=this.parent.position.z+headZ;
    this.eye=eye;this.depth=duckDepth;this.difficulty=difficulty;this.speed=speed;
    for(const mesh of this.meshes)mesh.count=0;
  }
  private stamp(mesh:T.InstancedMesh,x:number,y:number,z:number,hex:string,sx=1,sy=1,sz=1,ry=0){
    if(mesh.count>=mesh.instanceMatrix.count)return;
    matrix.position.set(x,y,z);matrix.rotation.set(0,ry,0);matrix.scale.set(sx,sy,sz);matrix.updateMatrix();
    mesh.setMatrixAt(mesh.count,matrix.matrix);mesh.setColorAt(mesh.count++,color.set(hex));
  }
  private stampBlade(kind:Kind,y:number,z:number,hex:string,alpha:number,turn=0){
    const blade=this.blades[kind];
    if(blade.count>=blade.instanceMatrix.count)return;
    this.bladeAlpha[kind].setX(blade.count,alpha);
    this.stamp(blade,0,y,z,hex,1,1,1,turn);
  }
  private preview(kind:Kind,delta:number,direction=1){
    if(delta<0||delta>BODY_PREVIEW_LEAD)return;
    if(this.warning.count>=this.warning.instanceMatrix.count)return;
    const daytimeGuard=kind==='guard'&&!this.night;
    this.cueData.setXYZ(this.warning.count,daytimeGuard?floorGlyph.line:floorGlyph[kind],direction,.48+.48*(1-delta));
    this.stamp(this.warning,kind==='step'?direction*.58:0,.014,daytimeGuard?-.48:-2.65,violet,
      daytimeGuard?.44:1.28,1,daytimeGuard?.008:1.30);
  }
  put(index:number,n:BodyNote,songTime:number,guardStep=0,eye=this.eye,depth=this.depth,appearAt=n.t-this.lead,previewTime=songTime){
    if(previewTime<appearAt)return;
    const delta=n.t-songTime;
    const y=bodyFlightY(n,eye,this.difficulty,depth);
    const z=bodyZ(n.t,songTime,this.speed);
    const hex=this.clock.value-this.failAt[index]<.30?failed:pink;
    if(n.k==='guard'){
      for(let j=guardStep;j<n.count;j++){
        const at=guardBeatTime(n,j),remaining=at-songTime;
        if(previewTime<(j===0?appearAt:at-this.lead))break;
        const gz=bodyZ(at,songTime,this.speed,GUARD_STRIKE_Z);
        if(gz>.12)continue;
        const next=j===guardStep;
        this.stampBlade(n.k,y,gz,hex,next?1:.5);
        if(next){
          this.preview(n.k,remaining);
          if(!this.night)this.halos.put(0,eye-.15,gz,.26,.10,color.set(hex),.18);
        }
      }
    }else if(n.k==='step'){
      if(z>this.headZ+.15)return;
      const side=dodgeSign(n);
      this.stampBlade(n.k,y,z,hex,1,side<0?0:Math.PI);
      this.preview(n.k,delta,side);
    }else{
      const side=dodgeSign(n);
      this.preview(n.k,delta,side);
      const length=n.k==='squat'?n.len:0;
      const spans=squatSpanCount(length,this.speed);
      if(length>0&&delta<0&&delta+length>0){
        const remaining=Math.min(4.6,(delta+length)*this.speed);
        for(const side of [-1,1]){
          if(this.warning.count>=this.warning.instanceMatrix.count)break;
          this.cueData.setXYZ(this.warning.count,floorGlyph.line,1,.48);
          this.stamp(this.warning,side*1.24,.012,-remaining/2,violet,.012,1,remaining);
        }
      }
      for(let j=0;j<=spans;j++){
        const at=n.t+(spans?length*j/spans:0);
        if(previewTime<(j===0?appearAt:at-this.lead))break;
        const bz=bodyZ(at,songTime,this.speed);
        if(bz>this.headZ+.15)continue;
        const alpha=j===0?1:.75;
        this.stampBlade(n.k,y,bz,hex,alpha,side<0?Math.PI:0);
        if(n.k==='squat'&&!this.night&&(j===0||j===spans))this.halos.put(0,y,bz+.01,1.16,.075,color.set(hex),.21*alpha);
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

