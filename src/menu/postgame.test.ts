import { describe,expect,it,vi } from 'vitest';
import { scoreText } from '../records/scoreText';
import type { LastResult } from '../game/results';
import { createProgress,milestones,type Recommendation } from '../progress';
import { centerRect,drawResult,type Board,type Area } from './boards';
import { drawAward,drawNext } from './progressBoards';
import type { Ink } from './graphics';
import type { SongEntry } from './types';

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

function checkControls(areas:Area[]){
  const {x,y,w,h}=centerRect;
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
  it('offers reachable actions only, even when songs have different difficulties',()=>{
    const {board,areas,labels,keys}=panel();
    const choice={songId:'one',difficulty:'hard' as const};
    const song:SongEntry={id:'one',title:'첫 번째',duration:65,bpm:129,charts:{hard:'one.json'}};
    const other:SongEntry={...song,id:'two',title:'두 번째',charts:{easy:'twoE.json',hard:'two.json'}};
    const recommend:Recommendation={song:{
      ...other,source:'bundled',artist:'',audioUrl:'two.ogg',difficulties:['easy','hard'],
      chartUrl:{easy:'twoE.json',normal:undefined,hard:'two.json'},
    },reason:'처음 하는 곡'};
    drawNext(board,recommend,choice,[song,other]);
    checkControls(areas);
    expect(labels).toContain('1:05  ·  129 BPM');
    expect(areas.map(a=>a.id)).toEqual(['nextDifficulty/easy','next','random','toSelect','retry','summary']);
    drawNext(board,recommend,choice,[{...song,charts:{normal:'oneN.json'}},other]);
    expect(areas.map(a=>a.id)).toEqual(['nextDifficulty/easy','nextDifficulty/normal','next','random','toSelect','summary']);
    expect(keys[0]).not.toEqual(keys[1]);
    drawNext(board,undefined,choice,[song]);
    checkControls(areas);
    expect(areas.map(a=>a.id)).toEqual(['retry','toSelect','summary']);
    drawNext(board,undefined,choice,[song],'즐겨찾기');
    expect(labels).toContain('즐겨찾기 · 다시 하기');
    expect(keys.at(-1)).not.toEqual(keys.at(-2));
    drawNext(board,recommend,choice,[song,other],'외부 맵');
    expect(labels).toContain('외부 맵 · 처음 하는 곡');
    expect(areas.map(a=>a.id)).not.toContain('nextDifficulty/normal');
    drawNext(board,undefined,choice,[]);
    expect(areas.map(a=>a.id)).toEqual(['toSelect','summary']);
  });
});
