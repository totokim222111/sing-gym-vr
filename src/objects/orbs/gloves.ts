import * as T from 'three';
import { bakedGlove, boxingGlove, gauntletGlove, sculptGlove, mechanicalGlove, type GloveCoating } from '../../render/gloveAppearance';
import {warmModeMeshes} from '../../render/modeWarm';
import {findGlove,type ArtMode,type GloveShape} from '../../render/models';
import type { Hand } from '../../game/types';
import { GlovePose } from '../../game/glovePose';
import { KNUCKLE_DEPTH } from '../../game/gloveCalibration';
import type { SkinGloves } from '../types';
import { additive, HAND_COLORS } from './common';
function glove(hand:number){
  const mesh=sculptGlove(hand,HAND_COLORS[hand]);
  const fit=new T.Group();
  fit.add(mesh);
  const root=new T.Group();root.add(fit);root.visible=false;return root;
}
const builders={mechanical:mechanicalGlove,sport:bakedGlove,boxing:boxingGlove,gauntlet:gauntletGlove};
const SAMPLES=16;
const TRAIL_TRIANGLES=[0,1,2,1,3,2] as const;
export class Gloves implements SkinGloves {
  readonly roots=[glove(0),glove(1)];readonly additiveMeshes:T.Object3D[]=[];
  private born=new Float64Array(2).fill(-100);private history=new Float32Array(2*SAMPLES*4);private cursors=new Uint8Array(2);private count=new Uint8Array(2);private speeds=new Float32Array(2);private tracked=new Uint8Array(2);
  private positions=new Float32Array(2*(SAMPLES-1)*6*3);
  private colors=new Float32Array(2*(SAMPLES-1)*6*4);
  private edges=new Float32Array(SAMPLES*6);private opacity=new Float32Array(SAMPLES);
  private trail:T.Mesh<T.BufferGeometry,T.MeshBasicMaterial>;
  private eye=new T.Vector3();private tangent=new T.Vector3();private view=new T.Vector3();private side=new T.Vector3();
  private fits=[new GlovePose(0),new GlovePose(1)];
  private handColors=HAND_COLORS.map(color=>new T.Color(color));
  private legacy=this.roots.map(root=>root.children[0].children[0] as T.Mesh<T.BufferGeometry,GloveCoating>);
  private models:Partial<Record<GloveShape,ReturnType<typeof mechanicalGlove>[]>>={};
  private materials=this.legacy.map(mesh=>mesh.material);
  private shown?:GloveShape;
  // The renderer and scene of the last drawn hand. A hand that was never seen can change at once.
  private drawn?:{renderer:T.WebGLRenderer;scene:T.Scene};
  private pending?:{shape:GloveShape;steps:Generator<unknown>;waiting:boolean};
  constructor(private stage:T.Group){
    const forward=new T.Vector3(0,-1,0);
    for(const h of [0,1])this.align(h,forward);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.BufferAttribute(this.positions,3).setUsage(T.DynamicDrawUsage));
    geo.setAttribute('color',new T.BufferAttribute(this.colors,4).setUsage(T.DynamicDrawUsage));
    geo.setDrawRange(0,0);
    const material=additive('#fff',1,null);material.side=T.DoubleSide;material.forceSinglePass=true;material.vertexColors=true;
    this.trail=new T.Mesh(geo,material);this.trail.name='glove-trail';this.trail.frustumCulled=false;
    stage.add(this.trail);this.additiveMeshes.push(this.trail);
  }
  setArt(mode:ArtMode,shape:GloveShape='mechanical'){
    if(mode==='new'&&!this.models[shape]){
      const geometry=findGlove(shape)?.geometry;
      if(geometry?.index&&geometry.getAttribute('color')?.itemSize===4){
        this.models[shape]=this.roots.map((root,i)=>{
          const mesh=builders[shape](i,HAND_COLORS[i],geometry);
          mesh.visible=false;
          mesh.onAfterRender=(renderer,scene)=>{this.drawn??={renderer,scene};};
          root.children[0].add(mesh);
          return mesh;
        });
      }
    }
    if(mode==='new'&&this.shown){
      if(this.pending?.shape===shape)return;
      this.cancelPending();
      if(this.shown===shape)return;
      // Keep the current hand up while the chosen one downloads and compiles.
      const next=this.models[shape];
      if(!next)return;
      if(this.drawn){
        this.pending={shape,waiting:false,steps:warmModeMeshes(this.drawn.renderer,this.drawn.scene,next)};
        return;
      }
    }
    this.cancelPending();
    this.show(mode==='new'&&this.models[shape]?shape:undefined);
  }
  private show(shape:GloveShape|undefined){
    this.shown=shape;
    for(let i=0;i<2;i++){
      const active=(shape&&this.models[shape]?.[i])||this.legacy[i];
      for(const mesh of this.roots[i].children[0].children)mesh.visible=mesh===active;
      this.materials[i]=active.material;
    }
  }
  private cancelPending(){this.pending?.steps.return(undefined);this.pending=undefined;}
  /** One preparation step a frame, then swap both hands together. */
  private prepare(){
    const pending=this.pending;
    if(!pending||pending.waiting)return;
    const {done,value}=pending.steps.next();
    if(done){this.pending=undefined;this.show(pending.shape);}
    else if(value instanceof Promise){
      pending.waiting=true;
      const resume=()=>{pending.waiting=false;};
      void value.then(resume,resume);
    }
  }
  hit(hand:Hand,time:number){this.born[hand==='L'?0:1]=time;}
  align(hand:number,forward:T.Vector3){
    const fit=this.fits[hand];fit.fit(forward);
    this.roots[hand].children[0].quaternion.copy(fit.base);
  }
  reset(){this.count.fill(0);this.tracked.fill(0);this.born.fill(-100);}
  sample(hand:Hand,x:number,y:number,z:number,speed:number,time:number,tracked:boolean){const h=hand==='L'?0:1;this.tracked[h]=tracked?1:0;if(!tracked){this.count[h]=0;return;}const i=(h*SAMPLES+this.cursors[h])*4;this.history[i]=x;this.history[i+1]=y;this.history[i+2]=z;this.history[i+3]=time;this.cursors[h]=(this.cursors[h]+1)%SAMPLES;this.count[h]=Math.min(SAMPLES,this.count[h]+1);this.speeds[h]=speed;}
  update(time:number,camera:T.Camera){
    this.prepare();
    camera.getWorldPosition(this.eye);this.eye.sub(this.stage.position);
    let vertex=0;
    for(let h=0;h<2;h++){
      const age=time-this.born[h],pulse=age>=0?Math.max(0,1-age/.08):0;
      // Scale around the calibrated knuckle point (local -Z), including rotated XR grips.
      const fit=this.roots[h].children[0],gain=1+.12*pulse;
      fit.scale.setScalar(gain);fit.position.set(0,0,KNUCKLE_DEPTH*(gain-1)).applyQuaternion(fit.quaternion);
      this.materials[h].emissiveIntensity=pulse*.93;
      const opacity=this.tracked[h]?Math.max(0,Math.min(1,(this.speeds[h]-2.2)/2.3))*.72:0;
      if(opacity<=.001)continue;
      let count=0;const edges=this.edges,hist=this.history;
      for(let n=0;n<this.count[h]-1;n++){
        const i=(h*SAMPLES+(this.cursors[h]+SAMPLES-1-n)%SAMPLES)*4,a=time-hist[i+3];
        if(a>.105)break;const next=(h*SAMPLES+(this.cursors[h]+SAMPLES-2-n)%SAMPLES)*4,fade=Math.max(0,Math.min(1,1-a/.105));
        this.tangent.set(hist[i]-hist[next],hist[i+1]-hist[next+1],hist[i+2]-hist[next+2]);
        this.view.set(this.eye.x-hist[i],this.eye.y-hist[i+1],this.eye.z-hist[i+2]);
        this.side.crossVectors(this.tangent,this.view).normalize().multiplyScalar(.042*fade);
        const o=n*6;
        edges[o]=hist[i]+this.side.x;edges[o+1]=hist[i+1]+this.side.y;edges[o+2]=hist[i+2]+this.side.z;
        edges[o+3]=hist[i]-this.side.x;edges[o+4]=hist[i+1]-this.side.y;edges[o+5]=hist[i+2]-this.side.z;
        this.opacity[count++]=opacity*fade;
      }
      const color=this.handColors[h];
      for(let n=0;n<count-1;n++){
        for(let k=0;k<6;k++){
          const slot=n*2+TRAIL_TRIANGLES[k],from=slot*3,to=vertex*3,rgba=vertex*4;
          this.positions[to]=edges[from];this.positions[to+1]=edges[from+1];this.positions[to+2]=edges[from+2];
          this.colors[rgba]=color.r;this.colors[rgba+1]=color.g;this.colors[rgba+2]=color.b;this.colors[rgba+3]=this.opacity[slot>>1];
          vertex++;
        }
      }
    }
    this.trail.geometry.setDrawRange(0,vertex);this.trail.visible=vertex>0;
    if(vertex){this.trail.geometry.getAttribute('position').needsUpdate=true;this.trail.geometry.getAttribute('color').needsUpdate=true;}
  }
}
