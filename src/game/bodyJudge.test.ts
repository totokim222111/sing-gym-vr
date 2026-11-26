import { expect,it } from 'vitest';
import { HEAD_CLEARANCE,createBodyPose,headClears,judgeGuard,bodyZ,bodyUnits,squatLine } from './bodyJudge';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import type { BodyNote,Chart } from './types';
import {bodySituation} from '../coach/voice/situations';
const profile={height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0};
function engine(notes:BodyNote[]){return new GameEngine({duration:5,bpm:120,difficulty:{id:'normal'},notes} as Chart,profile,new GameEvents());}
it('awards the maximum for an entire squat at the inclusive head clearance',()=>{
 const note={t:1,b:2,k:'squat',len:1} as const,e=engine([note]),p=createBodyPose();
 p.hy=squatLine(e.eye,'normal');p.lx=p.ry=NaN;
 e.advanceBodies(.9,.9,p);e.advanceBodies(2,2,p);expect(e.stats.score).toBe(0);
 e.advanceBodies(2.1,2.1,p);expect(e.stats.score).toBe(100);
 expect(bodyZ(2,2,5)).toBe(0);expect(bodyZ(2,.3,10)).toBeCloseTo(-17);
});
it.each([-1,1])('checks the whole weave and step passage from either side (%s)',sign=>{
 const side=sign<0?'L':'R';
 const weave={t:1,b:2,k:'weave',dir:sign<0?'RL':'LR'} as const;
 const step={t:1,b:2,k:'step',side} as const;
 for(const note of [weave,step]){
   for(const correct of [true,false]){
     const e=engine([note]),p=createBodyPose();
     p.hx=sign*(correct?1:-1)*(note.k==='weave'?.4:HEAD_CLEARANCE);p.hy=e.eye;p.hz=.4;
     p.leftTracked=p.rightTracked=false;p.lx=100;p.rx=-100;
     e.advanceBodies(.9,.9,p);e.advanceBodies(1,1,p);expect(e.stats.score).toBe(0);
     e.advanceBodies(1.15,1.15,p);
     expect(e.stats.counts[correct?'PERFECT':'MISS']).toBe(1);
     expect(e.stats.score).toBe(correct?100:0);
   }
   expect(bodySituation(note).side).toBe(side);
   expect(bodySituation(note).situation).toBe('warn_'+note.k+(side==='L'?'_left':'_right'));
 }
 expect(headClears(step,sign*(HEAD_CLEARANCE-.001),1.6,1.6,'normal','normal')).toBe(false);
});
it('judges a failed guard strike once, breaks combo and withholds full-sequence praise',()=>{const e=engine([{t:1,b:2,k:'guard',count:3,interval:.2}]),p=createBodyPose();let praise=0;e.events.on('guardComplete',()=>praise++);p.leftTracked=p.rightTracked=true;e.advanceBodies(.9,.9,p);e.advanceBodies(1,1,p);expect(e.stats.combo).toBe(1);p.rightTracked=false;e.advanceBodies(1.2,1.2,p);expect(e.stats.combo).toBe(0);p.rightTracked=true;e.advanceBodies(1.4,1.4,p);e.advanceBodies(2,2,p);expect(e.stats.counts.MISS).toBe(1);expect(e.stats.bodySuccess.guard).toBe(2);expect(praise).toBe(0);});
it('checks both tracked fists, inclusive guard boundaries, separation and stability',()=>{
 const p=createBodyPose();p.leftTracked=p.rightTracked=true;p.lx=-.15;p.rx=.15;p.ly=p.ry=p.hy+.15;p.lz=p.hz-.1;p.rz=p.hz-.1;expect(judgeGuard(p)).toBe(100);p.rightTracked=false;expect(judgeGuard(p)).toBe(-1);p.rightTracked=true;p.rx=.15001;expect(judgeGuard(p)).toBe(-1);p.rx=.15;p.leftSpeed=.6;expect(judgeGuard(p)).toBeCloseTo(50);p.rz=p.hz-.351;expect(judgeGuard(p)).toBe(-1);
});
it('rejects invalid head or guard coordinates',()=>{
 const p=createBodyPose();p.leftTracked=p.rightTracked=true;p.lx=NaN;expect(judgeGuard(p)).toBe(-1);
 for(const n of [{k:'squat',len:1},{k:'weave',dir:'LR'},{k:'step',side:'L'}] as const){
   expect(headClears({...n,t:1,b:2},NaN,1.2,1.6,'normal','normal')).toBe(false);
 }
});
it('remembers standing up midway even after crouching again, including overlapping tunnels',()=>{
 const e=engine([{t:1,b:2,k:'squat',len:1},{t:1.25,b:2.5,k:'squat',len:1}]),p=createBodyPose();
 p.hy=1;e.advanceBodies(.9,.9,p);e.advanceBodies(1.3,1.3,p);
 p.hy=e.eye;e.advanceBodies(1.5,1.5,p);
 p.hy=1;e.advanceBodies(1.7,1.7,p);e.advanceBodies(2.4,2.4,p);
 expect(e.stats.counts.MISS).toBe(2);expect(e.stats.bodySuccess.squat).toBe(0);
});
it('rejects a step across the barrier while the blade is passing between samples',()=>{
 const e=engine([{t:1,b:2,k:'step',side:'R'}]),p=createBodyPose();
 p.hx=-.35;e.advanceBodies(.9,.9,p);
 p.hx=.35;e.advanceBodies(1.1,1.1,p);
 expect(e.stats.counts.MISS).toBe(1);
});
it('autoplay runs all body rules and judges every guard hit once, even across a dropped frame',()=>{
 const e=engine([{t:1,b:2,k:'squat',len:1},{t:2.1,b:4.2,k:'weave',dir:'LR'},{t:3,b:6,k:'step',side:'R'},{t:3.5,b:7,k:'guard',count:4,interval:.2}]);
 const p=createBodyPose();for(let t=-1;t<5;t+=.11)e.advanceBodies(t,t,p,true);
 expect(e.stats.counts.PERFECT).toBe(7);expect(e.stats.counts.MISS).toBe(0);expect(e.stats.bodySuccess).toEqual({squat:1,weave:1,step:1,guard:4});expect(e.stats.bodyUnitTotal).toBeCloseTo(3.5+2+1.2+2.4);expect(bodyUnits('squat',2)).toBe(4.5);expect(e.stats.combo).toBe(7);
});
