import {describe,expect,it,vi} from 'vitest';
import {courses,roundsOf,script,type Partner,type Speaker} from './course';
import {catalog} from './patterns';
import {trails} from './trails';
import {bestKey,levelOf,levels} from './intensity';
import {Round,type Fist,type RoundEvent} from './session';
import {posture,random} from './routine';
import {Supplies} from './supplies';

const partners=Object.keys(courses) as Partner[];
const voice:Speaker={draw:(_,id)=>id,duration:(_c,s)=>s.startsWith('how')?3.6:2.5};
const saved=[...catalog,...trails].map(p=>p.key);
describe('운동 강도',()=>{
  it('keeps separate high scores including the original normal score',()=>{
    expect(levelOf('unknown').id).toBe('normal');
    expect(bestKey('relay','normal')).toBe('relay');
    expect(new Set(levels.map(l=>bestKey('relay',l.id))).size).toBe(3);
  });
  it('keeps hard rounds wide after a full history and easy rounds compact',()=>{
    for(const partner of partners)for(let seed=1;seed<=16;seed++){
      const history=seed%2?saved:[];
      const plan=roundsOf(partner,random(seed),history,'hard').map(r=>r.exercise);
      expect(new Set(plan.map(e=>e.key)).size).toBe(plan.length);
      expect(plan.filter(e=>e.id==='react')).toHaveLength(1);
      expect(plan.some(e=>e.family==='spin'&&e.steps.some(s=>s.z===0))).toBe(true);
      expect(plan.some(e=>e.family!=='spin'&&e.grid===10)).toBe(true);
      expect(plan.some(e=>e.family==='stride')).toBe(true);
      expect(plan.some(e=>e.family==='rise')).toBe(true);
      const combos=plan.filter(e=>e.id==='punch');
      expect(combos.every(e=>e.family==='combo'&&e.steps[0].hand==='B')).toBe(true);
      expect(new Set(combos.map(e=>e.title)).size).toBe(combos.length);
      const easy=roundsOf(partner,random(seed),history,'easy');
      for(const {exercise:e} of easy){
        expect(e.grid??0).toBeLessThanOrEqual(6);
        expect(e.steps.every(s=>s.z<0&&posture(s.need).drop<=.2&&Math.abs(s.x)<.56)).toBe(true);
      }
    }
  });
  it('shortens hard breaks without cutting off the countdown, and gives easy more recovery',()=>{
    for(const partner of partners){
      const plans=levels.map(({id})=>script(partner,voice,random(22),[],id));
      const breaks=plans.map(plan=>plan.slice(1).reduce((t,r)=>t+r.length,0)/(plan.length-1));
      expect(breaks[0]).toBeGreaterThan(breaks[1]);
      expect(breaks[2]).toBeLessThan(breaks[1]-2);
      expect(plans[2].map(r=>r.seconds)).toEqual(plans[1].map(r=>r.seconds));
      for(const plan of plans)for(const r of plan){
        const speech=r.lines.reduce((sum,id)=>sum+voice.duration(r.coach,id)+.16,0);
        expect(r.length).toBeGreaterThanOrEqual(r.at+speech+(r.change?.35:0)+3.5-1e-6);
      }
    }
  });
  it('replaces a prefetched normal workout when only the intensity changes',async()=>{
    const stock=Object.create(Supplies.prototype) as Supplies;
    const renew=vi.fn(async()=>{});
    Object.assign(stock,{making:0,gathering:0,open:async()=>{},upcoming:{partner:'claude',level:'normal'},renew});
    await stock.gather('claude','gym',new Set(['claude-gym']),'normal');
    expect(renew).not.toHaveBeenCalled();
    await Promise.all([stock.gather('claude','gym',new Set(['claude-gym']),'easy'),
      stock.gather('claude','gym',new Set(['claude-gym']),'hard')]);
    expect(renew).toHaveBeenCalledExactlyOnceWith('claude','hard');
  });
});

const still={x:0,y:1.6,z:0};
const fist=(x=0,y=1,z=.2):Fist=>({x,y,z,tracked:true,speed:0});
describe('양손 교대 연타',()=>{
  it('closes every route with opposite hands and scales from 4×4 through 10×10',()=>{
    for(const family of new Set(trails.map(t=>t.family))){
      const paths=trails.filter(t=>t.family===family);
      expect(new Set(paths.map(p=>p.grid))).toEqual(new Set([4,6,8,10]));
      for(const {steps,grid} of paths){
        expect(steps.every((s,i)=>s.flow&&!s.need&&s.hits===1&&s.hand!==steps[(i+1)%steps.length].hand)).toBe(true);
        if(grid===10){
          expect(Math.min(...steps.map(s=>s.y))*1.6).toBeLessThan(.26);
          expect(Math.max(...steps.map(s=>s.y))).toBeGreaterThan(1);
        }
      }
    }
    const cells=trails.find(p=>p.key==='trail-weave-10-l')!.steps;
    expect(cells.length).toBe(100);
    expect(new Set(cells.map(s=>s.x+','+s.y)).size).toBe(100);
    for(let i=0;i<cells.length;i++){
      const a=cells[i],b=cells[(i+1)%cells.length];
      expect(Math.hypot(a.x-b.x,(a.y-b.y)*1.6,a.z-b.z)).toBeLessThan(.19);
    }
  });
  it('continues across the lap with a stationary head, no return to guard and no minimum punch speed',()=>{
    for(const p of trails)for(const eye of [1.25,1.60,1.92]){
      const round=new Round(p,60,eye),hands:[Fist,Fist]=[fist(),fist()];
      for(let n=0;n<p.steps.length*2;n++){
        const s=round.step,h=s.hand==='L'?0:1;
        const {x,y,z}=round.place(s);
        hands[h]=fist(x,y,z);
        const events:RoundEvent[]=[];
        round.update(.10,still,hands,hands,.055,events);
        if(round.touches!==n+1||events.some(e=>e.type==='form'||e.type==='weak'||e.type==='wrong'))
          throw Error(p.key+' stalled at '+n);
      }
      expect(round.sets).toBe(2);
    }
  });
  it('captures a swept touch in either hand order, without farming a held contact',()=>{
    for(const lead of ['l','r']){
      const p=trails.find(p=>p.key==='trail-square-10-'+lead)!;
      const round=new Round(p,40,1.6);
      const target=round.place(round.step),next=round.place(round.upcoming);
      const h=lead==='l'?0:1;
      const from:[Fist,Fist]=[fist(),fist()],to:[Fist,Fist]=[fist(),fist()];
      from[h]=fist(target.x,target.y-.28,target.z);
      to[h]=fist(target.x,target.y+.28,target.z);
      from[1-h]=to[1-h]=fist(next.x,next.y,next.z);
      round.update(1/72,still,to,from,.04,[]);
      expect(round.touches).toBe(2);
      for(let i=0;i<72;i++)round.update(1/72,still,to,to,.04,[]);
      expect(round.touches).toBe(2);
    }
  });
});
