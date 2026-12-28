import {expect,it} from 'vitest';
import {HemAir} from './lap.mjs';

it('lags a descent, reverses on ascent and settles without a jump on reset',()=>{
  for(const hz of [36,72,90,120]){
    const air=new HemAir(),dt=1/hz;
    air.update(1,1,dt,true);
    const move=(from:number,to:number)=>{
      const frames=Math.round(hz*.35);
      for(let i=1;i<=frames;i++){
        air.update(from+(to-from)*i/frames,1,dt,false);
        expect(Math.abs(air.lift)).toBeLessThan(.019);
      }
      return air.lift;
    };
    expect(move(1,.54)).toBeGreaterThan(.002);
    expect(move(.54,1)).toBeLessThan(-.002);
    let rebound=0;
    for(let i=0;i<hz;i++)rebound=Math.max(rebound,air.update(1,1,dt,false));
    expect(rebound).toBeGreaterThan(.0005);
    expect(Math.abs(air.lift)).toBeLessThan(.0001);
    expect(air.update(2,1,.5,false)).toBe(0);
    expect(air.update(0,1,dt,true)).toBe(0);
    expect(air.speed).toBe(0);
  }
});
