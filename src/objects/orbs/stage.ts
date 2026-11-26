import { Group } from 'three';
import type { SkinContext,SkinStage } from '../types';
import {createDeck} from './deck';
import type {ArtMode} from '../../render/models';
import type {Hand} from '../../game/types';

export class Stage implements SkinStage {
  private furniture=new Group();
  private deck:ReturnType<typeof createDeck>;
  readonly additiveMeshes=[];
  constructor({stage}:SkinContext){stage.add(this.furniture);this.deck=createDeck(this.furniture);}
  showDeck(visible:boolean){this.furniture.visible=visible;}
  setArt(mode:ArtMode){this.deck.setArt(mode);}
  update(time:number,beat:number){this.deck.update(time,beat);}
  hit(x:number,z:number,hand:Hand,time:number){this.deck.hit(x,z,hand,time);}
  reset(){this.deck.reset();}
  // The UI demonstration also uses the generic SkinStage timeline.
  spawn(){}
}

