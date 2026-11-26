import { describe, expect, it } from 'vitest';
import { aimedStrikeDirection, grade, multiplier, FistHistory, beatZ, windowStart, DIRECTIONS, allowedDirection, sweepContact, FIST_RADIUS, PAD_RADIUS, contactAngles, CORE_GLOW_DIAMETER, CORE_OPENING_DEG, coreFaceDepth, strikeFaceAxis, withinCoreDepth, withinOpening } from './judge';
import type { Direction } from './types';
const R=.68;
describe('contact and scoring helpers',()=>{
  it('detects a fast pass between frames while clipping contact to the legal z interval',()=>{
    expect(sweepContact(0,0,1,0,0,-2,-1.2,-.8,R)).toBeCloseTo((1-PAD_RADIUS-FIST_RADIUS)/2);
    expect(sweepContact(.3,0,1,0,0,-2,-1.2,-.8,R)).toBeNull();
    expect(sweepContact(0,0,1,0,0,-2,-4,-3,R)).toBeNull();
    expect(sweepContact(0,0,0,0,0,0,windowStart(R)-.1,windowStart(R)+.1,R)).toBeCloseTo(.5);
    expect(sweepContact(0,0,0,0,0,0,.7,.8,R)).toBeNull();
  });
  it('lists the chart directions available to each hand',()=>{
    const dirs=Object.keys(DIRECTIONS) as Direction[];
    expect(dirs.filter(d=>allowedDirection('L',d)).sort()).toEqual(['F','R','U','D','UR','DR'].sort());
    expect(dirs.filter(d=>allowedDirection('R',d)).sort()).toEqual(['F','L','U','D','UL','DL'].sort());
  });
  it('retains grades, multipliers, and timestamped four-frame speed',()=>{
    expect([90,89.99,70,69.99,45,44.99,0].map(grade)).toEqual(['PERFECT','GREAT','GREAT','GOOD','GOOD','WEAK','WEAK']);expect([9,10,24,25,49,50,99,100].map(multiplier)).toEqual([1,1.5,1.5,2,2,3,3,4]);
    const h=new FistHistory();for(let i=0;i<8;i++)h.sample(0,0,-i*.045,i*.01);expect(h.vz).toBeCloseTo(-4.5);h.sample(0,0,-1,1);expect(h.vz).toBe(0);h.reset();expect(h.vz).toBe(0);
    for(let i=0;i<5;i++)h.sample(i*.27,0,0,i*.06);expect(h.vx).toBeCloseTo(4.5);
  });
});

it('tilts normalized non-straight directions forward and points pad faces against travel',()=>{
  expect(DIRECTIONS.F).toEqual([0,0,-1]);
  for(const [dir,[x,y,z]] of Object.entries(DIRECTIONS)){
    expect(Math.hypot(x,y,z)).toBeCloseTo(1,12);
    if(dir!=='F')expect(Math.asin(-z)*180/Math.PI).toBeCloseTo(dir.startsWith('D')?35:15,12);
    const length=Math.hypot(-.32*x,-.32*y,1-.32*z);
    const pad=strikeFaceAxis('pad',dir as Direction,0,0,0,{x:0,y:0,z:0});
    expect(pad).toEqual({x:-.32*x/length,y:-.32*y/length,z:(1-.32*z)/length});
  }
});

it('rotates a desktop uppercut in XY and preserves its forward tilt',()=>{
  const [x,y,z]=aimedStrikeDirection('U',30);
  expect(aimedStrikeDirection('U',0)).toEqual(DIRECTIONS.U);
  expect(x).toBeCloseTo(-.5*DIRECTIONS.U[1]);
  expect(y).toBeCloseTo(Math.sqrt(.75)*DIRECTIONS.U[1]);
  expect(z).toBe(DIRECTIONS.U[2]);
  const straight=aimedStrikeDirection('F',30);
  expect(straight[0]).toBeCloseTo(.5);
  expect(straight[1]).toBe(0);
  expect(straight[2]).toBeCloseTo(-Math.sqrt(.75));
});

describe('scaled fist and target spheres',()=>{
  for(const radius of [.16,.28,.32])it(`includes tangency and scales the beat position, radius ${radius}`,()=>{
    const distance=FIST_RADIUS+radius,z=beatZ(R,radius);
    expect(FIST_RADIUS).toBe(.06);
    expect(z+radius).toBeCloseTo(beatZ(R)+.16);
    expect(sweepContact(distance,0,1,0,0,-2,z,z,R,radius)).toBeCloseTo(.5);
    expect(sweepContact(distance+.00001,0,1,0,0,-2,z,z,R,radius)).toBeNull();
  });
});

it('keeps the light at 70% diameter and gives contact inclusive 72°/82°/88° half-angles',()=>{
  expect(CORE_GLOW_DIAMETER).toBe(.70);expect(CORE_OPENING_DEG).toBeCloseTo(44.427);
  for(const [mode,degrees] of [['narrow',72],['normal',82],['wide',88]] as const){
    const axis={x:0,y:0,z:1},limit=contactAngles[mode]*Math.PI/180;
    expect(contactAngles[mode]).toBe(degrees);
    expect(withinOpening(axis,Math.sin(limit),0,Math.cos(limit),mode)).toBe(true);
    expect(withinOpening(axis,Math.sin(limit+.0001),0,Math.cos(limit+.0001),mode)).toBe(false);
    expect(withinOpening(axis,1,0,0,mode)).toBe(false);
    expect(withinOpening(axis,0,0,-1,mode)).toBe(false);
  }
});

it('sweeps through the recessed face at the physical fist depth while keeping the side sphere',()=>{
  const axis={x:0,y:0,z:1},radius=.216,start=1,contact=coreFaceDepth(radius)+FIST_RADIUS;
  const t=sweepContact(0,0,start,0,0,-2,0,0,R,radius,0,axis);
  expect(t).toBeCloseTo((start-contact)/2,10);
  expect(withinCoreDepth(axis,0,0,contact,radius)).toBe(true);
  expect(withinCoreDepth(axis,0,0,contact+.00001,radius)).toBe(false);
  expect(sweepContact(1,0,0,-2,0,0,0,0,R,radius,0,axis)).toBeCloseTo((1-radius-FIST_RADIUS)/2,10);
});

it('clips the front capsule cap from its endpoint and finds the back cap after crossing the segment',()=>{
  const axis={x:0,y:0,z:1},radius=.16,halfDepth=.16;
  const face=coreFaceDepth(radius)+FIST_RADIUS;
  const front=sweepContact(0,0,halfDepth+face+.08,0,0,-.2,0,0,R,radius,0,axis,FIST_RADIUS,true,halfDepth);
  expect(front).toBeCloseTo(.4,10);
  const backX=Math.sqrt((radius+FIST_RADIUS)**2-.10**2);
  const back=sweepContact(backX+.9*.75,0,.34,-.9,0,-.8,0,0,R,radius,0,axis,FIST_RADIUS,true,halfDepth);
  expect(back).toBeCloseTo(.75,10);
});
