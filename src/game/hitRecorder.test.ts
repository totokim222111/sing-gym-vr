import { expect,it } from 'vitest';
import { HitRecorder,type HitRecord } from './hitRecorder';

it('records the outcome of a contact once, separately for each hand',()=>{
  const log:HitRecord[]=[],r=new HitRecorder(log,()=>{});
  const sample=(h:'L'|'R',reason:Parameters<typeof r.trace>[2])=>r.trace(9,h,reason,0,0,-2,.025,1,2,3,undefined,40);
  sample('L','slow');sample('L','hit');
  sample('R','slow');sample('R','outward');sample('R','outside');sample('R','outside');
  sample('L','face');r.finishNote(9);
  expect(log).toEqual([
    {kind:'miss',reason:'outward',index:9,hand:'R',speed:2,angleDeg:0,incidenceDeg:40,offsetMs:25,x:1,y:2,z:3},
    {kind:'deflect',reason:'face',index:9,hand:'L',speed:2,angleDeg:0,incidenceDeg:40,offsetMs:25,x:1,y:2,z:3},
  ]);
  expect(r.summary).toBe('판정 기록: 놓침 1, 튕김 1');
  r.trace(10,'L','slow',0,0,-2,0,0,0,0,.45);r.finish();
  expect(r.log.at(-1)).toMatchObject({speed:.45,angleDeg:0,incidenceDeg:null,reason:'slow'});
});

it('keeps the latest 200 records across runs and resets only the run counts',()=>{
  const r=new HitRecorder([],()=>{});
  for(let i=0;i<205;i++)r.trace(i,'L','wrong_hand',1,1,0,0,0,0,0);
  expect(r.deflects).toBe(205);expect(r.log).toHaveLength(200);expect(r.log[0].index).toBe(5);
  r.reset();r.trace(206,'R','tracking',0,0,0,0,0,0,0);r.finish();
  expect(r.log.at(-1)?.reason).toBe('tracking');expect(r.summary).toBe('판정 기록: 놓침 1, 튕김 0');
});
