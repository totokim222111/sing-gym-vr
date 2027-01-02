import {describe,expect,it} from 'vitest';
import lines from './lines.json';
import {stepTime} from './pace';
import {courses,minutesOf,roundsOf,script,secondsOf,type Partner,type Speaker} from './course';

const partners=Object.keys(courses) as Partner[],book=lines as Record<string,Record<string,string[]>>;
/** Draws real lines and takes seven syllables a second, the usual pace of the recordings. */
const speaker=(n=0):Speaker=>({draw:(c,s)=>{const own=book[c][s];expect(own,c+'/'+s).toBeDefined();return `${s}-${n++%own.length+1}`;},
  duration:(c,id)=>{const [,s,i]=/^(.+)-(\d+)$/.exec(id)!;return book[c][s][Number(i)-1].replace(/[^가-힣]/g,'').length/7+.5;}});

describe('파트너마다 정해진 한 판',()=>{
  it('어떤 멘트가 뽑혀도 8분에서 15분 사이에 끝난다',()=>{
    for(const p of partners)for(let n=0;n<12;n++){
      const s=secondsOf(script(p,speaker(n)))+9;expect(s,p).toBeGreaterThan(8*60);expect(s,p).toBeLessThan(15*60);
      expect(Math.abs(s/60-minutesOf(p)),p).toBeLessThan(.9);
    }
  });
  it('첫 다섯 라운드에서 다섯 운동을 모두 배우고, 같은 운동이 이어 나오지 않는다',()=>{
    for(const p of partners){
      const r=roundsOf(p);expect(new Set(r.slice(0,5).map(x=>x.exercise.id)).size,p).toBe(5);
      for(let i=1;i<r.length;i++)expect(r[i].exercise.id,p+i).not.toBe(r[i-1].exercise.id);
      expect(r.filter(x=>x.mark==='half')).toHaveLength(1);expect(r.filter(x=>x.mark==='last')).toHaveLength(1);
    }
  });
  it('이어달리기는 여섯 명이 세 번씩 나오고, 매번 다른 운동을 맡는다',()=>{
    const r=roundsOf('relay');expect(new Set(r.map(x=>x.coach)).size).toBe(6);for(let i=1;i<r.length;i++)expect(r[i].coach).not.toBe(r[i-1].coach);
    for(const c of new Set(r.map(x=>x.coach))){const own=r.filter(x=>x.coach===c);expect(own).toHaveLength(3);expect(new Set(own.map(x=>x.exercise.id)).size,c).toBe(3);}
  });
  it('말이 끝난 뒤에 초읽기를 하고, 시범을 볼 시간이 있다',()=>{
    for(const p of partners)script(p,speaker()).forEach((r,i)=>{
      const v=speaker(),speech=r.lines.reduce((s,l)=>s+v.duration(r.coach,l)+.16,0);
      expect(r.at+speech,p+i).toBeLessThanOrEqual(r.length-3.4);expect(r.length-r.show,p+i).toBeGreaterThan(6);
      const cycle=r.exercise.steps.reduce((n,s)=>n+s.hits*stepTime(r.exercise.id,s),0);
      const required=r.exercise.grid?Math.min(7,cycle):cycle;
      expect(r.length-r.show-2.6).toBeGreaterThanOrEqual(required-1e-6);
      if(r.mark==='half')expect(r.length).toBeGreaterThanOrEqual(24);
    });
  });
  it('딥시크짱만 마지막 라운드 뒤에 하나 더 시킨다',()=>{
    expect(partners.filter(p=>roundsOf(p).at(-1)!.mark==='more')).toEqual(['deepseek']);
    const r=script('deepseek',speaker()).at(-1)!;expect(r.lines[0]).toMatch(/^more-/);expect(r.ending).toBe('');
  });
});
