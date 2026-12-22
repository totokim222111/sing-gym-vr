import {describe,expect,it} from 'vitest';
import {HandHaptics,punchPulse} from './handHaptics';

const FRAME=1/72;
function rig(){
  const sent:{t:number;hand:number;strength:number;ms:number}[]=[];let now=0;
  const haptics=new HandHaptics((hand,strength,ms)=>sent.push({t:now,hand,strength,ms}));
  /** Runs frames up to `end` (s) as the game does: queued pulses first, then this frame's hits. */
  const run=(end:number,events:[number,(t:number)=>void][]=[])=>{
    const rest=[...events];
    for(let f=Math.round(now/FRAME);f*FRAME<=end+1e-9;f++){
      now=f*FRAME;haptics.update(now);
      while(rest.length&&rest[0][0]<=now+1e-9)rest.shift()![1](now);
    }
  };
  /** What one controller plays: a new pulse replaces the running one. */
  const played=(hand:number)=>{const own=sent.filter(p=>p.hand===hand);
    return own.map((p,i)=>({...p,end:Math.min(p.t+p.ms/1000,own[i+1]?.t??Infinity)}));};
  return {haptics,sent,run,played};
}
const great={strength:1,duration:55},scrape={strength:.55,duration:27};

describe('hand haptics',()=>{
  it('clicks in the frame of the hit and falls off in one piece',()=>{
    const {haptics,run,played}=rig();
    run(.2,[[0,t=>haptics.hit(0,great,t)]]);
    const [click,fall]=played(0);
    expect(click).toMatchObject({t:0,strength:1,ms:55});
    expect(fall.t-click.end).toBeLessThan(.002);
    expect(fall.strength).toBeCloseTo(.42,5);
    expect(played(0)).toHaveLength(2);
  });
  it('gives a scrape one short tick',()=>{
    const {haptics,run,played}=rig();
    run(.2,[[0,t=>haptics.hit(1,scrape,t)]]);
    expect(played(1)).toHaveLength(1);
  });
  it('keeps every hit of a fast run apart and drops none',()=>{
    for(const gap of [.250,.167,.125,.0834]){
      const {haptics,run,played}=rig(),hits=12;
      run(gap*hits+.2,Array.from({length:hits},(_,i)=>[i*gap,(t:number)=>haptics.hit(0,great,t)] as [number,(t:number)=>void]));
      const all=played(0),clicks=all.filter(p=>p.strength===1);
      expect(clicks,String(gap)).toHaveLength(hits);
      // The first hit cannot know that a run follows: its weaker fall may reach the second click.
      for(const click of clicks.slice(gap<.1?2:1)){
        const before=all[all.indexOf(click)-1];
        expect(click.t-before.end,String(gap)).toBeGreaterThan(.030);
      }
    }
  });
  it('holds the stronger click when one stroke takes a stack',()=>{
    const {haptics,run,played}=rig();
    run(.2,[[0,t=>haptics.hit(0,great,t)],[FRAME,t=>haptics.hit(0,scrape,t)]]);
    expect(played(0)[1].strength).toBe(1);
  });
  it('plays a wrong cut as two whole ticks that the combo cue cannot cut short',()=>{
    const {haptics,run,played}=rig();
    run(.4,[[0,t=>{
      // The engine reports the broken combo in the same frame, just before the deflection.
      for(const hand of [0,1])for(const j of [0,1])haptics.queue(hand,.22,35,t+j*.10);
      haptics.wrong(0,{strength:.75,duration:20,gap:22},t);
    }]]);
    const [first,second,...rest]=played(0);
    for(const tick of [first,second]){expect(tick.strength).toBe(.75);expect(tick.end-tick.t).toBeCloseTo(.020,6);}
    expect(second.t-first.end).toBeGreaterThan(.015);
    expect(rest.every(p=>p.t>.105)).toBe(true);
    expect(played(1).length).toBe(2);
  });
  it('lets a hit through at once and drops a soft cue that would blur it',()=>{
    const {haptics,run,played}=rig();
    run(.3,[[0,t=>{haptics.hit(0,great,t);haptics.queue(0,.3,40,t+.05);haptics.queue(0,.3,40,t+.2);}]]);
    expect(played(0).map(p=>Math.round(p.t*1000))).toEqual([0,56,208]);
  });
  it('forgets running patterns on a pause',()=>{
    const {haptics,run,sent}=rig();
    haptics.hit(0,great,0);haptics.queue(0,.2,20,.15);haptics.clear(false);run(.3);
    expect(sent).toHaveLength(2);
    haptics.queue(0,.2,20,.35);haptics.clear();run(.5);
    expect(sent).toHaveLength(2);
  });
  it('scales a punch with its power, never below what a hand can feel',()=>{
    const feel=[0,.1,.25,.45,.6,1].map(p=>({...punchPulse(p,'PERFECT')}));
    for(let i=1;i<feel.length;i++){
      expect(feel[i].strength).toBeGreaterThanOrEqual(feel[i-1].strength);
      expect(feel[i].duration).toBeGreaterThanOrEqual(feel[i-1].duration);
    }
    expect(feel[0]).toEqual({strength:.6,duration:27});
    expect(feel.at(-1)).toEqual({strength:1,duration:69});
    expect(punchPulse(1,'WEAK').strength).toBeLessThan(punchPulse(1,'PERFECT').strength);
  });
});
