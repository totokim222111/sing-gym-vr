import {describe,it,expect} from 'vitest';
import {Vector3} from 'three';
import {TrackedBlade} from './bladeSweep';
import {GameEngine} from './engine';
import {GameEvents} from './events';
import type {Hand,Profile,SlashNote,SwordChart} from './types';

/**
 * Imported Beat Saber maps keep every note as the mapper placed it, including stacks (two
 * same-hand notes at one time), sliders and dense two-hand streams. These checks drive the
 * unchanged engine with scripted blades, the way XR play does each frame (advance with deferred
 * misses, a blade strike against every note, then resolveMisses), and record what it judges.
 */
const profile:Profile={height:170,weight:70,reach:.7,maxSpeed:5,offsetMs:0,mode:'sword'};
const chartOf=(notes:SlashNote[]):SwordChart=>({format:2,mode:'sword',duration:12,songId:'s',title:'가져온 맵 패턴',audio:'audio.ogg',bpm:120,offset:0,
  difficulty:{id:'hard',avgHPM:60,peakHPM:120,focus:'듀얼 소드'},notes});
const slash=(t:number,hand:Hand,col:SlashNote['col'],row:SlashNote['row'],dir:SlashNote['dir']):SlashNote=>({t,b:t*2,k:'slash',hand,col,row,dir});

/** A blade path: where the blade's pivot is at a song time (the blade points straight ahead from it). */
type Path=(time:number,e:GameEngine<SwordChart>)=>{x:number;y:number};

function play(notes:SlashNote[],paths:Partial<Record<Hand,Path>>,hz=120,from=4.6,to=7){
  const e=new GameEngine(chartOf(notes),profile,new GameEvents());
  const blades:Record<Hand,TrackedBlade>={L:new TrackedBlade(),R:new TrackedBlade()};
  const judged:{i:number;time:number;miss:boolean;grade:string}[]=[];
  let clangs=0;e.events.on('deflect',v=>{if(v.kind==='clang')clangs++;});
  const onHit=(time:number)=>(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>{
    e.break(i,score,vx,vy,vz,time,miss);judged.push({i,time,miss,grade:miss?'MISS':'engine'});
  };
  const base=new Vector3(),tip=new Vector3();
  for(let frame=0;from+frame/hz<=to;frame++){
    const time=from+frame/hz;
    e.advance(time,time,false,onHit(time),true);
    for(const hand of ['L','R'] as const){
      const path=paths[hand];if(!path)continue;
      const {x,y}=path(time,e);
      base.set(x,y,-.11);tip.set(x,y,-1.11);
      blades[hand].sample(base,tip,time,time,0);
      for(let i=0;i<notes.length;i++){
        const result=e.strikeBlade(i,hand,blades[hand],time);
        if(result&&result!==-1)judged.push({i,time,miss:false,grade:result.grade});
      }
    }
    e.resolveMisses(onHit(time),[blades.L,blades.R]);
  }
  return {e,judged,clangs,states:[...e.states]};
}

/**
 * One stroke per note for a hand: straight down through the note so it passes the target centre at
 * the note's time, then out to the side at the bottom, up clear of the lane and back in at the top.
 */
function strokes(times:readonly number[],at:(i:number,e:GameEngine<SwordChart>)=>{x:number;y:number},period:number,side:number):Path{
  return (time,e)=>{
    let k=times.findIndex(t=>time<t+.75*period);
    if(k<0)k=times.length-1;
    // The stroke for note k runs from a quarter period before its time; it crosses the centre at phase .25.
    const {x,y}=at(k,e),start=times[k]-period/4,phase=Math.min(1,Math.max(0,(time-start)/period));
    const drop=.2;
    if(phase<.5)return {x,y:y+drop-4*drop*phase};
    if(phase<.6)return {x:x+side*(phase-.5)/.1,y:y-drop};
    if(phase<.9)return {x:x+side,y:y-drop+2*drop*(phase-.6)/.3};
    return {x:x+side*(1-(phase-.9)/.1),y:y+drop};
  };
}

describe('가져온 맵의 노트를 엔진이 하나씩 판정한다',()=>{
  it('two-note stack: one downward sweep through both scores both notes',()=>{
    const notes=[slash(5,'L',-1,2,'D'),slash(5,'L',-1,1,'D')];
    // One sweep at 3 m/s down the lane, from above the top note to below the bottom one, centred on the note time.
    const path:Path=(time,e)=>{
      const mid=(e.y(0)+e.y(1))/2;
      return {x:e.x(0),y:mid+.45-3*Math.max(0,Math.min(.3,time-4.85))};
    };
    const {states,judged,clangs}=play(notes,{L:path});
    console.info('스택 2개 한 번에 베기',judged,{clangs});
    expect(states).toEqual([1,1]);
    expect(judged.filter(j=>j.miss)).toEqual([]);
  });
  it('10 notes/s single-hand slider: every note judged on its own, none skipped',()=>{
    const times=Array.from({length:10},(_,k)=>Number((5+k*.1).toFixed(3)));
    const rows=[2,1,0,1,2,1,0,1,2,1] as const;
    const notes=times.map((t,k)=>slash(t,'R',1,rows[k],'D'));
    const path=strokes(times,(k,e)=>({x:e.x(k),y:e.y(k)}),.1,.45);
    const {states,judged,clangs}=play(notes,{R:path});
    const hits=judged.filter(j=>!j.miss);
    console.info('한 손 슬라이더 10타/초',{states,hits:hits.map(h=>[h.i,h.time.toFixed(3),h.grade]),misses:judged.filter(j=>j.miss).map(m=>m.i),clangs});
    expect(states).toEqual(notes.map(()=>1));
    expect(hits.map(h=>h.i)).toEqual(notes.map((_,i)=>i));
  });
  it('10 notes/s two-hand stream: every note judged on its own, none skipped',()=>{
    const times=Array.from({length:20},(_,k)=>Number((5+k*.1).toFixed(3)));
    const notes=times.map((t,k)=>slash(t,k%2?'R':'L',k%2?1:-1,k%4<2?1:0,'D'));
    const of=(hand:Hand)=>notes.map((n,i)=>({n,i})).filter(x=>x.n.hand===hand);
    const pathOf=(hand:Hand):Path=>{
      const own=of(hand);
      return strokes(own.map(x=>x.n.t),(k,e)=>({x:e.x(own[k].i),y:e.y(own[k].i)}),.2,hand==='L'?-.45:.45);
    };
    const {states,judged,clangs}=play(notes,{L:pathOf('L'),R:pathOf('R')});
    const hits=judged.filter(j=>!j.miss);
    console.info('양손 연타 10타/초',{states,hits:hits.map(h=>[h.i,h.time.toFixed(3),h.grade]),misses:judged.filter(j=>j.miss).map(m=>m.i),clangs});
    expect(states).toEqual(notes.map(()=>1));
    expect(hits.map(h=>h.i)).toEqual(notes.map((_,i)=>i));
  });
});
