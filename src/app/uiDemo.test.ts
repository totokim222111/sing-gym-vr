import {expect,it} from 'vitest';
import * as T from 'three';
import {createUiDemo} from './uiDemo';
import {GameEvents} from '../game/events';
import {punchPoint} from '../game/punchLayout';
import {fallbackEye} from '../game/playerHeight';
import type {PunchNote} from '../game/types';
import type {GameUI} from '../ui/types';
import type {GameObjects} from '../objects/types';
it('seeks through all four body failures in playing phase before the final result',()=>{
 const events=new GameEvents(),phases:string[]=[],misses:string[]=[];
 events.on('phase',e=>phases.push(e.value));events.on('hit',e=>{if(e.grade==='MISS')misses.push(e.noteKind);});
 const ui={ready:Promise.resolve(),update:()=>{}} as unknown as GameUI;
 const demo=createUiDemo(events,()=>ui,()=>({} as GameObjects),new T.PerspectiveCamera());
 for(const [time,kind] of [[67.1,'squat'],[71.3,'weave'],[75.1,'step'],[79.8,'guard']] as const){demo.seek(time);expect(phases.at(-1)).toBe('playing');expect(misses.at(-1)).toBe(kind);}
 demo.seek(86);expect(phases.at(-1)).toBe('results');
});
it('keeps the alternating demo targets on their strike lanes throughout entry',()=>{
 const events=new GameEvents(),positions:{note:PunchNote;x:number;y:number;z:number;dx:number}[]=[],spawns:string[]=[];
 const ui={ready:Promise.resolve(),update:()=>{}} as unknown as GameUI,objects={targets:{put:(_i:number,n:PunchNote,x:number,y:number,z:number,_age:number,dx:number)=>positions.push({note:n,x,y,z,dx})},stage:{spawn:(_t:number,n:PunchNote)=>spawns.push(n.hand)}} as unknown as GameObjects;
 const demo=createUiDemo(events,()=>ui,()=>objects,new T.PerspectiveCamera(),()=>1);demo.seek(2.41);demo.populate();
 expect(positions.length).toBeGreaterThan(3);
 for(const p of positions){
   const point=punchPoint(p.note,fallbackEye(1.7),.68,1);
   expect([p.x,p.y,p.dx]).toEqual([point.x,point.y,0]);
 }
 expect(positions.find(p=>p.note.dir==='U')!.y).toBeGreaterThan(positions.find(p=>p.note.dir==='DL')!.y);
 expect(positions[0].z).toBeLessThan(positions.at(-1)!.z);
 expect(spawns).toEqual(['R']);
});
