import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {Scene} from 'three';
import {createMenu} from '../menu/controller';
import {createRecordsStore} from '../records';
import {HiitLobby,partners,readStore} from './lobby';
import {courses,minutesOf} from './course';
import {Supplies} from './supplies';
import {lookOf} from './names';

const texts:string[]=[];
beforeEach(()=>{
  texts.length=0;const gradient={addColorStop:()=>{}};
  const ctx=new Proxy({fillText:(text:unknown)=>texts.push(String(text)),measureText:()=>({width:48}),createLinearGradient:()=>gradient,createRadialGradient:()=>gradient},{get:(target,key)=>Reflect.get(target,key)??(()=>{})});
  class Canvas {getContext(){return ctx;}}
  vi.stubGlobal('HTMLCanvasElement',Canvas);vi.stubGlobal('document',{baseURI:'http://localhost/',fonts:{add(){},delete(){}},createElement:()=>new Canvas()});
  vi.stubGlobal('Image',class {src='';decode(){return Promise.reject(Error('no picture'));}});
  vi.stubGlobal('FontFace',class {load(){return Promise.resolve(this);}});
  vi.stubGlobal('Audio',class {addEventListener(){}removeAttribute(){}load(){}pause(){}play(){return Promise.resolve();}});
  const kept=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(k:string)=>kept.get(k)??null,setItem:(k:string,v:string)=>void kept.set(k,v)});
});
afterEach(()=>vi.unstubAllGlobals());

it('로비에서 고른 강도가 실제 준비된 운동과 재도전의 시간표까지 바꾼다',async()=>{
  const lobby=new HiitLobby();
  const stock=Object.create(Supplies.prototype) as Supplies;
  const voice={draw:(_c:string,id:string)=>id,duration:()=>1,ids:()=>[],load:async()=>{}};
  Object.assign(stock,{making:0,gathering:0,open:async()=>{},songs:[],heard:()=>[],voice});
  lobby.choose('claude');
  const starts=[];
  for(const level of ['normal','hard','easy','normal'] as const){
    lobby.choose('intensity-'+level);
    const current=new HiitLobby();
    await stock.gather(current.partner,current.outfit,new Set([lookOf('claude',current.outfit)]),current.level);
    const workout=stock.take()!;
    expect(workout.level).toBe(level);
    expect(workout.plan[0].seconds).toBe(courses.claude.work-(level==='easy'?5:0));
    starts.push(workout.plan[0].length);
    await stock.renew(workout.partner,workout.level);
    expect(stock.upcoming!.plan[0].seconds).toBe(workout.plan[0].seconds);
    expect(stock.upcoming!.plan[0].length).toBe(workout.plan[0].length);
  }
  expect(starts).toEqual([15,11,20,15]);
});

it('remembers independent room and pad options and cycles back to random',()=>{
  const lobby=new HiitLobby();
  expect(lobby.store).toMatchObject({shell:'random',venue:'random'});
  lobby.choose('venue-next');lobby.choose('shell-next');
  const {venue}=lobby.store;
  expect(venue).not.toBe('random');
  expect(new HiitLobby().store).toMatchObject({shell:'auto',venue});
  lobby.choose('shell-prev');lobby.choose('venue-prev');
  expect(new HiitLobby().store).toMatchObject({shell:'random',venue:'random'});
});

it('저장된 값이 없거나 깨져 있으면 이어달리기로 시작한다',async()=>{
  for(const raw of [null,'','{','{"coach":"nobody","best":3,"heard":[1,"a"]}'])expect(readStore(raw).coach).toBe('relay');
  expect(readStore('{"coach":"grok","best":{"grok":120},"heard":["a"],"open":true}')).toEqual({level:'normal',coach:'grok',outfit:'gym',skin:'latin',shell:'random',venue:'random',best:{grok:120},heard:['a'],open:true});
  expect(readStore('{"skin":"unknown"}').skin).toBe('latin');expect(readStore('null').skin).toBe('latin');
  expect(readStore('{"outfit":"casual"}').outfit).toBe('casual');expect(readStore('{"outfit":"swim"}').outfit).toBe('gym');
});
it('파트너 화면은 코치와 이어달리기의 걸리는 시간을 보여 주고, 고른 파트너를 기억한다',()=>{
  const page=new HiitLobby(),chosen=vi.fn();page.chosen=chosen;
  page.open(true);page.choose('grok');page.choose('grok');page.choose('nobody');
  expect(chosen).toHaveBeenCalledTimes(2);expect(page.partner).toBe('grok');expect(page.opened).toBe(true);
  expect(new HiitLobby()).toMatchObject({partner:'grok',opened:true});
  for(const p of partners){expect(minutesOf(p.id)).toBeGreaterThanOrEqual(8);expect(minutesOf(p.id)).toBeLessThanOrEqual(15);expect(courses[p.id].order.length).toBeGreaterThan(8);}
});

it('옷은 운동복으로 시작하고 고른 옷을 기억하며, 지피짱도 두 옷을 고를 수 있다',()=>{
  const marks=(page:HiitLobby)=>{const found:string[]=[];page.draw({paint:(draw:(c:unknown)=>void)=>draw(document.createElement('canvas').getContext('2d')),mark:(id:string)=>void found.push(id)} as never);return found.filter(id=>/gym|casual/.test(id));};
  const page=new HiitLobby(),chosen=vi.fn();page.chosen=chosen;
  expect(page.outfit).toBe('gym');page.choose('casual');page.choose('casual');
  expect(chosen).toHaveBeenCalledOnce();expect(page.partner).toBe('relay');expect(new HiitLobby().outfit).toBe('casual');
  expect(marks(page)).toEqual(['partner/gym','partner/casual']);
  page.choose('chatjip');expect(marks(page)).toEqual(['partner/gym','partner/casual']);
  expect(lookOf('claude','gym')).toBe('claude-gym');expect(lookOf('claude','casual')).toBe('claude');expect(lookOf('chatjip','gym')).toBe('chatjip-gym');
});

function lobby(hiit?:HiitLobby,more:object={}){
  const menu=createMenu({scene:new Scene(),songs:[{id:'one',title:'곡',bpm:128,duration:200,charts:{normal:'chart.json'}}],eyeHeight:()=>1.65,inputs:()=>[],haptic:()=>{},previewAvailable:()=>false,loadChart:()=>{throw Error('unused');},...(hiit?{hiit}:{}),
    lobbyChoices:()=>({}) as never,selectMode:vi.fn(),records:createRecordsStore(null),profile:()=>({mode:'boxing'}),...more} as never);
  return menu;
}
it('본편 메뉴에 이 화면이 없으면 HIIT로 들어갈 수 없다',()=>{
  const menu=lobby();menu.showHiit();expect(menu.view).not.toBe('hiit');
});
it('스킨 네 개가 서로 다른 위치에 있고 선택하면 파트너를 다시 불러오지 않고 저장한다',async()=>{
  const page=new HiitLobby(),menu=lobby(page);await menu.ready;menu.showHiit();page.open(true);menu.update(1,2);
  const targets=new Map<string,{x:number;y:number;w:number;h:number}>();
  page.draw({paint:(draw:(c:unknown)=>void)=>draw(document.createElement('canvas').getContext('2d')),
    mark:(id:string,r:{x:number;y:number;w:number;h:number})=>{if(id.startsWith('partner/skin-'))targets.set(id,r);}} as never);
  expect([...targets.keys()]).toEqual(['partner/skin-latin','partner/skin-korean','partner/skin-hanja','partner/skin-core']);
  const rects=[...targets.values()];
  for(const [i,r] of rects.entries()){
    expect(r.x+r.w).toBeLessThanOrEqual(rects[i+1]?.x??page.size.w);
    expect(r.y+r.h).toBeLessThan(112);
  }
  const chosen=vi.fn();page.chosen=chosen;
  for(const id of ['hanja','core','korean','latin']){
    (menu as unknown as {activate(id:string):void}).activate('partner/skin-'+id);
    expect(new HiitLobby().store).toMatchObject({skin:id,coach:'relay',outfit:'gym',open:true});
  }
  expect(chosen).not.toHaveBeenCalled();
});
it('HIIT 화면에는 시작 공이 하나 있고, 치면 파트너 운동을 시작한다',async()=>{
  const page=new HiitLobby(),menu=lobby(page),start=vi.fn();menu.on('hiit',start);await menu.ready;
  menu.showHiit();expect(menu.view).toBe('hiit');menu.update(1,2);
  expect(menu.punchTargets().map(t=>t.id)).toEqual(['start']);
  for(const {name} of partners)expect(texts).toContain(name);
  menu.punch('start','right');for(let t=1;t<30;t++)menu.update(1+t*.1,.1);
  expect(start).toHaveBeenCalledOnce();
});
it('듀얼 소드에서 HIIT를 고르면 글러브로 바뀌고 HIIT 화면에 머문다',async()=>{
  const page=new HiitLobby();let mode='sword';const selectMode=vi.fn((next:string)=>{mode=next;});
  const menu=lobby(page,{selectMode,profile:()=>({mode})});await menu.ready;
  menu.primeLobby({songId:'one',difficulty:'normal'});menu.update(1,2);
  (menu as unknown as {activate(id:string):void}).activate('mode/hiit');
  expect(selectMode).toHaveBeenCalledExactlyOnceWith('boxing');expect(menu.view).toBe('hiit');expect(page.opened).toBe(true);
});

it('saves exercise intensity, changes the loading card and refreshes only a new selection',()=>{
  const page=new HiitLobby(),chosen=vi.fn();page.chosen=chosen;
  expect(page.level).toBe('normal');
  expect(page.card.detail).toContain('보통');
  page.choose('intensity-hard');page.choose('intensity-hard');
  expect(chosen).toHaveBeenCalledOnce();
  expect(page.card.detail).toContain('어려움');
  expect(new HiitLobby().level).toBe('hard');
  page.choose('intensity-easy');
  expect(new HiitLobby().card.detail).toContain('쉬움');
  expect(readStore('{"level":"broken"}').level).toBe('normal');
});

it('무작위 코치 뽑기로 큐웬짱을 뽑고 양쪽 복장과 선택을 유지한다',()=>{
  const page=new HiitLobby();
  const dice=vi.spyOn(Math,'random').mockReturnValue(.9999);
  try{
    page.choose('random');
    expect(page.partner).toBe('qwen');
    expect(page.portrait).toContain('qwen-gym.webp');
    page.choose('casual');
    expect(new HiitLobby().face).toBe('qwen');
    expect(page.portrait).toContain('qwen.webp');
    page.choose('random');
    expect(page.partner).not.toBe('qwen');
  }finally{dice.mockRestore();}
});
