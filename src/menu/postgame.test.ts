import { describe,expect,it,vi } from 'vitest';
import { scoreText } from '../records/scoreText';
import type { LastResult } from '../game/results';
import { createProgress,milestones } from '../progress';
import { centerRect,drawResult,type Board,type Area } from './boards';
import { drawAward } from './progressBoards';
import { drawNext,nextBounds,type NextCard,type NextView } from './nextBoard';
import type { Ink } from './graphics';

function panel(){
  const labels:string[]=[],areas:Area[]=[],keys:string[]=[];
  const ink=new Proxy({
    fillText:(label:string)=>labels.push(label),
    measureText:(text:string)=>({width:[...text].length*17}),
  },{get:(o,k)=>Reflect.get(o,k)??vi.fn()}) as unknown as Ink;
  const board={
    surface:{w:1200,h:816},
    paint(draw:(c:Ink)=>void,key:string){keys.push(key);areas.length=labels.length=0;draw(ink);},
    mark(id:string,area:Area){areas.push({...area,id});},
  } as unknown as Board;
  return {board,areas,labels,keys};
}

function checkControls(areas:Area[],{x,y,w,h}=centerRect){
  for(const [i,a] of areas.entries()){
    expect(a.h).toBeGreaterThanOrEqual(62);
    expect(a.x>=x&&a.x+a.w<=x+w&&a.y>=y&&a.y+a.h<=y+h).toBe(true);
    for(const b of areas.slice(i+1))expect(a.x>=b.x+b.w||a.y>=b.y+b.h||a.x+a.w<=b.x||a.y+a.h<=b.y).toBe(true);
  }
}

describe('post-workout panels',()=>{
  it('allows a direct path past multiple unlocks and keeps the gallery separate',()=>{
    const {board,labels,areas}=panel(),p=createProgress();
    drawAward(board,p,milestones[0],0,15,true,true);
    expect(areas.map(a=>a.id)).toEqual(['awardNext','awardSkip']);
    expect(areas[0].x+areas[0].w).toBeLessThan(areas[1].x);
    expect(areas.every(a=>a.h>=70&&a.y+a.h<=806)).toBe(true);
    expect(labels).toEqual(expect.arrayContaining(['다음 운동','다음 보상']));
    drawAward(board,p,milestones[14],14,15,true,true);
    expect(areas.map(a=>a.id)).toEqual(['awardNext']);
    expect(labels).toContain('다음 운동');
    drawAward(board,p,milestones[0],0,1,false,true);
    expect(areas.map(a=>a.id)).toEqual(['gallery']);
  });

  it('shows accuracy alongside hit rate and keeps mode visible for long titles',()=>{
    const {board,labels,areas}=panel();
    drawResult(board,{
      mode:'sword',title:'긴 제목 '.repeat(50),difficulty:'hard',accuracy:77.2,maxCombo:90,
      counts:{PERFECT:50,GREAT:30,GOOD:10,WEAK:0,MISS:10},
      bodyAttempts:{squat:2,weave:0,step:0,guard:0},bodySuccess:{squat:1,weave:0,step:0,guard:0},
    } as LastResult,true);
    expect(labels).toEqual(expect.arrayContaining(['듀얼 소드 · 어려움','정확도','77.2%','명중률','90.0%','스쿼트','50%']));
    expect(labels).not.toContain('위빙');
    expect(labels).not.toContain('가드');
    expect(areas.map(a=>a.id)).toEqual(['afterResult']);
    checkControls(areas);
  });

  it('uses the HUD integer in session, high score and tally text without changing fractional scores',()=>{
    expect(scoreText(234382.5)).toBe('234,383');
    expect(scoreText(801.49)).toBe('801');
  });

  const card=(id:string,extra:Partial<NextCard>={}):NextCard=>({id,title:'곡 '+id,artist:'',duration:65,bpm:129,reason:'처음 하는 곡',favorite:false,
    levels:{easy:{hpm:61,plays:0},hard:{hpm:212.4,rank:'A',plays:3}},...extra});
  const view=(extra:Partial<NextView>={}):NextView=>({cards:[card('one'),card('two'),card('three')],picked:0,difficulty:'hard',
    open:{easy:true,normal:false,hard:true},list:'',total:41,again:'방금 곡',replay:false,more:true,random:true,
    session:{songs:2,seconds:262,kcal:58.6},...extra});

  it('offers three songs and every open level with its pace and best grade',()=>{
    const {board,areas,labels,keys}=panel();
    drawNext(board,view());
    checkControls(areas,nextBounds);
    expect(areas.map(a=>a.id)).toEqual(['summary','pick/0','pick/1','pick/2','nextDifficulty/easy','next','nextMore','toSelect','retry','random']);
    expect(labels).toEqual(expect.arrayContaining(['이번 운동  2곡 · 4:22 · 59 kcal','1:05  ·  129 BPM  ·  212타/분','212타/분','최고 A','61타/분','첫 도전','없음','41곡 보기','방금 곡']));
    drawNext(board,view({picked:2,difficulty:'easy'}));
    expect(areas.map(a=>a.id)).toContain('nextDifficulty/hard');
    expect(areas.map(a=>a.id)).not.toContain('nextDifficulty/easy');
    expect(new Set(keys).size).toBe(2);
  });

  it('never marks an action that would lead nowhere',()=>{
    const {board,areas,labels}=panel();
    drawNext(board,view({cards:[card('one',{title:'방금 곡',reason:'방금 한 곡'})],replay:true,more:false,random:false,list:'즐겨찾기',total:1}));
    checkControls(areas,nextBounds);
    expect(areas.map(a=>a.id)).toEqual(['summary','pick/0','nextDifficulty/easy','retry','toSelect']);
    expect(labels).toEqual(expect.arrayContaining(['즐겨찾기','다시 하기','이 난이도에는 곡이 더 없어요']));
    drawNext(board,view({cards:[],open:{easy:false,normal:false,hard:false},again:undefined,more:false,random:false,total:0}));
    expect([...new Set(areas.map(a=>a.id))]).toEqual(['summary','toSelect']);
    expect(labels).toEqual(expect.arrayContaining(['곡 목록 열기','이 난이도 없음']));
  });

  it('puts the advice from the last run beside the levels',()=>{
    const {board,labels}=panel();
    drawNext(board,view({advice:{difficulty:'hard',step:1,rank:'S'}}));
    expect(labels).toContain('방금 S등급 · 어려움도 해 볼 만해요');
    drawNext(board,view({advice:{difficulty:'easy',step:-1,rank:'D'}}));
    expect(labels).toContain('방금 D등급 · 쉬움으로 낮춰도 좋아요');
    drawNext(board,view({advice:{difficulty:'hard',step:0,rank:'B'}}));
    expect(labels).toContain('방금 B등급 · 어려움이 잘 맞아요');
  });

  it('keeps long titles, five-digit lists and long sessions inside their cells',()=>{
    const {board,areas,labels}=panel();
    drawNext(board,view({cards:[card('one',{title:'아주 긴 제목 '.repeat(20),artist:'긴 가수 이름 '.repeat(12)}),card('two'),card('three')],
      total:12345,again:'끝나지 않는 노래 제목 '.repeat(6),session:{songs:28,seconds:5405,kcal:1012.4}}));
    checkControls(areas,nextBounds);
    expect(labels).toEqual(expect.arrayContaining(['12,345곡 보기','이번 운동  28곡 · 90:05 · 1012 kcal']));
    expect(labels.filter(label=>label.endsWith('…')).length).toBeGreaterThanOrEqual(3);
  });
});
