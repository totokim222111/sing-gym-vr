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

it('counts a slow, reverse-moving punch to the lit side far outside the old hit range',()=>{
  const {engine,deflect}=setup(),at=-.4,z=engine.z(0,at),x=engine.x(0,at),y=engine.y(0,at);
  const axis=openingAxis('F',-x,engine.head.y-y,-z,{x:0,y:0,z:0});
  const d=coreFaceDepth(engine.radiusAt(0,at))+engine.fistRadius;
  const f=sweepContact(axis.x*(d+.06),axis.y*(d+.06),axis.z*(d+.06),
    -axis.x*.16,-axis.y*.16,-axis.z*.16,z,z,engine.reach,engine.radiusAt(0),engine.beatAt(0),axis,engine.fistRadius,true);
  expect(f).toBeCloseTo(.375);
  expect(engine.strike(0,'L',d,0,0,.59,1,z,axis.x*d,axis.y*d,axis.z*d,x,y,engine.head,axis,at)).toBeNull();
  expect(engine.strike(0,'L',d,0,0,.6,1,z,axis.x*d,axis.y*d,axis.z*d,x,y,engine.head,axis,at)).toBe(22.5);
  expect(engine.stats.counts.GOOD).toBe(1);
  expect(deflect).not.toHaveBeenCalled();
});

it('rejects the wrong hand and keeps side and rear contacts metallic until withdrawal',()=>{
  const {engine,events}=setup();engine.profile.housing='gem';engine.stats.combo=10;
  const r=engine.radius+engine.fistRadius,z=engine.z(0),bounce:boolean[]=[];
  events.on('deflect',e=>bounce.push(!!e.metal));
  expect(engine.strike(0,'R',r,0,0,-3,1,z,0,0,r)).toBe(-1);
  expect(engine.strike(0,'L',r,0,0,-3,1.1,z,r,0,0)).toBe(-1);
  expect(engine.strike(0,'L',r,0,0,-3,1.2,z,0,0,r)).toBeNull();
  engine.strike(0,'L',1,0,0,-3,1.3,z,0,0,1);
  expect(engine.strike(0,'L',r,0,0,3,1.4,z,0,0,-r)).toBe(-1);
  engine.strike(0,'L',1,0,0,3,1.5,z,0,0,1);
  expect(engine.strike(0,'L',r,0,0,7,1.6,z,0,0,r)).toBe(70);
  expect(bounce).toEqual([false,true,true]);
  expect(engine.stats.combo).toBe(11);
});

it('does not miss until the orb center passes the player-relative rear plane',()=>{
  const {engine}=setup(),callback=vi.fn();
  engine.head.z=.2;
  const end=1+(.2+LATE_HIT_DEPTH-engine.beatAt(0))/engine.speed;
  engine.advance(end-.001,1.4,false,callback);expect(callback).not.toHaveBeenCalled();
  engine.advance(end+.001,1.5,false,callback);expect(callback).toHaveBeenCalledWith(0,0,0,0,0,true);
});

it.each([0,.20,.40,.70])('judges a straight at %s m behind the head plane',depth=>{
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
