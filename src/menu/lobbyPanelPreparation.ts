import { pendingPageBitmaps } from './graphics';
import type { Texture } from 'three';

/** A plan is replaced as soon as its drawing inputs change. Each tick advances one step. */
export class LobbyPanelPreparation {
  private inputs:readonly unknown[]=[];
  private steps?:Generator<void>;
  private complete=false;
  private textures:Texture[]=[];
  private uploaded=new WeakMap<Texture,number>();

  plan(inputs:readonly unknown[],steps:()=>Generator<void>){
    if(inputs.length===this.inputs.length&&inputs.every((value,i)=>Object.is(value,this.inputs[i]))&&
       this.textures.every(texture=>(texture.image as CanvasImageSource & {width:number}).width>1))return;
    this.reset();
    this.inputs=inputs;
    this.steps=steps();
  }

  reset(){
    this.steps?.return(undefined);
    this.steps=undefined;
    this.inputs=[];
    this.textures=[];
    this.complete=false;
  }

  get ready(){return this.complete;}
  tick(){
    if(this.steps?.next().done){
      this.steps=undefined;
      this.complete=true;
    }
  }

  *upload(texture:Texture|undefined,upload:(texture:Texture)=>void):Generator<void>{
    if(!texture)return;
    this.textures.push(texture);
    if(this.uploaded.get(texture)===texture.version)return;
    do{yield;}while(pendingPageBitmaps.has(texture));
    if((texture.image as CanvasImageSource & {width:number}).width<=1)return;
    upload(texture);
    this.uploaded.set(texture,texture.version);
    yield;
  }
}
