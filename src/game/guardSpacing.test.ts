import {describe,expect,it} from 'vitest';
import {readChart,readSongChart} from './chart';
import {clearsGuard,spaceGuards} from './guardSpacing';
import type {BoxingNote,GuardNote,PunchNote} from './types';
import {withinImportLimit} from '../chartgen/importOrder';
import {clearsBody} from '../chartgen/playability';

const punch=(t:number):PunchNote=>({t,b:t*2,k:'punch',hand:'L',dir:'F',row:'mid',col:-1});
const guard=(t:number,count=2):GuardNote=>({t,b:t*2,k:'guard',count,interval:.5});
const fix=(n:BoxingNote[])=>spaceGuards(n,120,60,5);

describe('가드와 펀치 사이의 전환 시간',()=>{
  it('첫 타 전후만 보지 않고 마지막 가드 뒤 0.5초까지 양쪽 경계를 포함한다',()=>{
    const g=guard(10,4);
    for(const t of [9.5,10,10.7,11.5,12]){
      expect(clearsGuard(t,g)).toBe(false);
      expect(clearsBody(punch(t),g)).toBe(false);
    }
    for(const t of [9.4999,12.0001])expect(clearsGuard(t,g)).toBe(true);
    const ok=[punch(9.4999),g,punch(12.0001)];
    expect(fix(ok)).toBe(ok);
  });
  it('앞뒤 펀치를 고정하고 두 번 막을 수 있는 박자를 확보한다',()=>{
    const a=punch(8),b=punch(9.4);
    const out=fix([a,guard(8.5),b]);
    expect(out[0]).toBe(a);
    expect(out.at(-1)).toBe(b);
    expect(out[1]).toMatchObject({k:'guard',count:2,interval:.25});
    expect(fix(out)).toBe(out);
  });
  it('짧은 틈은 단발로 줄이고 한 번도 막을 수 없을 때만 생략한다',()=>{
    expect(fix([punch(9),guard(9.4),punch(10.1)])[1]).toMatchObject({k:'guard',count:1});
    expect(fix([punch(9),guard(9.4,1),punch(10)])).toEqual([punch(9),punch(10)]);
  });
  it('준비 구간이나 곡 끝을 넘기지 않으며 다른 몸동작은 그대로 둔다',()=>{
    const step={t:20,b:40,k:'step',side:'L'} as const;
    const out=fix([guard(5),punch(5.4),step,punch(59.7),guard(59.9,1)]);
    expect(out).toEqual([punch(5.4),step,punch(59.7)]);
    expect(fix([punch(9.6),{...step,t:9.9},guard(10),punch(11)])).toEqual(
      [punch(9.6),{...step,t:9.9},punch(11)]);
  });
  it('재생 시 오래된 연타 내부의 펀치도 복구하되 편집 검증은 엄격하게 유지한다',()=>{
    const c={format:2,duration:60,bpm:120,difficulty:{id:'normal',avgHPM:0,peakHPM:0},
      notes:[punch(8),guard(10,4),punch(11)]};
    expect(()=>readChart(c)).toThrow();
    const amended=readSongChart(c);
    expect(amended.notes.filter(n=>n.k==='punch')).toEqual([punch(8),punch(11)]);
    expect(amended.difficulty.avgHPM).toBeGreaterThan(0);
    expect(readChart(amended)).toBe(amended);
    expect(readSongChart(amended)).toBe(amended);
  });
});
it('원본 평균 300타는 허용하되 표시 반올림으로 초과분을 통과시키지 않는다',()=>{
  expect(withinImportLimit(600,120)).toBe(true);
  expect(withinImportLimit(601,120)).toBe(false);
  expect(withinImportLimit(600,119.9999)).toBe(false);
  expect(withinImportLimit(1,0)).toBe(false);
});
