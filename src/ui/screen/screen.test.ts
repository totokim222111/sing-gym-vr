import * as T from 'three';
import { beforeAll,beforeEach,afterEach,expect,it,vi } from 'vitest';
import { GameEvents } from '../../game/events';
import { ScoreFlights } from './flights';
import { RollingNumber } from './graphics';
import { glassBob } from '../glass';
import { ScreenAudio } from './audio';
import { RunStats } from '../../game/results';
import type { Chart } from '../../game/types';
import type { ScreenUI } from './index';
import { voiceScripts } from '../../coach/voice/script';
vi.mock('zzfx',()=>({ZZFX:{}}));
let module:typeof import('./index'),ui:ScreenUI,events:GameEvents,root:T.Group;
const listeners=new Map<string,Set<unknown>>();
beforeAll(async()=>{
  const context=new Proxy({measureText:()=>({width:40,actualBoundingBoxLeft:20,actualBoundingBoxRight:20,actualBoundingBoxAscent:52,actualBoundingBoxDescent:5})},{get:(o,k)=>k in o?o[k as keyof typeof o]:()=>{}});
  vi.stubGlobal('document',{baseURI:'http://localhost:5185/play.html',fonts:{add:()=>{},delete:()=>{}},createElement:()=>({width:0,height:0,getContext:()=>context}),addEventListener:(name:string,fn:unknown)=>{if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name)!.add(fn);},removeEventListener:(name:string,fn:unknown)=>listeners.get(name)?.delete(fn)});
  vi.stubGlobal('FontFace',class{load(){return Promise.resolve(this);}});
  vi.stubGlobal('Image',class{width=200;height=300;onload?:()=>void;set src(_:string){queueMicrotask(()=>this.onload?.());}});
  module=await import('./index');
});
beforeEach(async()=>{events=new GameEvents();root=new T.Group();ui=module.createUI({root,events,fx:'high',eye:1.6}) as ScreenUI;await ui.ready;});
afterEach(()=>{ui.dispose();});
const hit=(score=870,time=1)=>({index:0,noteKind:'punch',x:.2,y:1.3,z:-1.2,vx:0,vy:0,vz:-5,hand:'L' as const,grade:'PERFECT' as const,points:870,score,power:1,speed:7.2,streak:25,time});
it('is discovered by the unmodified folder registry',async()=>{
  const registry=await import('../registry');expect(registry.uis.find(m=>m.id==='screen')).toEqual(module.meta);expect(registry.uiId('screen')).toBe('screen');
});
it('copies reusable event payloads and commits score on arrival, including low FX',()=>{
  events.emit('phase',{value:'playing',time:0});const h=hit();events.emit('hit',h);h.score=99999;h.x=99;
  expect(ui.flights.xyz[0]).toBeCloseTo(.2);ui.update(1.449,.3);expect(ui.displayedScore).toBe(0);
  ui.update(1.45,.3);expect(ui.displayedScore).toBe(870);events.emit('fx',{value:'low'});events.emit('hit',hit(1200,2));ui.update(2.45,.3);expect(ui.displayedScore).toBe(1200);expect(ui.particles.mesh.visible).toBe(false);
  expect(ui.diagnostics().atlas.bakes).toBe(1);expect(ui.diagnostics().atlas.textureVersion).toBe(2);
});
it('handles energy, combo, MAX, failure, countdown, layout and coach without reuploading',()=>{
  const version=ui.atlas.texture.version;
  events.emit('phase',{value:'playing',time:0});events.emit('hit',hit());events.emit('state',{score:870,combo:100,multiplier:4,progress:.6,nextMultiplier:1,energy:4});events.emit('energy',{level:4,previous:3,time:1});
  const line=voiceScripts.chatjip.lines.find(line=>line.situation==='combo_50')!;
  ui.showVoice({line,text:line.ko,duration:1.8,mouth:()=>null,playing:()=>true},1);
  events.emit('layout',{eye:1.8});ui.update(1.2,.4);
  expect(ui.diagnostics()).toMatchObject({combo:100,energy:4,power:1});expect(ui.batch.count).toBeGreaterThan(50);expect(ui.particles.mesh.visible).toBe(true);
  events.emit('comboBreak',{combo:100,time:2});events.emit('miss',{index:1,noteKind:'step',time:2});ui.update(2.2,.1);expect(ui.uniforms.uFailure.value).toBe(2);
  events.emit('phase',{value:'countdown',time:3});events.emit('countdown',{value:3,time:3});events.emit('panel',{text:'트리거로 시작',visible:true});ui.update(3.1,.2);expect(ui.atlas.texture.version).toBe(version);
});
it('keeps the trainer portrait visible before, during and after a line, including Chatjip',()=>{
  const overlay=root.getObjectByName('screen:call-caption')!;
  const portrait=vi.spyOn(ui as unknown as {callPortrait():void},'callPortrait');
  ui.setCoach('chatjip');
  events.emit('phase',{value:'playing',time:0});ui.update(.8,0);
  expect(overlay.visible).toBe(true);expect(portrait).toHaveBeenCalledTimes(1);
  const line=voiceScripts.chatjip.lines.find(line=>line.situation==='combo_50')!;
  let speaking=true;
  ui.showVoice({line,text:line.ko,duration:1.8,mouth:()=>null,playing:()=>speaking},1);
  ui.update(1.2,.4);expect(overlay.visible).toBe(true);expect(portrait).toHaveBeenCalledTimes(2);
  speaking=false;ui.update(1.3,.6);
  expect(overlay.visible).toBe(true);expect(portrait).toHaveBeenCalledTimes(3);
});
it('rolls live calories at one decimal, starts at zero for legacy states and resets with the run',()=>{
  const state={score:0,combo:0,multiplier:1,progress:0,nextMultiplier:0,energy:0};
  events.emit('phase',{value:'playing',time:0});events.emit('state',state);ui.update(1,0);
  expect(ui.diagnostics().calories).toBe('0.0');
  const initial=ui.diagnostics().atlas;
  events.emit('state',{...state,calories:12.27});ui.update(1.08,0);
  expect(ui.diagnostics().calories).toBe('12.3');
  const data=ui.batch.geometry.getAttribute('data');
  expect(Array.from({length:ui.batch.count},(_,i)=>data.getX(i*4)).filter(mode=>mode===2)).toHaveLength(3);
  expect(ui.diagnostics().atlas).toEqual(initial);
  events.emit('reset',{count:10});expect(ui.diagnostics().calories).toBe('0.0');
});
it('counts the song time left down as M:SS above the score, hidden for legacy states and after reset',()=>{
  const state={score:0,combo:0,multiplier:1,progress:0,nextMultiplier:0,energy:0};
  events.emit('phase',{value:'playing',time:0});events.emit('state',state);ui.update(1,0);
  expect(ui.diagnostics().clock).toBeUndefined();
  const without=ui.batch.count;
  events.emit('state',{...state,remaining:151.2});ui.update(1.1,0);
  expect(ui.diagnostics().clock).toBe('2:32');expect(ui.batch.count).toBeGreaterThan(without);
  events.emit('state',{...state,remaining:9.01});expect(ui.diagnostics().clock).toBe('0:10');
  events.emit('state',{...state,remaining:0});expect(ui.diagnostics().clock).toBe('0:00');
  events.emit('state',{...state,remaining:605});expect(ui.diagnostics().clock).toBe('10:05');
  events.emit('reset',{count:10});expect(ui.diagnostics().clock).toBeUndefined();
});
it.each(['boxing','sword'] as const)('separates combo and grade in both eyes from the first rendered %s hit',mode=>{
  events.emit('mode',{value:mode});
  events.emit('phase',{value:'playing',time:0});
  events.emit('energy',{level:1,previous:0,time:1});
  for(let i=0;i<17;i++){
    const t=1+i/15;
    events.emit('hit',{...hit(234382.5,t),points:172.5});
    ui.update(t,0);
    const g=ui.batch.geometry,pos=g.getAttribute('position'),ink=g.getAttribute('ink'),data=g.getAttribute('data');
    let gradeTop=-Infinity,bannerBottom=Infinity;
    for(let j=0;j<ui.batch.count*4;j++){
      if(Math.abs(pos.getX(j))>1.8)continue;
      const depth=-pos.getZ(j);
      if(depth>4&&depth<4.5&&data.getX(j)===18){
        expect(ink.getW(j)).toBeCloseTo(1);
        gradeTop=Math.max(gradeTop,(pos.getY(j)-1.6)/depth);
      }
      if(depth>5.75&&depth<6.1&&data.getX(j)===1)bannerBottom=Math.min(bannerBottom,(pos.getY(j)-1.6)/depth);
    }
    expect(Number.isFinite(gradeTop)&&Number.isFinite(bannerBottom)).toBe(true);
    expect(bannerBottom-gradeTop).toBeGreaterThan(.025);
  }
  expect(ui.displayedScore).toBe(234382.5);
});
it.each(['boxing','sword'] as const)('keeps every board, number and label still through a run of %s hits',mode=>{
  events.emit('mode',{value:mode});
  events.emit('phase',{value:'playing',time:0});
  const state={score:0,combo:20,multiplier:1.5,progress:.3,nextMultiplier:.4,energy:1,calories:12.3,remaining:90};
  const slash=mode==='sword'?{noteKind:'slash' as const,cutPoints:115}:{};
  const position=ui.batch.geometry.getAttribute('position');
  // The slow idle float is the only movement allowed; the right board runs .45 s ahead of the others.
  const float=(t:number)=>[glassBob(t),glassBob(t+.45)];
  let rest:number[]|undefined,restAt=0;
  for(let frame=0;frame<=216;frame++){
    const t=1+frame/72,hits=Math.floor(frame/18)+1;
    if(frame%18===0){
      events.emit('hit',{...hit(1000+hits,t),...slash,points:172.5});
      events.emit('state',{...state,score:1000+hits,combo:20+hits});
    }
    ui.update(t,0);
    if(t<1.7)continue;
    const now=Array.from((position.array as Float32Array).subarray(0,ui.batch.count*12));
    if(!rest){rest=now;restAt=t;}
    expect(now).toHaveLength(rest.length);
    let moved=0;
    const drift=float(t).map((y,i)=>y-float(restAt)[i]);
    for(let i=0;i<now.length;i++){
      const d=now[i]-rest[i];
      moved=Math.max(moved,i%3===1?Math.min(...drift.map(y=>Math.abs(d-y))):Math.abs(d));
    }
    expect(moved).toBeLessThan(1e-5);
  }
  expect(ui.displayedScore).toBeGreaterThan(1005);
});
it('keeps a cut error visible through simultaneous hits, then shows the next grade',()=>{
  const draw=vi.spyOn(ui as unknown as {text(f:unknown,label:string,...args:unknown[]):void},'text');
  const visible=(time:number)=>{draw.mockClear();ui.update(time,0);return draw.mock.calls.map(([,label])=>label);};
  events.emit('mode',{value:'sword'});
  events.emit('phase',{value:'playing',time:0});
  events.emit('reset',{count:10,cutJudge:'fitness'});
  expect(visible(.50)).toContain('POWER');
  events.emit('reset',{count:10,cutJudge:'swing'});
  expect(visible(.55)).toEqual(expect.arrayContaining(['CUT','/115']));
  for(const [badCut,text,t] of [['hand','색 불일치',1],['direction','방향 불일치',2],[undefined,'MISS',3]] as const){
    events.emit('hit',{...hit(0,t),noteKind:'slash',grade:'MISS',points:0,badCut});
    events.emit('swingScore',{...hit(115,t),noteKind:'slash',points:172.5,cutPoints:115});
    expect(visible(t+.01)).toContain(text);
    expect(visible(t+.20)).toContain('PERFECT');
    expect(visible(t+.23)).toContain('+115');
    expect(visible(t+.71)).not.toContain('PERFECT');
  }
  events.emit('hit',{...hit(1000,4),points:172.5});
  expect(visible(4.05)).toContain('+173');
});
it('warns once for a missing glyph and substitutes the question mark',()=>{
  const warn=vi.spyOn(console,'warn').mockImplementation(()=>{});
  try{
    expect(ui.atlas.get('★')).toBe(ui.atlas.get('?'));ui.atlas.get('★');
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('★'));
  }finally{warn.mockRestore();}
});
it('bakes glyph tiles for all 1420 subtitles with zero question-mark substitutions',()=>{
  const source=Object.values(voiceScripts).flatMap(doc=>doc.lines.flatMap(line=>[line.ko,line.en]));
  const glyphs=new Set(source.join('').normalize('NFC'));
  const missing=[...glyphs].filter(key=>key!=='?'&&ui.atlas.get(key)===ui.atlas.get('?'));
  expect(source).toHaveLength(1420);
  expect(missing).toEqual([]);
});
it('keeps score arrivals silent and sends only the intended percussion cues',()=>{
  const play=vi.spyOn(ScreenAudio.prototype,'play');
  try{
    events.emit('hit',{...hit(),power:.8});ui.update(1.45,0);expect(play).not.toHaveBeenCalled();
    events.emit('hit',hit(1200,2));events.emit('energy',{level:1,previous:0,time:2});
    events.emit('comboBreak',{combo:10,time:3});
    for(const value of [3,2,1,0])events.emit('countdown',{value,time:7-value});
    const stats=new RunStats();
    const result=stats.result({songId:'demo',title:'TEST',difficulty:{id:'normal'},duration:120} as Chart,{height:170,weight:65,offsetMs:0,maxSpeed:4.5,reach:.68},1);
    events.emit('results',{result,time:8});ui.update(8.6,0);
    expect(play.mock.calls.flat()).toEqual(['max','milestone','break','count','count','count','go','results']);
  }finally{play.mockRestore();}
});
it('reuses bounded score, quad and particle buffers over overflow and reset',()=>{
  const born=ui.flights.born,positions=ui.batch.geometry.getAttribute('position').array,particles=ui.particles.born;
  for(let i=0;i<2000;i++)events.emit('hit',hit(i,1));ui.update(1.449,0);expect(ui.displayedScore).toBe(0);ui.update(1.45,0);expect(ui.displayedScore).toBe(1999);
  events.emit('reset',{count:10});expect(ui.displayedScore).toBe(0);expect(ui.flights.born).toBe(born);expect(ui.particles.born).toBe(particles);expect(ui.batch.geometry.getAttribute('position').array).toBe(positions);expect(ui.batch.count).toBeLessThan(ui.batch.capacity);
});
it('consumes results independently of reused payloads and reveals every statistics row without uploads',()=>{
  const stats=new RunStats();stats.score=48650;stats.counts.PERFECT=125;stats.raw=12500;
  const result=stats.result({songId:'demo',title:'TEST',difficulty:{id:'normal'},duration:120} as Chart,{height:170,weight:65,offsetMs:0,maxSpeed:4.5,reach:.68},120),version=ui.atlas.texture.version;
  events.emit('phase',{value:'results',time:1});events.emit('results',{result,time:1});result.score=999999;result.counts.PERFECT=0;ui.update(3,.1);
  expect(ui.diagnostics()).toMatchObject({phase:'results',result:{score:48650,rank:'S'}});expect(ui.batch.count*2).toBeLessThan(4000);expect(ui.atlas.texture.version).toBe(version);
});
it('can be disposed before asynchronous assets finish without resurrecting resources',async()=>{
  const otherRoot=new T.Group(),other=module.createUI({root:otherRoot,events,fx:'low',eye:1.6}) as ScreenUI;other.dispose();await other.ready;expect(otherRoot.children).toHaveLength(0);expect(other.diagnostics()).toMatchObject({loaded:false,disposed:true});
});
it('disposes every owned GPU resource once and unsubscribes from events and input',()=>{
  const resources=[ui.atlas.texture,ui.atlas.artTexture,ui.batch.geometry,ui.batch.material,ui.particles.geometry,ui.particles.material],spies=resources.map(r=>vi.spyOn(r,'dispose'));
  ui.dispose();ui.dispose();for(const spy of spies)expect(spy).toHaveBeenCalledTimes(1);expect(root.children).toHaveLength(0);
  events.emit('hit',hit());events.emit('energy',{level:4,previous:0,time:2});ui.update(3,0);expect(ui.displayedScore).toBe(0);expect(ui.diagnostics().energy).toBe(0);
  expect([...listeners.values()].every(set=>set.size===0)).toBe(true);
});
it('keeps previous digit UV identities and starts the rightmost digit first',()=>{
  const n=new RollingNumber(7);n.reset();n.set(1234,1);expect(n.previous).toBe('0000000');expect(n.value).toBe('0001234');expect(n.at).toBe(1);n.set(1234,2);expect(n.at).toBe(1);
});
it('handles out-of-order cumulative arrivals and exact 450ms boundaries',()=>{
  const pool=new ScoreFlights();pool.launch(200,100,0,1,-1,0,6,2);pool.launch(100,100,0,1,-1,1,3,1);
  pool.update(1.45);expect(pool.displayed).toBe(100);pool.update(2.449);expect(pool.displayed).toBe(100);pool.update(2.45);expect(pool.displayed).toBe(200);
});
