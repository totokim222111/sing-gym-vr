import {describe,expect,it,vi} from 'vitest';
import type {FxLevel} from '../game/events';
import {XrPacing,xrReport} from './xrPacing';

it('reports stereo load once per view, including HIIT venues, and resets on re-entry',()=>{
  const unit=new XrPacing('high',vi.fn());
  unit.bind({frameRate:72});unit.observe(0,true);unit.observe(14,true);
  unit.rendered(125,218045,32,'하늘섬',2);
  unit.rendered(116,189250,20,'다른 배경',2);
  expect(unit.snapshot()).toMatchObject({peakViewCalls:63,peakViewTriangles:109023,peakSceneryCalls:16,peakScenery:'하늘섬'});
  expect(xrReport(unit.snapshot())).toContain('하늘섬 배경 16콜');
  unit.bind({frameRate:72});expect(unit.snapshot().peakViewCalls).toBe(0);
});

function headset(rate=90,preference:FxLevel='high'){
  const notify=vi.fn();
  const unit=new XrPacing(preference,notify);
  const display={
    frameRate:rate,
    supportedFrameRates:new Float32Array([90,120,60,72,80]),
    updateTargetFrameRate:vi.fn(async(hz:number)=>{display.frameRate=hz;}),
  };
  unit.bind(display);
  let t=0;
  function frames(ms:number,dropEvery=0){
    const end=t+ms;
    let frame=0;
    while(t<end){
      unit.observe(t,true);
      const multiple=dropEvery&&++frame%dropEvery===0?2:1;
      t+=1000*multiple/display.frameRate;
    }
  }
  return {unit,display,notify,frames};
}

describe('XR cadence',()=>{
  it('keeps a stable higher rate, even with one sporadic stall',()=>{
    const {unit,display,notify,frames}=headset(120);
    frames(4100);frames(400,3);frames(16000);
    expect(display.updateTargetFrameRate).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
    expect(unit.snapshot().meanHz).toBeGreaterThan(118);
    expect(unit.snapshot().p95Ms).toBe(9);
  });
  it('uses the exact advertised value and never tries 60 on a loaded session',()=>{
    const {display,frames}=headset();
    frames(3900,3);expect(display.updateTargetFrameRate).not.toHaveBeenCalled();
    frames(5000,3);expect(display.updateTargetFrameRate.mock.calls).toEqual([[80],[72]]);
    frames(12000,3);expect(display.frameRate).toBe(72);
    const session={frameRate:60,supportedFrameRates:new Float32Array([60,90,71.96]),updateTargetFrameRate:vi.fn(async()=>{})};
    const other=new XrPacing('mid',()=>{});
    other.bind(session);
    expect(session.updateTargetFrameRate).toHaveBeenCalledWith(session.supportedFrameRates[2]);
  });
  it('only scales effects after repeated pressure and uses longer recovery windows',()=>{
    const {unit,frames,notify}=headset(72);
    frames(4200,4);
    expect(unit.detail).toBe('mid');
    frames(4400,4);
    expect(unit.detail).toBe('low');
    frames(9900);
    expect(unit.detail).toBe('low');
    frames(18500);
    expect(notify.mock.calls).toEqual([['mid'],['low'],['mid'],['high']]);
    expect(unit.snapshot().minimumDetail).toBe('low');
    expect(unit.snapshot().preference).toBe('high');
  });
  it('keeps a user-selected lower level and restores it on exit',()=>{
    const {unit,frames}=headset(72,'mid');
    frames(4500,5);
    expect(unit.detail).toBe('low');
    unit.end();expect(unit.detail).toBe('mid');
    const previous=unit.snapshot();
    frames(5000,2);expect(unit.snapshot()).toEqual(previous);
    unit.prefer('low');unit.bind({frameRate:72});
    frames(32000);
    expect(unit.detail).toBe('low');
  });
  it('ignores background / pause gaps, cancels stale pressure and starts fresh on re-entry',()=>{
    const {unit,display,frames}=headset();
    frames(3500,3);
    unit.observe(4000,false);
    unit.observe(54000,true);
    for(let i=1;i<220;i++)unit.observe(54000+i*1000/90,true);
    expect(unit.snapshot().over50ms).toBe(0);
    expect(unit.snapshot().peakMs).toBeLessThan(25);
    expect(display.updateTargetFrameRate).not.toHaveBeenCalled();
    unit.end();unit.bind(display);
    expect(unit.snapshot().intervals).toBe(0);
    expect(xrReport(unit.snapshot())).toBe('');
  });
  it('handles unsupported and rejected targets without a retry loop',async()=>{
    const {unit,display,frames}=headset(90);
    display.updateTargetFrameRate.mockRejectedValueOnce(new Error('unavailable'))
      .mockImplementationOnce(()=>{throw Error('ended');});
    frames(24000,2);
    await Promise.resolve();
    expect(display.updateTargetFrameRate.mock.calls).toEqual([[80],[72]]);
    expect(unit.detail).toBe('low');
    unit.bind({frameRate:72,supportedFrameRates:null});
    frames(5000,1);
    expect(unit.snapshot().requestedHz).toEqual([]);
  });
  it('measures, but does not infer a target from, callbacks with no frameRate API',()=>{
    const unit=new XrPacing('high',vi.fn());
    unit.bind({});
    for(let i=0;i<800;i++)unit.observe(1000*i/60,true);
    unit.observe(13400,true);
    const data=unit.snapshot();
    expect(data.over50ms).toBe(1);
    expect(data.p95Ms).toBe(17);
    expect(data.detail).toBe('high');
    expect(xrReport(data)).toContain('50 ms');
    expect(xrReport(data)).not.toContain('Hz');
  });
  it('separates unexpected clock resets and nominal display switches',()=>{
    const {unit,frames,display}=headset(120);
    frames(3900,3);display.frameRate=90;
    frames(1000,2);
    unit.observe(0,true);unit.observe(1000/90,true);
    expect(unit.snapshot().nominalHz).toBe(90);
    expect(display.updateTargetFrameRate).not.toHaveBeenCalled();
  });
});
