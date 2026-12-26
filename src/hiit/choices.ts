import {environments} from '../environments/catalog';
import type {ExerciseId} from './routine';
import {Variants} from './variants';

const shapes={squat:'사각',side:'육각',punch:'원형',twist:'팔각',react:'회전판'} as const;
const ids=Object.keys(shapes) as ExerciseId[];
export type Shell=ExerciseId|'auto'|'random';
export const shells=[{id:'random',title:'무작위'},{id:'auto',title:'운동별'},...ids.map(id=>({id,title:shapes[id]}))] as const;
export const venues=[{id:'random',title:'무작위'},...environments];
export class HiitChoices {
  private deck:Variants;
  constructor(next=Math.random){this.deck=new Variants(next);}
  shape(value:Shell,exercise:ExerciseId){
    return value==='auto'?exercise:value==='random'?this.deck.draw('shape',ids) as ExerciseId:value;
  }
  venue(value:string){
    return environments.some(e=>e.id===value)?value:this.deck.draw('venue',environments.map(e=>e.id))??'arena';
  }
}
