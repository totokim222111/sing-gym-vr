import {expect,it} from 'vitest';
import lines from './lines.json';
import {coaches} from './names';
import {exercises} from './routine';

it('다섯 코치가 모든 상황에 같은 수의 멘트를 갖고 있다',()=>{
  const shape=(own:Record<string,string[]>)=>Object.fromEntries(Object.entries(own).filter(([k])=>k!=='more').map(([k,v])=>[k,v.length])),first=shape(lines.chatjip);
  expect(Object.keys(lines).sort()).toEqual(coaches.map(c=>c.id).sort());
  for(const own of Object.values(lines))expect(shape(own)).toEqual(first);
  for(const {id} of exercises)for(const kind of ['intro-','how-','again-'])expect(first[kind+id]).toBeGreaterThanOrEqual(2);
  for(const often of ['push','set'])expect(first[often]).toBeGreaterThanOrEqual(12);
  for(const own of ['ten','rest'])expect(first[own]).toBeGreaterThanOrEqual(6);
  // Only she asks for one more round after the last.
  expect(Object.entries(lines).filter(([,own])=>'more' in own).map(([id])=>id)).toEqual(['deepseek']);
});
it('같은 말을 두 번 적지 않았고, 운동 중 외침은 짧다',()=>{
  for(const own of Object.values(lines) as Record<string,string[]>[]){
    const all=Object.values(own).flat();expect(new Set(all).size).toBe(all.length);
    for(const text of all){expect(text.trim()).toBe(text);expect(text).toMatch(/[!?]$/);}
    for(const [k,v] of Object.entries(own))if(/^(fix|push|set|faster)/.test(k))for(const text of v)expect(text.replace(/[^가-힣]/g,'').length,text).toBeLessThanOrEqual(16);
  }
});
