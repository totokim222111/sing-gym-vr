import { expect,it,vi } from 'vitest';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import { coreFaceDepth, DIRECTIONS, grade, LATE_HIT_DEPTH, openingAxis, strikeFaceAxis, sweepContact, timedPunchScore } from './judge';
import type { Chart, PunchNote } from './types';

const chart={format:2,duration:10,bpm:120,notes:[{t:1,b:2,k:'punch',hand:'L',dir:'F',row:'mid',col:-1}],difficulty:{id:'easy'}} as Chart;
function setup(){
  const events=new GameEvents(),deflect=vi.fn();
  events.on('deflect',deflect);
  const engine=new GameEngine(chart,{height:175,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0},events);
  engine.time=1;
  return {engine,deflect,events};
}

it('reports the song time left with every HUD state, full length during the lead-in',()=>{
  const {engine,events}=setup(),seen:number[]=[];
  events.on('state',s=>seen.push(s.remaining!));
  engine.time=-3;engine.hud();engine.time=2.5;engine.hud();engine.time=12;engine.hud();
  expect(seen).toEqual([10,7.5,0]);
});
it('sends the full hammer, hook and uppercut velocities to autoplay at the selected power speed',()=>{
  const dirs=['D','R','U'] as const;
  const notes=dirs.map((dir,i):PunchNote=>({t:i+8,b:(i+8)*2,k:'punch',hand:'L',dir,row:'mid',col:0}));
  const powerSpeed=12;
  const engine=new GameEngine({...chart,notes},{...setup().engine.profile,powerSpeed},new GameEvents());
  const hit=vi.fn((i,score,vx,vy,vz,miss)=>engine.break(i,score,vx,vy,vz,engine.time,miss));
  for(const note of notes)engine.advance(note.t,note.t,true,hit);
  expect(hit.mock.calls).toEqual(dirs.map((dir,i)=>[i,100,...DIRECTIONS[dir].map(v=>v*powerSpeed),false]));
  expect(engine.stats.counts.PERFECT).toBe(3);
});

it('accepts inward motion from 0.3 m/s inside the visible window',()=>{
  const {engine,deflect}=setup(),x=engine.x(0),y=engine.y(0),z=engine.beatAt(0)-.32;
  const d=coreFaceDepth(engine.radiusAt(0))+engine.fistRadius;
  const strike=(vz:number,cz=z)=>engine.strike(0,'L',d,0,0,vz,1,cz,0,0,d,x,y);
  expect(strike(-.6,z-1)).toBeNull();
  expect(strike(.6)).toBeNull();
  expect(strike(-.299)).toBeNull();
  expect(strike(-.3)).toBe(50);
  expect(deflect).not.toHaveBeenCalled();
});

it('keeps a wrong-hand contact separate from the assigned hand',()=>{
  const {engine,events}=setup();engine.profile.housing='gem';engine.stats.combo=10;
  const r=engine.radius+engine.fistRadius,z=engine.z(0),bounce:boolean[]=[];
  events.on('deflect',e=>bounce.push(!!e.metal));
  expect(engine.strike(0,'R',r,0,0,-3,1,z,0,0,r)).toBe(-1);
  expect(engine.strike(0,'R',r,0,0,-3,1.01,z,0,0,r)).toBeNull();
  expect(engine.strike(0,'L',r,-3,0,0,1.01,z,r,0,0)).toBeGreaterThan(0);
  expect(bounce).toEqual([false]);expect(engine.stats.combo).toBe(11);
});

it('does not miss until the orb center passes the player-relative rear plane',()=>{
  const {engine}=setup(),callback=vi.fn();
  engine.head.z=.2;
  const end=1+(.2+LATE_HIT_DEPTH-engine.beatAt(0))/engine.speed;
  engine.advance(end-.001,1.4,false,callback);expect(callback).not.toHaveBeenCalled();
  engine.advance(end+.001,1.5,false,callback);expect(callback).toHaveBeenCalledWith(0,0,0,0,0,true);
});

it.each([-.20,0,.20,.40,.70])('judges a forward straight at a signed head-relative depth of %s m',depth=>{
  const {engine,events}=setup(),hit=vi.fn();
  events.on('hit',hit);
  engine.head.z=.55;
  const z=engine.head.z+depth,beatZ=engine.beatAt(0),x=engine.x(0),y=engine.y(0);
  const at=chart.notes[0].t+(z-beatZ)/engine.speed;
  const axis=strikeFaceAxis('core','F',-x,engine.eye-y,-z,{x:0,y:0,z:0},-beatZ);
  const radius=engine.radiusAt(0),fist=engine.fistRadius;
  const face=Math.min(radius+fist,(coreFaceDepth(radius)+fist)/axis.z);
  const z0=z-.06,z1=z+.06,start=face+.10;
  const t=sweepContact(0,0,start,0,0,-.20,z0,z1,engine.reach,radius,beatZ,axis,fist,true)!;
  expect(t).toBeCloseTo(.5);
  const contactZ=z0+(z1-z0)*t,nz=start-.20*t;
  const award=(i:number,score:number,vx:number,vy:number,vz:number,miss:boolean)=>engine.break(i,score,vx,vy,vz,at,miss);
  engine.advance(at+.06/engine.speed,at,false,award,true);
  const result=engine.strike(0,'L',nz,0,0,-3,at,contactZ,0,0,nz,x,y,engine.head,axis,at);
  engine.resolveMisses(award);
  if(depth<=LATE_HIT_DEPTH){
    expect(result).toBeGreaterThan(0);
    expect(timedPunchScore(at-chart.notes[0].t)).toBeLessThan(100);
    expect(hit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({grade:grade(timedPunchScore(at-chart.notes[0].t)),z:contactZ}));
  }else{
    expect(result).toBeNull();
    expect(hit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({grade:'MISS'}));
  }
});
