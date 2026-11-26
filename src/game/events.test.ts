import { expect,it } from 'vitest';
import { GameEngine } from './engine';
import { GameEvents } from './events';
import { DEFAULT_POWER_SPEED } from './punchPower';
import type { Chart } from './types';
const chart={duration:10,bpm:120,notes:[{t:1,b:2,k:'punch',hand:'L',dir:'F',row:'mid',col:0}]} as Chart;
it('commits internal score, then hit → energy → state; preserves reusable payload ordering',()=>{
  const bus=new GameEvents(),engine=new GameEngine(chart,{height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0},bus),order:string[]=[];
  engine.stats.combo=9;bus.on('hit',h=>{expect(engine.stats.score).toBe(150);expect(h.points).toBe(150);expect(h.noteKind).toBe('punch');order.push('hit');});bus.on('energy',v=>{expect(v.level).toBe(1);order.push('energy');});bus.on('state',()=>order.push('state'));engine.break(0,100,0,0,-DEFAULT_POWER_SPEED,1);expect(order).toEqual(['hit','energy','state']);
});
it('reports the previous combo before clearing energy on a miss',()=>{const bus=new GameEvents(),engine=new GameEngine(chart,{height:170,reach:.68,maxSpeed:4.5,weight:65,offsetMs:0},bus),order:string[]=[];engine.stats.combo=25;bus.on('hit',()=>order.push('hit'));bus.on('miss',()=>order.push('miss'));bus.on('comboBreak',v=>{expect(v.combo).toBe(25);order.push('break');});bus.on('energy',v=>{expect(v.level).toBe(0);order.push('energy');});bus.on('state',s=>{expect(s.combo).toBe(0);order.push('state');});engine.break(0,0,0,0,0,1,true);expect(order).toEqual(['hit','miss','break','energy','state']);});
