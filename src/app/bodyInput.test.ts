import { expect,it } from 'vitest';
import { DesktopBodyInput,GuardHistory } from './bodyInput';
import { createBodyPose } from '../game/bodyJudge';
it('simulates held crouch/step/guard without moving a render camera and releases on reset',()=>{
 const input=new DesktopBodyInput(),p=createBodyPose();input.key('KeyS',true,0);input.key('KeyA',true,0);input.key('KeyG',true,0);input.apply(p,0);expect(p.hy).toBeCloseTo(1.25);expect(p.hx).toBe(-.35);expect(p.leftTracked&&p.rightTracked).toBe(true);expect(p.hz-p.lz).toBeCloseTo(.22);input.reset();const next=createBodyPose();input.apply(next,.1);expect(next.hy).toBe(1.6);expect(next.hx).toBe(0);expect(next.leftTracked).toBe(false);
});
it('keeps Q/E weave direction and a half-second sweep',()=>{for(const [key,sign] of [['KeyQ',1],['KeyE',-1]] as const){const input=new DesktopBodyInput(),a=createBodyPose(),b=createBodyPose();input.key(key,true,2);input.apply(a,2);input.apply(b,2.5);expect(a.hx*sign).toBeCloseTo(-.22);expect(b.hx*sign).toBeCloseTo(.22);expect(b.hy).toBeCloseTo(1.25);}});
it('uses the whole recent 100ms path for guard stability, then forgets old motion',()=>{const history=new GuardHistory();for(let i=0;i<=10;i++)history.sample(i*.01,1,0,i*.01);expect(history.sample(.11,1,0,.11)).toBeCloseTo(1);for(let i=12;i<=22;i++)history.sample(.11,1,0,i*.01);expect(history.sample(.11,1,0,.23)).toBeCloseTo(0);history.reset();expect(history.sample(.11,1,0,1)).toBe(0);});
