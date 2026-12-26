import {describe,expect,it} from 'vitest';
import {random} from './routine';
import {arrange,holds,listen,type Track} from './music';

const song=(id:string,bpm:number,hpm:number,duration=131):Track=>({id,title:id,bpm,duration,stats:{hard:{hpm}}});
const blocks=Array.from({length:12},(_,i)=>({lead:i?13:22,work:40}));
describe('운동용 노래 묶음',()=>{
  const slow=Array.from({length:60},(_,i)=>song('slow'+i,80,90)),fast=Array.from({length:60},(_,i)=>song('fast'+i,118+i,240,i%5?131:190)),short=song('short',130,260,40);
  it('모든 라운드에 노래가 있고, 노래는 쉬는 시간에만 바뀌고, 겹치지 않는다',()=>{
    for(let seed=1;seed<=40;seed++){
      const out=arrange(blocks,[...slow,short,...fast],[],random(seed));
      expect(out[0].from).toBe(0);expect(new Set(out.map(s=>s.song.id)).size).toBe(out.length);expect(out.length).toBeGreaterThanOrEqual(4);expect(out.length).toBeLessThanOrEqual(8);
      out.forEach((s,i)=>{const end=out[i+1]?.from??blocks.length;expect(s.song.id).toMatch(/^fast/);expect(end-s.from).toBeGreaterThan(0);expect(holds(s.song,blocks,s.from)).toBeGreaterThanOrEqual(end-s.from);});
    }
  });
  it('뒤로 갈수록 빠른 노래를 고르고, 최근에 들은 노래는 뒤로 미룬다',()=>{
    let first=0,last=0,again=0;const all=[...fast,...slow],heard=fast.filter((_,i)=>i%3===0).map(s=>s.id);
    for(let seed=1;seed<=60;seed++){
      const out=arrange(blocks,all,[],random(seed));first+=out[0].song.bpm;last+=out.at(-1)!.song.bpm;
      again+=arrange(blocks,all,heard,random(seed)).filter(s=>heard.includes(s.song.id)).length;
    }
    expect(last/60).toBeGreaterThan(first/60+12);expect(again/60).toBeLessThan(1);
  });
  it('노래가 하나뿐이거나 짧거나 없어도 끝까지 채운다',()=>{
    expect(arrange(blocks,[],[])).toEqual([]);
    const one=arrange(blocks,[song('one',90,80)],[],random(2));expect(one.length).toBeGreaterThan(1);expect(one[0].from).toBe(0);
    const two=arrange(blocks,[song('a',120,200,70),song('b',125,200,70)],[],random(3));for(let i=1;i<two.length;i++)expect(two[i].song.id).not.toBe(two[i-1].song.id);
  });
  it('조용한 앞부분을 지나 신나지는 때를 마디에 맞춰 찾고, 소리 크기를 비슷하게 맞춘다',()=>{
    const levels=Array.from({length:160},(_,i)=>i<32?.03:.22),out=listen(levels,{bpm:120,offset:.1});
    expect(out.kick).toBeCloseTo(8.1,1);expect(out.gain).toBeCloseTo(.98,1);
    expect(listen(levels.map(v=>v*1.7),{bpm:120}).gain).toBeLessThan(.65);expect(listen(levels.map(()=>.22),{bpm:120}).kick).toBe(0);expect(listen([],{bpm:120})).toEqual({kick:0,gain:1});
  });
});
