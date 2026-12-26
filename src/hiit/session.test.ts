import {describe,expect,it} from 'vitest';
import {exercise,exercises,pattern,reactPads,reactStep,random,REACT_SET} from './routine';
import {Round,combine,resultOf,type Fist,type Point,type RoundEvent} from './session';

const EYE=1.6,rest:Point={x:0,y:EYE,z:0};
const away=():Fist=>({x:0,y:1.2,z:.3,speed:0,tracked:true});
/** Puts one hand on the current block for a frame, then takes it away again. */
function touch(round:Round,hand:0|1,head:Point=rest,speed=2,dt=.1){
  const events:RoundEvent[]=[],at={...round.place(round.step),speed,tracked:true},fists:[Fist,Fist]=[away(),away()];fists[hand]=at;
  round.update(dt,head,fists,[fists[0],fists[1]],.06,events);
  round.update(dt,head,[away(),away()],[away(),away()],.06,events);
  return events;
}
const headFor=(round:Round):Point=>{
  const need=round.step.need;return {x:need==='left'?-.25:need==='right'?.25:0,y:need==='squat'?EYE-.34:EYE,z:0};
};
const handFor=(round:Round):0|1=>round.step.hand==='R'?1:0;

describe('HIIT 라운드',()=>{
  it('한 패턴을 끝까지 돌면 세트가 늘고 처음으로 돌아온다',()=>{
    for(const e of exercises.flatMap(x=>[x,pattern(x.id,true)])){
      const round=new Round(e,45,EYE,3),events:RoundEvent[]=[];
      let guard=0;while(round.sets<2&&guard++<80)events.push(...touch(round,handFor(round),headFor(round)));
      expect(round.sets,e.id).toBe(2);
      const sets=events.filter(x=>x.type==='set');expect(sets).toHaveLength(2);expect(sets.every(x=>x.type==='set'&&x.clean)).toBe(true);
      if(e.id!=='react')expect(round.step).toBe(e.steps[0]);
    }
  });
  it('앉지 않으면 낮은 블록을 세지 않고 자세를 알려 준다',()=>{
    const round=new Round(exercise('squat'),30,EYE);
    expect(touch(round,0,rest)).toEqual([{type:'form',need:'squat'}]);expect(round.touches).toBe(0);
    expect(touch(round,0,{x:0,y:EYE-.3,z:0}).some(e=>e.type==='touch')).toBe(true);
  });
  it('색이 다른 손과 약한 펀치는 세지 않는다',()=>{
    const twist=new Round(exercise('twist'),30,EYE);
    expect(touch(twist,0)[0]).toEqual({type:'wrong',hand:0});expect(twist.touches).toBe(0);
    const punch=new Round(exercise('punch'),30,EYE);
    expect(touch(punch,0,rest,.6)[0]).toEqual({type:'weak',hand:0});expect(touch(punch,1,rest,4)[0].type).toBe('touch');
  });
  it('손을 떼지 않고 대고만 있으면 한 번만 센다',()=>{
    const round=new Round(exercise('punch'),30,EYE),events:RoundEvent[]=[],held:Fist={...round.place(round.step),speed:4,tracked:true};
    for(let i=0;i<30;i++)round.update(1/72,rest,[held,away()],[held,away()],.06,events);
    expect(events.filter(e=>e.type==='touch')).toHaveLength(1);
  });
  it('빠르게 지나간 주먹도 놓치지 않는다',()=>{
    const round=new Round(exercise('punch'),30,EYE),events:RoundEvent[]=[],at=round.place(round.step);
    const from={x:at.x,y:at.y,z:at.z+.24},to={x:at.x,y:at.y,z:at.z-.20};
    round.update(1/72,rest,[away(),away()],[away(),away()],.06,events);
    round.update(1/72,rest,[{...to,speed:9,tracked:true},away()],[from,away()],.06,events);
    expect(events.some(e=>e.type==='touch')).toBe(true);
  });
  it('빨리 돌수록 점수가 높다',()=>{
    const play=(dt:number)=>{const round=new Round(exercise('twist'),30,EYE);while(!round.done)touch(round,handFor(round),rest,2,dt);return round;};
    const fast=play(.2),slow=play(.7);
    expect(fast.sets).toBeGreaterThan(slow.sets);expect(fast.score/fast.touches).toBeGreaterThan(slow.score/slow.touches);
  });
  it('시간이 끝나면 더 세지 않는다',()=>{
    const round=new Round(exercise('twist'),1,EYE);for(let i=0;i<20;i++)touch(round,handFor(round));
    const score=round.score;touch(round,handFor(round));expect(round.done).toBe(true);expect(round.score).toBe(score);
  });
  it('반응 라운드는 같은 자리를 이어 켜지 않고, 늦으면 넘어간다',()=>{
    const next=random(9);let last=-1;
    for(let i=0;i<200;i++){const {pad,step}=reactStep(next,last);expect(pad).not.toBe(last);expect(step.x).toBe(reactPads[pad].x);last=pad;}
    const round=new Round(exercise('react'),30,EYE,5),events:RoundEvent[]=[],first=round.activePad;
    for(let i=0;i<30;i++)round.update(.1,rest,[away(),away()],[away(),away()],.06,events);
    expect(events[0]).toEqual({type:'late'});expect(round.activePad).not.toBe(first);expect(round.setSize).toBe(REACT_SET);
    touch(round,handFor(round));expect(resultOf(round).reaction).toBeGreaterThan(0);
  });
  it('모든 블록이 키에 맞는 팔 길이 안에 있다',()=>{
    for(const eye of [1.35,1.6,1.8]){
      const shoulder=eye*.875,reach=.43*eye,half=.11*eye;
      const check=(x:number,y:number,z:number,hand:string,need?:string)=>{
        const side=hand==='L'?-half:hand==='R'?half:Math.sign(x)*half,body=need==='left'?-.26*eye/1.6:need==='right'?.26*eye/1.6:0,down=need==='squat'?.30*eye/1.6:0;
        const across=hand!=='B'&&Math.sign(x)!==Math.sign(side)?.16*eye/1.6:0; // Turning brings the shoulder forward.
        expect(Math.hypot(Math.abs(x-side-body)-across,y-shoulder+down,z)).toBeLessThan(reach+.06);
      };
      for(const e of exercises)for(const s of [...e.steps,...pattern(e.id,true).steps])check(s.x*eye/1.6,s.y*eye,s.z*eye/1.6,s.hand,s.need);
      for(const p of reactPads)check(p.x*eye/1.6,p.y*eye,p.z*eye/1.6,p.x<0?'L':'R');
    }
  });
  it('두 번째 순서는 같은 자리의 블록을 다르게 돌고, 반응 라운드는 반대 손이 늘어난다',()=>{
    const squats=(steps:readonly {need?:string}[])=>steps.filter((s,i)=>s.need==='squat'&&steps[(i+steps.length-1)%steps.length].need!=='squat').length;
    expect(squats(pattern('squat').steps)).toBe(1);expect(squats(pattern('squat',true).steps)).toBe(2);
    for(const id of ['side','twist'] as const)expect(pattern(id,true).steps.map(s=>s.hand).join('')).toMatch(/^(LLRR|RRLL)$/);
    const crossed=(share?:number)=>{const next=random(4);let last=-1,n=0;for(let i=0;i<400;i++){const r=reactStep(next,last,share);last=r.pad;if((r.step.x<0)!==(r.step.hand==='L'))n++;}return n/400;};
    expect(crossed(pattern('react',true).cross)).toBeGreaterThan(crossed()+.15);
  });
  it('여러 번 한 운동을 한 줄로 모은다',()=>{
    const a={id:'react' as const,title:'반응 터치',score:100,sets:2,touches:16,streak:2,reaction:.6},b={...a,score:50,sets:1,touches:8,streak:1,reaction:.8},c={...a,id:'squat' as const,reaction:undefined};
    expect(combine([a,c,b])).toEqual([{...a,score:150,sets:3,touches:24,reaction:.7},c]);expect(a.score).toBe(100);
  });
});
