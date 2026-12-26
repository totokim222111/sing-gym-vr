import { describe,expect,it } from 'vitest';
import { FlowMachine,Timeline,type FlowState } from './machine';
import { readChart } from '../game/chart';
import { squatLine,weaveLine } from '../game/bodyJudge';
import { resolveSelection } from '../menu/controller';

const visit=(machine:FlowMachine,...states:FlowState[])=>states.forEach(s=>machine.move(s));
describe('immersive session',()=>{
  it('requires the lobby, preparation and countdown before playing; returns from pause',()=>{
    const f=new FlowMachine();expect(()=>f.move('playing')).toThrow();
    visit(f,'entering','opening','setup','lobby','songIntro','countdown','playing','paused','playing','finish','results','exit','landing');
    expect(f.active).toBe(false);
  });
  it('파트너 운동은 로비에서만 시작하고 로비로 돌아온다',()=>{
    const f=new FlowMachine();visit(f,'entering','lobby','hiit','lobby','hiit','lobby','songIntro');
    expect(()=>visit(f,'hiit')).toThrow();
  });
  it('shows the award and next choice before the session summary',()=>{
    const f=new FlowMachine();
    visit(f,'entering','opening','lobby','songIntro','countdown','playing','finish','results','unlock','choices');
    visit(f,'songIntro','countdown','playing','finish','results','choices','summary','lobby','exit','landing');
    expect(f.active).toBe(false);
  });
  it('skips remaining choreography but still waits for a pending load',async()=>{
    const f=new FlowMachine();visit(f,'entering','lobby','songIntro');
    let clock=0,last=0,ready!:()=>void;
    const d=new Timeline(f,()=>clock);
    const load=new Promise<void>(r=>{ready=r;});
    const job=Promise.all([d.step(7,p=>{last=p;}),load]).then(()=>f.move('countdown'));
    clock=2;d.update();expect(last).toBeCloseTo(2/7);
    f.skip();d.update();await Promise.resolve();expect(last).toBe(1);expect(f.state).toBe('songIntro');
    ready();await job;expect(f.skip()).toBe(false);
  });
  it('cancels old animation on load failure, permits retry or returning to selection',async()=>{
    const f=new FlowMachine();visit(f,'entering','lobby','songIntro');
    const wait=new Timeline(f).step(4,()=>{});f.move('loadError');
    await expect(wait).rejects.toMatchObject({name:'AbortError'});
    visit(f,'songIntro','loadError','lobby','exit','landing');
  });
  it('retries the same difficulty and resolves the next available chart',()=>{
    const f=new FlowMachine();visit(f,'entering','lobby','songIntro','countdown','playing','finish','results');
    const songs=[{id:'a',charts:{hard:'a'}},{id:'b',charts:{easy:'b'}}].map(s=>({...s,title:s.id,bpm:100,duration:10}));
    expect(resolveSelection(songs,{songId:'a',difficulty:'hard'})).toEqual({songId:'a',difficulty:'hard'});
    visit(f,'songIntro','countdown','playing','finish','results','songIntro');
    expect(resolveSelection(songs,{songId:'b',difficulty:'hard'})).toEqual({songId:'b',difficulty:'easy'});
  });
  it('validates hard and uses the normal body thresholds',()=>{
    expect(readChart({format:2,notes:[],duration:60,bpm:120,difficulty:{id:'hard'}}).difficulty.id).toBe('hard');
    expect(squatLine(1.62,'hard')).toBe(squatLine(1.62,'normal'));
    expect(weaveLine(1.62,'hard')).toBe(weaveLine(1.62,'normal'));
  });
});

