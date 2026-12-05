import {describe,expect,it} from 'vitest';
import {initialMissCue,stepMissCue,type MissCueState} from './missCue';

function close(state:MissCueState,beat:number,time:number,x=.35){
  return stepMissCue(stepMissCue(state,{kind:'miss',beat,time,x}).state,{kind:'flush',time});
}

describe('놓침 알림음 제한',()=>{
  it('첫 놓침은 원래 음량이고 두 번째는 −5 dB이며 정타 전까지 세 번째부터 쉰다',()=>{
    const first=close(initialMissCue,1,1.1);
    expect(first.cue).toEqual({x:.35,levelDb:0});
    const second=close(first.state,1.3,1.4);
    expect(second.cue?.levelDb).toBe(-5);
    const third=close(second.state,1.6,1.7);
    expect(third.cue).toBeUndefined();
    const hit=stepMissCue(third.state,{kind:'hit',time:1.8});
    expect(close(hit.state,1.9,2).cue?.levelDb).toBe(0);
  });

  it('0.12초 이내의 두 노트는 평균 위치에서 한 번 울리고 둘 다 연속 놓침에 포함한다',()=>{
    const first=stepMissCue(initialMissCue,{kind:'miss',beat:1,time:1.1,x:-.5});
    const second=stepMissCue(first.state,{kind:'miss',beat:1.12,time:1.22,x:.3});
    const together=stepMissCue(second.state,{kind:'flush',time:1.22});
    expect(together.cue).toEqual({x:-.1,levelDb:0});
    expect(close(together.state,1.5,1.6).cue).toBeUndefined();
  });

  it('0.25초 제한은 정타가 초기화하지 않으며 빠른 놓침도 연속 횟수에 포함한다',()=>{
    const first=close(initialMissCue,1,1);
    const hit=stepMissCue(first.state,{kind:'hit',time:1.04});
    const muted=close(hit.state,1.24,1.24);
    expect(muted.cue).toBeUndefined();
    expect(close(muted.state,1.25,1.25).cue?.levelDb).toBe(-5);
  });

  it('가까운 다음 노트가 정타면 대기하던 놓침을 원래 위치에서 재생한다',()=>{
    const pending=stepMissCue(initialMissCue,{kind:'miss',beat:1,time:1.1,x:-.4});
    const hit=stepMissCue(pending.state,{kind:'hit',time:1.13});
    expect(hit.cue).toEqual({x:-.4,levelDb:0});
    expect(hit.state.consecutive).toBe(0);
  });
});
