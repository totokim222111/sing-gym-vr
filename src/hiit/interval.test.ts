import {expect,it} from 'vitest';
import {IntervalEnergy} from './energy';
import {HiitChoices,venues} from './choices';
import {circuits} from './circuits';
import {Round,remaining,BLOCK,targetScale,facing} from './session';
import {exercise,random,step} from './routine';

it('cycles through equipment and venues independently and respects explicit selections',()=>{
  const options=new HiitChoices(random(58));
  const shells=Array.from({length:5},()=>options.shape('random','punch'));
  expect(new Set(shells).size).toBe(5);
  expect(options.shape('random','punch')).not.toBe(shells.at(-1));
  expect(options.shape('auto','side')).toBe('side');
  expect(options.shape('twist','punch')).toBe('twist');
  const stages=venues.slice(1).map(()=>options.venue('random'));
  expect(new Set(stages)).toEqual(new Set(venues.slice(1).map(v=>v.id)));
  expect(options.venue('random')).not.toBe(stages.at(-1));
  expect(options.venue(stages[0])).toBe(stages[0]);
});

it('uses a larger physical face with two disjoint hand paths on bursts',()=>{
  const burst=step('B',0,.85,-.52,undefined,8),one=step('L',0,.85,-.52);
  expect(targetScale('B')).toBeGreaterThanOrEqual(1.5);
  for(const eye of [1.35,1.6,1.82]){
    const round=new Round({...exercise('punch'),steps:[burst]},20,eye);
    for(const dir of [-1,1]){
      const contact={...round.place(burst),x:dir*1.55*BLOCK.half*round.scale};
      expect(round.distance(burst,contact)).toBeCloseTo(0);
      expect(round.distance(one,contact)).toBeGreaterThan(.03);
    }
  }
});

it('prescribes a full repeated lap including returns and 90 degree turns',()=>{
  const routes=circuits(),squats=routes.filter(r=>r.title==='연타와 스쿼트');
  expect(squats).toHaveLength(16);
  for(const {steps} of squats){
    expect(steps[0].hand).toBe('B');
    expect([4,6,8,10]).toContain(steps[0].hits);
    expect([5,7]).toContain(steps.length);
    steps.slice(1).forEach((s,i)=>expect(s.need).toBe(i%2?'stand':'deep'));
  }
  const turns=routes.filter(r=>r.title==='양옆 번갈아');
  expect(turns.length).toBeGreaterThan(1);
  for(const {steps} of turns)steps.forEach((s,i)=>{
    expect(Math.abs(facing(s.x,s.z))).toBeCloseTo(Math.PI/2);
    expect(s.x*steps[(i+1)%steps.length].x).toBeLessThan(0);
  });
});

it('gives signed distances to exactly the same gate that accepts a strike',()=>{
  const delta={x:0,y:0,z:0},head={x:0,y:1.6,z:0};
  expect(remaining('strideL',head,1.6,delta)).toBe(false);
  expect(delta).toEqual({x:0,y:-.25,z:0});
  head.x=.65;head.y-=.25;head.z=-.52;
  expect(remaining('strideL',head,1.6,delta)).toBe(true);
  expect(remaining('center',head,1.6,delta)).toBe(false);
  expect(delta.y).toBeCloseTo(.09);expect(delta.z).toBe(0);
  head.y=1.6;
  for(const need of ['left','right','wideL','wideR','pivotL','pivotR','center'] as const){
    expect(remaining(need,head,1.6,delta)).toBe(true);
    expect(delta).toEqual({x:0,y:0,z:0});
  }
  expect(remaining('sink',{x:0,y:1.12,z:0},1.6,delta)).toBe(true);
});

const fists=[-1,1].map(s=>({x:s*.18,y:1.25,z:-.3,speed:0,tracked:true}));
function minute(work:boolean,kg:number,move=false){
  const energy=new IntervalEnergy(120,kg,1.6);
  for(let i=0;i<=72*60;i++){
    const t=i/72;
    energy.sample(t,work,{x:0,y:move?1.38+.22*Math.cos(3*t):1.6,z:0},fists);
  }
  return energy;
}
it('estimates separately for standing breaks, guard and measured squats, using the profile weight',()=>{
  const rest=minute(false,65),stand=minute(true,65),moving=minute(true,65,true);
  expect(rest.kcal).toBeCloseTo(1.3*3.5*65/200,5);
  expect(stand.kcal).toBeCloseTo(2*3.5*65/200,5);
  expect(moving.kcal).toBeGreaterThan(stand.kcal);
  expect(minute(true,78,true).kcal).toBeCloseTo(moving.kcal*78/65,4);
  expect(new IntervalEnergy(60,0,1.6).kg).toBe(65);
});
it('excludes interruptions, tracking gaps and position jumps on resume',()=>{
  const meter=minute(true,65),kcal=meter.kcal;
  meter.sample(61,true,null,fists);
  meter.sample(100,true,{x:1,y:1.6,z:0},fists);
  meter.sample(120,true,{x:-1,y:1.6,z:0},fists);
  meter.interrupt();
  expect(meter.work).toBeCloseTo(60,6);
  expect(meter.kcal).toBeCloseTo(kcal,6);
});
